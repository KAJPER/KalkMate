import Foundation
import Observation
import UIKit
import UserNotifications

/// Typ powiadomienia push z serwera (`events` przy rejestracji urządzenia).
struct PushEventType: Identifiable, Hashable, Sendable {
    let key: String
    let title: String
    let detail: String
    let symbol: String

    var id: String { key }

    static let all: [PushEventType] = [
        PushEventType(key: "order_paid", title: "Nowe opłacone zamówienie",
                      detail: "Gdy klient opłaci zamówienie", symbol: "cart.badge.plus"),
        PushEventType(key: "payment_recovered", title: "Odzyskana płatność",
                      detail: "Płatność odzyskana po przypomnieniu", symbol: "arrow.uturn.backward.circle"),
        PushEventType(key: "order_stuck", title: "Zamówienie czeka za długo",
                      detail: "Zamówienia czekające > 3 dni (raz dziennie)", symbol: "clock.badge.exclamationmark"),
        PushEventType(key: "shipment_problem", title: "Problem z przesyłką",
                      detail: "Problem z przesyłką / zwrot", symbol: "exclamationmark.triangle"),
        PushEventType(key: "support_message", title: "Wiadomość od klienta",
                      detail: "Nowa wiadomość w czacie klientów", symbol: "bubble.left.and.bubble.right"),
    ]
}

/// Powiadomienia push (APNs): zgoda, token urządzenia, rejestracja na serwerze
/// (`/api/admin/push/register`), wybór typów, test, otwieranie zamówienia z powiadomienia.
@MainActor
@Observable
final class PushManager {
    static let shared = PushManager()

    static let registerPath = "/api/admin/push/register"
    static let testPath = "/api/admin/push/test"
    private static let eventsKey = "pushEvents"

