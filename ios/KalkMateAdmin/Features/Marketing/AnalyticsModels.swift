import Foundation

// Modele sekcji „Analityka i konwersja” — odpowiedniki typów z
// tools/kalkmate-admin-rs/crates/pages-insights/src/{analytics,conversion,conversion_payments}.rs.
// API: `GET /api/admin/conversion?days=7|30|90`, `GET /api/admin/analytics/visits?days=7|30|90`.

// MARK: - Konwersja

struct ConversionPeriod: Hashable, Sendable {
    var from: String
    var to: String

    init(json: JSON) {
        from = json["from"].str
        to = json["to"].str
    }
}

/// Krok lejka (`steps`).
struct FunnelStep: Hashable, Sendable, Identifiable {
    var key: String
    var label: String
    var count: Int
    var prev: Int
    var deltaPct: Double?
    var rateFromPrev: Double?
    var prevRateFromPrev: Double?

    var id: String { key }

    init(json j: JSON) {
        key = j["key"].str
        label = j["label"].str
        count = j["count"].int ?? 0
        prev = j["prev"].int ?? 0
        deltaPct = j["deltaPct"].double
        rateFromPrev = j["rateFromPrev"].double
        prevRateFromPrev = j["prevRateFromPrev"].double
    }

    var title: String {
        switch key {
        case "landing_view": return "Wejście na landing"
        case "view_buy": return "Sekcja zakupu w widoku"
        case "form_open": return "Okno zamówienia otwarte"
        case "form_submit": return "Formularz wysłany"
        case "payment_start": return "Płatność rozpoczęta"
        case "paid": return "Zamówienie opłacone"
        default: return label.isEmpty ? key : label
        }
    }
}

struct ConversionOverall: Hashable, Sendable {
    var landingToPaid: Double?
    var prevLandingToPaid: Double?
    var landingToPayment: Double?
    var prevLandingToPayment: Double?
    var paymentToPaid: Double?
    var prevPaymentToPaid: Double?

    init(json j: JSON) {
        landingToPaid = j["landingToPaid"].double
        prevLandingToPaid = j["prevLandingToPaid"].double
        landingToPayment = j["landingToPayment"].double
        prevLandingToPayment = j["prevLandingToPayment"].double
        paymentToPaid = j["paymentToPaid"].double
        prevPaymentToPaid = j["prevPaymentToPaid"].double
    }
}

/// Wiersz podziału (urządzenie / język / źródło / kampania).
struct ConversionBreakdown: Hashable, Sendable, Identifiable {
    var key: String
    var landingView: Int
    var viewBuy: Int
    var formOpen: Int
    var formSubmit: Int
    var paymentStart: Int
    var paid: Int
    var viewToOpen: Double?
    var landingToPayment: Double?
    var landingToPaid: Double?

    var id: String { key }

    init(json j: JSON) {
        key = j["key"].str
        landingView = j["landing_view"].int ?? 0
        viewBuy = j["view_buy"].int ?? 0
        formOpen = j["form_open"].int ?? 0
        formSubmit = j["form_submit"].int ?? 0
        paymentStart = j["payment_start"].int ?? 0
        paid = j["paid"].int ?? 0
        viewToOpen = j["rates"]["viewToOpen"].double
        landingToPayment = j["rates"]["landingToPayment"].double
        landingToPaid = j["rates"]["landingToPaid"].double
    }
}

/// Pozycja rankingu — każdy ranking ma inne pole „% z …”.
struct ConversionRank: Hashable, Sendable, Identifiable {
    var key: String
    var count: Int
    var pct: Double?
    var perFormOpen: Double?

    var id: String { key }

    init(json j: JSON) {
        key = j["key"].str
        count = j["count"].int ?? 0
        pct = j.any("pctOfLanding", "pctOfFormOpen", "pctOfCouponAttempts", "pctOfErrors", "pctOfCloses", "pctOfPaid").double
        perFormOpen = j["perFormOpen"].double
    }

    init(key: String, count: Int, pct: Double?) {
        self.key = key
        self.count = count
        self.pct = pct
    }
}

