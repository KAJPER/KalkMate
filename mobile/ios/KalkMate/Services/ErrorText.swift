import Foundation
import KMProto

/// Komunikaty błędów (8.3) dla użytkownika.
enum ErrorText {
    static func describe(_ error: Error) -> String {
        guard let e = error as? KMError else { return error.localizedDescription }
        switch e {
        case .timeout: return L("Kalkulator nie odpowiedział na czas.")
        case .disconnected: return L("Połączenie z kalkulatorem zostało przerwane.")
        case .invalidResponse: return L("Niezrozumiała odpowiedź kalkulatora.")
        case .versionMismatch(let o):
            return o == .updateApp ? L("Zaktualizuj aplikację KalkMate.") : L("Zaktualizuj kalkulator przez Wi-Fi.")
        case .frame(let code): return describe(code: code, info: .null)
        case .remote(let code, _, let info): return describe(code: code, info: info)
        }
    }

    static func describe(code: String, info: JSONValue) -> String {
        switch code {
        case "E_LOCKED": return L("Odblokuj kalkulator kodem AI.")
        case "E_AUTH":
            if let left = info["left"]?.intValue { return L("Zły kod AI. Pozostało prób: %d.", left) }
            return L("Zły kod AI.")
        case "E_AUTH_LOCKOUT":
            let s = max(1, (info["retryAfterMs"]?.intValue ?? 60000) / 1000)
            return L("Za dużo błędnych prób. Spróbuj za %d s.", s)
        case "E_BUSY":
            return L("Wróć do menu głównego na kalkulatorze i spróbuj ponownie.")
        case "E_CANCELLED": return L("Anulowano na kalkulatorze.")
        case "E_TIMEOUT": return L("Upłynął czas — nikt nie potwierdził na kalkulatorze.")
        case "E_NOT_FOUND": return L("Nie znaleziono (lista mogła się zmienić).")
        case "E_LIMIT":
            if let m = info["max"]?.intValue { return L("Osiągnięto limit (%d).", m) }
            return L("Osiągnięto limit.")
        case "E_STORAGE": return L("Błąd zapisu w pamięci kalkulatora.")
        case "E_NET": return L("Brak internetu (kalkulator nie ma Wi-Fi ani połączenia przez telefon).")
        case "E_SERVER":
            if let m = info["msg"]?.stringValue, !m.isEmpty { return L("Serwer: %@", m) }
            return L("Błąd serwera KalkMate.")
        case "E_NOT_CLAIMED": return L("Kalkulator nie jest połączony z kontem.")
        case "E_BATTERY":
            return L("Za słaba bateria. Podłącz ładowarkę (minimum 3,70 V).")
        case "E_VERSION": return L("Ta wersja jest już zainstalowana albo jest starsza.")
        case "E_IMAGE": return L("Kalkulator odrzucił plik firmware (zły obraz).")
        case "E_HASH": return L("Suma kontrolna firmware się nie zgadza.")
        case "E_SIG": return L("Podpis firmware jest nieprawidłowy.")
        case "E_BAD_REQ":
            if let f = info["field"]?.stringValue { return L("Nieprawidłowa wartość: %@.", f) }
            return L("Nieprawidłowe dane.")
        case "E_PROTO": return L("Niezgodna wersja protokołu.")
        case "E_TOO_BIG": return L("Za duże dane.")
        case "E_CRC": return L("Błąd transmisji — spróbuj ponownie.")
        case "E_UNKNOWN_CMD": return L("Kalkulator nie obsługuje tej funkcji — zaktualizuj go.")
        default: return L("Błąd kalkulatora (%@).", code)
        }
    }
}
