import XCTest
@testable import KMProto

/// Strumienie: bloki, okno, NAK, utrata ramek, błędy CRC, okno 0, generacje, reasemblacja CTRL.
final class StreamTests: XCTestCase {
    /// Symulacja nadawca ↔ odbiorca z opcjonalnym gubieniem/psuciem ramek.
    func transfer(size: Int, maxPayload: Int = 166, window: UInt32 = 16384, block: Int = 4096,
                  drop: (Int) -> Bool = { _ in false }, corrupt: (Int) -> Bool = { _ in false }) -> (Data, Int) {
        let input = Data((0..<size).map { UInt8(truncatingIfNeeded: $0 &* 31 &+ 7) })
        var tx = StreamSender(chan: 5, gen: 1, window: window, block: block)
        tx.append(input)
        tx.finish()
        var rx = StreamReceiver(chan: 5, gen: 1, window: window)
        var out = Data()
        var now: TimeInterval = 0
        var counter = 0
        var rounds = 0
        while !tx.completed && rounds < 10_000 {
            rounds += 1
            var frames = tx.nextFrames(maxPayload: maxPayload, now: now)
            if frames.isEmpty {
                now += 0.5
                switch tx.tick(now: now) {
                case .retransmit?: frames = tx.nextFrames(maxPayload: maxPayload, now: now)
                case .probe(let f)?: frames = [f]
                case .failed?: XCTFail("strumień przerwany"); return (out, rounds)
                case nil: break
                }
            }
            for var f in frames {
                counter += 1
                if drop(counter) { continue }
                if corrupt(counter), f.crc != nil { f.crc! ^= 1 }
                // Ramka przechodzi przez kodowanie/dekodowanie jak po radiu.
                let decoded = try! Frame.decode(f.encoded())
                let r = rx.accept(decoded, now: now)
                out.append(r.data)
                if let reply = r.reply {
                    let back = try! Frame.decode(reply.encoded())
                    if back.type == .ack { tx.handleAck(off: back.off, window: back.ackWindow!, now: now) }
                    if back.type == .nak, tx.handleNak(off: back.off, now: now) != nil {
                        XCTFail("RST po NAK: \(String(describing: tx.failure))")
                        return (out, rounds)
                    }
                }
            }
        }
        XCTAssertEqual(out, input)
        XCTAssertTrue(rx.finished)
        return (out, rounds)
    }

    func testCleanTransfer() {
        _ = transfer(size: 100_000)
        _ = transfer(size: 4096)          // dokładnie jeden blok
        _ = transfer(size: 4097, maxPayload: 498)
        _ = transfer(size: 1)
    }

    func testWindowNotMultipleOfBlock() {
        // Errata 2: okno 6000 przy bloku 4096 — bez końca bloku na granicy okna transfer by stanął.
        _ = transfer(size: 30_000, window: 6000, block: 4096)
        var tx = StreamSender(chan: 1, gen: 1, window: 6000, block: 4096)
        tx.append(Data(count: 30_000))
        let f = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(f.reduce(0) { $0 + $1.payload.count }, 6000)
        XCTAssertTrue(f.last!.flags.contains(.blockEnd))
    }

    func testFinishedReceiverReAcks() {
        var rx = StreamReceiver(chan: 1, gen: 1)
        let f = Frame(type: .data, flags: [.last, .blockEnd, .crc], chan: 1, seq: 1, off: 0, payload: Data([7]), crc: CRC32.checksum(Data([7])))
        XCTAssertTrue(rx.accept(f, now: 0).finished)
        let again = rx.accept(f, now: 1)
        XCTAssertEqual(again.reply?.type, .ack)
        XCTAssertEqual(again.reply?.off, 1)
        XCTAssertFalse(again.finished)
    }

    func testDroppedFramesRecoverViaNakAndTimeout() {
        // ~1 % strat. Uwaga (errata p.10): blok przechodzi tylko w całości, więc regularna strata
        // co kilkanaście ramek (krócej niż blok) blokowałaby każdy blok → RST po 8 NAK — to celowe.
        _ = transfer(size: 50_000, drop: { $0 % 97 == 0 })
        _ = transfer(size: 20_000, drop: { $0 == 3 })
    }

    func testCorruptedBlocksRecover() {
        _ = transfer(size: 40_000, corrupt: { $0 % 7 == 0 })
    }

