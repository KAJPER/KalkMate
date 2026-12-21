import Foundation

/// Ton odznaki/kafelka (kolory w `UI/Theme.swift`) — jak `Tone` w Rust.
enum Tone: String, Sendable, Equatable {
    case neutral, info, success, warning, danger, accent
}

/// Formatowanie liczb, kwot i dat po polsku — zgodnie z `kalkmate_core::fmt` (Rust).
enum Fmt {
    static let nbsp = "\u{00A0}"
    static let warsaw = TimeZone(identifier: "Europe/Warsaw") ?? .current

    /// Grosze → „1 234,56 zł” (spacja nierozdzielająca jako separator tysięcy).
    static func money(_ cents: Int, _ currency: String) -> String {
        let neg = cents < 0
        let c = cents.magnitude
        let whole = c / 100
        let frac = c % 100
        let sym: String
        switch currency.lowercased() {
        case "pln", "": sym = "zł"
        case "eur": sym = "€"
        case "usd": sym = "$"
        default: sym = currency.uppercased()
        }
        let fracText = frac < 10 ? "0\(frac)" : "\(frac)"
        return "\(neg ? "-" : "")\(group(String(whole))),\(fracText)\(nbsp)\(sym)"
    }

    /// „1 234,00 zł + 56,00 €” (pomija zerowe waluty; same zera = „—”).
    static func moneyPair(pln: Int, eur: Int) -> String {
        switch (pln != 0, eur != 0) {
        case (true, true): return "\(money(pln, "pln")) + \(money(eur, "eur"))"
        case (true, false): return money(pln, "pln")
        case (false, true): return money(eur, "eur")
        case (false, false): return "—"
        }
    }

    /// 12345 → „12 345”.
    static func int(_ n: Int) -> String {
        (n < 0 ? "-" : "") + group(String(n.magnitude))
    }

    private static func group(_ digits: String) -> String {
        var out = ""
        for (i, ch) in digits.enumerated() {
            if i > 0 && (digits.count - i) % 3 == 0 { out += nbsp }
            out.append(ch)
        }
        return out
    }

    /// 12.345 → „12,3%” (`nil` = „—”).
    static func pct(_ v: Double?, digits: Int = 1) -> String {
        guard let v, v.isFinite else { return "—" }
        return decimal(v, digits: digits) + "%"
    }

    /// Liczba z przecinkiem dziesiętnym, bez zbędnych zer: 2.50 → „2,5”, 3.0 → „3”.
    static func decimal(_ v: Double, digits: Int = 1) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "pl_PL")
        f.numberStyle = .decimal
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = digits
        f.groupingSeparator = nbsp
        f.decimalSeparator = ","
        return f.string(from: NSNumber(value: v)) ?? String(v)
    }

    private static func formatter(_ format: String, _ tz: TimeZone) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "pl_PL")
        f.timeZone = tz
        f.dateFormat = format
        return f
    }

    /// „21.12.2026, 14:05”.
    static func dateTime(_ d: Date?, tz: TimeZone = .current) -> String {
        guard let d else { return "—" }
        return formatter("dd.MM.yyyy, HH:mm", tz).string(from: d)
    }

    /// „21.12.2026”.
    static func date(_ d: Date?, tz: TimeZone = .current) -> String {
        guard let d else { return "—" }
        return formatter("dd.MM.yyyy", tz).string(from: d)
    }

    /// „21.12 14:05” (zdarzenia śledzenia przesyłki).
    static func shortDateTime(_ d: Date?, tz: TimeZone = .current) -> String {
        guard let d else { return "—" }
        return formatter("dd.MM HH:mm", tz).string(from: d)
    }

    /// „poniedziałek, 21 grudnia” (nagłówki).
    static func longDay(_ d: Date, tz: TimeZone = .current) -> String {
        formatter("EEEE, d MMMM", tz).string(from: d)
    }

    /// „przed chwilą”, „5 min temu”, „3 godz. temu”, „wczoraj”, „4 dni temu”, potem data.
    static func relative(_ d: Date?, now: Date = Date(), tz: TimeZone = .current) -> String {
        guard let d else { return "—" }
        let secs = Int(now.timeIntervalSince(d))
        switch secs {
        case ..<60: return "przed chwilą"
        case ..<3600: return "\(secs / 60)\(nbsp)min temu"
        case ..<86_400: return "\(secs / 3600)\(nbsp)godz. temu"
        case ..<172_800: return "wczoraj"
        case ..<(30 * 86_400): return "\(secs / 86_400)\(nbsp)dni temu"
        default: return date(d, tz: tz)
        }
    }

    // MARK: - Czas oczekiwania (kolejka realizacji, jak `wait_text`/`wait_tone` w Rust)

    static let hour = 3600
    static let day = 24 * 3600

    /// „2 dni 5 h”, „5 h 12 min”, „35 min” (liczba i jednostka spięte spacją nierozdzielającą).
    static func waitText(seconds: Int) -> String {
        let s = max(0, seconds)
        let d = s / day, h = (s % day) / hour, m = (s % hour) / 60
        if d > 0 {
            let unit = d == 1 ? "dzień" : "dni"
            return h > 0 ? "\(d)\(nbsp)\(unit) \(h)\(nbsp)h" : "\(d)\(nbsp)\(unit)"
        }
        if h > 0 { return "\(h)\(nbsp)h \(m)\(nbsp)min" }
        return "\(m)\(nbsp)min"
    }

    /// < 24 h normalny, 1–3 dni ostrzeżenie, > 3 dni czerwony.
    static func waitTone(seconds: Int) -> Tone {
        if seconds < day { return .neutral }
        if seconds <= 3 * day { return .warning }
        return .danger
    }

    /// „1 zamówienie”, „3 zamówienia”, „5 zamówień” (spacja nierozdzielająca — liczba
    /// nigdy nie zostaje sama na końcu linii).
    static func plural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let n10 = n % 10, n100 = n % 100
        if n == 1 { return "\(n)\(nbsp)\(one)" }
        if (2...4).contains(n10) && !(12...14).contains(n100) { return "\(n)\(nbsp)\(few)" }
        return "\(n)\(nbsp)\(many)"
    }
}
