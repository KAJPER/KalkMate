import Foundation

/// Nadawca strumienia DATA z oknem kredytowym, blokami z CRC32 i ponowieniami (rozdz. 6.5).
///
/// Bufor trzyma bajty od ostatniego potwierdzonego offsetu (`acked`), więc po NAK
/// albo timeoucie można nadać je ponownie. Dla OTA cały plik jest dopisywany od razu,
/// dla tunelu — porcjami z gniazda (blok kończy się też, gdy nie ma więcej danych: „flush”).
public struct StreamSender: Sendable {
    public enum TickAction: Equatable, Sendable {
        /// Cofnięto do `acked` — wywołaj `nextFrames`, aby nadać ponownie.
        case retransmit
        /// Okno 0 — wyślij sondę (DATA `len = 0` bez flag).
        case probe(Frame)
        /// 5 kolejnych timeoutów — wyślij RST `E_TIMEOUT` i zamknij strumień.
        case failed(Frame)
    }

    public static let ackTimeout: TimeInterval = 2
    public static let maxTimeouts = 5
    public static let probeInterval: TimeInterval = 2

    public let chan: UInt16
    public let gen: UInt16
    public let block: Int
    public private(set) var acked: UInt32
    public private(set) var sent: UInt32
    public private(set) var window: UInt32
    /// Nadawca nie ma więcej danych (po nadaniu wszystkiego wyśle LAST).
    public private(set) var finished = false
    /// Ramka LAST została nadana.
    public private(set) var lastSent = false
    /// LAST potwierdzony przez odbiorcę — strumień zakończony.
    public private(set) var completed = false

    private var buffer = Data()          // bajty [acked, acked + buffer.count)
    private var blockStart: UInt32
    private var blockCRC = CRC32()
    private var blockEnds: [UInt32] = [] // końce zamkniętych, jeszcze niepotwierdzonych bloków
    private var lastTxAt: TimeInterval = 0
    private var lastProbeAt: TimeInterval = 0
    private var timeouts = 0

    public init(chan: UInt16, gen: UInt16, startOffset: UInt32 = 0, window: UInt32, block: Int = 4096) {
        self.chan = chan
        self.gen = gen
        self.block = max(1, block)
        self.acked = startOffset
        self.sent = startOffset
        self.blockStart = startOffset
        self.window = window
    }

    /// Łączna liczba bajtów strumienia znana nadawcy (potwierdzone + w buforze).
    public var total: UInt32 { acked + UInt32(buffer.count) }
    public var unsentCount: Int { Int(total - sent) }
    public var inFlight: UInt32 { sent - acked }
    /// Bajty w buforze (do ograniczania odczytu z gniazda).
    public var bufferedCount: Int { buffer.count }

    public mutating func append(_ data: Data) {
        precondition(!finished, "append po finish")
        buffer.append(data)
    }

    public mutating func finish() { finished = true }

    /// Ramki, które wolno teraz nadać (okno, granice bloków, flush, LAST).
    public mutating func nextFrames(maxPayload: Int, now: TimeInterval) -> [Frame] {
        guard !completed, !lastSent, maxPayload > 0 else { return [] }
        var out: [Frame] = []
        while !lastSent {
            let avail = Int(total - sent)
            guard window > inFlight else { break }
            let room = Int(window - inFlight)
            let blockRemain = Int(blockStart) + block - Int(sent)
            let len = min(maxPayload, avail, room, blockRemain)
            if len == 0 {
                // Koniec strumienia bez danych w bieżącym bloku: pusta ramka LAST|BLOCK_END|CRC.
                if avail == 0 && finished {
                    out.append(Frame(type: .data, flags: [.last, .blockEnd, .crc], chan: chan, seq: gen,
                                     off: sent, payload: Data(), crc: blockCRC.value))
                    closeBlock()
                    lastSent = true
                }
                break
            }
            let start = Int(sent - acked)
            let payload = buffer.subdata(in: start..<(start + len))
            blockCRC.update(payload)
            let off = sent
            sent += UInt32(len)
            let blockFull = Int(sent - blockStart) >= block
            let noMore = sent == total
            // Errata 2: blok kończy się też, gdy ramka wyczerpuje okno — inaczej odbiorca nie
            // potwierdzi (ACK tylko na BLOCK_END) i transfer stanie do timeoutu.
            let windowFull = len == room
            var flags: FrameFlags = []
            var crc: UInt32?
            if blockFull || noMore || windowFull {
                flags = [.blockEnd, .crc]
                if noMore && finished {
                    flags.insert(.last)
                    lastSent = true
                }
                crc = blockCRC.value
                closeBlock()
            }
            out.append(Frame(type: .data, flags: flags, chan: chan, seq: gen, off: off, payload: payload, crc: crc))
        }
        if !out.isEmpty { lastTxAt = now }
        return out
    }

    private mutating func closeBlock() {
        blockEnds.append(sent)
        blockStart = sent
        blockCRC = CRC32()
    }

    /// ACK(off, window) od odbiorcy.
    public mutating func handleAck(off: UInt32, window: UInt32, now: TimeInterval) {
        if off >= acked && off <= sent {
            buffer.removeSubrange(0..<Int(off - acked))
            acked = off
            blockEnds.removeAll { $0 <= off }
            timeouts = 0
            lastTxAt = now
        }
        self.window = window
        if lastSent && acked == total { completed = true }
    }

