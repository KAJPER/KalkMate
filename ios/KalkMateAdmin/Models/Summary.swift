import Foundation

/// Sprzedaż w okresie: liczba opłaconych zamówień + przychód w PLN i EUR (grosze).
struct SalesBucket: Hashable, Sendable {
    var count: Int?
    var pln: Int
    var eur: Int

    init(count: Int? = nil, pln: Int = 0, eur: Int = 0) {
        self.count = count
        self.pln = pln
        self.eur = eur
    }

    /// Obiekt `{ count|orders|paid, pln|revenuePln, eur|revenueEur }` albo `{ revenue: { pln, eur } }`.
    /// Sama liczba = liczba zamówień.
    init?(json: JSON) {
        switch json {
        case .null:
            return nil
        case .number, .string:
            self.init(count: json.int)
        default:
            let revenue = json.any("revenue", "amount", "total")
            let pln = json.any("pln", "revenuePln", "amountPln", "totalPln").int
                ?? (revenue.isObject ? revenue["pln"].int : revenue.int)
            let eur = json.any("eur", "revenueEur", "amountEur", "totalEur").int
                ?? (revenue.isObject ? revenue["eur"].int : nil)
            self.init(count: json.any("count", "orders", "paid", "n").int, pln: pln ?? 0, eur: eur ?? 0)
        }
    }

    var moneyText: String { Fmt.moneyPair(pln: pln, eur: eur) }
}

/// Konwersja start płatności → opłacone.
struct ConversionStat: Hashable, Sendable {
    var starts: Int?
    var paid: Int?
    /// Procent (0–100).
    var pct: Double?

    init?(json: JSON) {
        switch json {
        case .null:
            return nil
        case .number, .string:
            starts = nil
            paid = nil
            pct = json.double
        default:
            starts = json.any("starts", "paymentStarts", "paymentStart", "started").int
            paid = json.any("paid", "orders").int
            if let p = json.any("pct", "percent", "startToPaidPct", "startToPaid").double {
                pct = p
            } else if let r = json.any("rate", "ratio").double {
                // Ułamek 0–1 → procent.
                pct = r <= 1 ? r * 100 : r
            } else if let s = starts, let p = paid, s > 0 {
                pct = Double(p) * 100 / Double(s)
            } else {
                pct = nil
            }
        }
    }
}

/// Odzyskane przez przypomnienia o płatności.
struct RecoveredStat: Hashable, Sendable {
    var count: Int?
    var pln: Int
    var eur: Int
    var remindersSent: Int?
    var recoveryPct: Double?

    init?(json: JSON) {
        switch json {
        case .null:
            return nil
        case .number, .string:
            count = json.int
            pln = 0
            eur = 0
            remindersSent = nil
            recoveryPct = nil
        default:
            count = json.any("count", "recovered", "orders", "n").int
            let revenue = json.any("revenue", "recoveredRevenue", "amount")
            pln = json.any("pln", "revenuePln").int ?? (revenue.isObject ? revenue["pln"].int : revenue.int) ?? 0
            eur = json.any("eur", "revenueEur").int ?? (revenue.isObject ? revenue["eur"].int : nil) ?? 0
            remindersSent = json["remindersSent"].int
            recoveryPct = json["recoveryPct"].double
        }
    }
}

/// Kolejka realizacji: opłacone, niewysłane — wg statusu.
struct QueueStat: Hashable, Sendable {
    var total: Int?
    var unfulfilled: Int?
    var inProgress: Int?
    var packing: Int?
    /// Najdłużej czekające (pełne dni).
    var oldestDays: Double?
    /// Do 5 najdłużej czekających zamówień (od najstarszego).
    var oldest: [QueueItem] = []
}

/// Pozycja „najstarsze czekają” z pulpitu.
struct QueueItem: Hashable, Sendable, Identifiable {
    var id: String
    var orderNumber: String
    var waitingDays: Int
    var fulfillmentStatus: String