struct ConversionDay: Hashable, Sendable, Identifiable {
    var day: String
    var landingView: Int
    var viewBuy: Int
    var formOpen: Int
    var formSubmit: Int
    var paymentStart: Int
    var paid: Int

    var id: String { day }
    var date: Date? { JSONDate.parse(day) }

    init(json j: JSON) {
        day = j["day"].str
        landingView = j["landing_view"].int ?? 0
        viewBuy = j["view_buy"].int ?? 0
        formOpen = j["form_open"].int ?? 0
        formSubmit = j["form_submit"].int ?? 0
        paymentStart = j["payment_start"].int ?? 0
        paid = j["paid"].int ?? 0
    }
}

/// Płatności wg źródła (kampanie, maile automatyczne, kanały).
struct PaymentSource: Hashable, Sendable, Identifiable {
    var key: String
    var kind: String
    var channel: String
    var paymentStart: Int
    var paymentStartP24: Int
    var paymentStartStripe: Int
    var paid: Int
    var revenuePln: Int
    var revenueEur: Int
    var startToPaid: Double?

    var id: String { "\(kind):\(key)" }

    init(json j: JSON) {
        key = j["key"].str
        kind = j["kind"].str
        channel = j["channel"].str
        paymentStart = j["paymentStart"].int ?? 0
        paymentStartP24 = j["paymentStartP24"].int ?? 0
        paymentStartStripe = j["paymentStartStripe"].int ?? 0
        paid = j["paid"].int ?? 0
        revenuePln = j["revenuePln"].int ?? 0
        revenueEur = j["revenueEur"].int ?? 0
        startToPaid = j["startToPaid"].double
    }

    var kindLabel: (String, Tone) {
        switch kind {
        case "flow": return ("mail automatyczny", .success)
        case "campaign": return ("kampania", .accent)
        default: return ("kanał", .neutral)
        }
    }

    var title: String {
        kind == "channel" || kind.isEmpty ? MarketingLabels.channel(key) : key
    }
}

struct ConversionReport: JSONModel, Hashable {
    var days: Int
    var period: ConversionPeriod
    var previous: ConversionPeriod
    var steps: [FunnelStep]
    var overall: ConversionOverall
    var byDevice: [ConversionBreakdown]
    var byLang: [ConversionBreakdown]
    var bySource: [ConversionBreakdown]
    var byCampaign: [ConversionBreakdown]
    var scrollDepth: [ConversionRank]
    var sections: [ConversionRank]
    var ctaClicks: [ConversionRank]
    var faqOpens: [ConversionRank]
    var planInteractions: [ConversionRank]
    var coupon: [ConversionRank]
    var checkoutErrors: [ConversionRank]
    var checkoutClose: [ConversionRank]
    var timeToBuy: [ConversionRank]
    var timeToOpen: [ConversionRank]
    var timeToSubmit: [ConversionRank]
    var timeToPay: [ConversionRank]
    var daily: [ConversionDay]
    /// „Płatności i odzyskiwanie” (`null`, gdy raport się nie policzył).
    var payments: PaymentsReport?
    var paymentsBySource: [PaymentSource]

