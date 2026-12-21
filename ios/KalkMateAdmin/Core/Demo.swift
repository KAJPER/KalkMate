import Foundation

/// Tryb demo — WYŁĄCZNIE po jawnym argumencie uruchomienia `-demo` (zrzuty ekranu w CI,
/// prezentacja bez serwera). Zamiast sieci `APIClient` dostaje odpowiedzi z `DemoBackend`
/// (przykładowe dane, bez danych prawdziwych klientów), bez logowania i Face ID.
///
/// `-demoScreen <pulpit|realizacja|zamowienia|szczegoly|szczegoly-realizacja|ustawienia|logowanie>`
/// otwiera wskazany ekran.
enum DemoMode {
    static var isOn: Bool {
        ProcessInfo.processInfo.arguments.contains("-demo")
    }

    /// Ekran startowy z `-demoScreen X` (argument trafia też do UserDefaults).
    static var screen: String {
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-demoScreen"), args.indices.contains(i + 1) {
            return args[i + 1].lowercased()
        }
        return "pulpit"
    }

    /// Zamówienie otwierane na ekranie „szczegoly”.
    static let detailOrderId = "demo_1201"
}

/// Odpowiedzi API dla trybu demo (kształty jak w website/src/app/api/admin/*).
enum DemoBackend {
    /// Zwraca (status HTTP, treść).
    static func respond(method: String, path: String, body: JSON?, now: Date = Date()) -> (Int, Data) {
        let route = path.split(separator: "?", maxSplits: 1).first.map(String.init) ?? path
        let query = queryItems(path)

        func json(_ v: JSON, _ status: Int = 200) -> (Int, Data) {
            (status, (try? JSONEncoder().encode(v)) ?? Data())
        }

        // Stuby sekcji z zakładki „Więcej” (Core/Demo+<Grupa>.swift) — patrz `DemoStubs`.
        if let reply = DemoStubs.reply(DemoRequest(method: method, route: route, query: query, body: body, now: now)) {
            return (reply.status, reply.data)
        }

        switch (method, route) {
        case ("POST", "/api/admin/auth"):
            return json(["success": true])
        case ("DELETE", "/api/admin/auth"):
            return json(["success": true])
        case ("GET", "/api/admin/mobile/summary"):
            return json(summary(now))
        case ("GET", "/api/admin/conversion/payments"):
            return json(payments(days: Int(query["days"] ?? "") ?? 30))
        case ("GET", "/api/admin/orders"):
            return json(orderList(view: query["view"] ?? "all", q: query["q"] ?? "", now: now))
        case (_, "/api/admin/push/register"):
            return json(["ok": true, "configured": true, "device": [
                "token": "demo", "label": "iPhone", "env": "sandbox", "platform": "ios",
                "events": ["order_paid", "payment_recovered", "order_stuck", "shipment_problem"],
            ]])
        case ("POST", "/api/admin/push/test"):
            return json(["ok": true, "sent": 1, "failed": 0, "removed": 0])
        default:
            break
        }

        // /api/admin/orders/{id}[/…]
        let prefix = "/api/admin/orders/"
        if route.hasPrefix(prefix) {
            let rest = route.dropFirst(prefix.count).split(separator: "/").map(String.init)
            let id = rest.first.flatMap { $0.removingPercentEncoding } ?? ""
            let sub = rest.dropFirst().joined(separator: "/")
            guard let order = allOrders(now).first(where: { $0["id"].str == id }) else {
                return json(["error": "Order not found"], 404)
            }
            switch (method, sub) {
            case ("GET", ""):
                return json(["order": order])
            case ("PATCH", ""):
                return json(["order": order, "fulfillment": ["changed": true]])
            case ("POST", "tracking-sync"):
                return json(tracking(now))
            case ("POST", "basecourier"):
                return json(["ok": true])
            case ("GET", "basecourier/label"):
                return (200, samplePDF)
            default:
                return json(["error": ""], 404)
            }
        }
        // Stuby sekcji z plików `Demo+<Grupa>.swift` (rejestracja: `DemoRegistry.register`).
        for key in DemoRegistry.handlers.keys.sorted() {
            if let (status, value) = DemoRegistry.handlers[key]?(method, route, query, body, now) {
                return json(value, status)
            }
        }
        return json([:], 404)
    }

    static func queryItems(_ path: String) -> [String: String] {
        guard let comps = URLComponents(string: "https://demo" + path) else { return [:] }
        var out: [String: String] = [:]
        for item in comps.queryItems ?? [] { out[item.name] = item.value ?? "" }
        return out
    }