    func testBlockFramesAndFlags() {
        var tx = StreamSender(chan: 9, gen: 2, window: 16384, block: 1000)
        tx.append(Data(count: 2500))
        tx.finish()
        let frames = tx.nextFrames(maxPayload: 400, now: 0)
        // 400, 400, 200(BLOCK_END) | 400, 400, 200(BLOCK_END) | 400, 100(LAST)
        XCTAssertEqual(frames.map { $0.payload.count }, [400, 400, 200, 400, 400, 200, 400, 100])
        XCTAssertEqual(frames[2].flags, [.blockEnd, .crc])
        XCTAssertEqual(frames[0].flags, [])
        XCTAssertEqual(frames.last?.flags, [.last, .blockEnd, .crc])
        XCTAssertEqual(frames.last?.flags.rawValue, 0x0E)
        XCTAssertEqual(frames[2].flags.rawValue, 0x0C)
        XCTAssertTrue(frames.allSatisfy { $0.seq == 2 && $0.chan == 9 })
    }

    func testWindowLimitsInFlight() {
        var tx = StreamSender(chan: 1, gen: 1, window: 8192, block: 4096)
        tx.append(Data(count: 50_000))
        let frames = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(frames.reduce(0) { $0 + $1.payload.count }, 8192)
        XCTAssertTrue(tx.nextFrames(maxPayload: 498, now: 0).isEmpty)
        tx.handleAck(off: 4096, window: 8192, now: 0)
        XCTAssertEqual(tx.nextFrames(maxPayload: 498, now: 0).reduce(0) { $0 + $1.payload.count }, 4096)
    }

    func testTunnelFlushEndsBlockEarly() {
        var tx = StreamSender(chan: 1, gen: 1, window: 65536, block: 4096)
        tx.append(Data(count: 300))
        let a = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(a.count, 1)
        XCTAssertEqual(a[0].flags, [.blockEnd, .crc])
        tx.append(Data(count: 10))
        tx.finish()
        let b = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(b.map { $0.off }, [300])
        XCTAssertEqual(b[0].flags, [.last, .blockEnd, .crc])
    }

    func testEmptyLastFrame() {
        var tx = StreamSender(chan: 1, gen: 1, window: 65536, block: 4096)
        tx.append(Data(count: 10))
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        tx.finish()
        let f = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(f.count, 1)
        XCTAssertEqual(f[0].payload.count, 0)
        XCTAssertEqual(f[0].crc, 0)
        XCTAssertEqual(f[0].flags.rawValue, 0x0E)
        var rx = StreamReceiver(chan: 1, gen: 1)
        _ = rx.accept(Frame(type: .data, flags: [.blockEnd, .crc], chan: 1, seq: 1, off: 0,
                            payload: Data(count: 10), crc: CRC32.checksum(Data(count: 10))), now: 0)
        XCTAssertTrue(rx.accept(f[0], now: 0).finished)
    }

    func testZeroWindowProbe() {
        var tx = StreamSender(chan: 1, gen: 1, window: 4096, block: 4096)
        tx.append(Data(count: 8000))
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        tx.handleAck(off: 4096, window: 0, now: 0)
        XCTAssertTrue(tx.nextFrames(maxPayload: 498, now: 0).isEmpty)
        guard case .probe(let p)? = tx.tick(now: 2.5) else { return XCTFail("brak sondy") }
        XCTAssertEqual(p.payload.count, 0)
        XCTAssertEqual(p.flags, [])
        var rx = StreamReceiver(chan: 1, gen: 1, startOffset: 4096, window: 0)
        let r = rx.accept(p, now: 2.5)
        XCTAssertEqual(r.reply?.type, .ack)
        XCTAssertEqual(r.reply?.off, 4096)
        XCTAssertEqual(rx.updateWindow(8192)?.ackWindow, 8192)
    }

    func testTimeoutsGiveUpAfterFive() {
        var tx = StreamSender(chan: 1, gen: 1, window: 4096, block: 4096)
        tx.append(Data(count: 100))
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        var now: TimeInterval = 0
        var retransmits = 0
        while true {
            now += 2.1
            switch tx.tick(now: now) {
            case .retransmit?: retransmits += 1; _ = tx.nextFrames(maxPayload: 498, now: now)
            case .failed(let f)?:
                XCTAssertEqual(f.type, .rst)
                XCTAssertEqual(retransmits, 4)
                return
            default: XCTFail("nieoczekiwana akcja"); return
            }
        }
    }

