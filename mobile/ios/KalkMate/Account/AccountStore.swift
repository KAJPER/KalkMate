import Foundation
import Observation
import UIKit

/// Konto KalkMate w aplikacji: logowanie (e-mail + hasło, Sign in with Apple), sesja (tokeny w Keychain,
/// automatyczne odświeżanie), dane konta z `/api/mobile/**`. W trybie demo — dane przykładowe bez sieci.
@MainActor
@Observable
final class AccountStore {
    let demo: Bool
    private(set) var user: AccountUser?
    /// Kalkulatory przypisane do konta (do porównania z kalkulatorem połączonym przez Bluetooth).
    private(set) var devices: [AccountDevice] = []
    private(set) var devicesLoaded = false
    /// Arkusz logowania (np. z ekranu kalkulatora albo po sparowaniu).
    var showSignIn = false
    /// Arkusz z całym kontem (ekran powitalny — zanim jest kalkulator i zakładki).
    var showAccount = false

    private let api: AccountAPI
    private var tokens: AuthTokens?
    private var refreshing: Task<Bool, Never>?
    /// Numer sesji: rośnie przy każdym logowaniu i wylogowaniu. Odpowiedź na żądanie wysłane w poprzedniej
    /// sesji (np. spóźnione odświeżenie) nie może przywrócić jej tokenów ani wylogować następnej.
    @ObservationIgnored private var session = 0
    @ObservationIgnored private let photoCache: NSCache<NSString, UIImage> = {
        let c = NSCache<NSString, UIImage>()
        c.countLimit = 12
        return c
    }()

    var isSignedIn: Bool { user != nil }

    init(demo: Bool, demoScreen: String? = nil, transport: (any AccountTransport)? = nil) {
        self.demo = demo
        if let transport {
            api = AccountAPI(transport: transport)
        } else if demo {
            api = AccountAPI(transport: DemoAccountTransport())
        } else {
            api = AccountAPI(transport: LiveAccountTransport(base: Self.baseURL))
        }
        if demo {
            // Demo: zalogowane konto przykładowe (poza ekranami logowania / powitania).
            let screen = demoScreen ?? ""
            let signedOut = screen == "powitanie" || screen.hasPrefix("konto-logowanie") || screen == "konto-rejestracja"
                || screen.hasPrefix("parowanie")
            if !signedOut {
                tokens = AuthTokens(accessToken: "kma_demo", refreshToken: "kmr_demo", expiresIn: 3600,
                                    accessExpiry: Date().addingTimeInterval(3600))
                user = AccountUser(id: "demo-user", email: "kasia@example.com", name: "Kasia", emailVerified: true,
                                   createdAt: nil, hasPassword: true, providers: [], privateRelayEmail: false,
                                   tokenBalance: 1_684_200, isAffiliate: true, deviceCount: 1)
            }
        } else if transport == nil {
            tokens = SessionVault.load()
            user = tokens?.cachedUser
        }
    }

