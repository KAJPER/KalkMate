import Foundation

// idzie do UserDefaults, więc nic wrażliwego; kod AI tylko w AICodeVault
struct KnownDevice: Codable, Identifiable, Equatable, Hashable {
    // CBPeripheral.identifier, stały dopóki jest bond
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