    func testOldGenerationIgnored() {
        var rx = StreamReceiver(chan: 1, gen: 2)
        let f = Frame(type: .data, flags: [.blockEnd, .crc], chan: 1, seq: 1, off: 0, payload: Data([1]), crc: CRC32.checksum(Data([1])))
        XCTAssertEqual(rx.accept(f, now: 0), StreamReceiver.Result())
    }

    func testNakInMiddleOfBlock() {
        // Errata p.10: luka w środku bloku → odbiorca porzuca niepełny blok i wysyła
        // NAK(początek bloku); nadawca cofa się do tego offsetu i nadaje blok od nowa.
        var tx = StreamSender(chan: 1, gen: 1, window: 16384, block: 4096)
        let input = Data((0..<3000).map { UInt8($0 % 251) })
        tx.append(input)
        tx.finish()
        let frames = tx.nextFrames(maxPayload: 1000, now: 0)
        var rx = StreamReceiver(chan: 1, gen: 1)
        _ = rx.accept(frames[0], now: 0)
        let r = rx.accept(frames[2], now: 0) // ramka 1 zgubiona
        XCTAssertEqual(r.reply?.type, .nak)
        XCTAssertEqual(r.reply?.off, 0)
        XCTAssertEqual(rx.expected, 0)
        XCTAssertNil(tx.handleNak(off: 0, now: 0))
        XCTAssertEqual(tx.sent, 0)
        var out = Data()
        for f in tx.nextFrames(maxPayload: 1000, now: 0) {
            let rr = rx.accept(f, now: 0)
            out.append(rr.data)
            if let a = rr.reply, a.type == .ack { tx.handleAck(off: a.off, window: a.ackWindow!, now: 0) }
        }
        XCTAssertEqual(out, input)
        XCTAssertTrue(tx.completed)
    }

    // MARK: Errata p.10 — jedna reguła NAK/wznawiania (FW/IOS/AND/SIM)

    private func payload(_ size: Int) -> Data {
        Data((0..<size).map { UInt8(truncatingIfNeeded: $0 &* 13 &+ 5) })
    }

    private func sender(_ d: Data, window: UInt32 = 16384) -> StreamSender {
        var tx = StreamSender(chan: 1, gen: 1, window: window, block: 4096)
        tx.append(d)
        tx.finish()
        return tx
    }

    private func corrupted(_ f: Frame) -> Frame {
        var c = f
        var p = c.payload
        p[p.startIndex] ^= 0x5A
        c.payload = p
        return c
    }

    func testGapMidBlockSingleNakNoStorm() {
        let d = payload(10_000)
        var tx = sender(d)
        var rx = StreamReceiver(chan: 1, gen: 1, window: 16384)
        let fs = tx.nextFrames(maxPayload: 498, now: 0)
        var out = Data()
        for f in fs where f.off < 4096 {
            let r = rx.accept(f, now: 0)
            out.append(r.data)
            if let a = r.reply { tx.handleAck(off: a.off, window: a.ackWindow!, now: 0) }
        }
        XCTAssertEqual(tx.acked, 4096)
        let b1 = fs.filter { $0.off >= 4096 }
        let replies = ([b1[0]] + b1.dropFirst(2)).compactMap { rx.accept($0, now: 0.01).reply }
        XCTAssertEqual(replies.map { $0.type }, [.nak])
        XCTAssertEqual(replies.first?.off, 4096)
        XCTAssertNil(tx.handleNak(off: 4096, now: 0.01))
        XCTAssertEqual(tx.sent, 4096)
        XCTAssertEqual(tx.naks, 1)
        var now: TimeInterval = 0.02
        while !tx.completed && now < 10 {
            for f in tx.nextFrames(maxPayload: 498, now: now) {
                let r = rx.accept(f, now: now)
                out.append(r.data)
                if let a = r.reply { XCTAssertEqual(a.type, .ack); tx.handleAck(off: a.off, window: a.ackWindow!, now: now) }
            }
            now += 0.01
        }
        XCTAssertEqual(out, d)
        XCTAssertEqual(tx.naks, 0)
    }