    // MARK: - Dane przykładowe

    private static func ts(_ now: Date, minus seconds: Double) -> JSON {
        .number(floor(now.timeIntervalSince1970 - seconds))
    }

    private static func iso(_ now: Date, minus seconds: Double) -> JSON {
        let f = ISO8601DateFormatter()
        return .string(f.string(from: now.addingTimeInterval(-seconds)))
    }

    private static let h: Double = 3600
    private static let d: Double = 86_400

    private struct Spec {
        var id: String
        var number: String
        var name: String
        var email: String
        var amount: Int
        var currency = "pln"
        var status = "succeeded"
        var paidAgo: Double?
        var createdAgo: Double
        var fulfillment = "unfulfilled"
        var pickup = ""
        var pickupAddress = ""
        var country = "PL"
        var street = ""
        var postcode = ""
        var city = ""
        var tracking = ""
        var hasShipment = false
        var notes = ""
        var units: [(String, String)] = []
        var provider = "p24"
        var shippedAgo: Double?
    }

    private static func specs() -> [Spec] {
        [
            Spec(id: "demo_1187", number: "KM-2026-1187", name: "Zuzanna Wiśniewska", email: "zuzia.w@example.com",
                 amount: 54900, paidAgo: 4 * d + 6 * h, createdAgo: 4 * d + 6 * h + 600,
                 pickup: "WAW21M", pickupAddress: "ul. Marszałkowska 104, 00-017 Warszawa",
                 notes: "Prosi o wysyłkę przed piątkiem", units: [("4821", "Zuzia")]),
            Spec(id: "demo_1192", number: "KM-2026-1192", name: "Michał Kowalczyk", email: "michal.k@example.com",
                 amount: 109800, paidAgo: 2 * d + 3 * h, createdAgo: 2 * d + 3 * h + 300, fulfillment: "in_progress",
                 pickup: "KRA05N", pickupAddress: "ul. Długa 12, 31-147 Kraków",
                 units: [("7310", "Michał"), ("2256", "Ola")]),
            Spec(id: "demo_1195", number: "KM-2026-1195", name: "Lena Schmidt", email: "lena.schmidt@example.de",
                 amount: 12900, currency: "eur", paidAgo: 1 * d + 5 * h, createdAgo: 1 * d + 5 * h + 200,
                 country: "DE", street: "Kastanienallee 7", postcode: "10435", city: "Berlin",
                 units: [("9902", "Lena")], provider: "stripe"),
            Spec(id: "demo_1201", number: "KM-2026-1201", name: "Kacper Nowak", email: "kacper.nowak@example.com",
                 amount: 54900, paidAgo: 18 * h, createdAgo: 18 * h + 400, fulfillment: "packing",
                 pickup: "POZ08M", pickupAddress: "ul. Głogowska 52, 60-736 Poznań",
                 tracking: "620347182936450918273645", hasShipment: true,
                 notes: "Dołożyć ulotkę z kodem rabatowym", units: [("5170", "Kacper")]),
            Spec(id: "demo_1203", number: "KM-2026-1203", name: "Julia Zielińska", email: "julia.z@example.com",
                 amount: 54900, paidAgo: 3 * h + 20 * 60, createdAgo: 3 * h + 30 * 60,
                 pickup: "GDA12A", pickupAddress: "ul. Grunwaldzka 141, 80-264 Gdańsk", units: [("6634", "Julka")]),
            Spec(id: "demo_1204", number: "KM-2026-1204", name: "Antoni Lewandowski", email: "antek.l@example.com",
                 amount: 54900, paidAgo: 35 * 60, createdAgo: 40 * 60,
                 pickup: "WRO33M", pickupAddress: "pl. Grunwaldzki 22, 50-363 Wrocław", units: [("1048", "")]),
            // Nieopłacone.
            Spec(id: "demo_1205", number: "KM-2026-1205", name: "Hanna Wójcik", email: "hania.w@example.com",
                 amount: 54900, status: "requires_payment_method", createdAgo: 25 * 60,
                 pickup: "LOD02M", pickupAddress: "ul. Piotrkowska 120, 90-006 Łódź"),
            Spec(id: "demo_1199", number: "KM-2026-1199", name: "Filip Kamiński", email: "filip.k@example.com",
                 amount: 54900, status: "requires_payment_method", createdAgo: 9 * h,
                 pickup: "LUB07M", pickupAddress: "ul. Narutowicza 4, 20-004 Lublin"),
            // W drodze / zrealizowane.
            Spec(id: "demo_1178", number: "KM-2026-1178", name: "Natalia Dąbrowska", email: "natalia.d@example.com",
                 amount: 54900, paidAgo: 5 * d, createdAgo: 5 * d + 900, fulfillment: "shipped",
                 pickup: "SZC04M", pickupAddress: "al. Wojska Polskiego 17, 70-470 Szczecin",
                 tracking: "620347182936450911112222", hasShipment: true, units: [("3391", "Natalka")],
                 shippedAgo: 3 * d),
            Spec(id: "demo_1170", number: "KM-2026-1170", name: "Szymon Mazur", email: "szymon.m@example.com",
                 amount: 109800, paidAgo: 8 * d, createdAgo: 8 * d + 900, fulfillment: "fulfilled",
                 pickup: "KAT11M", pickupAddress: "ul. Mariacka 3, 40-014 Katowice",
                 tracking: "620347182936450933334444", hasShipment: true,
                 units: [("8812", "Szymon"), ("8813", "Igor")], shippedAgo: 6 * d),
        ]
    }