    /// Środowisko APNs, którym podpisany jest build (serwer musi wysyłać na ten sam).
    static var apnsEnvironment: String {
        #if DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    /// Token APNs (hex), gdy system już go wydał.
    private(set) var deviceToken: String?
    private(set) var authorization: UNAuthorizationStatus = .notDetermined
    /// Urządzenie zapisane na serwerze w tej sesji.
    private(set) var registeredOnServer = false
    private(set) var lastError: String?
    /// Włączone typy powiadomień.
    private(set) var enabledEvents: Set<String>
    /// Zamówienie do otwarcia po kliknięciu w powiadomienie.
    var pendingOrderId: String?
    /// Widok do otwarcia z powiadomienia (`view: "to_ship"` → zakładka Realizacja).
    var pendingView: String?
    /// APNs skonfigurowane na serwerze (`nil` = jeszcze nie wiadomo).
    private(set) var serverConfigured: Bool?

    @ObservationIgnored private weak var api: APIClient?

    init() {
        if let saved = UserDefaults.standard.array(forKey: Self.eventsKey) as? [String] {
            enabledEvents = Set(saved)
        } else {
            enabledEvents = Set(PushEventType.all.map(\.key))
        }
    }

    @ObservationIgnored private var isDemo = false

    /// Tryb demo: udawany token i zgoda (bez pytania systemu o uprawnienia).
    func enableDemo() {
        isDemo = true
        deviceToken = "demo"
        authorization = .authorized
        registeredOnServer = true
        serverConfigured = true
    }

    func attach(_ api: APIClient) {
        self.api = api
    }

    // MARK: - Zgoda i token

    func refreshAuthorization() async {
        if isDemo { return }
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorization = settings.authorizationStatus
        if authorization == .authorized || authorization == .provisional || authorization == .ephemeral {
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    /// Prośba o zgodę (pierwszy raz) i rejestracja w APNs.
    func requestAuthorization() async {
        if isDemo { return }
        do {
            let granted = try await UNUserNotificationCenter.current()
                .requestAuthorization(options: [.alert, .badge, .sound])
            if granted { UIApplication.shared.registerForRemoteNotifications() }
        } catch {
            lastError = "Nie udało się włączyć powiadomień: \(error.localizedDescription)"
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

    func didFailToRegister(_ error: Error) {
        lastError = "APNs: \(error.localizedDescription)"
    }

    // MARK: - Serwer

    private var deviceLabel: String {
        let name = UIDevice.current.name
        return name.isEmpty ? "iPhone" : name
    }

    /// Zapis urządzenia na serwerze (po zalogowaniu i przy każdym starcie z tokenem).
    /// Bez `events` serwer zachowuje dotychczasowe ustawienia typów — przejmujemy je z odpowiedzi.
    func syncWithServer() async {
        guard let api, !api.needsLogin, let token = deviceToken else { return }
        do {
            let r = try await api.post(Self.registerPath, [
                "token": .string(token),
                "label": .string(deviceLabel),
                "env": .string(Self.apnsEnvironment),
                "platform": "ios",
            ])
            registeredOnServer = true
            serverConfigured = r["configured"].bool
            let events = r["device"]["events"]
            if case .array(let list) = events {
                enabledEvents = Set(list.compactMap(\.string))
                UserDefaults.standard.set(enabledEvents.sorted(), forKey: Self.eventsKey)
            }
            lastError = nil
        } catch {
            registeredOnServer = false
            lastError = APIError.describe(error)
        }
    }

    func isEnabled(_ key: String) -> Bool {
        enabledEvents.contains(key)
    }

    /// Włącza/wyłącza typ i zapisuje na serwerze (`PATCH`).
    func setEnabled(_ key: String, _ on: Bool) async {
        if on { enabledEvents.insert(key) } else { enabledEvents.remove(key) }
        UserDefaults.standard.set(enabledEvents.sorted(), forKey: Self.eventsKey)
        guard let api, !api.needsLogin, let token = deviceToken else { return }
        do {
            _ = try await api.patch(Self.registerPath, [
                "token": .string(token),
                "events": .array(enabledEvents.sorted().map { .string($0) }),
            ])
            lastError = nil
        } catch {
            lastError = APIError.describe(error)
        }
    }

    /// Testowe powiadomienie na to urządzenie. Zwraca komunikat dla użytkownika.
    func sendTest() async throws -> String {
        guard let api else { throw APIError.message("Brak połączenia z serwerem") }
        guard let token = deviceToken else {
            throw APIError.message("Telefon nie ma jeszcze tokenu powiadomień — włącz powiadomienia i spróbuj ponownie")
        }
        if !registeredOnServer { await syncWithServer() }
        let r = try await api.post(Self.testPath, ["token": .string(token)])
        if let e = r["error"].string, r["ok"].bool == false { throw APIError.message(e) }
        let sent = r.any("sent", "delivered").int
        if let sent { return sent > 0 ? "Wysłano testowe powiadomienie (\(sent))" : "Serwer nie wysłał powiadomienia — sprawdź konfigurację APNs" }
        return "Wysłano testowe powiadomienie"
    }

    /// Wyrejestrowanie przed wylogowaniem (bez sesji serwer i tak by go nie przyjął).
    func unregister() async {
        guard let api, !api.needsLogin, let token = deviceToken else { return }
        _ = try? await api.delete(Self.registerPath, ["token": .string(token)])
        registeredOnServer = false
    }

    // MARK: - Payload

    /// `orderId` z payloadu (`orderId`, `order_id` albo zagnieżdżone `data.orderId`).
    nonisolated static func orderId(from userInfo: [AnyHashable: Any]) -> String? {
        for key in ["orderId", "order_id", "orderID"] {
            if let v = userInfo[key] as? String, !v.isEmpty { return v }
        }
        if let data = userInfo["data"] as? [String: Any] {
            for key in ["orderId", "order_id"] {
                if let v = data[key] as? String, !v.isEmpty { return v }
            }
        }
        return nil
    }

    /// Widok z payloadu (`view`, np. "to_ship").
    nonisolated static func view(from userInfo: [AnyHashable: Any]) -> String? {
        if let v = userInfo["view"] as? String, !v.isEmpty { return v }
        return nil
    }

    /// Licznik na ikonie z payloadu (`aps.badge` albo własne `badge`).
    nonisolated static func badge(from userInfo: [AnyHashable: Any]) -> Int? {
        if let aps = userInfo["aps"] as? [String: Any], let b = aps["badge"] as? Int { return b }
        if let b = userInfo["badge"] as? Int { return b }
        if let s = userInfo["badge"] as? String { return Int(s) }
        return nil
    }

    static func setBadge(_ n: Int) {
        if DemoMode.isOn { return }
        UNUserNotificationCenter.current().setBadgeCount(max(0, n)) { _ in }
    }
}