    func testCorruptBlockCrcNakBlockStart() {
        let d = payload(9000)
        var tx = sender(d)
        var rx = StreamReceiver(chan: 1, gen: 1, window: 16384)
        var out = Data()
        var done = false
        for f in tx.nextFrames(maxPayload: 498, now: 0) {
            let wire = (!done && f.flags.contains(.blockEnd) && f.off >= 4096) ? corrupted(f) : f
            if wire != f { done = true }
            let r = rx.accept(wire, now: 0)
            out.append(r.data)
            if let a = r.reply {
                if a.type == .nak { XCTAssertEqual(a.off, 4096); XCTAssertNil(tx.handleNak(off: a.off, now: 0)) }
                else { tx.handleAck(off: a.off, window: a.ackWindow!, now: 0) }
            }
        }
        XCTAssertEqual(rx.badBlocks, 1)
        XCTAssertEqual(tx.sent, 4096)
        for f in tx.nextFrames(maxPayload: 498, now: 1) {
            let r = rx.accept(f, now: 1)
            out.append(r.data)
            if let a = r.reply { tx.handleAck(off: a.off, window: a.ackWindow!, now: 1) }
        }
        XCTAssertEqual(out, d)
        XCTAssertTrue(tx.completed)
    }

    func testLostFinalAckReAckedOnLastDuplicate() {
        var tx = sender(payload(5000))
        var rx = StreamReceiver(chan: 1, gen: 1, window: 16384)
        for f in tx.nextFrames(maxPayload: 498, now: 0) {
            if let a = rx.accept(f, now: 0).reply, a.off == 4096 {
                tx.handleAck(off: a.off, window: a.ackWindow!, now: 0) // ACK(5000) ginie
            }
        }
        XCTAssertTrue(rx.finished)
        XCTAssertFalse(tx.completed)
        XCTAssertEqual(tx.tick(now: 2.5), .retransmit)
        let again = tx.nextFrames(maxPayload: 498, now: 2.5)
        XCTAssertEqual(again.first?.off, 4096)
        XCTAssertTrue(again.last!.flags.contains(.last))
        XCTAssertNil(rx.accept(again[0], now: 2.5).reply) // nie-BLOCK_END po zakończeniu: cisza
        let a = rx.accept(again.last!, now: 2.5).reply
        XCTAssertEqual(a?.type, .ack)
        XCTAssertEqual(a?.off, 5000)
        tx.handleAck(off: a!.off, window: a!.ackWindow!, now: 2.5)
        XCTAssertTrue(tx.completed)
    }

    func testLostMidAckDuplicateBlockEndReAcked() {
        var tx = sender(payload(8192), window: 4096)
        var rx = StreamReceiver(chan: 1, gen: 1, window: 4096)
        for f in tx.nextFrames(maxPayload: 498, now: 0) { _ = rx.accept(f, now: 0) } // ACK(4096) ginie
        XCTAssertEqual(tx.tick(now: 2.5), .retransmit)
        let replies = tx.nextFrames(maxPayload: 498, now: 2.5).compactMap { rx.accept($0, now: 2.5).reply }
        XCTAssertEqual(replies.map { $0.type }, [.ack])
        XCTAssertEqual(replies.first?.off, 4096)
    }

    func testPersistentCorruptionRstAfterNakLimit() {
        var tx = sender(payload(6000))
        var rx = StreamReceiver(chan: 1, gen: 1, window: 16384)
        var rst: Frame?
        var now: TimeInterval = 0
        outer: for _ in 0..<100 {
            now += 0.01
            for f in tx.nextFrames(maxPayload: 498, now: now) {
                let wire = (f.flags.contains(.blockEnd) && f.off < 4096) ? corrupted(f) : f
                guard let reply = rx.accept(wire, now: now).reply else { continue }
                if reply.type == .nak, let r = tx.handleNak(off: reply.off, now: now) { rst = r; break outer }
                if reply.type == .ack { tx.handleAck(off: reply.off, window: reply.ackWindow!, now: now) }
            }
        }
        XCTAssertEqual(rst?.type, .rst)
        XCTAssertEqual(tx.failure, StreamFailure(err: "E_TIMEOUT", detail: "nak_limit"))
        XCTAssertEqual(tx.naks, StreamSender.maxNaks)
        let body = try? JSONValue.decode(rst!.payload)
        XCTAssertEqual(body?["err"]?.stringValue, "E_TIMEOUT")
        XCTAssertEqual(body?["detail"]?.stringValue, "nak_limit")
        XCTAssertTrue(tx.nextFrames(maxPayload: 498, now: now + 1).isEmpty)
        XCTAssertNil(tx.tick(now: now + 10))
    }

