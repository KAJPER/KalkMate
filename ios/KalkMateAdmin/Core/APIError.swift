import Foundation

/// Błąd żądania do `/api/admin/*` — komunikaty jak w aplikacji desktop (Rust `ApiError`).
enum APIError: Error, Equatable, LocalizedError {
    /// Brak lub wygasła sesja — trzeba się zalogować.
    case unauthorized
    /// Serwer odpowiedział błędem (komunikat z pola `error`, jeśli był).
    case http(status: Int, message: String)
    /// Brak połączenia, timeout, DNS…
    case network(String)
    /// Odpowiedź nie pasuje do oczekiwanego formatu.
    case decode(String)
    /// Nieudane logowanie (zły kod / hasło); `passwordRequired` — serwer wymaga hasła.
    case login(message: String, passwordRequired: Bool)
    /// Błąd lokalny (walidacja, plik) — pokazywany dosłownie.
    case message(String)

    var errorDescription: String? {
        switch self {
        case .unauthorized:
            return "Sesja wygasła — zaloguj się ponownie"
        case .http(404, let message) where message.isEmpty:
            // 404 bez komunikatu z API = adresu nie ma na serwerze (strona Next „not found”),
            // czyli aplikacja jest nowsza niż wdrożona strona.
            return "Serwer nie ma jeszcze tej funkcji (HTTP 404) — wdróż na serwer aktualną wersję strony z main"
        case .http(403, let message) where message.isEmpty:
            return "Brak uprawnień do tej sekcji (HTTP 403)"
        case .http(let status, let message) where message.isEmpty:
            return "Błąd serwera (HTTP \(status))"
        case .http(_, let message):
            return message
        case .network(let e):
            return "Brak połączenia z serwerem: \(e)"
        case .decode(let e):
            return "Nieoczekiwana odpowiedź serwera: \(e)"
        case .login(let message, _):
            return message
        case .message(let m):
            return m
        }
    }

    /// Dowolny błąd → tekst dla użytkownika.
    static func describe(_ error: Error) -> String {
        if let e = error as? APIError { return e.errorDescription ?? "Nieznany błąd" }
        if error is CancellationError { return "Anulowano" }
        return error.localizedDescription
    }

    /// Krótki opis błędu sieci (jak `short_err` w Rust).
    static func shortNetworkError(_ error: Error) -> String {
        guard let e = error as? URLError else { return error.localizedDescription }
        switch e.code {
        case .timedOut:
            return "przekroczono czas oczekiwania"
        case .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
            return "nie można połączyć się z serwerem"
        case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed:
            return "brak internetu"
        case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate,
             .serverCertificateNotYetValid, .serverCertificateHasUnknownRoot:
            return "błąd połączenia szyfrowanego (certyfikat)"
        case .appTransportSecurityRequiresSecureConnection:
            return "wymagane połączenie HTTPS"
        default:
            return e.localizedDescription
        }
    }
}