    /// NAK(off): odbiorca chce danych od `off`. Zwykle `off` = początek bloku (= `acked`),
    /// ale obsługujemy też `off` w środku bloku (odbiorca zachował początek bloku).
    public mutating func handleNak(off: UInt32, now: TimeInterval) {
        guard off >= acked && off <= sent else { return }
        let start = ([acked] + blockEnds).filter { $0 <= off }.max() ?? acked
        rewind(blockStart: start, to: off)
        lastTxAt = now
    }

    private mutating func rewind(blockStart start: UInt32, to off: UInt32) {
        blockEnds.removeAll { $0 > start }
        blockStart = start
        blockCRC = CRC32()
        if off > start {
            let a = Int(start - acked), b = Int(off - acked)
            blockCRC.update(buffer.subdata(in: a..<b))
        }
        sent = off
        lastSent = false
    }

    /// Wywoływane okresowo (np. co 200 ms).
    public mutating func tick(now: TimeInterval) -> TickAction? {
        guard !completed else { return nil }
        if window == 0 {
            guard now - lastProbeAt >= StreamSender.probeInterval else { return nil }
            lastProbeAt = now
            return .probe(Frame(type: .data, chan: chan, seq: gen, off: sent))
        }
        let waiting = sent > acked || lastSent
        guard waiting, now - lastTxAt >= StreamSender.ackTimeout else { return nil }
        timeouts += 1
        if timeouts >= StreamSender.maxTimeouts {
            completed = true
            return .failed(Frame.rst(chan: chan, gen: gen, err: "E_TIMEOUT"))
        }
        rewind(blockStart: acked, to: acked)
        lastTxAt = now
        return .retransmit
    }
}

/// Odbiorca strumienia DATA (rozdz. 6.5): kolejność, CRC bloków, ACK/NAK, sondy.
public struct StreamReceiver: Sendable {
    public struct Result: Equatable, Sendable {
        /// Bajty zatwierdzone (poprawny blok) — do zapisania / przekazania dalej.
        public var data = Data()
        /// Ramka odpowiedzi (ACK albo NAK) do wysłania na przeciwnej charakterystyce.
        public var reply: Frame?
        /// Odebrano koniec strumienia (LAST w poprawnym bloku).
        public var finished = false
    }

    public static let nakInterval: TimeInterval = 0.5

    public let chan: UInt16
    public private(set) var gen: UInt16
    public private(set) var committed: UInt32
    public private(set) var expected: UInt32
    public private(set) var finished = false
    /// Okno ogłaszane nadawcy; aktualizuj przez `updateWindow`.
    public private(set) var window: UInt32

    private var blockBuffer = Data()
    private var blockCRC = CRC32()
    private var lastNakAt: TimeInterval = -1000

    public init(chan: UInt16, gen: UInt16 = 1, startOffset: UInt32 = 0, window: UInt32 = 65536) {
        self.chan = chan
        self.gen = gen
        self.committed = startOffset
        self.expected = startOffset
        self.window = window
    }

    public mutating func accept(_ frame: Frame, now: TimeInterval) -> Result {
        var r = Result()
        guard frame.type == .data, frame.chan == chan, frame.seq == gen else { return r }
        if finished {
            // Retransmisja po zgubionym końcowym ACK — potwierdź ponownie.
            r.reply = .ack(chan: chan, gen: gen, off: committed, window: window)
            return r
        }
        // Sonda przy oknie 0: odpowiedz bieżącym ACK.
        if frame.payload.isEmpty && frame.flags.isEmpty {
            r.reply = .ack(chan: chan, gen: gen, off: committed, window: window)
            return r
        }
        guard frame.off == expected else {
            if frame.off > expected && now - lastNakAt >= StreamReceiver.nakInterval {
                lastNakAt = now
                r.reply = .nak(chan: chan, gen: gen, off: expected)
            }
            return r
        }
        blockBuffer.append(frame.payload)
        blockCRC.update(frame.payload)
        expected += UInt32(frame.payload.count)
        guard frame.flags.contains(.blockEnd) else { return r }
        if frame.flags.contains(.crc), frame.crc == blockCRC.value {
            r.data = blockBuffer
            committed = expected
            if frame.flags.contains(.last) {
                finished = true
                r.finished = true
            }
            r.reply = .ack(chan: chan, gen: gen, off: committed, window: window)
        } else {
            expected = committed
            r.reply = .nak(chan: chan, gen: gen, off: committed)
            lastNakAt = now
        }
        blockBuffer = Data()
        blockCRC = CRC32()
        return r
    }

    /// Zmiana okna (np. zwolnił się bufor gniazda). Zwraca ACK do wysłania, gdy okno
    /// wcześniej było zamknięte (0), a teraz jest otwarte.
    public mutating func updateWindow(_ newWindow: UInt32) -> Frame? {
        let wasClosed = window == 0
        window = newWindow
        guard wasClosed, newWindow > 0, !finished else { return nil }
        return .ack(chan: chan, gen: gen, off: committed, window: newWindow)
    }
}