    init(json: JSON) {
        id = json["id"].str
        orderNumber = json.any("orderNumber", "order_number").str
        waitingDays = json["waitingDays"].int ?? 0
        let fs = json["fulfillmentStatus"].str
        fulfillmentStatus = fs.isEmpty ? "unfulfilled" : fs
    }
}

/// `GET /api/admin/mobile/summary` — pulpit aplikacji mobilnej
/// (website/src/app/api/admin/mobile/summary/route.ts):
///
///     { generatedAt, push: { configured },
///       sales: { today|days7|days30: { orders, revenue: { pln, eur } } },
///       toShip: { total, byStatus: { unfulfilled, in_progress, packing }, oldestDays,
///                 oldest: [{ id, orderNumber, waitingDays, fulfillmentStatus }] },
///       unpaid,
///       conversion7d: { paymentStarts, paid, startToPaidPct },
///       recovered30d: { orders, revenue: { pln, eur }, remindersSent, recoveryPct } }
///
/// Dekoder jest celowo tolerancyjny (zagnieżdżone obiekty albo płaskie pola,
/// snake_case/camelCase, brakujące sekcje = `nil`), żeby drobne różnice w API
/// nie wywracały całego pulpitu.
struct MobileSummary: JSONModel, Hashable {
    var salesToday: SalesBucket?
    var sales7d: SalesBucket?
    var sales30d: SalesBucket?
    var queue: QueueStat
    var conversion7d: ConversionStat?
    var recovered30d: RecoveredStat?
    /// Nieopłacone, nieanulowane.
    var unpaid: Int?
    /// APNs skonfigurowane na serwerze.
    var pushConfigured: Bool?
    var generatedAt: Date?

    init(json j: JSON) {
        let sales = j.any("sales", "revenue")
        salesToday = SalesBucket(json: sales.any("today", "day", "d1", "1d"))
            ?? SalesBucket(json: j.any("salesToday", "today"))
        sales7d = SalesBucket(json: sales.any("d7", "days7", "7d", "last7", "last7d", "week"))
            ?? SalesBucket(json: j.any("sales7d", "sales7", "salesWeek"))
        sales30d = SalesBucket(json: sales.any("d30", "days30", "30d", "last30", "last30d", "month"))
            ?? SalesBucket(json: j.any("sales30d", "sales30", "salesMonth"))

        let q = j.any("fulfillment", "toShip", "queue", "realizacja", "toFulfill")
        let byStatus = q.any("byStatus", "statuses", "counts")
        func status(_ keys: String...) -> Int? {
            byStatus.any(keys).int ?? q.any(keys).int ?? j.any(keys.map { "toShip_" + $0 }).int
        }
        let unfulfilled = status("unfulfilled", "new", "nieruszone")
        let inProgress = status("in_progress", "inProgress")
        let packing = status("packing")
        var total = q.isObject ? q.any("total", "all", "count", "toShip").int : q.int
        if total == nil, j["toShipTotal"].int != nil { total = j["toShipTotal"].int }
        if total == nil, unfulfilled != nil || inProgress != nil || packing != nil {
            total = (unfulfilled ?? 0) + (inProgress ?? 0) + (packing ?? 0)
        }
        var oldest = q.any("oldestDays", "oldestWaitingDays", "oldestWaitDays").double
            ?? j.any("oldestWaitingDays", "oldestDays", "oldestWaitDays").double
        if oldest == nil, let secs = q.any("oldestWaitingSeconds", "oldestSeconds").double
            ?? j.any("oldestWaitingSeconds", "oldestSeconds").double {
            oldest = secs / 86_400
        }
        if oldest == nil, let h = q.any("oldestWaitingHours", "oldestHours").double ?? j.any("oldestWaitingHours", "oldestHours").double {
            oldest = h / 24
        }
        queue = QueueStat(total: total, unfulfilled: unfulfilled, inProgress: inProgress, packing: packing,
                          oldestDays: oldest, oldest: q["oldest"].array.map(QueueItem.init(json:)).filter { !$0.id.isEmpty })
        unpaid = j.any("unpaid", "unpaidCount").int
        pushConfigured = j["push"]["configured"].bool

        conversion7d = ConversionStat(json: j.any("conversion7d", "conversion7", "conversion", "startToPaid7d", "startToPaid"))
        recovered30d = RecoveredStat(json: j.any("recovered30d", "recovered30", "recovered", "recovery30d", "recovery"))
        generatedAt = j.any("generatedAt", "updatedAt", "now", "at").date
    }

