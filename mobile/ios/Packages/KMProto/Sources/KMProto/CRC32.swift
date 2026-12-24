import Foundation

/// CRC32 IEEE 802.3, to samo co `zlib.crc32`
public struct CRC32: Sendable {
    private static let table: [UInt32] = (0..<256).map { i -> UInt32 in
        var c = UInt32(i)
        for _ in 0..<8 { c = (c & 1) != 0 ? (0xEDB8_8320 ^ (c >> 1)) : (c >> 1) }
        return c
    }

    private var state: UInt32 = 0xFFFF_FFFF

    public init() {}

    public mutating func update<D: DataProtocol>(_ data: D) {
        var c = state
        for region in data.regions {
            for b in region { c = CRC32.table[Int((c ^ UInt32(b)) & 0xFF)] ^ (c >> 8) }
        }
        state = c
    }

    public var value: UInt32 { state ^ 0xFFFF_FFFF }

    public static func checksum<D: DataProtocol>(_ data: D) -> UInt32 {
        var c = CRC32()
        c.update(data)
        return c.value
    }
}
