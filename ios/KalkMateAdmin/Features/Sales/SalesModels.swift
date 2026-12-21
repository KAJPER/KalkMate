import Foundation

/// Modele sekcji „Sprzedaż” (Wypożyczenia, Kupony, Program partnerski, Sklep, Magazyn,
/// Licencje). Kształty jak w `website/src/app/api/admin/*` i odpowiednikach Rust
/// (`tools/kalkmate-admin-rs/crates/pages-{extra,catalog,shop}`). Przestrzeń nazw
/// `Sales`, żeby nie kolidować z modelami innych grup.
enum Sales {}

// MARK: - Wypożyczenia (GET /api/admin/rentals)

extension Sales {
    /// Pozycja cennika obciążeń (website/src/lib/content/rentalCharges.ts).
    struct ChargeItem: Identifiable, Hashable, Sendable {
        var id: String
        var label: String
        /// Grosze.
        var price: Int
        /// „” = pozycja jednorazowa (ilość zawsze 1), inaczej jednostka („szt.”, „dzień”…).
        var unit: String
        /// Tylko dla najmów zawartych od `chargesSince`.
        var newTermsOnly: Bool
    }

    /// Cennik i obowiązek zwrotu „w komplecie” obowiązują najmy zawarte od tej daty.
    static let chargesSince = "2026-12-09"
    /// Cena nowego egzemplarza — limit sumy opłat za braki i uszkodzenia.
    static let chargesCap = 69_900
    static let maxChargePhotos = 8

    static let chargeItems: [ChargeItem] = [
        ChargeItem(id: "box", label: "Brak oryginalnego pudełka", price: 3000, unit: "", newTermsOnly: true),
        ChargeItem(id: "manual", label: "Brak instrukcji obsługi", price: 1000, unit: "", newTermsOnly: true),
        ChargeItem(id: "cable", label: "Brak kabla USB-C", price: 2500, unit: "", newTermsOnly: false),
        ChargeItem(id: "screw", label: "Brak śrubki obudowy", price: 1000, unit: "szt.", newTermsOnly: false),
        ChargeItem(id: "cleaning", label: "Czyszczenie silnie zabrudzonego kalkulatora", price: 3000, unit: "", newTermsOnly: true),
        ChargeItem(id: "opened", label: "Rozkręcenie obudowy (sprawdzenie i ponowne złożenie)", price: 5000, unit: "", newTermsOnly: false),
        ChargeItem(id: "scratches", label: "Głębokie rysy lub obicia obudowy (wymiana panelu)", price: 8000, unit: "panel", newTermsOnly: false),
        ChargeItem(id: "case", label: "Pęknięta lub złamana obudowa", price: 15000, unit: "", newTermsOnly: false),
        ChargeItem(id: "keyboard", label: "Uszkodzona klawiatura (wymiana membrany)", price: 8000, unit: "", newTermsOnly: false),
        ChargeItem(id: "camera", label: "Uszkodzona kamera", price: 12000, unit: "", newTermsOnly: false),
        ChargeItem(id: "screen", label: "Uszkodzony lub pęknięty ekran", price: 25000, unit: "", newTermsOnly: false),
        ChargeItem(id: "late", label: "Opóźnienie w odesłaniu (od 3. dnia po końcu najmu)", price: 1000, unit: "dzień", newTermsOnly: false),
    ]

    struct ChargeLine: Hashable, Sendable {
        var label: String
        var qty: Int
        var unitGrosze: Int

        init(json: JSON) {
            label = json["label"].str
            qty = json["qty"].int ?? 1
            unitGrosze = json["unitGrosze"].int ?? 0
        }
    }

    /// Obciążenie najemcy (braki, uszkodzenia, opóźnienie) — mail z linkiem P24.
    struct Charge: Identifiable, Hashable, Sendable {
        var id: String
        var lines: [ChargeLine]
        var note: String
        var amount: Int
        /// open | paid | cancelled
        var status: String
        var createdAt: Date?
        var emailedAt: Date?
        var paidAt: Date?
        var paidHow: String

        init(json: JSON) {
            id = json["id"].str
            lines = json["lines"].array.map(ChargeLine.init(json:))
            note = json["note"].str
            amount = json["amountGrosze"].int ?? 0
            status = json["status"].string ?? "open"
            createdAt = json["createdAt"].date
            emailedAt = json["emailedAt"].date
            paidAt = json["paidAt"].date
            paidHow = json["paidHow"].str
        }

        var isOpen: Bool { status == "open" }