    private static func orderJSON(_ s: Spec, now: Date) -> JSON {
        let units: [JSON] = s.units.map { ["code": .string($0.0), "name": .string($0.1)] }
        let address = [s.street, s.postcode, s.city].filter { !$0.isEmpty }.joined(separator: ", ")
        return .object([
            "id": .string(s.id),
            "order_number": .string(s.number),
            "amount": .number(Double(s.amount)),
            "currency": .string(s.currency),
            "status": .string(s.status),
            "created": ts(now, minus: s.createdAgo),
            "paid_at": s.paidAgo.map { ts(now, minus: $0) } ?? .null,
            "admin_notes": .string(s.notes),
            "customer_name": .string(s.name),
            "customer_email": .string(s.email),
            "customer_phone": "+48 600 123 456",
            "customer_country": .string(s.country),
            "customer_address": .string(address),
            "customer_address_street": .string(s.street),
            "customer_address_postcode": .string(s.postcode),
            "customer_address_city": .string(s.city),
            "pickup_point": .string(s.pickup),
            "pickup_point_address": .string(s.pickupAddress),
            "has_shipment": .bool(s.hasShipment),
            "furgonetka_status": .string(s.hasShipment ? "basecourier" : ""),
            "furgonetka_package_id": .string(s.hasShipment ? "BC-\(s.number.suffix(4))" : ""),
            "shipment_uncertain": false,
            "product": "KalkMate v3.0",
            "fulfillment_status": .string(s.fulfillment),
            "shipped_at": s.shippedAgo.map { iso(now, minus: $0) } ?? .null,
            "tracking_number": .string(s.tracking),
            "payment_provider": .string(s.provider),
            "personalized_code": s.units.first.map { .string($0.0) } ?? .null,
            "personalized_name": s.units.first.map { .string($0.1) } ?? .null,
            "quantity": .number(Double(max(1, s.units.count))),
            "personalizations": .array(units),
            "attribution": [
                "method": "last_touch",
                "first": ["channel": "Instagram", "source": "instagram", "campaign": "matura2027", "at": iso(now, minus: s.createdAgo + 3 * d)],
                "last": ["channel": "Google", "source": "google", "campaign": "", "at": iso(now, minus: s.createdAgo + 600)],
            ],
        ])
    }

    static func allOrders(_ now: Date) -> [JSON] {
        specs().map { orderJSON($0, now: now) }
    }

    private static func orderList(view: String, q: String, now: Date) -> JSON {
        let all = specs()
        let toShip = all.filter { $0.status == "succeeded" && ["unfulfilled", "in_progress", "packing"].contains($0.fulfillment) }
        var rows: [Spec]
        switch view {
        case "to_ship":
            rows = toShip.sorted { ($0.paidAgo ?? $0.createdAgo) > ($1.paidAgo ?? $1.createdAgo) }
        case "unpaid":
            rows = all.filter { $0.status != "succeeded" }
        case "packing":
            rows = all.filter { $0.fulfillment == "packing" }
        case "shipped":
            rows = all.filter { $0.fulfillment == "shipped" }
        default:
            rows = all.sorted { $0.createdAgo < $1.createdAgo }
        }
        let needle = q.lowercased()
        if !needle.isEmpty {
            rows = rows.filter { "\($0.number) \($0.name) \($0.email)".lowercased().contains(needle) }
        }
        return [
            "orders": .array(rows.map { orderJSON($0, now: now) }),
            "counts": [
                "to_ship": .number(Double(toShip.count)),
                "unpaid": .number(Double(all.filter { $0.status != "succeeded" }.count)),
                "packing": .number(Double(all.filter { $0.fulfillment == "packing" }.count)),
                "shipped": .number(Double(all.filter { $0.fulfillment == "shipped" }.count)),
                "all": 148,
            ],
            "has_more": false,
            "next_offset": .number(Double(rows.count)),
        ]
    }

