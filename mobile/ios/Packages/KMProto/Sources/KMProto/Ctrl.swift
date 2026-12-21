import Foundation

/// Podział wiadomości CTRL na ramki (rozdz. 6.4): ten sam `seq`, rosnący `off`,
/// FIRST na pierwszej, LAST+CRC na ostatniej; CRC32 z całej wiadomości.
public enum CtrlFragmenter {
    public static func frames(type: FrameType, seq: UInt16, message: Data, maxPayload: Int) -> [Frame] {
        precondition(type.isCtrl && maxPayload > 0)
        let crc = CRC32.checksum(message)
        if message.count <= maxPayload {
            return [Frame(type: type, flags: [.first, .last, .crc], seq: seq, off: 0, payload: message, crc: crc)]
        }
        var out: [Frame] = []
        var off = 0
        let bytes = [UInt8](message)
        while off < bytes.count {
            let len = min(maxPayload, bytes.count - off)
            var flags: FrameFlags = []
            if off == 0 { flags.insert(.first) }
            let isLast = off + len == bytes.count
            if isLast { flags.formUnion([.last, .crc]) }
            out.append(Frame(type: type, flags: flags, seq: seq, off: UInt32(off),
                             payload: Data(bytes[off..<(off + len)]), crc: isLast ? crc : nil))
            off += len
        }
        return out
    }
}

/// Reasemblacja wiadomości CTRL po stronie odbiorcy (rozdz. 6.4).
/// Fragmenty jednej wiadomości nie są przeplatane innymi, więc wystarcza jeden bufor na kierunek.
public struct CtrlReassembler: Sendable {
    public enum Output: Equatable, Sendable {
        /// Kompletna, poprawna wiadomość.
        case message(type: FrameType, seq: UInt16, payload: Data)
        /// Błąd warstwy ramek — odbiorca odsyła `ERR` z tym kodem dla `seq`.
        case error(seq: UInt16, code: String)
    }

    public static let fragmentTimeout: TimeInterval = 2

    public var maxMessage: Int
    private var buffer = Data()
    private var current: (type: FrameType, seq: UInt16)?
    private var lastFragmentAt: TimeInterval = 0

    public init(maxMessage: Int = 32768) { self.maxMessage = maxMessage }

    public var isAssembling: Bool { current != nil }

    public mutating func accept(_ frame: Frame, now: TimeInterval) -> Output? {
        guard frame.type.isCtrl else { return nil }
        if frame.flags.contains(.first) {
            buffer = Data()
            current = (frame.type, frame.seq)
            guard frame.off == 0 else { return fail(seq: frame.seq, code: "E_PROTO") }
        } else {
            guard let cur = current, cur.seq == frame.seq, cur.type == frame.type,
                  Int(frame.off) == buffer.count else {
                return fail(seq: frame.seq, code: "E_PROTO")
            }
        }
        lastFragmentAt = now
        guard buffer.count + frame.payload.count <= maxMessage else { return fail(seq: frame.seq, code: "E_TOO_BIG") }
        buffer.append(frame.payload)
        guard frame.flags.contains(.last) else { return nil }
        let msg = buffer
        let type = current?.type ?? frame.type
        reset()
        guard frame.flags.contains(.crc), let crc = frame.crc, CRC32.checksum(msg) == crc else {
            return .error(seq: frame.seq, code: "E_CRC")
        }
        return .message(type: type, seq: frame.seq, payload: msg)
    }

    /// Wywoływane okresowo: brak kolejnego fragmentu przez 2 s → porzuć i `E_REASM_TIMEOUT`.
    public mutating func checkTimeout(now: TimeInterval) -> Output? {
        guard let cur = current, now - lastFragmentAt > CtrlReassembler.fragmentTimeout else { return nil }
        reset()
        return .error(seq: cur.seq, code: "E_REASM_TIMEOUT")
    }

    private mutating func fail(seq: UInt16, code: String) -> Output {
        reset()
        return .error(seq: seq, code: code)
    }

    private mutating func reset() {
        buffer = Data()
        current = nil
    }
}

/// Licznik `seq` w przestrzeni nadawcy (6.4): telefon 0x0001…0x7FFF, kalkulator 0x8000…0xFFFE.
public struct SeqCounter: Sendable {
    public let range: ClosedRange<UInt16>
    private var next: UInt16

    public static func phone() -> SeqCounter { SeqCounter(range: 0x0001...0x7FFF) }
    public static func calculator() -> SeqCounter { SeqCounter(range: 0x8000...0xFFFE) }

    public init(range: ClosedRange<UInt16>) {
        self.range = range
        self.next = range.lowerBound
    }

    public mutating func take() -> UInt16 {
        let v = next
        next = v == range.upperBound ? range.lowerBound : v + 1
        return v
    }
}