        var linesText: String {
            lines.map { $0.qty > 1 ? "\($0.label) ×\($0.qty)" : $0.label }.joined(separator: ", ")
        }

        var statusBadge: (String, Tone) {
            switch status {
            case "paid": return ("zapłacone", .success)
            case "cancelled": return ("anulowane", .neutral)
            default: return ("niezapłacone", .warning)
            }
        }

        var paidManually: Bool { paidHow.hasPrefix("ręcznie") }
    }

    struct Rental: Identifiable, Hashable, Sendable {
        var id: String
        var rentalNumber: String
        /// pending | paid | active | returned | cancelled
        var status: String
        var days: Int
        var fee: Int
        var deposit: Int
        var customerName: String
        var customerEmail: String
        var customerPhone: String
        var addressStreet: String
        var addressPostcode: String
        var addressCity: String
        var pickupPoint: String
        var pickupPointAddress: String
        var orderId: String?
        var deviceId: String?
        /// Device ID wpisany, zanim kalkulator się zarejestrował — serwer przypisze go sam.
        var pendingDeviceId: String?
        var startAt: Date?
        var endAt: Date?
        var pickedUpAt: Date?
        var createdAt: Date?
        /// Surowa data utworzenia (porównanie z `chargesSince` jak w Rust).
        var createdAtRaw: String
        var paidAt: Date?
        var returnedAt: Date?
        var depositRefundedAt: Date?
        var notes: String
        var identityStatus: String
        var identityName: String
        var charges: [Charge]

        init(json: JSON) {
            id = json["id"].str
            rentalNumber = json["rentalNumber"].str
            status = json["status"].str
            days = json["days"].int ?? 0
            fee = json["feeGrosze"].int ?? 0
            deposit = json["depositGrosze"].int ?? 0
            customerName = json["customerName"].str
            customerEmail = json["customerEmail"].str
            customerPhone = json["customerPhone"].str
            addressStreet = json["addressStreet"].str
            addressPostcode = json["addressPostcode"].str
            addressCity = json["addressCity"].str
            pickupPoint = json["pickupPoint"].str
            pickupPointAddress = json["pickupPointAddress"].str
            orderId = json["orderId"].string
            deviceId = json["deviceId"].string
            pendingDeviceId = json["pendingDeviceId"].string
            startAt = json["startAt"].date
            endAt = json["endAt"].date
            pickedUpAt = json["pickedUpAt"].date
            createdAt = json["createdAt"].date
            createdAtRaw = json["createdAt"].str
            paidAt = json["paidAt"].date
            returnedAt = json["returnedAt"].date
            depositRefundedAt = json["depositRefundedAt"].date
            notes = json["notes"].str
            identityStatus = json["identityStatus"].str
            identityName = json["identityName"].str
            charges = json["charges"].array.map(Charge.init(json:))
        }

        var openCharges: [Charge] { charges.filter(\.isOpen) }
        var openChargesTotal: Int { openCharges.reduce(0) { $0 + $1.amount } }

        func isOverdue(now: Date = Date()) -> Bool {
            guard status == "active", let end = endAt else { return false }
            return end < now
        }

        /// Pozostałe dni (ujemne po terminie) — jak `Math.ceil` w WWW.
        func daysLeft(now: Date = Date()) -> Int? {
            guard let end = endAt else { return nil }
            return Int((end.timeIntervalSince(now) / 86_400).rounded(.up))
        }

        var depositDue: Bool { status == "returned" && depositRefundedAt == nil && deposit > 0 }

        var depositRefundable: Bool {
            (status == "returned" || status == "cancelled") && depositRefundedAt == nil && deposit > 0
        }

        func needsWork(now: Date = Date()) -> Bool {
            status == "paid" || isOverdue(now: now) || depositDue || !openCharges.isEmpty
        }

        /// Najem sprzed zmiany regulaminu — pudełko, instrukcja i czyszczenie nie do doliczenia.
        var oldTerms: Bool {
            guard createdAtRaw.count >= 10 else { return false }
            return String(createdAtRaw.prefix(10)) < Sales.chargesSince
        }

        var canAssign: Bool { status == "paid" || status == "active" }
        var canCharge: Bool { ["active", "returned", "cancelled"].contains(status) && deviceId != nil }
        var canCancel: Bool { ["pending", "paid", "active"].contains(status) }

        var address: String {
            let city = [addressPostcode, addressCity].filter { !$0.isEmpty }.joined(separator: " ")
            return [addressStreet, city].filter { !$0.isEmpty }.joined(separator: ", ")
        }