    init(json j: JSON) {
        days = j["days"].int ?? 30
        period = ConversionPeriod(json: j["period"])
        previous = ConversionPeriod(json: j["previous"])
        steps = j["steps"].array.map(FunnelStep.init(json:))
        overall = ConversionOverall(json: j["overall"])
        byDevice = j["byDevice"].array.map(ConversionBreakdown.init(json:))
        byLang = j["byLang"].array.map(ConversionBreakdown.init(json:))
        bySource = j["bySource"].array.map(ConversionBreakdown.init(json:))
        byCampaign = j["byCampaign"].array.map(ConversionBreakdown.init(json:))
        scrollDepth = j["scrollDepth"].array.map(ConversionRank.init(json:))
        sections = j["sections"].array.map(ConversionRank.init(json:))
        ctaClicks = j["ctaClicks"].array.map(ConversionRank.init(json:))
        faqOpens = j["faqOpens"].array.map(ConversionRank.init(json:))
        planInteractions = j["planInteractions"].array.map(ConversionRank.init(json:))
        coupon = j["coupon"].array.map(ConversionRank.init(json:))
        checkoutErrors = j["checkoutErrors"].array.map(ConversionRank.init(json:))
        checkoutClose = j["checkoutClose"].array.map(ConversionRank.init(json:))
        let tta = j["timeToAction"]
        timeToBuy = tta["view_buy"].array.map(ConversionRank.init(json:))
        timeToOpen = tta["form_open"].array.map(ConversionRank.init(json:))
        timeToSubmit = tta["form_submit"].array.map(ConversionRank.init(json:))
        timeToPay = j["timeToPay"].array.map(ConversionRank.init(json:))
        daily = j["daily"].array.map(ConversionDay.init(json:))
        payments = j["payments"].isObject ? PaymentsReport(json: j["payments"]) : nil
        paymentsBySource = j["paymentsBySource"].array.map(PaymentSource.init(json:))
    }

    /// Brak jakichkolwiek zdarzeń lejka w okresie.
    var isEmpty: Bool { steps.allSatisfy { $0.count == 0 } }
}

// MARK: - Ruch i źródła

struct VisitDay: Hashable, Sendable, Identifiable {
    var date: String
    var views: Int
    var unique: Int

    var id: String { date }
    var day: Date? { JSONDate.parse(date) }

    init(json j: JSON) {
        date = j["date"].str
        views = j["views"].int ?? 0
        unique = j["unique"].int ?? 0
    }
}

/// Wejścia / zamówienia / przychód dla kanału, źródła albo kampanii.
struct SourceAgg: Hashable, Sendable, Identifiable {
    var name: String
    var sub: String
    var sessions: Int
    var orders: Int
    var pln: Int
    var eur: Int

    var id: String { "\(name)|\(sub)" }

    init(name: String, sub: String, json j: JSON) {
        self.name = name
        self.sub = sub
        sessions = j["sessions"].int ?? 0
        orders = j["orders"].int ?? 0
        pln = j["pln"].int ?? 0
        eur = j["eur"].int ?? 0
    }

    /// „1 234 zł + 56 €” (bez groszy, jak w desktopie).
    var revenueText: String {
        var parts: [String] = []
        if pln != 0 { parts.append("\(Fmt.int(Int((Double(pln) / 100).rounded())))\(Fmt.nbsp)zł") }
        if eur != 0 { parts.append("\(Fmt.int(Int((Double(eur) / 100).rounded())))\(Fmt.nbsp)€") }
        return parts.isEmpty ? "—" : parts.joined(separator: " + ")
    }

    var conversionText: String {
        if sessions == 0 { return orders > 0 ? "—" : "0%" }
        return Fmt.pct(Double(orders) / Double(sessions) * 100)
    }
}

struct VisitSources: Hashable, Sendable {
    var channels: [SourceAgg]
    var top: [SourceAgg]
    var campaigns: [SourceAgg]
    var totalOrders: Int
    var unattributed: Int

    init(json j: JSON) {
        channels = j["channels"].array.map { SourceAgg(name: $0["label"].str, sub: "", json: $0) }
        top = j["top"].array.map { SourceAgg(name: $0["source"].str, sub: $0["label"].str, json: $0) }
        campaigns = j["campaigns"].array.map { SourceAgg(name: $0["campaign"].str, sub: $0["source"].str, json: $0) }
        totalOrders = j["totalOrders"].int ?? 0
        unattributed = j["unattributed"].int ?? 0
    }
}

struct MkNamedCount: Hashable, Sendable, Identifiable {
    var name: String
    var count: Int
    var id: String { name }
}

struct VisitsReport: JSONModel, Hashable {
    var totalViews: Int
    var uniqueVisitors: Int
    var todayViews: Int
    var todayUnique: Int
    var yesterdayViews: Int
    var avgDailyViews: Int
    var daily: [VisitDay]
    var topPages: [MkNamedCount]
    var referrers: [MkNamedCount]
    var mobile: Int
    var desktop: Int
    /// 24 godziny (0–23).
    var hourly: [MkNamedCount]
    var byDomain: [MkNamedCount]
    var sources: VisitSources?

