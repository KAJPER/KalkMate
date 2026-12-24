import Foundation
import Observation
#if canImport(UIKit)
import UIKit
#endif
import UserNotifications

struct PushCategory: Identifiable, Hashable, Sendable {
    let key: String
    let title: String
    // nazwa text: jest potrzebna, tools/check_strings.py szuka po niej tłumaczeń
    let text: String
    let symbol: String

    var id: String { key }

    static let all: [PushCategory] = [
        PushCategory(key: "orders", title: "Zamówienia i przesyłki",
                     text: "Płatność przyjęta, paczka wysłana, czeka w Paczkomacie, dostarczona.",
                     symbol: "shippingbox"),
        PushCategory(key: "tokens", title: "Tokeny AI",
                     text: "Doładowanie konta i przypomnienie, gdy tokenów zostaje mało.",
                     symbol: "sparkles"),
        PushCategory(key: "firmware", title: "Aktualizacje kalkulatora",
                     text: "Nowa wersja oprogramowania do zainstalowania przez Bluetooth.",
                     symbol: "arrow.down.circle"),
    ]
}

enum PushLink: Equatable, Sendable {
    case order(String)
    case tokens
    case firmware
    case orders

    static func from(_ userInfo: [AnyHashable: Any]) -> PushLink? {
        let screen = userInfo["screen"] as? String
        let orderId = (userInfo["orderId"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let category = userInfo["category"] as? String
        switch screen {
        case "order": return orderId.map(PushLink.order) ?? .orders
        case "tokens": return .tokens
        case "firmware": return .firmware
        default: break
        }
        if let orderId { return .order(orderId) }
        switch category {
        case "tokens": return .tokens
        case "firmware": return .firmware
        case "orders": return .orders
        default: return nil
        }
    }
}

struct PushPrefsResponse: Codable, Equatable, Sendable {
    var configured: Bool?
    var registered: Bool?
    var prefs: [String: Bool]
}

struct PushDeviceResponse: Codable, Equatable, Sendable {
    struct Device: Codable, Equatable, Sendable {
        var token: String
        var prefs: [String: Bool]
    }
    var configured: Bool?
    var device: Device
}

// singleton, bo token przychodzi do AppDelegate, a AccountStore powstaje od nowa przy zmianie trybu demo
@MainActor
@Observable
final class PushCenter {
    static let shared = PushCenter()
    private static let defaultPrefs = Dictionary(uniqueKeysWithValues: PushCategory.all.map { ($0.key, true) })

    // po tym serwer wybiera host APNs, musi pasować do builda
    static var apnsEnvironment: String {
        #if DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    private(set) var deviceToken: String?
    private(set) var authorization: UNAuthorizationStatus = .notDetermined
    private(set) var prefs = PushCenter.defaultPrefs
    private(set) var registeredOnServer = false
    private(set) var serverConfigured: Bool?
    private(set) var lastError: String?
    var pendingLink: PushLink?

    @ObservationIgnored private weak var account: AccountStore?
    @ObservationIgnored private var demo = false
    // rejestracja zaczęta przed wylogowaniem nie liczy się w następnej sesji
    @ObservationIgnored private var generation = 0

    var isAuthorized: Bool {
        authorization == .authorized || authorization == .provisional || authorization == .ephemeral
    }

    func isEnabled(_ key: String) -> Bool { prefs[key] ?? true }

    // MARK: Konto

    func attach(_ account: AccountStore) {
        self.account = account
        demo = account.demo
        if demo {
            authorization = .authorized
            deviceToken = String(repeating: "d", count: 64)
            serverConfigured = true
        } else {
            registeredOnServer = false
        }
    }

    // false dla instancji z testów
    func isAttached(_ store: AccountStore) -> Bool { account === store }

    // przy starcie nie pytamy o zgodę
    func sessionRestored() async {
        await refreshAuthorization()
        if demo { await syncWithServer() }
    }

    // o zgodę pytamy dopiero tu, nie przy pierwszym uruchomieniu
    func signedIn() async {
        await refreshAuthorization()
        if authorization == .notDetermined {
            await requestAuthorization()
        } else if demo {
            await syncWithServer()
        }
    }

    func willSignOut() async {
        guard let account, account.isSignedIn, let token = deviceToken else { return }
        try? await account.unregisterPushDevice(token: token)
        registeredOnServer = false
    }

    // serwer usuwa telefon razem z sesją, a token APNs zostaje ten sam:
    // bez tego didRegister po ponownym logowaniu pominąłby rejestrację
    func sessionEnded() {
        generation += 1
        registeredOnServer = false
        prefs = Self.defaultPrefs
        lastError = nil
    }

    // MARK: Zgoda i token

    func refreshAuthorization() async {
        if demo { return }
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorization = settings.authorizationStatus
        #if canImport(UIKit)
        if isAuthorized, account?.isSignedIn == true {
            UIApplication.shared.registerForRemoteNotifications()
        }
        #endif
    }

    func requestAuthorization() async {
        if demo { return }
        do {
            _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        } catch {
            lastError = error.localizedDescription
        }
        await refreshAuthorization()
    }

    nonisolated static func hex(_ token: Data) -> String {
        token.map { String(format: "%02x", $0) }.joined()
    }

    func didRegister(token: Data) {
        let hex = Self.hex(token)
        let changed = hex != deviceToken
        deviceToken = hex
        lastError = nil
        if changed || !registeredOnServer {
            Task { await syncWithServer() }
        }
    }

    func didFailToRegister(_ message: String) {
        lastError = message
    }

    // MARK: Serwer

    private var appLanguage: String {
        Bundle.main.preferredLocalizations.first ?? "pl"
    }

    // bez prefs w żądaniu serwer zachowuje ustawienia i odsyła je w odpowiedzi
    func syncWithServer() async {
        guard let account, account.isSignedIn, let token = deviceToken else { return }
        let started = generation
        do {
            let r = try await account.registerPushDevice(token: token, env: Self.apnsEnvironment,
                                                         bundle: Bundle.main.bundleIdentifier ?? "pl.kalkmate.app",
                                                         lang: appLanguage)
            guard generation == started else { return }
            registeredOnServer = true
            serverConfigured = r.configured
            prefs.merge(r.device.prefs) { _, new in new }
            lastError = nil
        } catch {
            guard generation == started else { return }
            registeredOnServer = false
            lastError = AccountError.describe(error)
        }
    }

    func loadPrefs() async {
        guard let account, account.isSignedIn else { return }
        let started = generation
        do {
            let r = try await account.pushPrefs(token: deviceToken)
            guard generation == started else { return }
            serverConfigured = r.configured
            prefs.merge(r.prefs) { _, new in new }
            lastError = nil
            if r.registered == false {
                // np. skasowany razem ze starą sesją
                registeredOnServer = false
                if isAuthorized { await syncWithServer() }
            }
        } catch {
            guard generation == started else { return }
            lastError = AccountError.describe(error)
        }
    }

    func setEnabled(_ key: String, _ on: Bool) async {
        let before = prefs[key]
        prefs[key] = on
        guard let account, account.isSignedIn else { return }
        let started = generation
        do {
            let r = try await account.setPushPrefs(token: registeredOnServer ? deviceToken : nil, prefs: [key: on])
            guard generation == started else { return }
            prefs.merge(r.prefs) { _, new in new }
            lastError = nil
        } catch {
            guard generation == started else { return }
            prefs[key] = before
            lastError = AccountError.describe(error)
        }
    }

    func sendTest() async -> String {
        guard let account, let token = deviceToken else {
            return L("Telefon nie ma jeszcze tokenu powiadomień — włącz powiadomienia i spróbuj ponownie.")
        }
        if !registeredOnServer { await syncWithServer() }
        do {
            let sent = try await account.sendTestPush(token: token)
            return sent > 0 ? L("Wysłano powiadomienie testowe.") : L("Serwer nie wysłał powiadomienia — spróbuj później.")
        } catch {
            return AccountError.describe(error)
        }
    }

    // MARK: Kliknięcie w powiadomienie

    func open(_ userInfo: [AnyHashable: Any]) {
        if let link = PushLink.from(userInfo) { pendingLink = link }
    }

    func resetForTests() {
        deviceToken = nil
        registeredOnServer = false
        serverConfigured = nil
        pendingLink = nil
        prefs = Self.defaultPrefs
        authorization = .notDetermined
    }
}