        static func statusBadge(_ s: String) -> (String, Tone) {
            switch s {
            case "pending": return ("Nieopłacone", .neutral)
            case "paid": return ("Do wysłania", .warning)
            case "active": return ("U klienta", .info)
            case "returned": return ("Zwrócone", .success)
            case "cancelled": return ("Anulowane", .danger)
            default: return ("—", .neutral)
            }
        }

        static func identityBadge(_ s: String) -> (String, Tone)? {
            switch s {
            case "pending": return ("weryfikacja w toku", .neutral)
            case "approved": return ("tożsamość potwierdzona", .success)
            case "declined": return ("weryfikacja odrzucona", .danger)
            case "mismatch": return ("dane z dowodu niezgodne", .danger)
            case "review": return ("weryfikacja do sprawdzenia", .warning)
            default: return nil
            }
        }
    }

    struct RentalPlan: Hashable, Sendable {
        var id: String
        var days: Int
        var fee: Int
        var label: String
    }

    struct RentalsResponse: JSONModel {
        var rentals: [Rental]
        var plans: [RentalPlan]
        var deposit: Int
        var bufferDays: Int

        init(json: JSON) {
            rentals = json["rentals"].array.map(Rental.init(json:))
            let config = json["config"]
            plans = config["plans"].array.map {
                RentalPlan(id: $0["id"].str, days: $0["days"].int ?? 0, fee: $0["feeGrosze"].int ?? 0, label: $0["label"].str)
            }
            deposit = config["deposit"].int ?? 0
            bufferDays = config["bufferDays"].int ?? 0
        }
    }

    /// „12,50” / „12.5” → grosze (0 przy błędzie).
    static func parseZl(_ s: String) -> Int {
        let t = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard let v = Double(t), v.isFinite else { return 0 }
        return max(0, Int((v * 100).rounded()))
    }
}

// MARK: - Kupony (GET /api/admin/coupons)

extension Sales {
    struct CouponCurrency: Hashable, Sendable {
        var code: String
        var revenue: Int
        var discount: Int
    }

    struct CouponStats: Hashable, Sendable {
        var paid: Int
        var unpaid: Int
        var lastUsed: Date?
        var currencies: [CouponCurrency]

        init(json: JSON) {
            paid = json["paidOrders"].int ?? 0
            unpaid = json["unpaidOrders"].int ?? 0
            lastUsed = json["lastUsedAt"].date
            currencies = (json["byCurrency"].object ?? [:])
                .map { CouponCurrency(code: $0.key, revenue: $0.value["revenueCents"].int ?? 0, discount: $0.value["discountCents"].int ?? 0) }
                .sorted { $0.code < $1.code }
        }

        var revenueText: String {
            let pln = currencies.first { $0.code.lowercased() == "pln" }?.revenue ?? 0
            let eur = currencies.first { $0.code.lowercased() == "eur" }?.revenue ?? 0
            return Fmt.moneyPair(pln: pln, eur: eur)
        }

        var discountText: String {
            let pln = currencies.first { $0.code.lowercased() == "pln" }?.discount ?? 0
            let eur = currencies.first { $0.code.lowercased() == "eur" }?.discount ?? 0
            return Fmt.moneyPair(pln: pln, eur: eur)
        }
    }

    struct Coupon: Identifiable, Hashable, Sendable {
        var id: String
        var code: String
        var isPercent: Bool
        /// Procent (1–100) albo grosze.
        var value: Int
        var active: Bool
        var maxUses: Int?
        var used: Int
        /// „RRRR-MM-DD” (ostatni dzień ważności).
        var expiresAt: String?
        var createdAt: Date?
        /// Kod osobisty (flow mailingowy) — działa tylko dla tego adresu.
        var email: String?
        /// Źródło kodu osobistego (id flow).
        var source: String?
        var stats: CouponStats?

        init(json: JSON, stats: JSON = .null) {
            id = json["id"].str
            code = json["code"].str
            isPercent = json["type"].str != "fixed"
            value = json["value"].int ?? 0
            active = json["active"].bool ?? false
            maxUses = json["maxUses"].int
            used = json["usedCount"].int ?? 0
            expiresAt = json["expiresAt"].string.map { String($0.prefix(10)) }
            createdAt = json["createdAt"].date
            email = json["email"].string
            source = json["source"].string
            // Klucze `stats` to kody kuponów — dokładne dopasowanie (bez normalizacji klucza).
            if let s = stats.object?[code], s.isObject {
                self.stats = CouponStats(json: s)
            } else {
                self.stats = nil
            }
        }