    private static func summary(_ now: Date) -> JSON {
        [
            "generatedAt": iso(now, minus: 0),
            "push": ["configured": true],
            "sales": [
                "today": ["orders": 3, "revenue": ["pln": 164700, "eur": 0]],
                "days7": ["orders": 19, "revenue": ["pln": 988200, "eur": 25800]],
                "days30": ["orders": 74, "revenue": ["pln": 3897900, "eur": 90300]],
            ],
            "toShip": [
                "total": 6,
                "byStatus": ["unfulfilled": 4, "in_progress": 1, "packing": 1],
                "oldestDays": 4,
                "oldest": [
                    ["id": "demo_1187", "orderNumber": "KM-2026-1187", "waitingDays": 4, "fulfillmentStatus": "unfulfilled"],
                    ["id": "demo_1192", "orderNumber": "KM-2026-1192", "waitingDays": 2, "fulfillmentStatus": "in_progress"],
                    ["id": "demo_1195", "orderNumber": "KM-2026-1195", "waitingDays": 1, "fulfillmentStatus": "unfulfilled"],
                ],
            ],
            "unpaid": 2,
            "conversion7d": ["paymentStarts": 41, "paid": 19, "startToPaidPct": 46.3],
            "recovered30d": ["orders": 6, "revenue": ["pln": 329400, "eur": 0], "remindersSent": 27, "recoveryPct": 22.2],
        ]
    }

    private static func providerRow(_ provider: String, _ label: String, starts: Int, paid: Int, abandoned: Int,
                                    reminders: Int, recovered: Int, pln: Int) -> JSON {
        [
            "provider": .string(provider), "label": .string(label),
            "paymentStarts": .number(Double(starts)), "ordersCreated": .number(Double(starts - 2)),
            "paid": .number(Double(paid)), "paidWithoutReminder": .number(Double(paid - recovered)),
            "abandoned": .number(Double(abandoned)), "remindersSent": .number(Double(reminders)),
            "recovered": .number(Double(recovered)), "recoveredRevenue": ["pln": .number(Double(pln)), "eur": 0],
            "autoSettled": 1,
            "startToPaidPct": .number(Double(paid) * 100 / Double(max(1, starts))),
            "abandonPct": .number(Double(abandoned) * 100 / Double(max(1, starts))),
            "recoveryPct": .number(Double(recovered) * 100 / Double(max(1, reminders))),
        ]
    }

    private static func payments(days: Int) -> JSON {
        let k = Double(days) / 30
        func n(_ v: Int) -> Int { max(0, Int((Double(v) * k).rounded())) }
        return [
            "days": .number(Double(days)),
            "providers": [
                providerRow("p24", "Przelewy24", starts: n(128), paid: n(61), abandoned: n(52), reminders: n(24), recovered: n(5), pln: n(274500)),
                providerRow("stripe", "Stripe", starts: n(37), paid: n(18), abandoned: n(15), reminders: n(5), recovered: n(1), pln: n(54900)),
            ],
            "total": providerRow("all", "", starts: n(165), paid: n(79), abandoned: n(67), reminders: n(29), recovered: n(6), pln: n(329400)),
            "returns": [],
            "reminderCoupons": ["issued": .number(Double(n(29))), "used": .number(Double(n(4)))],
            "p24MedianMinutesToPay": 3.5,
            "stripeRetentionDays": 90,
        ]
    }

    private static func tracking(_ now: Date) -> JSON {
        [
            "ok": true,
            "courier": "inpost",
            "sync": ["changed": false],
            "tracking": [
                "status": "ready_to_pickup",
                "service": "inpost_locker_standard",
                "targetMachineId": "POZ08M",
                "updatedAt": iso(now, minus: 40 * 60),
                "events": [
                    ["datetime": iso(now, minus: 40 * 60), "status": "Gotowa do odbioru w Paczkomacie"],
                    ["datetime": iso(now, minus: 5 * h), "status": "Przekazano do doręczenia"],
                    ["datetime": iso(now, minus: 14 * h), "status": "W drodze"],
                    ["datetime": iso(now, minus: 17 * h), "status": "Odebrana od nadawcy"],
                ],
            ],
        ]
    }