    func testDuplicatesIgnoredWithoutNak() {
        let d = payload(3000)
        var tx = sender(d)
        var rx = StreamReceiver(chan: 1, gen: 1, window: 16384)
        let fs = tx.nextFrames(maxPayload: 498, now: 0)
        var out = Data()
        var replies: [Frame] = []
        for f in [fs[0], fs[0], fs[1], fs[0], fs[1]] + fs.dropFirst(2) {
            let r = rx.accept(f, now: 0)
            out.append(r.data)
            if let a = r.reply { replies.append(a) }
        }
        XCTAssertEqual(replies.map { $0.type }, [.ack])
        XCTAssertEqual(replies.first?.off, 3000)
        XCTAssertEqual(out, d)
    }

    func testSenderNakOffsetRules() {
        var tx = sender(payload(12_000))
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(tx.sent, 12_000)
        tx.handleAck(off: 4096, window: 16384, now: 0)
        XCTAssertNil(tx.handleNak(off: 0, now: 0)) // spóźniony
        XCTAssertEqual(tx.sent, 12_000)
        XCTAssertEqual(tx.naks, 0)
        XCTAssertNil(tx.handleNak(off: 8192, now: 0)) // niejawny ACK + cofnięcie
        XCTAssertEqual(tx.acked, 8192)
        XCTAssertEqual(tx.sent, 8192)
        XCTAssertEqual(tx.naks, 1)
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(tx.handleNak(off: 12_001, now: 0)?.type, .rst)
        XCTAssertEqual(tx.failure, StreamFailure(err: "E_PROTO", detail: "nak"))
    }

    func testAckAfterTimeoutRewindAccepted() {
        var tx = sender(payload(9000))
        _ = tx.nextFrames(maxPayload: 498, now: 0)
        XCTAssertEqual(tx.tick(now: 2.5), .retransmit)
        XCTAssertEqual(tx.sent, 0)
        tx.handleAck(off: 4096, window: 16384, now: 2.5)
        XCTAssertEqual(tx.acked, 4096)
        XCTAssertEqual(tx.sent, 4096)
    }

    // MARK: CTRL

    func testCtrlReassemblyErrors() throws {
        let msg = Data(repeating: 0x41, count: 50)
        let frames = CtrlFragmenter.frames(type: .req, seq: 7, message: msg, maxPayload: 20)
        XCTAssertEqual(frames.map { $0.flags.rawValue }, [0x01, 0x00, 0x06])

        var r = CtrlReassembler()
        _ = r.accept(frames[0], now: 0)
        XCTAssertEqual(r.accept(frames[2], now: 0), .error(seq: 7, code: "E_PROTO"), "luka w off")

        var bad = frames[2]
        bad.crc = 0
        r = CtrlReassembler()
        _ = r.accept(frames[0], now: 0); _ = r.accept(frames[1], now: 0)
        XCTAssertEqual(r.accept(bad, now: 0), .error(seq: 7, code: "E_CRC"))

        r = CtrlReassembler(maxMessage: 30)
        _ = r.accept(frames[0], now: 0)
        XCTAssertEqual(r.accept(frames[1], now: 0), .error(seq: 7, code: "E_TOO_BIG"))

        r = CtrlReassembler()
        _ = r.accept(frames[0], now: 0)
        XCTAssertNil(r.checkTimeout(now: 1.9))
        XCTAssertEqual(r.checkTimeout(now: 2.5), .error(seq: 7, code: "E_REASM_TIMEOUT"))
    }

    func testSeqSpaces() {
        var p = SeqCounter(range: 0x7FFE...0x7FFF)
        XCTAssertEqual([p.take(), p.take(), p.take()], [0x7FFE, 0x7FFF, 0x7FFE])
        var k = SeqCounter.calculator()
        XCTAssertEqual(k.take(), 0x8000)
    }
}
