import Foundation
import Observation

/// Klient API serwera kalkmate.pl (`/api/admin/*`) — odpowiednik `Api` z aplikacji desktop.
///
/// - Sesja = ciasteczko `admin_session` z `POST /api/admin/auth` (kod TOTP), trzymane
///   w Keychain, więc logowanie przetrwa restart aplikacji.
/// - „Znane urządzenie” (`admin_known`, tylko dla ścieżki logowania) omija globalną
///   blokadę logowania po atakach — zostaje też po wylogowaniu.
/// - Ciasteczka obsługujemy ręcznie (bez `HTTPCookieStorage`): wysyłamy je tylko do
///   skonfigurowanego serwera, przekierowania tylko w obrębie tego samego hosta.
/// - 401 ustawia `needsLogin`; aplikacja pokazuje wtedy ekran logowania.
@MainActor
@Observable
final class APIClient {
    nonisolated static let defaultBaseURL = "https://kalkmate.pl"
    nonisolated static let sessionCookie = "admin_session"
    nonisolated static let knownCookie = "admin_known"
    nonisolated static let authPath = "/api/admin/auth"

    private static let baseURLKey = "serverURL"
    private static let moderatorKey = "isModerator"

    /// Np. `https://kalkmate.pl` (bez końcowego `/`).
    private(set) var baseURL: String
    /// Brak sesji — pokaż ekran logowania.
    private(set) var needsLogin: Bool
    /// Zalogowano kontem moderatora (dostęp tylko do wybranych sekcji).
    private(set) var isModerator: Bool

    @ObservationIgnored private let session: URLSession
    @ObservationIgnored private let defaults: UserDefaults
    /// Tryb demo (`-demo`): odpowiedzi z `DemoBackend`, bez sieci i bez zapisu sesji.
    @ObservationIgnored let isDemo: Bool

    init(defaults: UserDefaults = .standard, demo: Bool = false) {
        self.defaults = defaults
        isDemo = demo
        let stored = defaults.string(forKey: Self.baseURLKey)
        let base = stored.flatMap { try? Self.normalizeBaseURL($0) } ?? Self.defaultBaseURL
        baseURL = demo ? Self.defaultBaseURL : base
        if demo {
            needsLogin = DemoMode.screen == "logowanie"
            isModerator = false
        } else {
            needsLogin = Keychain.get(Self.account(Self.sessionCookie, base: base)) == nil
            isModerator = defaults.bool(forKey: Self.moderatorKey)
        }

        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.urlCache = nil
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 120
        config.waitsForConnectivity = false
        session = URLSession(configuration: config, delegate: SameHostRedirects(), delegateQueue: nil)
    }

    // MARK: - Adres serwera

