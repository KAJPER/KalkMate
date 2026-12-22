import Foundation
import Observation
#if canImport(UIKit)
import UIKit
#endif
import UserNotifications

/// Kategoria powiadomień push z serwera (`/api/mobile/push/*`, website/src/lib/customerPush.ts).
struct PushCategory: Identifiable, Hashable, Sendable {
    let key: String
    let title: String
    /// Opis pod przełącznikiem (klucz tłumaczenia — `text:` widzi tools/check_strings.py).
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

/// Cel po kliknięciu w powiadomienie.
enum PushLink: Equatable, Sendable {
    case order(String)
    case tokens
    case firmware
    /// Lista zamówień (powiadomienie o zamówieniu bez identyfikatora).
    case orders

    /// Payload z serwera: `screen` ("order" | "tokens" | "firmware"), `orderId`, `type`, `category`.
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

/// Odpowiedź `/api/mobile/push/prefs` i `/api/mobile/push/device`.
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

/// Powiadomienia push (APNs) aplikacji klienta: zgoda, token urządzenia, rejestracja na serwerze
/// po zalogowaniu, ustawienia kategorii, wyrejestrowanie przy wylogowaniu, otwieranie ekranu z powiadomienia.
///
/// O zgodę pytamy dopiero po zalogowaniu (albo przełącznikiem w „Powiadomienia push”) — nie przy pierwszym
/// uruchomieniu. Singleton, bo token przychodzi do `AppDelegate`, a `AccountStore` jest tworzony od nowa
/// przy przełączaniu trybu demo.
@MainActor
@Observable
final class PushCenter {
    static let shared = PushCenter()

    /// Środowisko APNs builda (serwer wysyła na ten sam host).
    static var apnsEnvironment: String {
        #if DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    private(set) var deviceToken: String?
    private(set) var authorization: UNAuthorizationStatus = .notDetermined
    /// Ustawienia kategorii (lokalna kopia; źródłem prawdy jest serwer).
    private(set) var prefs: [String: Bool] = Dictionary(uniqueKeysWithValues: PushCategory.all.map { ($0.key, true) })
    private(set) var registeredOnServer = false
    /// APNs skonfigurowane na serwerze (`nil` = jeszcze nie wiadomo).
    private(set) var serverConfigured: Bool?
    private(set) var lastError: String?
    /// Ekran do otwarcia po kliknięciu w powiadomienie (konsumuje `MainTabs` / arkusz konta).
    var pendingLink: PushLink?

    @ObservationIgnored private weak var account: AccountStore?
    @ObservationIgnored private var demo = false
    /// Rośnie z końcem sesji: rejestracja zaczęta przed wylogowaniem nie liczy się w następnej.
    @ObservationIgnored private var generation = 0

    var isAuthorized: Bool {
        authorization == .authorized || authorization == .provisional || authorization == .ephemeral
    }

    func isEnabled(_ key: String) -> Bool { prefs[key] ?? true }

    // MARK: Konto

    /// Wiąże z kontem (start aplikacji / przełączenie trybu demo).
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

    /// Czy to konto aplikacji (a nie np. instancja z testów jednostkowych).
    func isAttached(_ store: AccountStore) -> Bool { account === store }

    /// Po przywróceniu sesji przy starcie: bez pytania o zgodę — tylko gdy już jest, pobierz token.
    func sessionRestored() async {
        await refreshAuthorization()
        if demo { await syncWithServer() }
    }

    /// Po zalogowaniu: tu (a nie przy pierwszym uruchomieniu) pytamy o zgodę.
    func signedIn() async {
        await refreshAuthorization()
        if authorization == .notDetermined {
            await requestAuthorization()
        } else if demo {
            await syncWithServer()
        }
    }

    /// Przed wylogowaniem — serwer i tak usuwa telefon razem z sesją, to jest szybsza ścieżka.
    func willSignOut() async {
        guard let account, account.isSignedIn, let token = deviceToken else { return }
        try? await account.unregisterPushDevice(token: token)
        registeredOnServer = false
    }

    /// Sesja skończona (wylogowanie, 401, usunięte konto) — serwer usunął telefon razem z nią.
    /// Token APNs zwykle się nie zmienia, więc bez tego `didRegister` po ponownym logowaniu pominąłby rejestrację.
    func sessionEnded() {
        generation += 1
        registeredOnServer = false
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

    /// Systemowe pytanie o zgodę (tylko raz — potem zmiana w Ustawieniach iOS).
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

    /// Zapis telefonu na serwerze (po zalogowaniu i przy każdym starcie z tokenem).
    /// Bez `prefs` serwer zachowuje dotychczasowe ustawienia — przejmujemy je z odpowiedzi.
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

    /// Ustawienia z serwera (ekran „Powiadomienia push”).
    func loadPrefs() async {
        guard let account, account.isSignedIn else { return }
        do {
            let r = try await account.pushPrefs(token: deviceToken)
            serverConfigured = r.configured
            prefs.merge(r.prefs) { _, new in new }
            lastError = nil
            if r.registered == false {
                // Serwer nie zna tego telefonu (np. skasowany razem ze starą sesją) — zarejestruj jeszcze raz.
                registeredOnServer = false
                if isAuthorized { await syncWithServer() }
            }
        } catch {
            lastError = AccountError.describe(error)
        }
    }

    /// Włącza/wyłącza kategorię i zapisuje na serwerze.
    func setEnabled(_ key: String, _ on: Bool) async {
        let before = prefs[key]
        prefs[key] = on
        guard let account, account.isSignedIn else { return }
        do {
            let r = try await account.setPushPrefs(token: registeredOnServer ? deviceToken : nil, prefs: [key: on])
            prefs.merge(r.prefs) { _, new in new }
            lastError = nil
        } catch {
            prefs[key] = before
            lastError = AccountError.describe(error)
        }
    }

    /// Testowe powiadomienie na ten telefon. Zwraca komunikat dla użytkownika.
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

    /// Tylko testy: stan początkowy.
    func resetForTests() {
        deviceToken = nil
        registeredOnServer = false
        serverConfigured = nil
        pendingLink = nil
        prefs = Dictionary(uniqueKeysWithValues: PushCategory.all.map { ($0.key, true) })
        authorization = .notDetermined
    }
}