        var describe: String {
            if isPercent { return "-\(value)%" }
            let zl = Fmt.money(value, "pln")
            return "-" + zl.replacingOccurrences(of: ",00", with: "")
        }

        func expired(now: Date = Date()) -> Bool {
            guard let e = expiresAt, let day = JSONDate.parse(e) else { return false }
            var cal = Calendar(identifier: .gregorian)
            cal.timeZone = Fmt.warsaw
            guard let end = cal.date(byAdding: DateComponents(day: 1, second: -1), to: cal.startOfDay(for: day)) else { return false }
            return now > end
        }

        var usedUp: Bool {
            guard let m = maxUses else { return false }
            return used >= m
        }

        var isPersonal: Bool { email != nil || source != nil }

        func statusBadge(now: Date = Date()) -> (String, Tone) {
            if !active { return ("wyłączony", .neutral) }
            if expired(now: now) { return ("wygasł", .warning) }
            if usedUp { return ("wyczerpany", .warning) }
            return ("aktywny", .success)
        }

        var usesText: String {
            if let m = maxUses { return "\(used)/\(m)" }
            return "\(used)/∞"
        }
    }

    struct CouponsResponse: JSONModel {
        var coupons: [Coupon]

        init(json: JSON) {
            let stats = json["stats"]
            coupons = json["coupons"].array.map { Coupon(json: $0, stats: stats) }
        }
    }

    /// Walidacja formularza kuponu (te same reguły co serwer i desktop) → ciało `POST`.
    static func couponBody(code: String, percent: Bool, value: String, maxUses: String, expires: Date?) -> Result<JSON, APIError> {
        let c = code.trimmingCharacters(in: .whitespaces).uppercased()
        if c.count < 3 { return .failure(.message("Kod musi mieć min. 3 znaki.")) }
        let allowed = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
        if !c.allSatisfy({ allowed.contains($0) }) { return .failure(.message("Kod: tylko A-Z, 0-9, - i _.")) }
        guard let v = Double(value.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")), v.isFinite else {
            return .failure(.message("Podaj wartość rabatu jako liczbę."))
        }
        if v <= 0 { return .failure(.message("Wartość musi być większa od 0.")) }
        if percent && !(1...100).contains(Int(v.rounded())) { return .failure(.message("Procent musi być w zakresie 1–100.")) }
        if !percent && (v * 100).rounded() < 1 { return .failure(.message("Kwota musi być większa od 0.")) }
        var body: [String: JSON] = [
            "code": .string(c),
            "type": .string(percent ? "percent" : "fixed"),
            "value": .number(v),
            "maxUses": .null,
            "expiresAt": .null,
        ]
        let m = maxUses.trimmingCharacters(in: .whitespaces)
        if !m.isEmpty {
            guard let n = Int(m), n > 0 else { return .failure(.message("Limit użyć musi być liczbą całkowitą od 1.")) }
            body["maxUses"] = .number(Double(n))
        }
        if let expires {
            body["expiresAt"] = .string(Sales.isoDay(expires))
        }
        return .success(.object(body))
    }

    /// Data → „RRRR-MM-DD” (czas polski).
    static func isoDay(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = Fmt.warsaw
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }

    /// Data → „RRRR-MM-DD GG:MM” (czas polski) — format pól `*Local` banerów.
    static func warsawLocal(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = Fmt.warsaw
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return f.string(from: d)
    }
}

// MARK: - Program partnerski (GET /api/admin/affiliates)

extension Sales {
    struct AffiliateTier: Hashable, Sendable {
        var key: String
        var minUnits: Int
        var pct: Int

        var name: String { Sales.tierName(key) }
    }

    /// lib/affiliates.ts AFFILIATE_TIERS.
    static let affiliateTiers: [AffiliateTier] = [
        AffiliateTier(key: "start", minUnits: 0, pct: 5),
        AffiliateTier(key: "bronze", minUnits: 3, pct: 7),
        AffiliateTier(key: "silver", minUnits: 10, pct: 9),
        AffiliateTier(key: "gold", minUnits: 25, pct: 11),
        AffiliateTier(key: "diamond", minUnits: 50, pct: 13),
    ]

    static func tierName(_ key: String) -> String {
        switch key {
        case "start": return "Start"
        case "bronze": return "Brąz"
        case "silver": return "Srebro"
        case "gold": return "Złoto"
        case "diamond": return "Diament"
        default: return key
        }
    }

