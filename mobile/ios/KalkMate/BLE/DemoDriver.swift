import Foundation
import KMDemo
import KMProto

// bez Bluetooth, ale przez ten sam stos protokołu co prawdziwy kalkulator
@MainActor
final class DemoDriver: LinkDriver {
    static let deviceID = UUID(uuidString: "6D3A0C1E-3B94-4C1A-9E2B-68FE71E43B94")!

    weak var delegate: LinkDriverDelegate?
    let radio: RadioState = .poweredOn
    let calculator = DemoCalculator()
    private(set) lazy var link = DemoLink(calculator: calculator)
    private var wanted = false
    var fast = false

    init() {
        link.onNotify = { [weak self] data, ch in
            self?.delegate?.driverReceived(data, from: ch, id: DemoDriver.deviceID)
        }
        calculator.onDisconnect = { [weak self] reason in
            guard let self else { return }
            self.link.down()
            self.delegate?.driverDisconnected(id: DemoDriver.deviceID, error: nil)
            // po restarcie (OTA) albo zerwaniu kalkulator znowu się ogłasza
            if self.wanted && reason != "user" && reason != "bond_removed" {
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: reason == "reboot" ? 3_000_000_000 : 1_000_000_000)
                    if self.wanted { self.connect(DemoDriver.deviceID) }
                }
            }
        }
    }

    func startScan() {
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: fast ? 50_000_000 : 900_000_000)
            delegate?.driverDiscovered(DiscoveredCalculator(id: DemoDriver.deviceID, name: calculator.name, rssi: -54))
        }
    }

    func stopScan() {}

    func connect(_ id: UUID) {
        wanted = true
        Task { @MainActor in
            delegate?.driverPhase(.connecting, id: id)
            try? await Task.sleep(nanoseconds: fast ? 20_000_000 : 400_000_000)
            delegate?.driverPhase(.securing, id: id)
            try? await Task.sleep(nanoseconds: fast ? 20_000_000 : 500_000_000)
            delegate?.driverPhase(.subscribing, id: id)
            link.up()
            delegate?.driverReady(link, info: InfoValue(p: 1, pm: 1, fw: calculator.fw), id: id)
        }
    }

    func disconnect(_ id: UUID) {
        wanted = false
        link.down()
        delegate?.driverDisconnected(id: id, error: nil)
    }
}
