import Foundation
import KMProto
import Network

/// Dostępność internetu w telefonie → `evt net {online, kind}` (7.1 p. 8).
@MainActor
final class NetworkMonitor {
    private let monitor = NWPathMonitor()
    private(set) var state = NetState(online: false, kind: "none")
    var onChange: ((NetState) -> Void)?

    func start() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            let kind: String
            if !online { kind = "none" }
            else if path.usesInterfaceType(.wifi) { kind = "wifi" }
            else if path.usesInterfaceType(.cellular) { kind = "cell" }
            else { kind = "other" }
            Task { @MainActor in
                guard let self else { return }
                let s = NetState(online: online, kind: kind)
                guard s != self.state else { return }
                self.state = s
                self.onChange?(s)
            }
        }
        monitor.start(queue: DispatchQueue(label: "pl.kalkmate.app.net"))
    }

    /// Stan stały (tryb demo / zrzuty ekranu).
    func setFixed(_ s: NetState) { state = s }
}
