import Foundation
import KMProto

/// Kalkulator znaleziony podczas skanu w trybie PAIRING (nazwa `KalkMate-XXXX`, 4.2).
struct DiscoveredCalculator: Identifiable, Equatable {
    let id: UUID
    var name: String
    var rssi: Int
}

enum RadioState: Equatable {
    case unknown, poweredOn, poweredOff, unauthorized, unsupported
}

/// Etap łączenia (7.1) — do UI.
enum LinkPhase: Equatable {
    case connecting
    /// Odczyt `INFO`: przy braku bondu iOS pokazuje dialog wpisania kodu z OLED.
    case securing
    case subscribing
}

enum LinkError: Error, Equatable {
    /// `CBError.peerRemovedPairingInformation` — kalkulator usunął bond (reset fabryczny / usunięcie telefonu).
    case peerRemovedPairing
    /// Parowanie nieudane / anulowane (zły kod, upłynęło 30 s).
    case pairingFailed
    case incompatible(ProtocolVersion.Outcome)
    case other(String)
}

@MainActor
protocol LinkDriverDelegate: AnyObject {
    func driverRadioChanged(_ state: RadioState)
    func driverDiscovered(_ calc: DiscoveredCalculator)
    func driverPhase(_ phase: LinkPhase, id: UUID)
    func driverReady(_ transport: KMTransport, info: InfoValue?, id: UUID)
    func driverReceived(_ data: Data, from ch: KMCharacteristic, id: UUID)
    func driverDisconnected(id: UUID, error: LinkError?)
}

/// Warstwa radiowa: CoreBluetooth (`BLECentral`) albo emulowany kalkulator (`DemoDriver`).
@MainActor
protocol LinkDriver: AnyObject {
    var delegate: LinkDriverDelegate? { get set }
    var radio: RadioState { get }
    func startScan()
    func stopScan()
    func connect(_ id: UUID)
    func disconnect(_ id: UUID)
}