    static func nextTier(units: Int) -> AffiliateTier? {
        affiliateTiers.first { $0.minUnits > units }
    }

    struct Affiliate: Identifiable, Hashable, Sendable {
        var id: String { code }
        var code: String
        var userId: String
        var email: String?
        var active: Bool
        var units: Int
        var earned: Int
        var paidOut: Int
        var available: Int
        var pending: Int
        var tierKey: String
        var tierPct: Int

        init(json: JSON) {
            code = json["code"].str
            userId = json["userId"].str
            email = json["email"].string
            active = json["active"].bool ?? false
            units = json["units"].int ?? 0
            earned = json["earnedCents"].int ?? 0
            paidOut = json["paidOutCents"].int ?? 0
            available = json["availableCents"].int ?? 0
            pending = json["pendingCents"].int ?? 0
            tierKey = json["tier"]["key"].string ?? "start"
            tierPct = json["tier"]["pct"].int ?? 0
        }

        var who: String { email ?? userId }
    }

    struct Payout: Identifiable, Hashable, Sendable {
        var id: String
        var userId: String
        var email: String?
        /// „cash” albo „tokens”.
        var kind: String
        var amount: Int
        var tokens: Int?
        /// requested | paid | rejected | done
        var status: String
        var iban: String
        var holder: String
        var createdAt: Date?
        var processedAt: Date?
        var note: String

        init(json: JSON) {
            id = json["id"].str
            userId = json["userId"].str
            email = json["email"].string
            kind = json["kind"].string ?? "cash"
            amount = json["amountCents"].int ?? 0
            tokens = json["tokens"].int
            status = json["status"].str
            iban = json["iban"].str
            holder = json["holder"].str
            createdAt = json["createdAt"].date
            processedAt = json["processedAt"].date
            note = json["note"].str
        }

        var isTodo: Bool { kind == "cash" && status == "requested" }
        var who: String { email ?? userId }

        var statusBadge: (String, Tone) {
            switch status {
            case "requested": return ("do wypłaty", .warning)
            case "paid": return ("wypłacone", .success)
            case "rejected": return ("odrzucone", .danger)
            case "done": return (kind == "tokens" ? "wymienione na tokeny" : "zrealizowane", .info)
            default: return (status.isEmpty ? "—" : status, .neutral)
            }
        }
    }

    struct AffiliatesResponse: JSONModel {
        var affiliates: [Affiliate]
        var payouts: [Payout]

        init(json: JSON) {
            affiliates = json["affiliates"].array.map(Affiliate.init(json:))
            payouts = json["payouts"].array.map(Payout.init(json:))
        }
    }

    /// „PL61 1090 1014 …” (grupy po 4).
    static func groupIBAN(_ iban: String) -> String {
        let compact = iban.filter { !$0.isWhitespace }
        var out: [String] = []
        var cur = ""
        for ch in compact {
            cur.append(ch)
            if cur.count == 4 { out.append(cur); cur = "" }
        }
        if !cur.isEmpty { out.append(cur) }
        return out.joined(separator: " ")
    }

    /// Maska: zostaje pierwsza i ostatnia grupa, środek „•••• ••••”.
    static func maskIBAN(_ iban: String) -> String {
        let groups = groupIBAN(iban).split(separator: " ").map(String.init)
        guard groups.count > 2, let first = groups.first, let last = groups.last else { return groupIBAN(iban) }
        let middle = Array(repeating: "••••", count: min(2, groups.count - 2))
        return ([first] + middle + [last]).joined(separator: " ")
    }
}

// MARK: - Sklep: cena (GET/PUT /api/admin/shop/price) i banery (/api/admin/banners)

extension Sales {
    struct PriceChange: Identifiable, Hashable, Sendable {
        var id: String
        var changedAt: Date?
        var oldPln: Int
        var oldEur: Int
        var newPln: Int
        var newEur: Int
        var actor: String
        var reason: String

        init(json: JSON) {
            id = json["id"].str
            changedAt = json["changedAt"].date
            oldPln = json["old"]["pln"].int ?? 0
            oldEur = json["old"]["eur"].int ?? 0
            newPln = json["new"]["pln"].int ?? 0
            newEur = json["new"]["eur"].int ?? 0
            actor = json["actor"].str
            reason = json["reason"].str
        }
    }