    /// Minimalny, poprawny PDF z napisem (podgląd etykiety w demo).
    static let samplePDF: Data = {
        let stream = "BT /F1 18 Tf 40 240 Td (KalkMate - etykieta DEMO) Tj 0 -30 Td (KM-2026-1201  POZ08M) Tj ET"
        var objects = [
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 298 421] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            "<< /Length \(stream.utf8.count) >>\nstream\n\(stream)\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        ]
        var out = "%PDF-1.4\n"
        var offsets: [Int] = []
        for (i, body) in objects.enumerated() {
            offsets.append(out.utf8.count)
            out += "\(i + 1) 0 obj\n\(body)\nendobj\n"
        }
        let xref = out.utf8.count
        out += "xref\n0 \(objects.count + 1)\n0000000000 65535 f \n"
        for o in offsets { out += String(format: "%010d 00000 n \n", o) }
        out += "trailer\n<< /Size \(objects.count + 1) /Root 1 0 R >>\nstartxref\n\(xref)\n%%EOF\n"
        objects.removeAll()
        return Data(out.utf8)
    }()
}

// MARK: - Stuby grup sekcji („Więcej”)

/// Żądanie przekazywane stubom grup (trasa bez `?query`).
final class DemoRequest: NSObject {
    let method: String
    let route: String
    let query: [String: String]
    let body: JSON?
    let now: Date

    init(method: String, route: String, query: [String: String], body: JSON?, now: Date) {
        self.method = method
        self.route = route
        self.query = query
        self.body = body
        self.now = now
    }
}

/// Odpowiedź stuba: status HTTP + treść (JSON albo binarna, np. JPEG).
final class DemoReply: NSObject {
    let status: Int
    let data: Data

    init(status: Int = 200, data: Data) {
        self.status = status
        self.data = data
    }

    convenience init(_ json: JSON, status: Int = 200) {
        self.init(status: status, data: (try? JSONEncoder().encode(json)) ?? Data())
    }
}

/// Hook stubów demo dla grup sekcji — bez edycji tego pliku przez każdą grupę.
/// Grupa dodaje w SWOIM pliku `Core/Demo+<Grupa>.swift`:
///
/// ```swift
/// extension DemoStubs {
///     @objc static func stubSystem(_ r: DemoRequest) -> DemoReply? {
///         r.route == "/api/admin/devices" ? DemoReply(["devices": []]) : nil
///     }
/// }
/// ```
///
/// Każda metoda klasowa o nazwie zaczynającej się od `stub` jest wołana po kolei
/// (kolejność alfabetyczna); pierwsza zwracająca nie-`nil` wygrywa, `nil` = nie moja trasa.
final class DemoStubs: NSObject {
    static func reply(_ request: DemoRequest) -> DemoReply? {
        guard let meta = object_getClass(DemoStubs.self) else { return nil }
        var count: UInt32 = 0
        guard let list = class_copyMethodList(meta, &count) else { return nil }
        defer { free(list) }
        typealias Stub = @convention(c) (AnyClass, Selector, DemoRequest) -> DemoReply?
        let stubs = (0..<Int(count)).map { list[$0] }
            .filter { NSStringFromSelector(method_getName($0)).hasPrefix("stub") }
            .sorted { NSStringFromSelector(method_getName($0)) < NSStringFromSelector(method_getName($1)) }
        for m in stubs {
            let fn = unsafeBitCast(method_getImplementation(m), to: Stub.self)
            if let r = fn(DemoStubs.self, method_getName(m), request) {
                return r
            }
        }
        return nil
    }
}

/// Rejestr stubów demo dla sekcji z zakładki „Więcej” — każda grupa (Sales/Marketing/
/// Customers/System) rejestruje swoją funkcję w pliku `Core/Demo+<Grupa>.swift`, np.
/// `DemoRegistry.register("marketing", DemoBackend.marketing)` wywołane z `<Grupa>Sections`
/// (przed pierwszym żądaniem ekranu). Funkcja zwraca `nil`, gdy ścieżka nie jest jej.
enum DemoRegistry {
    /// (metoda, ścieżka bez zapytania, parametry zapytania, treść, teraz) → (status, JSON) albo `nil`.
    typealias Handler = @Sendable (String, String, [String: String], JSON?, Date) -> (Int, JSON)?

    nonisolated(unsafe) static var handlers: [String: Handler] = [:]

    static func register(_ group: String, _ handler: @escaping Handler) {
        handlers[group] = handler
    }
}