    init(json j: JSON) {
        let o = j["overview"]
        totalViews = o["totalViews"].int ?? 0
        uniqueVisitors = o["uniqueVisitors"].int ?? 0
        todayViews = o["todayViews"].int ?? 0
        todayUnique = o["todayUnique"].int ?? 0
        yesterdayViews = o["yesterdayViews"].int ?? 0
        avgDailyViews = o["avgDailyViews"].int ?? 0
        daily = j["daily"].array.map(VisitDay.init(json:))
        topPages = j["topPages"].array.map { MkNamedCount(name: $0["page"].str, count: $0["views"].int ?? 0) }
        referrers = j["referrers"].array.map { MkNamedCount(name: $0["source"].str, count: $0["count"].int ?? 0) }
        mobile = j["devices"]["mobile"].int ?? 0
        desktop = j["devices"]["desktop"].int ?? 0
        hourly = j["hourly"].array.map { MkNamedCount(name: String($0["hour"].int ?? 0), count: $0["count"].int ?? 0) }
        byDomain = j["byDomain"].array.map { MkNamedCount(name: $0["domain"].str, count: $0["views"].int ?? 0) }
        sources = j["sources"].isObject ? VisitSources(json: j["sources"]) : nil
    }
}

// MARK: - Etykiety (jak w desktopie)

enum MarketingLabels {
    static func map(_ table: [(String, String)], _ key: String) -> String {
        table.first { $0.0 == key }?.1 ?? key
    }

    static let sections: [(String, String)] = [
        ("jak-dziala", "Jak to działa"), ("przedmioty", "Przedmioty"), ("hardware", "Parametry urządzenia"),
        ("galeria", "Galeria"), ("opinie", "Opinie"), ("wypozyczenie", "Wypożyczenie"), ("faq", "FAQ"),
    ]
    static let ctas: [(String, String)] = [
        ("hero_buy", "Hero — Zamów"), ("hero_how", "Hero — Jak to działa"), ("hero_rent", "Hero — Wypożycz"),
        ("nav_rent", "Menu — Wypożycz"), ("rental_go", "Wypożyczenie — przejdź"), ("rental_buy", "Wypożyczenie — kup"),
        ("footer_buy", "Stopka — Zamów"), ("buy_order", "Sekcja zakupu — Zamów"), ("buy_cart", "Sekcja zakupu — do koszyka"),
        ("sticky", "Pasek „Zamów” (mobile)"),
    ]
    static let errors: [(String, String)] = [
        ("pickup_point", "Paczkomat nie wybrany"), ("address", "Błędny lub niepełny adres"), ("region", "Region / województwo"),
        ("personalize_code", "Kod AI (personalizacja)"), ("personalize_name", "Imię na etykiecie"),
        ("personalize_consent", "Brak zgody na personalizację"), ("server", "Błąd serwera"), ("connection", "Błąd połączenia"),
        ("coupon_rejected", "Kupon odrzucony"), ("payment_failed", "Płatność nieudana"),
    ]
    static let closes: [(String, String)] = [
        ("form", "Na formularzu"), ("map", "Na mapie punktów odbioru"), ("payment", "Na wyborze płatności"),
        ("processing", "W trakcie przetwarzania"), ("error", "Na ekranie błędu"), ("success", "Po zakupie (sukces)"),
        ("pending", "Płatność oczekuje"),
    ]
    static let coupons: [(String, String)] = [
        ("ok", "Kod poprawny"), ("invalid", "Kod nieprawidłowy"), ("rejected", "Odrzucony przy płatności"), ("error", "Błąd połączenia"),
    ]
    static let times: [(String, String)] = [
        ("lt10s", "< 10 s"), ("10-30s", "10–30 s"), ("30-60s", "30–60 s"), ("1-3m", "1–3 min"), ("3-10m", "3–10 min"),
        ("gt10m", "> 10 min"), ("lt5m", "< 5 min"), ("5-30m", "5–30 min"), ("30m-2h", "30 min – 2 h"),
        ("2-24h", "2–24 godz."), ("gt24h", "> 24 godz."),
    ]
    static let devices: [(String, String)] = [("mobile", "Telefon"), ("desktop", "Komputer"), ("unknown", "Nieznane")]
    static let channels: [(String, String)] = [
        ("search", "Wyszukiwarka"), ("paid", "Reklamy płatne"), ("social", "Social media"), ("email", "E-mail"),
        ("ai", "Asystenci AI"), ("referral", "Strony polecające"), ("direct", "Wejście bezpośrednie"), ("unknown", "Nieznane"),
    ]
    static let langs: [(String, String)] = [
        ("pl", "Polski"), ("en", "Angielski"), ("de", "Niemiecki"), ("cs", "Czeski"), ("sk", "Słowacki"), ("lt", "Litewski"),
        ("be", "Białoruski"), ("es", "Hiszpański"), ("pt", "Portugalski"), ("fr", "Francuski"), ("it", "Włoski"), ("?", "Brak języka"),
    ]