    struct ShopPrice: JSONModel, Hashable {
        var pln: Int
        var eur: Int
        var defaultPln: Int
        var defaultEur: Int
        var min: Int
        var max: Int
        var history: [PriceChange]
        var changed: Bool

        init(json: JSON) {
            pln = json["cents"]["pln"].int ?? 0
            eur = json["cents"]["eur"].int ?? 0
            defaultPln = json["defaults"]["pln"].int ?? 69_900
            defaultEur = json["defaults"]["eur"].int ?? 16_900
            min = json["min"].int ?? 100
            max = json["max"].int ?? 1_000_000
            history = json["history"].array.map(PriceChange.init(json:))
            changed = json["changed"].bool ?? false
        }
    }

    struct Banner: Identifiable, Hashable, Sendable {
        var id: String
        var textPl: String
        var textEn: String
        var textDe: String
        var linkUrl: String
        var labelPl: String
        var labelEn: String
        var labelDe: String
        var tone: String
        var bg: String
        var fg: String
        var startsAt: Date?
        var endsAt: Date?
        var startsAtLocal: String
        var endsAtLocal: String
        var active: Bool
        var priority: Int
        var dismissible: Bool
        var couponCode: String
        var pages: String
        /// live | scheduled | expired | disabled
        var status: String
        var updatedAt: Date?

        init(json: JSON) {
            id = json["id"].str
            textPl = json["text"]["pl"].str
            textEn = json["text"]["en"].str
            textDe = json["text"]["de"].str
            linkUrl = json["linkUrl"].str
            labelPl = json["linkLabel"]["pl"].str
            labelEn = json["linkLabel"]["en"].str
            labelDe = json["linkLabel"]["de"].str
            tone = json["tone"].string ?? "brand"
            bg = json["bg"].str
            fg = json["fg"].str
            startsAt = json["startsAt"].date
            endsAt = json["endsAt"].date
            startsAtLocal = json["startsAtLocal"].str
            endsAtLocal = json["endsAtLocal"].str
            active = json["active"].bool ?? false
            priority = json["priority"].int ?? 0
            dismissible = json["dismissible"].bool ?? true
            couponCode = json["couponCode"].str
            pages = json["pages"].string ?? "all"
            status = json["status"].string ?? (active ? "live" : "disabled")
            updatedAt = json["updatedAt"].date
        }

        static func statusBadge(_ s: String) -> (String, Tone) {
            switch s {
            case "live": return ("na stronie", .success)
            case "scheduled": return ("zaplanowany", .info)
            case "expired": return ("zakończony", .neutral)
            default: return ("wyłączony", .neutral)
            }
        }
    }

    struct BannersResponse: JSONModel {
        var banners: [Banner]
        var tones: [String]
        /// Klucz palety → „#RRGGBB”.
        var palette: [String: String]
        /// Ton → (tło, tekst) „#RRGGBB”.
        var toneColors: [String: (bg: String, fg: String)]
        var pages: [String]
        var maxText: Int
        var maxLabel: Int
        var maxBanners: Int

        init(json: JSON) {
            banners = json["banners"].array.map(Banner.init(json:))
            let t = json["tones"].array.compactMap(\.string)
            tones = t.isEmpty ? ["brand", "info", "success", "warning", "danger"] : t
            var pal: [String: String] = [:]
            for (k, v) in json["palette"].object ?? [:] { if let s = v.string { pal[k] = s } }
            palette = pal.isEmpty ? Sales.defaultPalette : pal
            var tc: [String: (bg: String, fg: String)] = [:]
            for (k, v) in json["toneColors"].object ?? [:] { tc[k] = (v["bg"].str, v["fg"].str) }
            toneColors = tc.isEmpty ? Sales.defaultToneColors : tc
            let p = json["pages"].array.compactMap(\.string)
            pages = p.isEmpty ? ["all", "home"] : p
            maxText = json["limits"]["text"].int ?? 200
            maxLabel = json["limits"]["label"].int ?? 60
            maxBanners = json["limits"]["banners"].int ?? 50
        }

        func colors(for b: Banner) -> (bg: String, fg: String) {
            if !b.bg.isEmpty, !b.fg.isEmpty, let bg = palette[b.bg], let fg = palette[b.fg] { return (bg, fg) }
            return toneColors[b.tone] ?? ("#D8FF3D", "#0B0B0B")
        }
    }

    static let defaultPalette: [String: String] = [
        "lime": "#D8FF3D", "ink": "#0B0B0B", "cream": "#F2EDE3", "white": "#FFFFFF", "blue": "#2563EB",
        "green": "#16A34A", "amber": "#F59E0B", "red": "#DC2626", "purple": "#7C3AED", "pink": "#DB2777",
    ]

