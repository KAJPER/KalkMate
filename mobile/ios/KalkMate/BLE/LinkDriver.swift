import Foundation
import KMProto

struct DiscoveredCalculator: Identifiable, Equatable {
    let id: UUID
    var name: String
    var rssi: Int
}

enum RadioState: Equatable {
    case unknown, poweredOn, poweredOff, unauthorized, unsupported
}

enum LinkPhase: Equatable {
    case connecting
    // bez bondu iOS pokazuje tu okienko na kod z OLED
    case securing
    case subscribing
}

enum LinkError: Error, Equatable {
    // reset fabryczny albo telefon usunięty na kalkulatorze
    case peerRemovedPairing
    // zły kod, anulowane albo minęło 30 s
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

@MainActor
protocol LinkDriver: AnyObject {
    var delegate: LinkDriverDelegate? { get set }
    var radio: RadioState { get }
    func startScan()
    func stopScan()
    func connect(_ id: UUID)
    func disconnect(_ id: UUID)
}
