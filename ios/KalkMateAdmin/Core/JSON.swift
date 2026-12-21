import Foundation

/// Dowolna wartość JSON z tolerancyjnymi akcesorami.
///
/// Serwer bywa niekonsekwentny (liczba jako tekst, `null` zamiast pominięcia pola,
/// snake_case obok camelCase) — tak jak `de_str`/`de_i64`/`strip_nulls` w aplikacji
/// desktop (Rust). Modele budujemy ręcznie z `JSON`, więc brakujące albo dziwne pole
/// daje wartość domyślną zamiast błędu dekodowania całej odpowiedzi.
enum JSON: Equatable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSON])
    case object([String: JSON])

    // MARK: - Parsowanie

    /// Pusta odpowiedź = `null` (jak w Rust).
    static func parse(_ data: Data) throws -> JSON {
        let text = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return .null }
        do {
            return try JSONDecoder().decode(JSON.self, from: data)
        } catch {
            throw APIError.decode("to nie jest poprawny JSON")
        }
    }

    static func parse(_ text: String) throws -> JSON {
        try parse(Data(text.utf8))
    }

    // MARK: - Odczyt pól

    /// Klucz porównywany bez wielkości liter, `_` i `-`: `paid_at` == `paidAt`.
    static func normalize(_ key: String) -> String {
        key.lowercased().filter { $0 != "_" && $0 != "-" }
    }

    /// Pole obiektu (`.null`, gdy brak / nie obiekt). Najpierw dokładny klucz,
    /// potem dopasowanie znormalizowane (snake_case ↔ camelCase).
    subscript(key: String) -> JSON {
        guard case .object(let o) = self else { return .null }
        if let v = o[key], v != .null { return v }
        let nk = JSON.normalize(key)
        for (k, v) in o where v != .null && JSON.normalize(k) == nk {
            return v
        }
        return .null
    }

    subscript(index: Int) -> JSON {
        guard case .array(let a) = self, a.indices.contains(index) else { return .null }
        return a[index]
    }

    /// Pierwsze niepuste pole z listy kluczy (warianty nazw w API).
    func any(_ keys: String...) -> JSON { any(keys) }

    func any(_ keys: [String]) -> JSON {
        for k in keys {
            let v = self[k]
            if v != .null { return v }
        }
        return .null
    }

    var isNull: Bool { self == .null }

    var isObject: Bool {
        if case .object = self { return true }
        return false
    }

    var object: [String: JSON]? {
        if case .object(let o) = self { return o }
        return nil
    }

    var array: [JSON] {
        if case .array(let a) = self { return a }
        return []
    }

    /// Tekst (liczby i bool zamieniane na tekst; pusty tekst = `nil`).
    var string: String? {
        switch self {
        case .string(let s): return s.isEmpty ? nil : s
        case .number(let n):
            if n.isFinite, n == n.rounded(), abs(n) < 9e15 { return String(Int64(n)) }
            return String(n)
        case .bool(let b): return b ? "true" : "false"
        default: return nil
        }
    }

    /// Tekst albo "" (jak `de_str`).
    var str: String { string ?? "" }

    /// Liczba całkowita (zaokrąglona; także z tekstu i bool).
    var int: Int? {
        switch self {
        case .number(let n):
            guard n.isFinite, abs(n) < 9e15 else { return nil }
            return Int(n.rounded())
        case .string(let s):
            guard let d = Double(s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")),
                  d.isFinite, abs(d) < 9e15 else { return nil }
            return Int(d.rounded())
        case .bool(let b): return b ? 1 : 0
        default: return nil
        }
    }

    var double: Double? {
        switch self {
        case .number(let n): return n.isFinite ? n : nil
        case .string(let s):
            return Double(s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
        case .bool(let b): return b ? 1 : 0
        default: return nil
        }
    }

    var bool: Bool? {
        switch self {
        case .bool(let b): return b
        case .number(let n): return n != 0
        case .string(let s):
            switch s.lowercased() {
            case "true", "1", "yes", "tak": return true
            case "false", "0", "no", "nie": return false
            default: return nil
            }
        default: return nil
        }
    }

    /// Data z liczby (sekundy albo milisekundy) lub tekstu ISO 8601.
    var date: Date? { JSONDate.parse(self) }
}

// MARK: - Codable

extension JSON: Codable {
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            self = .null
        } else if let b = try? c.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? c.decode(Double.self) {
            self = .number(n)
        } else if let s = try? c.decode(String.self) {
            self = .string(s)
        } else if let a = try? c.decode([JSON].self) {
            self = .array(a)
        } else if let o = try? c.decode([String: JSON].self) {
            self = .object(o)
        } else {
            throw DecodingError.dataCorruptedError(in: c, debugDescription: "Nieznany typ wartości JSON")
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .number(let n):
            if n == n.rounded(), abs(n) < 9e15 { try c.encode(Int64(n)) } else { try c.encode(n) }
        case .string(let s): try c.encode(s)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }
}

// MARK: - Literały (wygodne ciała żądań)

extension JSON: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral,
    ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral, ExpressibleByFloatLiteral {
    init(stringLiteral value: String) { self = .string(value) }
    init(integerLiteral value: Int) { self = .number(Double(value)) }
    init(floatLiteral value: Double) { self = .number(value) }
    init(booleanLiteral value: Bool) { self = .bool(value) }
    init(arrayLiteral elements: JSON...) { self = .array(elements) }
    init(dictionaryLiteral elements: (String, JSON)...) {
        var o: [String: JSON] = [:]
        for (k, v) in elements { o[k] = v }
        self = .object(o)
    }
}

/// Model budowany z `JSON` (zamiast `Decodable` — patrz opis `JSON`).
protocol JSONModel: Sendable {
    init(json: JSON)
}

extension JSONModel {
    /// Dekodowanie z surowych bajtów (testy, podgląd).
    static func decode(_ data: Data) throws -> Self {
        Self(json: try JSON.parse(data))
    }

    static func decode(_ text: String) throws -> Self {
        Self(json: try JSON.parse(text))
    }
}

// MARK: - Daty z API

enum JSONDate {
    /// Liczba: sekundy (Unix) albo milisekundy (> 10^12). Tekst: ISO 8601
    /// (z ułamkiem sekund lub bez) albo „YYYY-MM-DD HH:MM:SS” (Base Courier, czas PL).
    static func parse(_ v: JSON) -> Date? {
        switch v {
        case .number(let n):
            guard n.isFinite, n > 0 else { return nil }
            return Date(timeIntervalSince1970: n > 1e12 ? n / 1000 : n)
        case .string(let s):
            return parse(s)
        default:
            return nil
        }
    }

    static func parse(_ s: String) -> Date? {
        let t = s.trimmingCharacters(in: .whitespaces)
        if t.isEmpty { return nil }
        if let n = Double(t) { return parse(.number(n)) }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = iso.date(from: t) { return d }
        iso.formatOptions = [.withInternetDateTime]
        if let d = iso.date(from: t) { return d }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Warsaw")
        for format in ["yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd"] {
            f.dateFormat = format
            if let d = f.date(from: t) { return d }
        }
        return nil
    }
}