    /// Tekst „najstarsze czeka”: „2 dni 5 h” itd.
    var oldestText: String {
        guard let d = queue.oldestDays else { return "—" }
        // Serwer podaje pełne dni (zaokrąglone w dół).
        if d < 1 { return "< 1 dnia" }
        if d == d.rounded() { return Fmt.plural(Int(d), "dzień", "dni", "dni") }
        return Fmt.waitText(seconds: Int(d * 86_400))
    }

    var oldestTone: Tone {
        guard let d = queue.oldestDays else { return .neutral }
        return Fmt.waitTone(seconds: Int(d * 86_400))
    }
}

// MARK: - Płatności i odzyskiwanie (`GET /api/admin/conversion/payments?days=`)

struct MoneyPair: Hashable, Sendable {
    var pln: Int
    var eur: Int

    init(json: JSON) {
        pln = json["pln"].int ?? 0
        eur = json["eur"].int ?? 0
    }

    var text: String { Fmt.moneyPair(pln: pln, eur: eur) }
}

/// Wiersz dostawcy (P24 / Stripe / łącznie) — jak `ProviderRow` w Rust (camelCase).
struct PaymentProviderRow: Hashable, Sendable, Identifiable {
    var provider: String
    var label: String
    var paymentStarts: Int
    var ordersCreated: Int
    var paid: Int
    var paidWithoutReminder: Int
    var abandoned: Int
    var remindersSent: Int
    var recovered: Int
    var recoveredRevenue: MoneyPair
    var autoSettled: Int
    var startToPaidPct: Double?
    var abandonPct: Double?
    var recoveryPct: Double?

    var id: String { provider }

    init(json j: JSON) {
        provider = j["provider"].str
        label = j["label"].str
        paymentStarts = j["paymentStarts"].int ?? 0
        ordersCreated = j["ordersCreated"].int ?? 0
        paid = j["paid"].int ?? 0
        paidWithoutReminder = j["paidWithoutReminder"].int ?? 0
        abandoned = j["abandoned"].int ?? 0
        remindersSent = j["remindersSent"].int ?? 0
        recovered = j["recovered"].int ?? 0
        recoveredRevenue = MoneyPair(json: j["recoveredRevenue"])
        autoSettled = j["autoSettled"].int ?? 0
        startToPaidPct = j["startToPaidPct"].double
        abandonPct = j["abandonPct"].double
        recoveryPct = j["recoveryPct"].double
    }

    var title: String {
        if !label.isEmpty { return label }
        switch provider {
        case "p24": return "Przelewy24"
        case "stripe": return "Stripe"
        case "all", "": return "Łącznie"
        default: return provider
        }
    }
}

struct PaymentsReport: JSONModel, Hashable {
    var days: Int
    var providers: [PaymentProviderRow]
    var total: PaymentProviderRow
    var reminderCouponsIssued: Int
    var reminderCouponsUsed: Int
    var p24MedianMinutesToPay: Double?
    var stripeRetentionDays: Int?

    init(json j: JSON) {
        days = j["days"].int ?? 30
        providers = j["providers"].array.map(PaymentProviderRow.init(json:))
        total = PaymentProviderRow(json: j["total"])
        reminderCouponsIssued = j["reminderCoupons"]["issued"].int ?? 0
        reminderCouponsUsed = j["reminderCoupons"]["used"].int ?? 0
        p24MedianMinutesToPay = j["p24MedianMinutesToPay"].double
        stripeRetentionDays = j["stripeRetentionDays"].int
    }
}