    static let defaultToneColors: [String: (bg: String, fg: String)] = [
        "brand": ("#D8FF3D", "#0B0B0B"), "info": ("#2563EB", "#FFFFFF"), "success": ("#16A34A", "#FFFFFF"),
        "warning": ("#F59E0B", "#0B0B0B"), "danger": ("#DC2626", "#FFFFFF"),
    ]

    static func toneName(_ t: String) -> String {
        switch t {
        case "brand": return "Marka (limonkowy)"
        case "info": return "Informacja (niebieski)"
        case "success": return "Sukces (zielony)"
        case "warning": return "Uwaga (pomarańczowy)"
        case "danger": return "Pilne (czerwony)"
        default: return t
        }
    }

    static func paletteName(_ k: String) -> String {
        switch k {
        case "lime": return "Limonkowy"
        case "ink": return "Czarny"
        case "cream": return "Kremowy"
        case "white": return "Biały"
        case "blue": return "Niebieski"
        case "green": return "Zielony"
        case "amber": return "Bursztynowy"
        case "red": return "Czerwony"
        case "purple": return "Fioletowy"
        case "pink": return "Różowy"
        default: return k
        }
    }
}

// MARK: - Magazyn (GET /api/admin/inventory, /movements, /plan, /stock-notify)

extension Sales {
    /// Wiersz sklepu (gotowe kalkulatory) — nie do usunięcia.
    static let stockId = "kalkmate-v1-stock"

    struct InventoryItem: Identifiable, Hashable, Sendable {
        var id: String
        var name: String
        var count: Int
        var notes: String
        var updatedAt: Date?
        /// component | product | other
        var kind: String
        var perUnit: Int
        var required: Bool
        var minAlert: Int?

        init(json: JSON) {
            id = json["id"].str
            name = json["name"].str
            count = json["count"].int ?? 0
            notes = json["notes"].str
            updatedAt = json["updatedAt"].date
            kind = json["kind"].string ?? "other"
            perUnit = max(1, json["perUnit"].int ?? 1)
            required = json["required"].bool ?? false
            minAlert = json["minAlert"].int
        }

        var isStock: Bool { id == Sales.stockId || kind == "product" }
        var isLow: Bool {
            guard kind == "component", let m = minAlert else { return false }
            return count <= m
        }
    }

    struct InventorySummary: Hashable, Sendable {
        var buildable: Int
        var requiredCount: Int
        var bottleneckName: String
        var limiting: [String]
        var stock: Int?

        init(json: JSON) {
            buildable = json["buildable"].int ?? 0
            requiredCount = json["requiredCount"].int ?? 0
            bottleneckName = json["bottleneck"]["name"].str
            limiting = json["limiting"].array.map { $0["name"].str }
            stock = json["stock"].int
        }
    }

    struct InventoryResponse: JSONModel {
        var items: [InventoryItem]
        var summary: InventorySummary
        var totalUnits: Int

        init(json: JSON) {
            items = json["items"].array.map(InventoryItem.init(json:))
            summary = InventorySummary(json: json["summary"])
            totalUnits = json["stats"]["totalUnits"].int ?? items.reduce(0) { $0 + $1.count }
        }

        var stockItem: InventoryItem? { items.first { $0.id == Sales.stockId } }
        var components: [InventoryItem] { items.filter { $0.kind == "component" } }
        var others: [InventoryItem] { items.filter { $0.kind != "component" && $0.id != Sales.stockId } }
        var lowStock: [InventoryItem] { items.filter(\.isLow) }
    }

    struct Movement: Identifiable, Hashable, Sendable {
        var id: String
        var itemName: String
        var delta: Int
        var countAfter: Int
        /// manual | build | edit
        var reason: String
        var actor: String
        var note: String
        var createdAt: Date?

        init(json: JSON) {
            id = json["id"].str
            itemName = json["itemName"].str
            delta = json["delta"].int ?? 0
            countAfter = json["countAfter"].int ?? 0
            reason = json["reason"].str
            actor = json["actor"].str
            note = json["note"].str
            createdAt = json["createdAt"].date
        }

        var reasonLabel: String {
            switch reason {
            case "build": return "złożenie"
            case "edit": return "korekta"
            default: return "ręcznie"
            }
        }
    }

    struct MovementsResponse: JSONModel {
        var movements: [Movement]
        init(json: JSON) { movements = json["movements"].array.map(Movement.init(json:)) }
    }

