import Foundation

/// Kalkulator zapamiętany w aplikacji. Tylko dane niewrażliwe (15.1: Device ID, nazwa,
/// `bondId` — `UserDefaults` OK). Kod AI — wyłącznie Keychain (`AICodeVault`).
struct KnownDevice: Codable, Identifiable, Equatable, Hashable {
    /// `CBPeripheral.identifier` (stały dla bondu na tym telefonie).
    var id: UUID
    var name: String
    var deviceId: String?
    var bondId: String?
    var fw: String?
    var addedAt: Date
}

@MainActor
final class DeviceStore {
    private let key = "km.devices.v1"
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    func load() -> [KnownDevice] {
        guard let d = defaults.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([KnownDevice].self, from: d)) ?? []
    }

    func save(_ list: [KnownDevice]) {
        defaults.set(try? JSONEncoder().encode(list), forKey: key)
    }
}
