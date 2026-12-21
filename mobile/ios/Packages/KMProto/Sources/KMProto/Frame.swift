import Foundation

/// Charakterystyki serwisu KalkMate (rozdz. 5). Tablica GATT v1 jest zamrożona.
public enum KMCharacteristic: String, CaseIterable, Sendable {
    case ctrlRx, ctrlTx, dataRx, dataTx, info

    public static let serviceUUID = "306E0100-9A17-448E-9484-63CF92CC0B29"

    public var uuid: String {
        switch self {
        case .ctrlRx: return "306E0101-9A17-448E-9484-63CF92CC0B29"
        case .ctrlTx: return "306E0102-9A17-448E-9484-63CF92CC0B29"
        case .dataRx: return "306E0103-9A17-448E-9484-63CF92CC0B29"
        case .dataTx: return "306E0104-9A17-448E-9484-63CF92CC0B29"
        case .info: return "306E0105-9A17-448E-9484-63CF92CC0B29"
        }
    }
}

/// Typ ramki (rozdz. 6.2).
public enum FrameType: UInt8, Sendable {
    case req = 0x01
    case resp = 0x02
    case evt = 0x03
    case err = 0x04
    case data = 0x10
    case ack = 0x11
    case nak = 0x12
    case rst = 0x13

    /// Ramki CTRL (REQ/RESP/EVT/ERR) płyną po `CTRL_*`, strumieniowe po `DATA_*`.
    public var isCtrl: Bool { rawValue < 0x10 }
}

/// Flagi ramki (rozdz. 6.3).
public struct FrameFlags: OptionSet, Sendable, Hashable {
    public let rawValue: UInt8
    public init(rawValue: UInt8) { self.rawValue = rawValue }

    public static let first = FrameFlags(rawValue: 0x01)
    public static let last = FrameFlags(rawValue: 0x02)
    public static let crc = FrameFlags(rawValue: 0x04)
    public static let blockEnd = FrameFlags(rawValue: 0x08)
}

public enum FrameError: Error, Equatable, Sendable {
    case tooShort
    case lengthMismatch
    case unknownType(UInt8)
}

/// Ramka protokołu: nagłówek 12 B (LE) + payload + opcjonalny CRC32 (rozdz. 6.1).
public struct Frame: Equatable, Sendable {
    public static let headerSize = 12
    public static let crcSize = 4
    /// Minimalne ATT MTU protokołu (rozdz. 4.4).
    public static let minimumMTU = 104

    public var type: FrameType
    public var flags: FrameFlags
    public var chan: UInt16
    /// CTRL: id wiadomości; strumień: generacja (`gen` ≥ 1).
    public var seq: UInt16
    public var off: UInt32
    public var payload: Data
    /// Obecny, gdy `flags` zawiera `.crc`.
    public var crc: UInt32?

    public init(type: FrameType, flags: FrameFlags = [], chan: UInt16 = 0, seq: UInt16, off: UInt32 = 0,
                payload: Data = Data(), crc: UInt32? = nil) {
        self.type = type
        self.flags = flags
        self.chan = chan
        self.seq = seq
        self.off = off
        self.payload = payload
        self.crc = crc
    }

    /// Maksymalny payload ramki dla danej długości zapisu (ATT_MTU − 3): `max − 12 − 4`.
    public static func maxPayload(forWriteLength writeLen: Int) -> Int {
        max(0, writeLen - headerSize - crcSize)
    }

    public func encoded() -> Data {
        var d = Data(capacity: Frame.headerSize + payload.count + Frame.crcSize)
        d.append(type.rawValue)
        d.append(flags.rawValue)
        d.appendLE(chan)
        d.appendLE(seq)
        d.appendLE(off)
        d.appendLE(UInt16(payload.count))
        d.append(payload)
        if flags.contains(.crc) { d.appendLE(crc ?? 0) }
        return d
    }

    public static func decode(_ data: Data) throws -> Frame {
        let b = [UInt8](data)
        guard b.count >= headerSize else { throw FrameError.tooShort }
        guard let type = FrameType(rawValue: b[0]) else { throw FrameError.unknownType(b[0]) }
        // Bity zarezerwowane (4–7) ignorujemy.
        let flags = FrameFlags(rawValue: b[1] & 0x0F)
        let chan = UInt16(b[2]) | UInt16(b[3]) << 8
        let seq = UInt16(b[4]) | UInt16(b[5]) << 8
        let off = UInt32(b[6]) | UInt32(b[7]) << 8 | UInt32(b[8]) << 16 | UInt32(b[9]) << 24
        let len = Int(UInt16(b[10]) | UInt16(b[11]) << 8)
        let expected = headerSize + len + (flags.contains(.crc) ? crcSize : 0)
        guard b.count == expected else { throw FrameError.lengthMismatch }
        let payload = Data(b[headerSize..<(headerSize + len)])
        var crc: UInt32?
        if flags.contains(.crc) {
            let p = headerSize + len
            crc = UInt32(b[p]) | UInt32(b[p + 1]) << 8 | UInt32(b[p + 2]) << 16 | UInt32(b[p + 3]) << 24
        }
        return Frame(type: type, flags: flags, chan: chan, seq: seq, off: off, payload: payload, crc: crc)
    }

    // MARK: Ramki strumieni

    public static func ack(chan: UInt16, gen: UInt16, off: UInt32, window: UInt32) -> Frame {
        var p = Data()
        p.appendLE(window)
        return Frame(type: .ack, chan: chan, seq: gen, off: off, payload: p)
    }

    public static func nak(chan: UInt16, gen: UInt16, off: UInt32) -> Frame {
        Frame(type: .nak, chan: chan, seq: gen, off: off)
    }

    public static func rst(chan: UInt16, gen: UInt16, err: String, msg: String? = nil, detail: String? = nil) -> Frame {
        var o: [String: JSONValue] = ["err": .string(err)]
        if let msg { o["msg"] = .string(msg) }
        if let detail { o["detail"] = .string(detail) }
        return Frame(type: .rst, chan: chan, seq: gen, payload: JSONValue.object(o).encoded())
    }

    /// Okno z payloadu ACK (u32 LE).
    public var ackWindow: UInt32? {
        guard type == .ack, payload.count >= 4 else { return nil }
        let b = [UInt8](payload)
        return UInt32(b[0]) | UInt32(b[1]) << 8 | UInt32(b[2]) << 16 | UInt32(b[3]) << 24
    }
}

extension Data {
    mutating func appendLE(_ v: UInt16) {
        append(UInt8(v & 0xFF)); append(UInt8(v >> 8))
    }

    mutating func appendLE(_ v: UInt32) {
        append(UInt8(v & 0xFF)); append(UInt8((v >> 8) & 0xFF))
        append(UInt8((v >> 16) & 0xFF)); append(UInt8(v >> 24))
    }

    /// Zapis szesnastkowy (do logów i testów).
    public var hexString: String { map { String(format: "%02x", $0) }.joined(separator: " ") }

    public init?(hex: String) {
        let clean = hex.filter { !$0.isWhitespace }
        guard clean.count % 2 == 0 else { return nil }
        var out = Data(capacity: clean.count / 2)
        var idx = clean.startIndex
        while idx < clean.endIndex {
            let next = clean.index(idx, offsetBy: 2)
            guard let b = UInt8(clean[idx..<next], radix: 16) else { return nil }
            out.append(b)
            idx = next
        }
        self = out
    }
}