    struct StockNotify: JSONModel, Hashable {
        struct Product: Hashable, Sendable {
            var productKey: String
            var pending: Int
            var oldestAt: Date?
        }

        var total: Int
        var products: [Product]

        init(json: JSON) {
            total = json["total"].int ?? 0
            products = json["products"].array.map {
                Product(productKey: $0["productKey"].str, pending: $0["pending"].int ?? 0, oldestAt: $0["oldestAt"].date)
            }
        }
    }

    struct Shortage: Identifiable, Hashable, Sendable {
        var id: String
        var name: String
        var perUnit: Int
        var have: Int
        var need: Int
        var missing: Int

        init(json: JSON) {
            id = json["id"].str
            name = json["name"].str
            perUnit = json["perUnit"].int ?? 1
            have = json["have"].int ?? 0
            need = json["need"].int ?? 0
            missing = json["missing"].int ?? json["short"].int ?? 0
        }
    }

    struct BuildPlan: JSONModel, Hashable {
        var target: Int
        var buildable: Int
        var missing: [Shortage]

        init(json: JSON) {
            target = json["target"].int ?? 0
            buildable = json["buildable"].int ?? 0
            missing = json["missing"].array.map(Shortage.init(json:))
        }

        /// Lista zakupów do schowka.
        var shoppingList: String {
            missing.map { "\($0.name): \($0.missing) szt." }.joined(separator: "\n")
        }
    }
}

// MARK: - Licencje (GET /api/admin/licenses/list, POST /api/admin/licenses)

extension Sales {
    struct License: Identifiable, Hashable, Sendable {
        var id: String
        var code: String
        var description: String
        var isUsed: Bool
        var usedAt: Date?
        var createdAt: Date?
        var usedByEmail: String
        var usedByName: String
        var tokenValue: Int
        var tokensGrantedAt: Date?

        init(json: JSON) {
            id = json["id"].string ?? json["code"].str
            code = json["code"].str
            description = json["description"].str
            isUsed = json["isUsed"].bool ?? false
            usedAt = json["usedAt"].date
            createdAt = json["createdAt"].date
            usedByEmail = json["usedByUser"]["email"].str
            usedByName = json["usedByUser"]["name"].str
            tokenValue = json["tokenValue"].int ?? 0
            tokensGrantedAt = json["tokensGrantedAt"].date
        }

        /// Użyta bez `tokensGrantedAt` = aktywowana jeszcze w starym modelu czasowym.
        var legacyTime: Bool { isUsed && tokensGrantedAt == nil }
        var printable: String { Sales.formatLicense(code) }
    }

    struct LicensesResponse: JSONModel {
        var licenses: [License]
        var total: Int
        var hasMore: Bool
        var countTotal: Int
        var countUsed: Int
        var countUnused: Int

        init(json: JSON) {
            licenses = json["licenses"].array.map(License.init(json:))
            total = json["total"].int ?? licenses.count
            hasMore = json["hasMore"].bool ?? false
            countTotal = json["counts"]["total"].int ?? 0
            countUsed = json["counts"]["used"].int ?? 0
            countUnused = json["counts"]["unused"].int ?? 0
        }
    }

    struct GeneratedLicenses: JSONModel, Hashable {
        var codes: [String]
        var tokenValue: Int

        init(json: JSON) {
            codes = json["codes"].array.compactMap(\.string)
            tokenValue = json["tokenValue"].int ?? 0
        }
    }

    /// Kod na kartkę: wielkie litery w grupach po 4 (lib/licensePdf.ts formatLicenseForPrint).
    /// Stare kody (inny alfabet, znaki `-+=%`) zostają bez zmian.
    static func formatLicense(_ code: String) -> String {
        let alphabet = Set("abcdefghjkmnpqrstuvwxyz23456789")
        guard code.count == 16, code.allSatisfy({ alphabet.contains($0) }) else { return code }
        let up = code.uppercased()
        var out: [String] = []
        var cur = ""
        for ch in up {
            cur.append(ch)
            if cur.count == 4 { out.append(cur); cur = "" }
        }
        if !cur.isEmpty { out.append(cur) }
        return out.joined(separator: " ")
    }

    /// „2 000 000” → „2 mln”.
    static func tokensText(_ n: Int) -> String {
        if n >= 1_000_000, n % 100_000 == 0 { return Fmt.decimal(Double(n) / 1_000_000) + " mln" }
        return Fmt.int(n)
    }
}
