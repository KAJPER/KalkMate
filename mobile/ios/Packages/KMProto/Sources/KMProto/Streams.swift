import Foundation

public struct StreamFailure: Equatable, Sendable {
    public let err: String
    public let detail: String?

    public init(err: String, detail: String? = nil) {
        self.err = err
        self.detail = detail
    }
}

/// Bufor trzyma bajty od `acked`, żeby po NAK albo timeoucie nadać je ponownie
public struct StreamSender: Sendable {
    public enum TickAction: Equatable, Sendable {
        case retransmit
        /// okno 0, sonda to pusta DATA bez flag
        case probe(Frame)
        case failed(Frame)
    }

    public static let ackTimeout: TimeInterval = 2
    public static let maxTimeouts = 5
    public static let probeInterval: TimeInterval = 2
    public static let maxNaks = 16

    public let chan: UInt16
    public let gen: UInt16
    public let block: Int
    public private(set) var acked: UInt32
    public private(set) var sent: UInt32
    public private(set) var window: UInt32
    public private(set) var finished = false
    public private(set) var lastSent = false
    /// LAST potwierdzony albo strumień przerwany (`failure`)
    public private(set) var completed = false
    public private(set) var naks = 0
    public private(set) var failure: StreamFailure?

    private var buffer = Data()
    private var blockStart: UInt32
    private var blockCRC = CRC32()
    private var hi: UInt32               // najwyższy nadany offset, do walidacji ACK/NAK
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
        self.hi = startOffset
        self.window = window
    }

    public var total: UInt32 { acked + UInt32(buffer.count) }
    public var unsentCount: Int { Int(total - sent) }
    public var inFlight: UInt32 { sent - acked }
    public var bufferedCount: Int { buffer.count }

    public mutating func append(_ data: Data) {
        precondition(!finished, "append po finish")
        buffer.append(data)
    }

    public mutating func finish() { finished = true }

    public mutating func nextFrames(maxPayload: Int, now: TimeInterval) -> [Frame] {
        guard !completed, failure == nil, !lastSent, maxPayload > 0 else { return [] }
        var out: [Frame] = []
        while !lastSent {
            let avail = Int(total - sent)
            guard window > inFlight else { break }
            let room = Int(window - inFlight)
            let blockRemain = Int(blockStart) + block - Int(sent)
            let len = min(maxPayload, avail, room, blockRemain)
            if len == 0 {
                // nic w bieżącym bloku, koniec sygnalizuje pusta ramka LAST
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
            hi = max(hi, sent)
            let blockFull = Int(sent - blockStart) >= block
            let noMore = sent == total
            // ACK przychodzi tylko na BLOCK_END, bez tego przy pełnym oknie transfer stoi do timeoutu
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
        blockStart = sent
        blockCRC = CRC32()
    }

    public mutating func handleAck(off: UInt32, window: UInt32, now: TimeInterval) {
        guard failure == nil, off >= acked, off <= hi else { return }
        advance(to: off, now: now)
        self.window = window
        if lastSent && acked == total { completed = true }
    }

    private mutating func advance(to off: UInt32, now: TimeInterval) {
        if off > acked {
            timeouts = 0
            naks = 0
            lastTxAt = now
        }
        buffer.removeSubrange(0..<Int(off - acked))
        acked = off
        if blockStart < off {
            // dane sprzed cofnięcia jednak doszły, blok zaczynamy od nowa od `off`
            sent = off
            blockStart = off
            blockCRC = CRC32()
        }
    }

    /// `off` to też niejawny ACK (okno bez zmian), `off` < `acked` = spóźniony
    @discardableResult
    public mutating func handleNak(off: UInt32, now: TimeInterval) -> Frame? {
        guard !completed, failure == nil else { return nil }
        if off < acked { return nil }
        if off > hi { return fail(StreamFailure(err: "E_PROTO", detail: "nak")) }
        advance(to: off, now: now)
        naks += 1
        if naks >= StreamSender.maxNaks { return fail(StreamFailure(err: "E_TIMEOUT", detail: "nak_limit")) }
        rewind()
        lastTxAt = now
        return nil
    }

    private mutating func fail(_ f: StreamFailure) -> Frame {
        failure = f
        completed = true
        return rstFrame
    }

    public var rstFrame: Frame {
        Frame.rst(chan: chan, gen: gen, err: failure?.err ?? "E_TIMEOUT", detail: failure?.detail)
    }

    private mutating func rewind() {
        sent = acked
        blockStart = acked
        blockCRC = CRC32()
        lastSent = false
    }

    public mutating func tick(now: TimeInterval) -> TickAction? {
        guard !completed else { return nil }   // błąd z handleNak obsłużył już wołający
        if window == 0 {
            guard now - lastProbeAt >= StreamSender.probeInterval else { return nil }
            lastProbeAt = now
            return .probe(Frame(type: .data, chan: chan, seq: gen, off: sent))
        }
        let waiting = sent > acked || lastSent
        guard waiting, now - lastTxAt >= StreamSender.ackTimeout else { return nil }
        timeouts += 1
        if timeouts >= StreamSender.maxTimeouts {
            return .failed(fail(StreamFailure(err: "E_TIMEOUT")))
        }
        rewind()
        lastTxAt = now
        return .retransmit
    }
}

public struct StreamReceiver: Sendable {
    public struct Result: Equatable, Sendable {
        /// tylko z bloków z poprawnym CRC
        public var data = Data()
        public var reply: Frame?
        public var finished = false
    }

    public static let nakInterval: TimeInterval = 0.5

    public let chan: UInt16
    public private(set) var gen: UInt16
    public private(set) var committed: UInt32
    public private(set) var expected: UInt32
    public private(set) var finished = false
    public private(set) var window: UInt32

    private var blockBuffer = Data()
    private var blockCRC = CRC32()
    private var lastNakAt: TimeInterval = -1000
    /// nadawca jeszcze nie cofnął się do `committed`
    private var nakPending = false
    public private(set) var badBlocks = 0

    public init(chan: UInt16, gen: UInt16 = 1, startOffset: UInt32 = 0, window: UInt32 = 65536) {
        self.chan = chan
        self.gen = gen
        self.committed = startOffset
        self.expected = startOffset
        self.window = window
    }

    /// Kolejność sprawdzeń ma znaczenie
    public mutating func accept(_ frame: Frame, now: TimeInterval) -> Result {
        var r = Result()
        guard frame.type == .data, frame.chan == chan, frame.seq == gen else { return r }
        let blockEnd = frame.flags.contains(.blockEnd)
        if frame.payload.isEmpty && frame.flags.isEmpty {
            r.reply = ack
            return r
        }
        if finished {
            // powtórzony koniec = zgubiony ostatni ACK
            if blockEnd { r.reply = ack }
            return r
        }
        if frame.off < expected {
            // duplikat: bez NAK, a powtórzony koniec zatwierdzonego bloku = zgubiony ACK
            if blockEnd && UInt64(frame.off) + UInt64(frame.payload.count) <= UInt64(committed) { r.reply = ack }
            return r
        }
        if frame.off > expected {
            r.reply = nak(now: now)
            return r
        }
        nakPending = false
        blockBuffer.append(frame.payload)
        blockCRC.update(frame.payload)
        expected += UInt32(frame.payload.count)
        if frame.flags.contains(.last) && !blockEnd {
            r.reply = nak(now: now) // LAST wymaga BLOCK_END|CRC
            return r
        }
        guard blockEnd else { return r }
        guard frame.flags.contains(.crc), frame.crc == blockCRC.value else {
            badBlocks += 1
            r.reply = nak(now: now)
            return r
        }
        r.data = blockBuffer
        committed = expected
        blockBuffer = Data()
        blockCRC = CRC32()
        if frame.flags.contains(.last) {
            finished = true
            r.finished = true
        }
        r.reply = ack
        return r
    }

    private var ack: Frame { .ack(chan: chan, gen: gen, off: committed, window: window) }

    /// Dopóki nadawca się nie cofnął, NAK powtarzamy najwcześniej po 500 ms
    private mutating func nak(now: TimeInterval) -> Frame? {
        expected = committed
        blockBuffer = Data()
        blockCRC = CRC32()
        if nakPending && now - lastNakAt < StreamReceiver.nakInterval { return nil }
        nakPending = true
        lastNakAt = now
        return .nak(chan: chan, gen: gen, off: committed)
    }

    public mutating func updateWindow(_ newWindow: UInt32) -> Frame? {
        let wasClosed = window == 0
        window = newWindow
        guard wasClosed, newWindow > 0, !finished else { return nil }
        return .ack(chan: chan, gen: gen, off: committed, window: newWindow)
    }
}