    /// Sprawdza i normalizuje adres: HTTPS (HTTP tylko dla serwera deweloperskiego
    /// w sieci lokalnej), bez ścieżki i końcowego `/`.
    nonisolated static func normalizeBaseURL(_ raw: String) throws -> String {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return defaultBaseURL }
        if !text.contains("://") { text = "https://" + text }
        while text.hasSuffix("/") { text.removeLast() }
        guard let comps = URLComponents(string: text), let scheme = comps.scheme?.lowercased(),
              let host = comps.host, !host.isEmpty
        else { throw APIError.message("Nieprawidłowy adres serwera") }
        let local = host == "localhost" || host == "127.0.0.1" || host.hasSuffix(".local")
            || host.hasPrefix("192.168.") || host.hasPrefix("10.")
        guard scheme == "https" || (scheme == "http" && local) else {
            throw APIError.message("Adres serwera musi zaczynać się od https://")
        }
        if !comps.path.isEmpty && comps.path != "/" {
            throw APIError.message("Podaj sam adres serwera, bez ścieżki (np. https://kalkmate.pl)")
        }
        var out = "\(scheme)://\(host.lowercased())"
        if let port = comps.port { out += ":\(port)" }
        return out
    }

    /// Zmiana serwera — sesja jest przypisana do adresu, więc po zmianie trzeba się zalogować.
    func setBaseURL(_ raw: String) throws {
        let base = try Self.normalizeBaseURL(raw)
        guard base != baseURL, !isDemo else { return }
        baseURL = base
        defaults.set(base, forKey: Self.baseURLKey)
        needsLogin = sessionValue == nil
    }

    func url(_ path: String) -> URL? {
        URL(string: baseURL + path)
    }

    // MARK: - Sesja (Keychain)

    private static func account(_ cookie: String, base: String) -> String {
        "\(cookie)@\(base)"
    }

    private var sessionValue: String? {
        if isDemo { return needsLogin ? nil : "demo" }
        return Keychain.get(Self.account(Self.sessionCookie, base: baseURL))
    }

    private func cookieHeader(for path: String) -> String? {
        var parts: [String] = []
        if let s = sessionValue { parts.append("\(Self.sessionCookie)=\(s)") }
        if path.hasPrefix(Self.authPath), let k = Keychain.get(Self.account(Self.knownCookie, base: baseURL)) {
            parts.append("\(Self.knownCookie)=\(k)")
        }
        return parts.isEmpty ? nil : parts.joined(separator: "; ")
    }

    /// Wartości ciasteczek z nagłówków `Set-Cookie` odpowiedzi.
    nonisolated static func cookies(from response: HTTPURLResponse, url: URL) -> [String: String] {
        var fields: [String: String] = [:]
        for (k, v) in response.allHeaderFields {
            if let k = k as? String, let v = v as? String { fields[k] = v }
        }
        var out: [String: String] = [:]
        for c in HTTPCookie.cookies(withResponseHeaderFields: fields, for: url) {
            out[c.name] = c.value
        }
        return out
    }

    private func markLoggedOut() {
        if isDemo {
            needsLogin = true
            return
        }
        Keychain.delete(Self.account(Self.sessionCookie, base: baseURL))
        needsLogin = true
    }

    // MARK: - Logowanie

    /// Logowanie kodem z Google Authenticator (6 cyfr). `password` — tylko gdy serwer
    /// ma ustawione `ADMIN_PASSWORD_HASH`; `username` — konto moderatora (jego własny TOTP).
    func login(token: String, password: String? = nil, username: String? = nil) async throws {
        var body: [String: JSON] = ["token": .string(token.trimmingCharacters(in: .whitespaces))]
        if let p = password, !p.isEmpty { body["password"] = .string(p) }
        let user = username?.trimmingCharacters(in: .whitespaces) ?? ""
        if !user.isEmpty { body["username"] = .string(user) }

        guard let url = url(Self.authPath) else { throw APIError.message("Nieprawidłowy adres serwera") }
        let (data, http) = try await perform(method: "POST", path: Self.authPath, body: .object(body), accept: "application/json")
        let json = (try? JSON.parse(data)) ?? .null
        guard (200..<300).contains(http.statusCode) else {
            let message = json["error"].string ?? (http.statusCode == 401 ? "Nieprawidłowy kod autoryzacyjny" : "")
            if http.statusCode == 401 || http.statusCode == 429 {
                throw APIError.login(message: message, passwordRequired: json["passwordRequired"].bool ?? false)
            }
            throw APIError.http(status: http.statusCode, message: message)
        }
        let cookies = Self.cookies(from: http, url: url)
        guard let session = cookies[Self.sessionCookie], !session.isEmpty else {
            throw APIError.decode("serwer nie ustawił ciasteczka sesji")
        }
        if isDemo {
            needsLogin = false
            return
        }
        Keychain.set(session, for: Self.account(Self.sessionCookie, base: baseURL))
        if let known = cookies[Self.knownCookie], !known.isEmpty {
            Keychain.set(known, for: Self.account(Self.knownCookie, base: baseURL))
        }
        isModerator = json["moderator"].bool ?? false
        defaults.set(isModerator, forKey: Self.moderatorKey)
        needsLogin = false
    }

    /// Wylogowanie: unieważnia sesję na serwerze i usuwa ją lokalnie.
    func logout() async {
        _ = try? await perform(method: "DELETE", path: Self.authPath, body: nil, accept: "application/json")
        markLoggedOut()
        isModerator = false
        defaults.set(false, forKey: Self.moderatorKey)
    }

    // MARK: - Żądania JSON

    func get(_ path: String) async throws -> JSON {
        try await json("GET", path, body: nil)
    }

    func post(_ path: String, _ body: JSON = .object([:])) async throws -> JSON {
        try await json("POST", path, body: body)
    }

    func patch(_ path: String, _ body: JSON) async throws -> JSON {
        try await json("PATCH", path, body: body)
    }

    func delete(_ path: String, _ body: JSON? = nil) async throws -> JSON {
        try await json("DELETE", path, body: body)
    }

    func get<T: JSONModel>(_ path: String, as type: T.Type = T.self) async throws -> T {
        T(json: try await get(path))
    }

    /// Plik binarny (PDF etykiety).
    func download(_ path: String) async throws -> Data {
        let (data, _) = try await checked("GET", path, body: nil, accept: "application/pdf, */*")
        return data
    }

    private func json(_ method: String, _ path: String, body: JSON?) async throws -> JSON {
        let (data, _) = try await checked(method, path, body: body, accept: "application/json")
        return try JSON.parse(data)
    }

    /// Żądanie + obsługa statusu: 401 → wylogowanie, inne błędy → `APIError.http` z polem `error`.
    private func checked(_ method: String, _ path: String, body: JSON?, accept: String) async throws -> (Data, HTTPURLResponse) {
        if sessionValue == nil {
            needsLogin = true
            throw APIError.unauthorized
        }
        let (data, http) = try await perform(method: method, path: path, body: body, accept: accept)
        if http.statusCode == 401 {
            markLoggedOut()
            throw APIError.unauthorized
        }
        guard (200..<300).contains(http.statusCode) else {
            let message = (try? JSON.parse(data))?["error"].string ?? ""
            throw APIError.http(status: http.statusCode, message: message)
        }
        return (data, http)
    }

    private func perform(method: String, path: String, body: JSON?, accept: String) async throws -> (Data, HTTPURLResponse) {
        guard let url = url(path) else { throw APIError.message("Nieprawidłowy adres serwera") }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 60
        req.setValue(accept, forHTTPHeaderField: "Accept")
        req.setValue("KalkMate-Admin-iOS/\(AppInfo.version)", forHTTPHeaderField: "User-Agent")
        if let body {
            req.httpBody = try JSONEncoder().encode(body)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if isDemo {
            let (status, data) = DemoBackend.respond(method: method, path: path, body: body)
            let headers = path == Self.authPath && method == "POST" ? ["Set-Cookie": "\(Self.sessionCookie)=demo; Path=/"] : [:]
            guard let http = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
                throw APIError.network("demo")
            }
            try? await Task.sleep(for: .milliseconds(150))
            return (data, http)
        }
        if let cookie = cookieHeader(for: path) {
            req.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch is CancellationError {
            throw CancellationError()
        } catch let e as URLError where e.code == .cancelled {
            throw CancellationError()
        } catch {
            throw APIError.network(APIError.shortNetworkError(error))
        }
        guard let http = response as? HTTPURLResponse else {
            throw APIError.network("brak odpowiedzi HTTP")
        }
        return (data, http)
    }
}

/// Kodowanie komponentu URL (parametry zapytań, id w ścieżkach) — jak `enc` w Rust.
func enc(_ s: String) -> String {
    var allowed = CharacterSet.alphanumerics
    allowed.insert(charactersIn: "-_.~")
    // `alphanumerics` obejmuje też litery spoza ASCII — kodujemy je bajtowo.
    return s.unicodeScalars.map { u -> String in
        if u.isASCII, allowed.contains(u) { return String(u) }
        return String(u).utf8.map { String(format: "%%%02X", $0) }.joined()
    }.joined()
}

/// Przekierowania tylko w obrębie tego samego hosta (ciasteczko sesji nie wycieknie).
final class SameHostRedirects: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest
    ) async -> URLRequest? {
        guard let from = task.originalRequest?.url?.host, let to = request.url?.host,
              from.caseInsensitiveCompare(to) == .orderedSame
        else { return nil }
        return request
    }
}

enum AppInfo {
    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
    }

    static var build: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "1"
    }
}