    static func channel(_ key: String) -> String { map(channels, key) }

    static func plan(_ key: String) -> String {
        if key.hasPrefix("qty_") { return "Ilość: \(key.dropFirst(4)) szt." }
        switch key {
        case "country_pl": return "Kraj dostawy: Polska"
        case "country_intl": return "Kraj dostawy: zagranica"
        case "coupon_toggle": return "Otwarcie pola kuponu"
        default: return key
        }
    }

    static func page(_ page: String) -> String {
        page == "/" ? "/ (Strona główna)" : page
    }
}

// MARK: - Generator linków UTM (jak `UtmBuilder` w Rust)

enum UTMLink {
    static let presets: [(label: String, source: String, medium: String)] = [
        ("TikTok", "tiktok", "social"), ("Instagram", "instagram", "social"), ("YouTube", "youtube", "video"),
        ("Facebook", "facebook", "social"), ("Newsletter", "newsletter", "email"), ("Reklama Google", "google", "cpc"),
    ]

    /// Małe litery, bez polskich znaków, wszystko poza a-z0-9 → „-”.
    static func slug(_ v: String) -> String {
        let map: [Character: Character] = ["ą": "a", "ć": "c", "ę": "e", "ł": "l", "ń": "n", "ó": "o", "ś": "s", "ź": "z", "ż": "z"]
        var out = ""
        var lastDash = true
        for ch in v.trimmingCharacters(in: .whitespaces).lowercased() {
            let c = map[ch] ?? ch
            if c.isASCII && (c.isLetter || c.isNumber) {
                out.append(c)
                lastDash = false
            } else if !lastDash {
                out.append("-")
                lastDash = true
            }
        }
        while out.hasSuffix("-") { out.removeLast() }
        return out
    }

    /// Link z parametrami UTM (istniejące `utm_*` są zastępowane); `nil` = zły adres.
    static func build(url: String, source: String, medium: String, campaign: String) -> String? {
        let raw = url.trimmingCharacters(in: .whitespaces)
        guard var comps = URLComponents(string: raw), let scheme = comps.scheme?.lowercased(),
              scheme == "http" || scheme == "https", let host = comps.host, !host.isEmpty
        else { return nil }
        var items = comps.queryItems ?? []
        for (key, value) in [("utm_source", slug(source)), ("utm_medium", slug(medium)), ("utm_campaign", slug(campaign))] {
            if value.isEmpty { continue }
            if let i = items.firstIndex(where: { $0.name == key }) {
                items[i].value = value
                var seen = false
                items.removeAll { item in
                    guard item.name == key else { return false }
                    defer { seen = true }
                    return seen
                }
            } else {
                items.append(URLQueryItem(name: key, value: value))
            }
        }
        comps.queryItems = items.isEmpty ? nil : items
        if comps.path.isEmpty { comps.path = "/" }
        return comps.string
    }
}
