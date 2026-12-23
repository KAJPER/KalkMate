import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

// Klient API konta KalkMate (`/api/mobile/**` na kalkmate.pl — website/docs/mobile-api.md).
// Transport jest wymienny: prawdziwy (URLSession) albo demo (dane przykładowe, bez sieci).

/// Wartość w treści żądania JSON.
indirect enum BodyValue: Encodable, Sendable, Equatable {
    case string(String)
    case bool(Bool)
    case int(Int)
    case object([String: BodyValue])

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let s): try c.encode(s)
        case .bool(let b): try c.encode(b)
        case .int(let i): try c.encode(i)
        case .object(let o): try c.encode(o)
        }
    }

    var string: String? { if case .string(let s) = self { return s }; return nil }
    var bool: Bool? { if case .bool(let b) = self { return b }; return nil }
    var int: Int? { if case .int(let i) = self { return i }; return nil }
    var object: [String: BodyValue]? { if case .object(let o) = self { return o }; return nil }
}

typealias RequestBody = [String: BodyValue]

struct AccountRequest: Sendable {
    var method: String
    var path: String
    var body: RequestBody?
    var token: String?
}

protocol AccountTransport: Sendable {
    /// Zwraca kod HTTP i treść odpowiedzi.
    func send(_ request: AccountRequest) async throws -> (Int, Data)
}

enum AccountError: Error, Equatable, LocalizedError {
    /// Sesja wygasła / unieważniona (401) — trzeba się zalogować ponownie.
    case unauthorized
    /// Błąd zgłoszony przez serwer (komunikat po polsku z serwera, kod maszynowy).
    case server(status: Int, code: String?, message: String)
    case offline
    case invalidResponse
    /// 409 `device_switch_locked`: kalkulator był niedawno przenoszony między kontami (raz na 30 dni);
    /// `availableAt` — od kiedy można go przypisać do innego konta (serwer może go nie podać).
    case deviceSwitchLocked(availableAt: Date?)

    var errorDescription: String? {
        switch self {
        case .unauthorized: return L("Sesja wygasła. Zaloguj się ponownie.")
        case .server(_, let code, let message):
            switch code {
            case "email_not_verified": return L("Potwierdź adres e-mail — kliknij link, który wysłaliśmy na Twoją skrzynkę.")
            case "invalid": return L("Nieprawidłowy e-mail lub hasło.")
            case "wrong_password": return L("Hasło jest nieprawidłowe.")
            default: return message.isEmpty ? L("Błąd serwera KalkMate.") : message
            }
        case .offline: return L("Brak połączenia z internetem.")
        case .invalidResponse: return L("Niezrozumiała odpowiedź serwera.")
        case .deviceSwitchLocked(let at):
            if let at {
                return L("Ten kalkulator był niedawno przenoszony między kontami. Do innego konta możesz go przypisać od: %@. Kupiony z drugiej ręki albo w prezencie? Napisz na kontakt@kalkmate.pl — pomożemy wcześniej.",
                         AccountFormat.availableFrom(at))
            }
            return L("Ten kalkulator był niedawno przenoszony między kontami — do innego konta można go przypisać raz na 30 dni. Kupiony z drugiej ręki albo w prezencie? Napisz na kontakt@kalkmate.pl.")
        }
    }

    var code: String? {
        switch self {
        case .server(_, let c, _): return c
        case .deviceSwitchLocked: return "device_switch_locked"
        default: return nil
        }
    }
}

/// Prawdziwy transport HTTPS.
struct LiveAccountTransport: AccountTransport {
    let base: URL
    var session: URLSession = .shared

    func send(_ request: AccountRequest) async throws -> (Int, Data) {
        guard let url = URL(string: request.path, relativeTo: base) else { throw AccountError.invalidResponse }
        var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        r.httpMethod = request.method
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        r.setValue(Locale.preferredLanguages.prefix(3).joined(separator: ","), forHTTPHeaderField: "Accept-Language")
        if let t = request.token { r.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        if let body = request.body {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONEncoder().encode(body)
        }
        do {
            let (data, resp) = try await session.data(for: r)
            guard let http = resp as? HTTPURLResponse else { throw AccountError.invalidResponse }
            return (http.statusCode, data)
        } catch let e as URLError where [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost,
                                         .cannotConnectToHost, .dataNotAllowed].contains(e.code) {
            throw AccountError.offline
        }
    }
}

/// Dekodowanie odpowiedzi i błędów — wspólne dla transportu prawdziwego i demo.
struct AccountAPI: Sendable {
    let transport: any AccountTransport

    static let defaultBase = URL(string: "https://kalkmate.pl")!

    private struct ErrorBody: Decodable {
        var error: String?
        var code: String?
        var reason: String?
        var availableAt: String?
    }

    func call<T: Decodable & Sendable>(_ type: T.Type, _ method: String, _ path: String, body: RequestBody? = nil,
                            token: String? = nil) async throws -> T {
        let (status, data) = try await transport.send(AccountRequest(method: method, path: path, body: body, token: token))
        if status == 401, token != nil { throw AccountError.unauthorized }
        guard (200..<300).contains(status) else {
            let e = try? JSONDecoder().decode(ErrorBody.self, from: data)
            if e?.code == "device_switch_locked" {
                throw AccountError.deviceSwitchLocked(availableAt: e?.availableAt.flatMap(FlexDate.parse))
            }
            throw AccountError.server(status: status, code: e?.code ?? e?.reason, message: e?.error ?? "")
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw AccountError.invalidResponse
        }
    }

    /// Plik (np. zdjęcie zadania) — surowa treść odpowiedzi.
    func data(_ path: String, token: String) async throws -> Data {
        let (status, data) = try await transport.send(AccountRequest(method: "GET", path: path, body: nil, token: token))
        if status == 401 { throw AccountError.unauthorized }
        guard (200..<300).contains(status) else {
            let e = try? JSONDecoder().decode(ErrorBody.self, from: data)
            throw AccountError.server(status: status, code: e?.code, message: e?.error ?? "")
        }
        return data
    }

    /// Wywołanie, którego treść odpowiedzi nas nie interesuje.
    func callVoid(_ method: String, _ path: String, body: RequestBody? = nil, token: String? = nil) async throws {
        _ = try await call(Empty.self, method, path, body: body, token: token)
    }

    struct Empty: Decodable, Sendable {}
}