    /// Adres serwera; w Debug można podmienić argumentem `-kmApiBase http://192.168.1.10:3000`.
    static var baseURL: URL {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-kmApiBase"), args.indices.contains(i + 1), let u = URL(string: args[i + 1]) {
            return u
        }
        #endif
        return AccountAPI.defaultBase
    }

    // MARK: Start

    /// Przy starcie: jeśli w Keychain jest sesja, wczytaj profil (wygasły token odświeży się sam).
    func restore() async {
        guard tokens != nil else { return }
        do {
            try await reloadProfile()
            await loadDevices()
        } catch AccountError.unauthorized {
            // signOutLocally() już wywołane
        } catch {
            // Brak sieci — zostajemy „zalogowani” z tym, co mamy; ekrany pokażą błąd i „Ponów”.
        }
    }

    // MARK: Logowanie

    private var deviceName: String {
        #if canImport(UIKit)
        return UIDevice.current.name
        #else
        return "iPhone"
        #endif
    }

    func signIn(email: String, password: String) async throws {
        let r = try await api.call(AuthResponse.self, "POST", "/api/mobile/auth/login",
                                   body: ["email": .string(email.trimmingCharacters(in: .whitespacesAndNewlines)),
                                          "password": .string(password), "deviceName": .string(deviceName)])
        try await finishSignIn(r)
    }

    /// Sign in with Apple — `identityToken` z AuthenticationServices, `nonce` = surowa wartość (do Apple poszedł SHA-256).
    func signInWithApple(identityToken: String, nonce: String, authorizationCode: String?, fullName: String?) async throws {
        var body: RequestBody = ["identityToken": .string(identityToken), "nonce": .string(nonce),
                                 "deviceName": .string(deviceName)]
        if let authorizationCode { body["authorizationCode"] = .string(authorizationCode) }
        if let fullName, !fullName.isEmpty { body["fullName"] = .string(fullName) }
        let r = try await api.call(AuthResponse.self, "POST", "/api/mobile/auth/apple", body: body)
        try await finishSignIn(r)
    }

    /// Demo: przycisk „Zaloguj się przez Apple” bez systemowego arkusza.
    func demoAppleSignIn() async throws {
        try await signInWithApple(identityToken: "demo", nonce: "demo", authorizationCode: nil, fullName: nil)
    }

    /// „Zaloguj się przez Google” (GoogleSignIn.swift) — token ID od Google + surowy nonce (do Google poszedł SHA-256).
    func signInWithGoogle(idToken: String, nonce: String) async throws {
        let r = try await api.call(AuthResponse.self, "POST", "/api/mobile/auth/google",
                                   body: ["idToken": .string(idToken), "nonce": .string(nonce), "deviceName": .string(deviceName)])
        try await finishSignIn(r)
    }

    /// Demo: przycisk „Zaloguj się przez Google” bez okna Google.
    func demoGoogleSignIn() async throws {
        try await signInWithGoogle(idToken: "demo", nonce: "demo")
    }

    private func finishSignIn(_ r: AuthResponse) async throws {
        let t = AuthTokens(accessToken: r.accessToken, refreshToken: r.refreshToken, expiresIn: r.expiresIn,
                           accessExpiry: Date().addingTimeInterval(TimeInterval(max(60, r.expiresIn - 60))))
        session += 1
        refreshing = nil
        setTokens(t)
        if let u = r.user { setUser(u) } else { try await reloadProfile() }
        showSignIn = false
        await loadDevices()
        // Powiadomienia push: zgoda i rejestracja telefonu dopiero po zalogowaniu (w tle — systemowe
        // pytanie o zgodę nie blokuje zamknięcia arkusza logowania).
        if PushCenter.shared.isAttached(self) {
            Task { await PushCenter.shared.signedIn() }
        }
    }

    func register(email: String, password: String, name: String, marketing: Bool) async throws {
        var body: RequestBody = ["email": .string(email.trimmingCharacters(in: .whitespacesAndNewlines)),
                                 "password": .string(password), "marketingConsent": .bool(marketing)]
        if !name.trimmingCharacters(in: .whitespaces).isEmpty { body["name"] = .string(name) }
        try await api.callVoid("POST", "/api/mobile/auth/register", body: body)
    }

    func forgotPassword(email: String) async throws {
        try await api.callVoid("POST", "/api/mobile/auth/forgot-password",
                               body: ["email": .string(email.trimmingCharacters(in: .whitespacesAndNewlines))])
    }

    func resendVerification(email: String) async throws {
        try await api.callVoid("POST", "/api/mobile/auth/resend-verification",
                               body: ["email": .string(email.trimmingCharacters(in: .whitespacesAndNewlines))])
    }

    func signOut() async {
        if PushCenter.shared.isAttached(self) { await PushCenter.shared.willSignOut() }
        let t = tokens
        signOutLocally()
        if let t {
            try? await api.callVoid("POST", "/api/mobile/auth/logout", body: ["refreshToken": .string(t.refreshToken)],
                                    token: t.accessToken)
        }
    }

    /// Usunięcie konta (App Store 5.1.1(v)). Konto z hasłem — `password`; bez hasła — fraza potwierdzenia.
    func deleteAccount(password: String?) async throws {
        let body: RequestBody = password.map { ["password": .string($0)] } ?? ["confirm": .string("USUŃ KONTO")]
        try await authorizedVoid("DELETE", "/api/mobile/account", body: body)
        signOutLocally()
    }

    private func signOutLocally() {
        session += 1
        refreshing?.cancel()
        refreshing = nil
        tokens = nil
        user = nil
        devices = []
        devicesLoaded = false
        if !demo { SessionVault.delete() }
        // Serwer usuwa telefon razem z sesją — po następnym logowaniu trzeba go zarejestrować od nowa.
        if PushCenter.shared.isAttached(self) { PushCenter.shared.sessionEnded() }
    }

    private func setTokens(_ t: AuthTokens) {
        var t = t
        t.cachedUser = user ?? tokens?.cachedUser
        tokens = t
        if !demo { SessionVault.save(t) }
    }

    /// Zapisuje profil razem z tokenami (Keychain).
    private func setUser(_ u: AccountUser) {
        user = u
        guard var t = tokens else { return }
        t.cachedUser = u
        tokens = t
        if !demo { SessionVault.save(t) }
    }

    // MARK: Wywołania z sesją

    /// Żądanie z tokenem; wygasły token odświeża raz i ponawia. 401 po odświeżeniu = wylogowanie.
    func authorized<T: Decodable & Sendable>(_ type: T.Type, _ method: String = "GET", _ path: String,
                                  body: RequestBody? = nil) async throws -> T {
        let api = self.api
        return try await withAccess { try await api.call(type, method, path, body: body, token: $0) }
    }

    /// Żądanie z ważnym tokenem: odświeża sesję, gdy wygasła, i ponawia raz po 401.
    private func withAccess<T: Sendable>(_ send: @Sendable (String) async throws -> T) async throws -> T {
        guard var t = tokens else { throw AccountError.unauthorized }
        let started = session
        if let exp = t.accessExpiry, exp < Date() {
            guard await refreshTokens(), session == started else { throw AccountError.unauthorized }
            t = tokens ?? t
        }
        do {
            return try await send(t.accessToken)
        } catch AccountError.unauthorized {
            // Inna sesja = może inne konto: nie ponawiaj na nim żądania z poprzedniego.
            guard session == started, await refreshTokens(), session == started, let fresh = tokens else {
                throw AccountError.unauthorized
            }
            do {
                return try await send(fresh.accessToken)
            } catch AccountError.unauthorized {
                if session == started, tokens?.accessToken == fresh.accessToken { signOutLocally() }
                throw AccountError.unauthorized
            }
        }
    }

    func authorizedVoid(_ method: String, _ path: String, body: RequestBody? = nil) async throws {
        _ = try await authorized(AccountAPI.Empty.self, method, path, body: body)
    }

    /// Jedno odświeżenie naraz (równoległe ekrany czekają na ten sam wynik).
    private func refreshTokens() async -> Bool {
        if let task = refreshing { return await task.value }
        guard let rt = tokens?.refreshToken else { return false }
        let api = self.api
        let started = session
        let task = Task { @MainActor [weak self] () -> Bool in
            do {
                let r = try await api.call(AuthResponse.self, "POST", "/api/mobile/auth/refresh",
                                           body: ["refreshToken": .string(rt)])
                // Wylogowano (i może zalogowano ponownie) w trakcie — nie przywracaj starej sesji.
                guard let self, self.session == started else { return false }
                self.setTokens(AuthTokens(accessToken: r.accessToken, refreshToken: r.refreshToken, expiresIn: r.expiresIn,
                                          accessExpiry: Date().addingTimeInterval(TimeInterval(max(60, r.expiresIn - 60)))))
                return true
            } catch AccountError.server(let status, _, _) where status == 401 {
                if let self, self.session == started { self.signOutLocally() }
                return false
            } catch {
                return false
            }
        }
        refreshing = task
        let ok = await task.value
        if refreshing == task { refreshing = nil }
        return ok
    }

    // MARK: Dane konta

    private struct UserBox: Decodable, Sendable { var user: AccountUser }
    private struct OrdersBox: Decodable, Sendable { var orders: [AccountOrder] }
    private struct NotesBox: Decodable, Sendable { var notes: [AccountNote] }
    private struct TestsBox: Decodable, Sendable { var tests: [AccountNote] }

    func reloadProfile() async throws {
        setUser(try await authorized(UserBox.self, "GET", "/api/mobile/me").user)
    }

    func updateName(_ name: String) async throws {
        setUser(try await authorized(UserBox.self, "PATCH", "/api/mobile/me", body: ["name": .string(name)]).user)
    }

    func orders() async throws -> [AccountOrder] {
        try await authorized(OrdersBox.self, "GET", "/api/mobile/orders").orders
    }

    @discardableResult
    func loadDevices() async -> Bool {
        guard isSignedIn else { return false }
        do {
            devices = try await authorized(DevicesResponse.self, "GET", "/api/mobile/devices").devices
            devicesLoaded = true
            return true
        } catch {
            return false
        }
    }

    func devicesResponse() async throws -> DevicesResponse {
        let r = try await authorized(DevicesResponse.self, "GET", "/api/mobile/devices")
        devices = r.devices
        devicesLoaded = true
        return r
    }

    /// Czy kalkulator (Device ID z Bluetooth) jest przypisany do zalogowanego konta.
    func owns(deviceId: String?) -> Bool? {
        guard isSignedIn, devicesLoaded, let deviceId else { return nil }
        let n = normalizedDeviceID(deviceId)
        return devices.contains { normalizedDeviceID($0.deviceId) == n }
    }

    func assignDevice(deviceId: String, aiCode: String) async throws {
        try await authorizedVoid("POST", "/api/mobile/devices",
                                 body: ["deviceId": .string(deviceId), "unlockCode": .string(aiCode)])
        _ = try await devicesResponse()
        try? await reloadProfile()
    }

    func unassignDevice(deviceId: String) async throws {
        let q = deviceId.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? deviceId
        try await authorizedVoid("DELETE", "/api/mobile/devices?deviceId=\(q)")
        _ = try await devicesResponse()
        try? await reloadProfile()
    }

    func tokensInfo() async throws -> TokensInfo {
        let t = try await authorized(TokensInfo.self, "GET", "/api/mobile/tokens")
        user?.tokenBalance = t.balance
        return t
    }

    func solves(before: String? = nil) async throws -> SolvesPage {
        var path = "/api/mobile/solves?limit=30"
        if let before, let q = before.addingPercentEncoding(withAllowedCharacters: .alphanumerics) {
            path += "&before=\(q)"
        }
        return try await authorized(SolvesPage.self, "GET", path)
    }

    /// Zdjęcie zadania — trzymane tylko w pamięci, czyszczone przez system i przy zmianie konta.
    func taskPhoto(_ file: String) async throws -> UIImage {
        let key = "\(session)/\(file)" as NSString
        if let hit = photoCache.object(forKey: key) { return hit }
        let q = file.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? file
        let api = self.api
        let data = try await withAccess { try await api.data("/api/mobile/captures/\(q)", token: $0) }
        guard let image = UIImage(data: data) else { throw AccountError.invalidResponse }
        photoCache.setObject(image, forKey: key)
        return image
    }

    /// Zdjęcie do wpisu z historii kalkulatora: kalkulator go nie przechowuje, więc szukamy na koncie
    /// zadania z tego samego kalkulatora z taką samą odpowiedzią.
    func photoFile(deviceId: String, answer: String) async -> String? {
        guard isSignedIn, let page = try? await solves() else { return nil }
        let key = Self.answerKey(answer)
        guard !key.isEmpty else { return nil }
        let id = normalizedDeviceID(deviceId)
        let hits = page.items.filter {
            $0.photo != nil && normalizedDeviceID($0.deviceId ?? "") == id && Self.answerKey($0.answer) == key
        }
        // Bardzo krótka odpowiedź („x=2”) mogła paść w kilku zadaniach — lepiej nie pokazać nic niż cudze zadanie.
        if key.count < 12, hits.count > 1 { return nil }
        return hits.first?.photo
    }

    static func answerKey(_ s: String) -> String { String(s.filter { !$0.isWhitespace }) }

    func notes() async throws -> [AccountNote] {
        try await authorized(NotesBox.self, "GET", "/api/mobile/notes").notes
    }

    func tests() async throws -> [AccountNote] {
        try await authorized(TestsBox.self, "GET", "/api/mobile/tests").tests
    }

    func referral() async throws -> ReferralInfo {
        try await authorized(ReferralInfo.self, "GET", "/api/mobile/referral")
    }

    func affiliate() async throws -> AffiliateInfo {
        try await authorized(AffiliateInfo.self, "GET", "/api/mobile/affiliate")
    }

    func redeemAffiliate(kind: String, amountCents: Int, iban: String?, holder: String?, adult: Bool) async throws {
        var body: RequestBody = ["kind": .string(kind), "amountCents": .int(amountCents)]
        if kind == "cash" {
            body["iban"] = .string(iban ?? "")
            body["holder"] = .string(holder ?? "")
            body["adult"] = .bool(adult)
        }
        try await authorizedVoid("POST", "/api/mobile/affiliate/redeem", body: body)
        try? await reloadProfile()
    }

    // MARK: Powiadomienia push (`/api/mobile/push/*`)

    func registerPushDevice(token: String, env: String, bundle: String, lang: String) async throws -> PushDeviceResponse {
        try await authorized(PushDeviceResponse.self, "POST", "/api/mobile/push/device",
                             body: ["token": .string(token), "env": .string(env), "bundle": .string(bundle),
                                    "lang": .string(lang)])
    }

    func unregisterPushDevice(token: String) async throws {
        try await authorizedVoid("DELETE", "/api/mobile/push/device", body: ["token": .string(token)])
    }

    func pushPrefs(token: String?) async throws -> PushPrefsResponse {
        var path = "/api/mobile/push/prefs"
        if let token { path += "?token=\(token)" }
        return try await authorized(PushPrefsResponse.self, "GET", path)
    }

    func setPushPrefs(token: String?, prefs: [String: Bool]) async throws -> PushPrefsResponse {
        var body: RequestBody = ["prefs": .object(prefs.mapValues { .bool($0) })]
        if let token { body["token"] = .string(token) }
        return try await authorized(PushPrefsResponse.self, "PUT", "/api/mobile/push/prefs", body: body)
    }

    private struct PushTestBox: Decodable, Sendable { var sent: Int? }

    /// Liczba wysłanych powiadomień testowych (0 = serwer nie wysłał, np. brak konfiguracji APNs).
    func sendTestPush(token: String) async throws -> Int {
        try await authorized(PushTestBox.self, "POST", "/api/mobile/push/test", body: ["token": .string(token)]).sent ?? 0
    }

    func notificationPrefs() async throws -> NotificationPrefs {
        try await authorized(NotificationPrefs.self, "GET", "/api/mobile/notifications")
    }

    func setNotificationPrefs(marketing: Bool? = nil, affiliateSummaries: Bool? = nil) async throws -> NotificationPrefs {
        var body: RequestBody = [:]
        if let marketing { body["marketing"] = .bool(marketing) }
        if let affiliateSummaries { body["affiliateSummaries"] = .bool(affiliateSummaries) }
        return try await authorized(NotificationPrefs.self, "POST", "/api/mobile/notifications", body: body)
    }
}
