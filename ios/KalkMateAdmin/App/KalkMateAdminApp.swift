import LocalAuthentication
import Observation
import SwiftUI

@main
struct KalkMateAdminApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var api = APIClient(demo: DemoMode.isOn)
    @State private var push = PushManager.shared
    @State private var router = AppRouter(demoScreen: DemoMode.isOn ? DemoMode.screen : nil)
    @State private var lock = AppLock(demo: DemoMode.isOn)

    init() {
        if DemoMode.isOn { PushManager.shared.enableDemo() }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(api)
                .environment(push)
                .environment(router)
                .environment(lock)
        }
    }
}

/// Zakładki aplikacji.
enum AppTab: Hashable {
    case dashboard, fulfillment, orders, more, settings
}

/// Nawigacja globalna: wybrana zakładka i zamówienie otwarte z powiadomienia.
@MainActor
@Observable
final class AppRouter {
    var tab: AppTab = .dashboard
    var presentedOrder: OrderRef?
    /// Tryb demo: przewinąć szczegóły do sekcji „Realizacja”.
    var demoScrollToFulfilment = false

    init(demoScreen: String? = nil) {
        switch demoScreen {
        case "realizacja": tab = .fulfillment
        case "zamowienia": tab = .orders
        case "ustawienia": tab = .settings
        case "szczegoly", "szczegoly-realizacja":
            tab = .fulfillment
            presentedOrder = OrderRef(id: DemoMode.detailOrderId)
            demoScrollToFulfilment = demoScreen == "szczegoly-realizacja"
        case "wiecej": tab = .more
        default:
            // `-demoScreen <rawValue sekcji>[-<podekran>]` — zakładka „Więcej” + sekcja (MoreView).
            tab = AdminSection.demoSection != nil ? .more : .dashboard
        }
    }
}

struct OrderRef: Identifiable, Hashable {
    let id: String
}

// MARK: - Blokada Face ID / Touch ID

@MainActor
@Observable
final class AppLock {
    private static let key = "biometricLock"

    /// Blokada włączona w Ustawieniach (domyślnie tak).
    var enabled: Bool {
        didSet { if !isDemo { UserDefaults.standard.set(enabled, forKey: Self.key) } }
    }
    private(set) var locked: Bool
    private(set) var authenticating = false
    private(set) var error: String?
    @ObservationIgnored private let isDemo: Bool

    init(demo: Bool = false) {
        isDemo = demo
        // Demo: bez blokady (i bez zapisu ustawienia).
        let on = demo ? false : (UserDefaults.standard.object(forKey: Self.key) as? Bool ?? true)
        enabled = on
        locked = on
    }

    /// Nazwa zabezpieczenia na tym urządzeniu.
    var biometryName: String {
        let ctx = LAContext()
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        switch ctx.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "kod urządzenia"
        }
    }

    var biometrySymbol: String {
        switch biometryName {
        case "Face ID": return "faceid"
        case "Touch ID": return "touchid"
        case "Optic ID": return "opticid"
        default: return "lock"
        }
    }

    /// Aplikacja przeszła w tło — przy powrocie zapytaj znowu.
    func lockIfNeeded() {
        if enabled { locked = true }
    }

    func unlock() async {
        guard locked, !authenticating else { return }
        guard enabled else {
            locked = false
            return
        }
        let ctx = LAContext()
        ctx.localizedCancelTitle = "Anuluj"
        var policyError: NSError?
        // Face ID / Touch ID z kodem urządzenia jako zapasem.
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &policyError) else {
            // Brak jakiegokolwiek zabezpieczenia (np. symulator) — nie blokuj na zawsze.
            locked = false
            return
        }
        authenticating = true
        defer { authenticating = false }
        do {
            let ok = try await ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Odblokuj panel KalkMate Admin")
            if ok {
                locked = false
                error = nil
            }
        } catch {
            self.error = "Nie udało się odblokować — spróbuj ponownie."
        }
    }
}
