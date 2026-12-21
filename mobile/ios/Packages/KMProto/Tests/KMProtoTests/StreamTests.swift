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
                    if back.type == .nak { tx.handleNak(off: back.off, now: now) }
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
        _ = transfer(size: 50_000, drop: { $0 % 17 == 0 })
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
        // Odbiorca zgubił ramkę w środku bloku i wysłał NAK(expected) (6.5) — nadawca dośle resztę bloku.
        var tx = StreamSender(chan: 1, gen: 1, window: 16384, block: 4096)
        let input = Data((0..<3000).map { UInt8($0 % 251) })
        tx.append(input)
        tx.finish()
        let frames = tx.nextFrames(maxPayload: 1000, now: 0)
        var rx = StreamReceiver(chan: 1, gen: 1)
        _ = rx.accept(frames[0], now: 0)
        let r = rx.accept(frames[2], now: 0) // ramka 1 zgubiona
        XCTAssertEqual(r.reply?.type, .nak)
        XCTAssertEqual(r.reply?.off, 1000)
        tx.handleNak(off: 1000, now: 0)
        var out = Data()
        for f in tx.nextFrames(maxPayload: 1000, now: 0) {
            let rr = rx.accept(f, now: 0)
            out.append(rr.data)
            if let a = rr.reply, a.type == .ack { tx.handleAck(off: a.off, window: a.ackWindow!, now: 0) }
        }
        XCTAssertEqual(out, input)
        XCTAssertTrue(tx.completed)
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
