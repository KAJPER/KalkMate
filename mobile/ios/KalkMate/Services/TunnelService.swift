import Foundation
import KMDemo
import KMProto
import Network
import UIKit

/// „Internet przez telefon” (rozdz. 3, 10, 15.1): surowy TCP przez `NWConnection` do hostów z
/// listy (`TunnelPolicy`, sprawdzana w `KMSession`). TLS jest końcówka-końcówka kalkulator ↔ serwer —
/// telefon widzi tylko zaszyfrowane bajty. Treści NIE logujemy ani nie zapisujemy (3.2 p. 3).
///
/// Tło: każdy otwarty tunel trzyma `beginBackgroundTask`; aplikację zawieszoną budzą notyfikacje
/// BLE (`bluetooth-central`), a kalkulator wysyła `evt keepalive` co 5 s, gdy tunel jest otwarty.
@MainActor
final class TunnelService: KMTunnelProvider {
    struct Activity: Equatable {
        var open = 0
        var totalUp = 0
        var totalDown = 0
        var lastError: String?
        var lastClosedAt: Date?
    }

    private(set) var activity = Activity()
    var onActivity: ((Activity) -> Void)?
    /// Tryb demo: zamiast sieci — imitacja serwera.
    var demo = false
    private var backgroundTasks: [UInt16: UIBackgroundTaskIdentifier] = [:]

    func openSocket(host: String, port: Int, timeout: TimeInterval) async throws -> KMTunnelSocket {
        if demo { return DemoTunnelSocket(delay: 0.6) }
        guard let nwPort = NWEndpoint.Port(rawValue: UInt16(port)) else { throw KMTunnelOpenError.net("refused") }
        var host = host
        #if DEBUG
        // Errata 9 — tylko build debug: `api.kalkmate.pl` → IP komputera z `kmmock` (testy z symulatorem).
        // Ustaw: argument uruchomienia `-kmTunnelHostOverride 192.168.1.10` (Xcode → Scheme → Arguments).
        if host == "api.kalkmate.pl", let ip = UserDefaults.standard.string(forKey: "kmTunnelHostOverride"), !ip.isEmpty {
            host = ip
        }
        #endif
        let tcp = NWProtocolTCP.Options()
        tcp.noDelay = true
        tcp.connectionTimeout = Int(max(1, timeout.rounded()))
        let params = NWParameters(tls: nil, tcp: tcp)
        let conn = NWConnection(host: NWEndpoint.Host(host), port: nwPort, using: params)
        let once = OpenOnce(conn)
        return try await withCheckedThrowingContinuation { (cont: CheckedContinuation<KMTunnelSocket, Error>) in
            once.cont = cont
            conn.stateUpdateHandler = { state in
                MainActor.assumeIsolated {
                    switch state {
                    case .ready: once.finish(.success(NWTunnelSocket(conn)))
                    case .failed(let e):
                        conn.cancel()
                        once.finish(.failure(KMTunnelOpenError.net(NWTunnelSocket.detail(e))))
                    case .waiting(let e):
                        // Brak sieci / DNS — nie czekamy na zmianę ścieżki dłużej niż connectMs.
                        if case .dns = e { conn.cancel(); once.finish(.failure(KMTunnelOpenError.net("dns"))) }
                    default: break
                    }
                }
            }
            conn.start(queue: .main)
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: UInt64(timeout * 1_000_000_000))
                if !once.done {
                    conn.cancel()
                    once.finish(.failure(KMTunnelOpenError.net("timeout")))
                }
            }
        }
    }

    func tunnelDidOpen(chan: UInt16, host: String) {
        activity.open += 1
        backgroundTasks[chan] = UIApplication.shared.beginBackgroundTask(withName: "km.tunnel.\(chan)") { [weak self] in
            MainActor.assumeIsolated { self?.endBackground(chan) }
        }
        onActivity?(activity)
    }

    func tunnelDidClose(chan: UInt16, host: String, bytesUp: Int, bytesDown: Int, error: String?) {
        activity.open = max(0, activity.open - 1)
        activity.totalUp += bytesUp
        activity.totalDown += bytesDown
        activity.lastError = error
        activity.lastClosedAt = Date()
        endBackground(chan)
        onActivity?(activity)
    }

    private func endBackground(_ chan: UInt16) {
        if let t = backgroundTasks.removeValue(forKey: chan), t != .invalid {
            UIApplication.shared.endBackgroundTask(t)
        }
    }
}

/// Jednokrotne zakończenie otwierania gniazda (stan, timeout — co pierwsze).
@MainActor
private final class OpenOnce {
    let conn: NWConnection
    var cont: CheckedContinuation<KMTunnelSocket, Error>?
    var done = false
    init(_ conn: NWConnection) { self.conn = conn }
    func finish(_ r: Result<KMTunnelSocket, Error>) {
        guard !done else { return }
        done = true
        conn.stateUpdateHandler = nil
        cont?.resume(with: r)
        cont = nil
    }
}

/// Gniazdo TCP tunelu na `NWConnection` (kolejka główna).
@MainActor
final class NWTunnelSocket: KMTunnelSocket {
    private let conn: NWConnection

    init(_ conn: NWConnection) {
        self.conn = conn
        conn.stateUpdateHandler = nil
    }

    nonisolated static func detail(_ e: NWError) -> String {
        switch e {
        case .dns: return "dns"
        case .posix(let code):
            switch code {
            case .ECONNREFUSED: return "refused"
            case .ETIMEDOUT: return "timeout"
            case .ENETDOWN, .ENETUNREACH, .EHOSTUNREACH, .ENOTCONN: return "offline"
            default: return "reset"
            }
        default: return "reset"
        }
    }

    func send(_ data: Data, completion: @escaping @MainActor (String?) -> Void) {
        conn.send(content: data, completion: .contentProcessed { err in
            MainActor.assumeIsolated { completion(err.map(NWTunnelSocket.detail)) }
        })
    }

    func receive(maxLength: Int, completion: @escaping @MainActor (Data?, Bool, String?) -> Void) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: maxLength) { data, _, isComplete, err in
            MainActor.assumeIsolated { completion(data, isComplete, err.map(NWTunnelSocket.detail)) }
        }
    }

    func shutdownWrite() {
        // TCP FIN w stronę serwera (półzamknięcie).
        conn.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .idempotent)
    }

    func close() { conn.cancel() }
}
