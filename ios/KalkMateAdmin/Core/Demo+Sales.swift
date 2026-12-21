import Foundation

/// Tryb demo sekcji „Sprzedaż” — przykładowe dane (bez prawdziwych klientów) i stan
/// w pamięci, żeby akcje (zwrot, kupon, wypłata, ±1 w magazynie…) było widać od razu.
/// Wywoływane z `APIClient.sales(…)` tylko przy `-demo`. Kształty odpowiedzi jak w
/// `website/src/app/api/admin/{rentals,coupons,affiliates,shop/price,banners,inventory,
/// stock-notify,licenses}`.
@MainActor
final class DemoSales {
    static let shared = DemoSales()

    private let now = Date()
    private var rentals: [[String: JSON]] = []
    private var coupons: [[String: JSON]] = []
    private var affiliates: [[String: JSON]] = []
    private var payouts: [[String: JSON]] = []
    private var price: (pln: Int, eur: Int) = (69_900, 16_900)
    private var priceHistory: [JSON] = []
    private var banners: [[String: JSON]] = []
    private var inventory: [[String: JSON]] = []
    private var movements: [JSON] = []
    private var licenses: [[String: JSON]] = []
    private var seq = 100

    private init() {
        seed()
    }

    // MARK: - Pomocnicze

    private let d: Double = 86_400
    private let h: Double = 3600

    private func iso(_ secondsAgo: Double) -> JSON {
        .string(ISO8601DateFormatter().string(from: now.addingTimeInterval(-secondsAgo)))
    }

    private func isoNow() -> JSON { .string(ISO8601DateFormatter().string(from: Date())) }

    private func ms(_ secondsAgo: Double) -> JSON {
        .number(floor(now.addingTimeInterval(-secondsAgo).timeIntervalSince1970 * 1000))
    }

    private func msNow() -> JSON { .number(floor(Date().timeIntervalSince1970 * 1000)) }

    private func nextId(_ prefix: String) -> String {
        seq += 1
        return "\(prefix)_\(seq)"
    }

    private func ok(_ v: JSON = ["ok": true], _ status: Int = 200) -> (Int, JSON) { (status, v) }
    private func fail(_ message: String, _ status: Int = 400) -> (Int, JSON) { (status, ["ok": false, "error": .string(message)]) }

    private func query(_ path: String) -> [String: String] {
        guard let comps = URLComponents(string: "https://demo" + path) else { return [:] }
        var out: [String: String] = [:]
        for item in comps.queryItems ?? [] { out[item.name] = item.value ?? "" }
        return out
    }

    // MARK: - Routing

    func respond(method: String, path: String, body: JSON?) -> (Int, JSON) {
        let route = path.split(separator: "?", maxSplits: 1).first.map(String.init) ?? path
        let q = query(path)
        let b = body ?? .object([:])

        switch (method, route) {
        // Wypożyczenia
        case ("GET", "/api/admin/rentals"):
            return ok(["ok": true, "rentals": .array(rentals.map { JSON.object($0) }), "config": [
                "plans": [
                    ["id": "week", "days": 7, "feeGrosze": 7900, "label": "Tydzień"],
                    ["id": "month", "days": 30, "feeGrosze": 14900, "label": "Miesiąc"],
                    ["id": "season", "days": 60, "feeGrosze": 24900, "label": "2 miesiące"],
                ],
                "deposit": 30000, "bufferDays": 3,
            ]])
        // Kupony
        case ("GET", "/api/admin/coupons"): return couponList()
        case ("POST", "/api/admin/coupons"): return couponCreate(b)
        case ("PATCH", "/api/admin/coupons"):
            guard let i = coupons.firstIndex(where: { $0["id"]?.str == q["id"] }) else { return fail("Brak id") }
            coupons[i]["active"] = .bool(b["active"].bool ?? false)
            return ok(["ok": true, "id": .string(q["id"] ?? ""), "active": .bool(b["active"].bool ?? false)])
        case ("DELETE", "/api/admin/coupons"):
            coupons.removeAll { $0["id"]?.str == q["id"] }
            return ok()
        // Program partnerski
        case ("GET", "/api/admin/affiliates"):
            return ok(["ok": true, "affiliates": .array(affiliates.map { JSON.object($0) }), "payouts": .array(payouts.map { JSON.object($0) })])
        case ("PATCH", "/api/admin/affiliates"): return affiliatePatch(q, b)
        // Sklep
        case ("GET", "/api/admin/shop/price"): return ok(pricePayload(changed: nil))
        case ("PUT", "/api/admin/shop/price"): return pricePut(b)
        case ("GET", "/api/admin/banners"): return bannerList()
        case ("POST", "/api/admin/banners"): return bannerSave(id: nil, b)
        // Magazyn
        case ("GET", "/api/admin/inventory"): return inventoryList()
        case ("POST", "/api/admin/inventory"): return inventoryCreate(b)
        case ("PATCH", "/api/admin/inventory"): return inventoryPatch(q["id"] ?? "", b)
        case ("DELETE", "/api/admin/inventory"):
            if q["id"] == Sales.stockId {
                return fail("Tej pozycji nie można usunąć — z niej sklep czyta stan magazynowy produktu.")
            }
            inventory.removeAll { $0["id"]?.str == q["id"] }
            return ok()
        case ("POST", "/api/admin/inventory/build"): return inventoryBuild(b["quantity"].int ?? 0)
        case ("GET", "/api/admin/inventory/movements"):
            return ok(["ok": true, "movements": .array(Array(movements.prefix(Int(q["limit"] ?? "") ?? 30)))])
        case ("GET", "/api/admin/inventory/plan"): return inventoryPlan(Int(q["target"] ?? "") ?? 0)
        case ("GET", "/api/admin/stock-notify"):
            let stock = inventory.first { $0["id"]?.str == Sales.stockId }?["count"]?.int ?? 0
            let pending = stock > 0 ? 0 : 14
            return ok(["ok": true, "total": .number(Double(pending)), "products": pending > 0
                ? [["productKey": "kalkmate-v3", "pending": .number(Double(pending)), "oldestAt": ms(9 * d)]] : []])
        // Licencje
        case ("GET", "/api/admin/licenses/list"): return licenseList(q)
        case ("POST", "/api/admin/licenses"): return licenseGenerate(b)
        default:
            break
        }

        let rentalPrefix = "/api/admin/rentals/"
        if method == "PATCH", route.hasPrefix(rentalPrefix) {
            let id = String(route.dropFirst(rentalPrefix.count)).removingPercentEncoding ?? ""
            return rentalAction(id, b)
        }
        let bannerPrefix = "/api/admin/banners/"
        if route.hasPrefix(bannerPrefix) {
            let id = String(route.dropFirst(bannerPrefix.count)).removingPercentEncoding ?? ""
            switch method {
            case "PATCH": return bannerSave(id: id, b)
            case "DELETE":
                banners.removeAll { $0["id"]?.str == id }
                return ok()
            default: break
            }
        }
        return fail("", 404)
    }

    // MARK: - Wypożyczenia

    private func rentalAction(_ id: String, _ b: JSON) -> (Int, JSON) {
        guard let i = rentals.firstIndex(where: { $0["id"]?.str == id }) else { return fail("Nie ma takiego wypożyczenia.", 404) }
        var r = rentals[i]
        let status = r["status"]?.str ?? ""
        let action = b["action"].str
        var extra: [String: JSON] = [:]
        switch action {
        case "assign":
            guard status == "paid" || status == "active" else { return fail("Kalkulator można przypisać tylko do opłaconego wypożyczenia.", 409) }
            let dev = b["deviceId"].str.uppercased()
            guard dev.count == 12, dev.allSatisfy({ $0.isHexDigit }) else { return fail("Device ID: 12 znaków hex (menu kalkulatora → Device ID).") }
            if dev.hasPrefix("FFFF") {
                r["pendingDeviceId"] = .string(dev)
                extra["pending"] = true
                extra["message"] = .string("\(dev) jeszcze się nie zarejestrował — przypisze się sam, gdy kalkulator połączy się z WiFi.")
            } else {
                r["deviceId"] = .string(dev)
                r["pendingDeviceId"] = .null
                if status == "paid" { r["status"] = "active" }
            }
        case "pickup":
            guard r["deviceId"]?.string != nil else { return fail("Najpierw przypisz kalkulator.", 409) }
            if r["pickedUpAt"]?.string != nil { return fail("Odbiór jest już zapisany.", 409) }
            r["pickedUpAt"] = isoNow()
            r["startAt"] = isoNow()
            let days = Double(r["days"]?.int ?? 30)
            r["endAt"] = .string(ISO8601DateFormatter().string(from: Date().addingTimeInterval(days * d)))
        case "extend":
            let days = b["days"].int ?? 0
            guard (1...365).contains(days) else { return fail("Podaj liczbę dni 1–365.") }
            guard status == "active" else { return fail("Przedłużyć można tylko aktywne wypożyczenie.", 409) }
            let end = r["endAt"]?.date ?? Date()
            r["endAt"] = .string(ISO8601DateFormatter().string(from: end.addingTimeInterval(Double(days) * d)))
            r["days"] = .number(Double((r["days"]?.int ?? 0) + days))
        case "return":
            guard status == "active" else { return fail("Zwrot dotyczy aktywnego wypożyczenia.", 409) }
            r["status"] = "returned"
            r["returnedAt"] = isoNow()
        case "deposit":
            guard status == "returned" || status == "cancelled" else { return fail("Kaucję rozlicz po zwrocie kalkulatora (albo anulowaniu).", 409) }
            if r["depositRefundedAt"]?.string != nil { return fail("Kaucja jest już rozliczona.", 409) }
            r["depositRefundedAt"] = isoNow()
            let note = b["note"].str
            if !note.isEmpty { r["notes"] = .string([r["notes"]?.str ?? "", "Kaucja: \(note)"].filter { !$0.isEmpty }.joined(separator: "\n")) }
        case "cancel":
            guard ["pending", "paid", "active"].contains(status) else { return fail("Tego wypożyczenia nie da się już anulować.", 409) }
            r["status"] = "cancelled"
            let reason = b["reason"].str
            if !reason.isEmpty { r["notes"] = .string("Anulowano: \(reason)") }
        case "charge":
            guard status != "pending", status != "paid" else { return fail("Obciążyć można dopiero wypożyczenie u klienta albo zwrócone.", 409) }
            let lines = b["lines"].array
            let total = lines.reduce(0) { $0 + ($1["qty"].int ?? 1) * ($1["unitGrosze"].int ?? 0) }
            guard total >= 100 else { return fail("Kwota obciążenia musi wynosić co najmniej 1 zł.") }
            let charge: JSON = [
                "id": .string(nextId("chg")), "rentalId": .string(id), "lines": .array(lines), "note": .string(b["note"].str),
                "amountGrosze": .number(Double(min(total, Sales.chargesCap))), "status": "open", "createdAt": isoNow(),
                "emailedAt": isoNow(), "paidAt": .null, "paidHow": .null, "cancelledAt": .null,
            ]
            r["charges"] = .array((r["charges"]?.array ?? []) + [charge])
            rentals[i] = r
            return ok(["ok": true, "charge": charge, "mailOk": true, "mailError": .null, "payUrl": "https://kalkmate.pl/oplata/demo"])
        case "chargePaid", "chargeCancel":
            var charges = r["charges"]?.array ?? []
            guard let ci = charges.firstIndex(where: { $0["id"].str == b["chargeId"].str }), var c = charges[ci].object else {
                return fail("Nie ma takiego obciążenia.", 404)
            }
            guard c["status"]?.str == "open" else { return fail("To obciążenie jest już zamknięte.", 409) }
            if action == "chargePaid" {
                c["status"] = "paid"
                c["paidAt"] = isoNow()
                c["paidHow"] = .string("ręcznie: \(b["reason"].str)")
            } else {
                c["status"] = "cancelled"
                c["cancelledAt"] = isoNow()
            }
            charges[ci] = .object(c)
            r["charges"] = .array(charges)
            rentals[i] = r
            return ok()
        default:
            return fail("Nieznana akcja.")
        }
        rentals[i] = r
        var out: [String: JSON] = ["ok": true, "rental": .object(r)]
        for (k, v) in extra { out[k] = v }
        return ok(.object(out))
    }

    // MARK: - Kupony

    private func couponList() -> (Int, JSON) {
        let stats: JSON = [
            "MATURA27": ["paidOrders": 23, "unpaidOrders": 4, "lastUsedAt": iso(5 * h),
                         "byCurrency": ["pln": ["revenueCents": 1_134_900, "discountCents": 126_100]]],
            "WIOSNA50": ["paidOrders": 9, "unpaidOrders": 1, "lastUsedAt": iso(26 * d),
                         "byCurrency": ["pln": ["revenueCents": 449_100, "discountCents": 45_000]]],
            "LEHRER10": ["paidOrders": 3, "unpaidOrders": 0, "lastUsedAt": iso(3 * d),
                         "byCurrency": ["eur": ["revenueCents": 45_900, "discountCents": 5_100]]],
            "KM-WRC-7Q2P": ["paidOrders": 1, "unpaidOrders": 0, "lastUsedAt": iso(20 * h),
                            "byCurrency": ["pln": ["revenueCents": 66_400, "discountCents": 3_500]]],
        ]
        return ok(["ok": true, "coupons": .array(coupons.map { JSON.object($0) }), "stats": stats])
    }

    private func couponCreate(_ b: JSON) -> (Int, JSON) {
        let code = b["code"].str.uppercased()
        guard code.count >= 3 else { return fail("Kod musi miec min. 3 znaki.") }
        if coupons.contains(where: { $0["code"]?.str == code }) { return fail("Kupon o tym kodzie juz istnieje.", 409) }
        if affiliates.contains(where: { $0["code"]?.str == code }) { return fail("Ten kod jest juz kodem partnerskim.", 409) }
        let fixed = b["type"].str == "fixed"
        let raw = b["value"].double ?? 0
        let id = nextId("cpn")
        coupons.insert([
            "id": .string(id), "code": .string(code), "type": .string(fixed ? "fixed" : "percent"),
            "value": .number(fixed ? (raw * 100).rounded() : raw.rounded()), "active": 1,
            "maxUses": b["maxUses"], "usedCount": 0, "expiresAt": b["expiresAt"], "createdAt": isoNow(),
            "email": .null, "source": .null,
        ], at: 0)
        return ok(["ok": true, "id": .string(id), "code": .string(code)])
    }

    // MARK: - Program partnerski

    private func affiliatePatch(_ q: [String: String], _ b: JSON) -> (Int, JSON) {
        if let pid = q["payout"] {
            let status = b["status"].str
            guard status == "paid" || status == "rejected" else { return fail("Nieprawidlowy status") }
            guard let i = payouts.firstIndex(where: { $0["id"]?.str == pid && $0["status"]?.str == "requested" }) else {
                return fail("Wyplata nie istnieje albo jest juz rozliczona.", 409)
            }
            payouts[i]["status"] = .string(status)
            payouts[i]["processedAt"] = msNow()
            let note = b["note"].str
            payouts[i]["note"] = note.isEmpty ? .null : .string(note)
            return ok(["ok": true, "id": .string(pid), "status": .string(status), "mailed": true])
        }
        if let code = q["code"] {
            guard let i = affiliates.firstIndex(where: { $0["code"]?.str == code }) else { return fail("Nie ma takiego kodu", 404) }
            affiliates[i]["active"] = .number((b["active"].bool ?? false) ? 1 : 0)
            return ok(["ok": true, "code": .string(code), "active": .bool(b["active"].bool ?? false)])
        }
        return fail("Brak payout lub code")
    }

    // MARK: - Cena

    private func pricePayload(changed: Bool?) -> JSON {
        var out: [String: JSON] = [
            "cents": ["pln": .number(Double(price.pln)), "eur": .number(Double(price.eur))],
            "defaults": ["pln": 69900, "eur": 16900], "min": 100, "max": 1_000_000,
            "history": .array(priceHistory),
        ]
        if let changed { out["changed"] = .bool(changed) }
        return .object(out)
    }

    private func pricePut(_ b: JSON) -> (Int, JSON) {
        guard let pln = b["pln"].int, (100...1_000_000).contains(pln) else { return fail("Cena PLN: 100–1000000 (grosze/centy, liczba całkowita).") }
        guard let eur = b["eur"].int, (100...1_000_000).contains(eur) else { return fail("Cena EUR: 100–1000000 (grosze/centy, liczba całkowita).") }
        let changed = pln != price.pln || eur != price.eur
        if changed {
            priceHistory.insert([
                "id": .string(nextId("ph")), "changedAt": msNow(),
                "old": ["pln": .number(Double(price.pln)), "eur": .number(Double(price.eur))],
                "new": ["pln": .number(Double(pln)), "eur": .number(Double(eur))],
                "actor": "właściciel (sesja demo)", "reason": .string(b["reason"].str),
            ], at: 0)
            price = (pln, eur)
        }
        return ok(pricePayload(changed: changed))
    }

    // MARK: - Banery

    private func bannerStatus(_ b: [String: JSON]) -> String {
        if !(b["active"]?.bool ?? false) { return "disabled" }
        let nowMs = Date().timeIntervalSince1970 * 1000
        if let e = b["endsAt"]?.double, nowMs >= e { return "expired" }
        if let s = b["startsAt"]?.double, nowMs < s { return "scheduled" }
        return "live"
    }

    private func bannerView(_ b: [String: JSON]) -> JSON {
        var v = b
        v["status"] = .string(bannerStatus(b))
        v["startsAtLocal"] = b["startsAt"]?.date.map { JSON.string(Sales.warsawLocal($0)) } ?? ""
        v["endsAtLocal"] = b["endsAt"]?.date.map { JSON.string(Sales.warsawLocal($0)) } ?? ""
        return .object(v)
    }

    private func bannerList() -> (Int, JSON) {
        ok([
            "banners": .array(banners.map(bannerView)),
            "tones": ["brand", "info", "success", "warning", "danger"],
            "palette": .object(Sales.defaultPalette.mapValues { JSON.string($0) }),
            "toneColors": .object(Sales.defaultToneColors.mapValues { v -> JSON in ["bg": .string(v.bg), "fg": .string(v.fg)] }),
            "pages": ["all", "home"],
            "limits": ["text": 200, "label": 60, "banners": 50],
            "now": msNow(),
        ])
    }

    private func localToMs(_ s: String) -> JSON? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = Fmt.warsaw
        f.dateFormat = "yyyy-MM-dd HH:mm"
        guard let d = f.date(from: s) else { return nil }
        return .number(d.timeIntervalSince1970 * 1000)
    }

    private func bannerSave(id: String?, _ b: JSON) -> (Int, JSON) {
        var base: [String: JSON] = [
            "id": .string(UUID().uuidString.lowercased()), "text": ["pl": ""], "linkUrl": "", "linkLabel": [:],
            "tone": "brand", "bg": "", "fg": "", "startsAt": .null, "endsAt": .null, "active": true, "priority": 0,
            "dismissible": true, "couponCode": "", "pages": "all", "version": 1, "createdAt": msNow(), "updatedAt": msNow(),
        ]
        var index: Int?
        if let id {
            guard let i = banners.firstIndex(where: { $0["id"]?.str == id }) else { return fail("Nie ma takiego banera.", 404) }
            base = banners[i]
            index = i
        }
        guard let obj = b.object else { return fail("Nieprawidłowy JSON.") }
        for (k, v) in obj {
            switch k {
            case "startsAtLocal", "endsAtLocal":
                let key = k == "startsAtLocal" ? "startsAt" : "endsAt"
                if v.str.isEmpty { base[key] = .null } else if let m = localToMs(v.str) { base[key] = m } else {
                    return fail("\(key == "startsAt" ? "Początek" : "Koniec"): format RRRR-MM-DD GG:MM (czas polski).")
                }
            default:
                base[k] = v
            }
        }
        if (base["text"]?["pl"].str ?? "").isEmpty { return fail("Tekst po polsku jest wymagany.") }
        base["updatedAt"] = msNow()
        if let index { banners[index] = base } else { banners.insert(base, at: 0) }
        return ok(["banner": bannerView(base)], id == nil ? 201 : 200)
    }

    // MARK: - Magazyn

    private func logMove(_ item: [String: JSON], delta: Int, reason: String, note: String? = nil) {
        movements.insert([
            "id": .string(nextId("mv")), "itemId": item["id"] ?? "", "itemName": item["name"] ?? "",
            "delta": .number(Double(delta)), "countAfter": item["count"] ?? 0, "reason": .string(reason),
            "actor": "właściciel", "note": note.map { JSON.string($0) } ?? .null, "createdAt": msNow(),
        ], at: 0)
    }

    private struct BomLine {
        var id: String
        var name: String
        var count: Int
        var perUnit: Int
    }

    private func bom() -> [BomLine] {
        inventory
            .filter { $0["kind"]?.str == "component" && ($0["required"]?.bool ?? false) }
            .map { BomLine(id: $0["id"]?.str ?? "", name: $0["name"]?.str ?? "", count: $0["count"]?.int ?? 0, perUnit: max(1, $0["perUnit"]?.int ?? 1)) }
            .sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
    }

    private func inventoryList() -> (Int, JSON) {
        let lines = bom()
        let enough = lines.map { l -> (id: String, name: String, enough: Int) in (l.id, l.name, l.count / l.perUnit) }
        let minV = enough.map(\.enough).min() ?? 0
        let limiting = enough.filter { $0.enough == minV }
        let stock = inventory.first { $0["id"]?.str == Sales.stockId }?["count"]?.int
        let low: [JSON] = inventory.compactMap { i in
            guard i["kind"]?.str == "component", let m = i["minAlert"]?.int, let c = i["count"]?.int, c <= m else { return nil }
            return ["id": i["id"] ?? "", "name": i["name"] ?? "", "count": .number(Double(c)), "minAlert": .number(Double(m))]
        }
        let sorted = inventory.sorted { ($0["name"]?.str ?? "").localizedCaseInsensitiveCompare($1["name"]?.str ?? "") == .orderedAscending }
        return ok([
            "ok": true,
            "items": .array(sorted.map { JSON.object($0) }),
            "stats": ["totalItems": .number(Double(inventory.count)), "totalUnits": .number(Double(inventory.reduce(0) { $0 + ($1["count"]?.int ?? 0) }))],
            "summary": [
                "buildable": .number(Double(lines.isEmpty ? 0 : minV)),
                "requiredCount": .number(Double(lines.count)),
                "bottleneck": limiting.first.map { l -> JSON in ["id": .string(l.id), "name": .string(l.name), "enough": .number(Double(l.enough))] } ?? .null,
                "limiting": .array(limiting.map { ["id": .string($0.id), "name": .string($0.name)] }),
                "stock": stock.map { JSON.number(Double($0)) } ?? .null,
                "lowStock": .array(low),
            ],
        ])
    }

    private func inventoryCreate(_ b: JSON) -> (Int, JSON) {
        let name = b["name"].str.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return fail("Brak nazwy") }
        let kind = b["kind"].str == "component" ? "component" : "other"
        let item: [String: JSON] = [
            "id": .string(nextId("item")), "name": .string(name), "count": .number(Double(max(0, b["count"].int ?? 0))),
            "notes": b["notes"].string.map { JSON.string($0) } ?? .null, "updatedAt": isoNow(), "kind": .string(kind),
            "perUnit": .number(Double(max(1, b["perUnit"].int ?? 1))),
            "required": .bool(kind == "component" && (b["required"].bool ?? true)),
            "minAlert": kind == "component" ? b["minAlert"] : .null,
        ]
        inventory.append(item)
        logMove(item, delta: item["count"]?.int ?? 0, reason: "manual", note: "Nowa pozycja")
        return ok(["ok": true, "id": item["id"] ?? ""])
    }

    private func inventoryPatch(_ id: String, _ b: JSON) -> (Int, JSON) {
        guard let i = inventory.firstIndex(where: { $0["id"]?.str == id }) else { return fail("Nie znaleziono", 404) }
        var it = inventory[i]
        if let n = b["name"].string { it["name"] = .string(n) }
        if b.object?["notes"] != nil { it["notes"] = b["notes"].string.map { JSON.string($0) } ?? .null }
        if id != Sales.stockId {
            if let k = b["kind"].string, k == "component" || k == "other" {
                it["kind"] = .string(k)
                if k == "other" { it["required"] = false; it["minAlert"] = .null }
            }
            if let p = b["perUnit"].int { it["perUnit"] = .number(Double(max(1, p))) }
            if let r = b["required"].bool, it["kind"]?.str == "component" { it["required"] = .bool(r) }
            if b.object?["minAlert"] != nil { it["minAlert"] = b["minAlert"].int.map { JSON.number(Double(max(0, $0))) } ?? .null }
        }
        let cur = it["count"]?.int ?? 0
        if let delta = b["delta"].int {
            let next = max(0, cur + delta)
            it["count"] = .number(Double(next))
            logMove(it, delta: next - cur, reason: "manual")
        } else if let c = b["count"].int {
            it["count"] = .number(Double(max(0, c)))
            logMove(it, delta: max(0, c) - cur, reason: "edit")
        }
        it["updatedAt"] = isoNow()
        inventory[i] = it
        return ok(["ok": true, "id": .string(id), "count": it["count"] ?? 0])
    }

    private func inventoryBuild(_ qty: Int) -> (Int, JSON) {
        guard (1...10_000).contains(qty) else { return fail("Podaj liczbę złożonych sztuk (1–10000)") }
        let lines = bom()
        let missing = lines.filter { $0.count < qty * $0.perUnit }
        if lines.isEmpty { return fail("Brak wymaganych części w magazynie — oznacz części jako wymagane.", 409) }
        if !missing.isEmpty {
            let text = missing.map { "\($0.name) (brak \(qty * $0.perUnit - $0.count))" }.joined(separator: ", ")
            return (409, ["ok": false, "error": .string("Brakuje: " + text), "missing": .array(missing.map {
                ["id": .string($0.id), "name": .string($0.name), "need": .number(Double(qty * $0.perUnit)),
                 "have": .number(Double($0.count)), "short": .number(Double(qty * $0.perUnit - $0.count))]
            })])
        }
        for l in lines {
            guard let i = inventory.firstIndex(where: { $0["id"]?.str == l.id }) else { continue }
            inventory[i]["count"] = .number(Double(l.count - qty * l.perUnit))
            logMove(inventory[i], delta: -qty * l.perUnit, reason: "build", note: "Złożono \(qty) szt.")
        }
        var stock = 0
        if let si = inventory.firstIndex(where: { $0["id"]?.str == Sales.stockId }) {
            stock = (inventory[si]["count"]?.int ?? 0) + qty
            inventory[si]["count"] = .number(Double(stock))
            logMove(inventory[si], delta: qty, reason: "build", note: "Złożono \(qty) szt.")
        }
        return ok(["ok": true, "built": .number(Double(qty)), "stock": .number(Double(stock)), "deducted": []])
    }

    private func inventoryPlan(_ target: Int) -> (Int, JSON) {
        let lines = bom()
        let buildable = lines.map { $0.count / $0.perUnit }.min() ?? 0
        let missing: [JSON] = lines.compactMap { l in
            let need = target * l.perUnit
            guard need > l.count else { return nil }
            return ["id": .string(l.id), "name": .string(l.name), "perUnit": .number(Double(l.perUnit)),
                    "have": .number(Double(l.count)), "need": .number(Double(need)), "missing": .number(Double(need - l.count))]
        }
        return ok(["ok": true, "target": .number(Double(target)), "buildable": .number(Double(buildable)), "missing": .array(missing)])
    }

    // MARK: - Licencje

    private func licenseList(_ q: [String: String]) -> (Int, JSON) {
        let filter = q["filter"] ?? "all"
        let needle = (q["q"] ?? "").lowercased()
        let limit = Int(q["limit"] ?? "") ?? 50
        let offset = Int(q["offset"] ?? "") ?? 0
        var rows = licenses
        if filter == "used" { rows = rows.filter { $0["isUsed"]?.bool ?? false } }
        if filter == "unused" { rows = rows.filter { !($0["isUsed"]?.bool ?? false) } }
        if !needle.isEmpty {
            rows = rows.filter {
                "\($0["code"]?.str ?? "") \($0["description"]?.str ?? "") \($0["usedByUser"]?["email"].str ?? "")".lowercased().contains(needle)
            }
        }
        let page = Array(rows.dropFirst(offset).prefix(limit))
        let used = licenses.filter { $0["isUsed"]?.bool ?? false }.count
        return ok([
            "licenses": .array(page.map { JSON.object($0) }),
            "total": .number(Double(rows.count)), "limit": .number(Double(limit)), "offset": .number(Double(offset)),
            "hasMore": .bool(offset + limit < rows.count),
            "counts": ["total": .number(Double(licenses.count)), "used": .number(Double(used)), "unused": .number(Double(licenses.count - used))],
        ])
    }

    private static let alphabet = Array("abcdefghjkmnpqrstuvwxyz23456789")

    private func licenseGenerate(_ b: JSON) -> (Int, JSON) {
        let count = b["count"].int ?? 1
        guard (1...100).contains(count) else { return fail("Count must be between 1 and 100") }
        var codes: [String] = []
        for _ in 0..<count {
            let code = String((0..<16).map { _ in Self.alphabet.randomElement() ?? "a" })
            codes.append(code)
            licenses.insert([
                "id": .string(UUID().uuidString.lowercased()), "code": .string(code),
                "description": .string(b["description"].string ?? "Generated \(ISO8601DateFormatter().string(from: Date()))"),
                "isUsed": false, "usedBy": .null, "usedAt": .null, "createdAt": isoNow(), "tokenValue": 2_000_000,
                "tokensGrantedAt": .null, "tokensGranted": 0, "usedByUser": .null,
            ], at: 0)
        }
        return ok(["success": true, "codes": .array(codes.map { JSON.string($0) }), "count": .number(Double(count)), "tokenValue": 2_000_000])
    }

    // MARK: - Dane startowe

    private func rental(_ id: String, _ number: String, _ status: String, name: String, email: String, days: Int,
                        createdAgo: Double, device: String? = nil, pickedAgo: Double? = nil, endIn: Double? = nil,
                        returnedAgo: Double? = nil, refunded: Bool = false, identity: String = "approved",
                        pickup: String = "WAW21M", pickupAddress: String = "ul. Marszałkowska 104, 00-017 Warszawa",
                        order: String? = nil, charges: [JSON] = []) -> [String: JSON] {
        [
            "id": .string(id), "rentalNumber": .string(number), "status": .string(status), "days": .number(Double(days)),
            "feeGrosze": .number(days <= 7 ? 7900 : days <= 30 ? 14900 : 24900), "depositGrosze": 30000,
            "customerName": .string(name), "customerEmail": .string(email), "customerPhone": "+48 600 123 456",
            "addressStreet": "", "addressPostcode": "", "addressCity": "",
            "pickupPoint": .string(pickup), "pickupPointAddress": .string(pickupAddress),
            "orderId": order.map { JSON.string($0) } ?? .null, "deviceId": device.map { JSON.string($0) } ?? .null, "pendingDeviceId": .null,
            "startAt": pickedAgo.map(iso) ?? .null,
            "endAt": endIn.map { iso(-$0) } ?? .null,
            "pickedUpAt": pickedAgo.map(iso) ?? .null,
            "createdAt": iso(createdAgo), "paidAt": status == "pending" ? .null : iso(createdAgo - 600),
            "returnedAt": returnedAgo.map(iso) ?? .null,
            "depositRefundedAt": refunded ? iso(1 * d) : .null,
            "notes": .null, "identityStatus": .string(identity), "identityName": .string(name),
            "charges": .array(charges),
        ]
    }

    private func seed() {
        rentals = [
            rental("rent_31", "WYP-2026-031", "paid", name: "Oliwia Pawlak", email: "oliwia.p@example.com", days: 30,
                   createdAgo: 5 * h, pickup: "KRA05N", pickupAddress: "ul. Długa 12, 31-147 Kraków", order: "demo_1192"),
            rental("rent_29", "WYP-2026-029", "active", name: "Bartek Sikora", email: "bartek.s@example.com", days: 30,
                   createdAgo: 34 * d, device: "A4CF12E8B9D0", pickedAgo: 32 * d, endIn: -2 * d),
            rental("rent_27", "WYP-2026-027", "active", name: "Maja Kubiak", email: "maja.k@example.com", days: 60,
                   createdAgo: 20 * d, device: "A4CF12E8C1F4", pickedAgo: 18 * d, endIn: 42 * d,
                   pickup: "POZ08M", pickupAddress: "ul. Głogowska 52, 60-736 Poznań"),
            rental("rent_28", "WYP-2026-028", "active", name: "Igor Baran", email: "igor.b@example.com", days: 7,
                   createdAgo: 1 * d, device: "A4CF12E8D277", identity: "review"),
            rental("rent_24", "WYP-2026-024", "returned", name: "Natalia Wróbel", email: "natalia.w@example.com", days: 30,
                   createdAgo: 40 * d, device: "A4CF12E8A011", pickedAgo: 38 * d, endIn: -8 * d, returnedAgo: 2 * d,
                   charges: [[
                       "id": "chg_1", "rentalId": "rent_24",
                       "lines": [["itemId": "cable", "label": "Brak kabla USB-C", "qty": 1, "unitGrosze": 2500],
                                 ["itemId": "late", "label": "Opóźnienie w odesłaniu (od 3. dnia po końcu najmu)", "qty": 3, "unitGrosze": 1000]],
                       "note": "Kalkulator wrócił bez kabla, 6 dni po terminie.", "amountGrosze": 5500, "status": "open",
                       "createdAt": iso(1 * d), "emailedAt": iso(1 * d), "paidAt": .null, "paidHow": .null, "cancelledAt": .null,
                   ]]),
            rental("rent_19", "WYP-2026-019", "returned", name: "Kuba Michalski", email: "kuba.m@example.com", days: 30,
                   createdAgo: 70 * d, device: "A4CF12E8B3C2", pickedAgo: 68 * d, endIn: -38 * d, returnedAgo: 36 * d,
                   refunded: true),
            rental("rent_32", "WYP-2026-032", "pending", name: "Ewa Szulc", email: "ewa.s@example.com", days: 7,
                   createdAgo: 2 * h, identity: "pending"),
        ]

        coupons = [
            ["id": "cpn_1", "code": "MATURA27", "type": "percent", "value": 10, "active": 1, "maxUses": .null, "usedCount": 27,
             "expiresAt": "2027-05-31", "createdAt": iso(60 * d), "email": .null, "source": .null],
            ["id": "cpn_2", "code": "WIOSNA50", "type": "fixed", "value": 5000, "active": 1, "maxUses": 10, "usedCount": 10,
             "expiresAt": "2026-11-30", "createdAt": iso(90 * d), "email": .null, "source": .null],
            ["id": "cpn_3", "code": "LEHRER10", "type": "percent", "value": 10, "active": 1, "maxUses": 50, "usedCount": 3,
             "expiresAt": .null, "createdAt": iso(30 * d), "email": .null, "source": .null],
            ["id": "cpn_4", "code": "KM-WRC-7Q2P", "type": "percent", "value": 5, "active": 1, "maxUses": 1, "usedCount": 1,
             "expiresAt": "2027-01-15", "createdAt": iso(6 * d), "email": "hania.w@example.com", "source": "payment_recovery"],
            ["id": "cpn_5", "code": "KM-ABN-3K8M", "type": "fixed", "value": 3000, "active": 1, "maxUses": 1, "usedCount": 0,
             "expiresAt": "2027-01-04", "createdAt": iso(2 * d), "email": "filip.k@example.com", "source": "cart_abandon"],
            ["id": "cpn_6", "code": "TEST", "type": "percent", "value": 100, "active": 0, "maxUses": 1, "usedCount": 0,
             "expiresAt": .null, "createdAt": iso(120 * d), "email": .null, "source": .null],
        ]

        affiliates = [
            ["code": "OLAMATMA", "userId": "usr_1", "email": "ola.korepetycje@example.com", "active": 1, "units": 27,
             "earnedCents": 168_300, "paidOutCents": 90_000, "availableCents": 61_200, "pendingCents": 17_100,
             "tier": ["key": "gold", "pct": 11]],
            ["code": "FIZYKPRO", "userId": "usr_2", "email": "fizyk.pro@example.com", "active": 1, "units": 12,
             "earnedCents": 58_900, "paidOutCents": 30_000, "availableCents": 23_800, "pendingCents": 5_100,
             "tier": ["key": "silver", "pct": 9]],
            ["code": "MATURA100", "userId": "usr_3", "email": "kanal.matura@example.com", "active": 1, "units": 4,
             "earnedCents": 13_900, "paidOutCents": 0, "availableCents": 13_900, "pendingCents": 0,
             "tier": ["key": "bronze", "pct": 7]],
            ["code": "STARYKOD", "userId": "usr_4", "email": "stary@example.com", "active": 0, "units": 1,
             "earnedCents": 2_700, "paidOutCents": 0, "availableCents": 2_700, "pendingCents": 0,
             "tier": ["key": "start", "pct": 5]],
        ]
        payouts = [
            ["id": "po_9", "userId": "usr_1", "email": "ola.korepetycje@example.com", "kind": "cash", "amountCents": 40_000,
             "tokens": .null, "status": "requested", "iban": "PL61109010140000071219812874", "holder": "Aleksandra Nowicka",
             "createdAt": ms(1 * d), "processedAt": .null, "note": .null],
            ["id": "po_8", "userId": "usr_2", "email": "fizyk.pro@example.com", "kind": "cash", "amountCents": 20_000,
             "tokens": .null, "status": "requested", "iban": "PL27114020040000300201355387", "holder": "Marek Fizyk",
             "createdAt": ms(3 * d), "processedAt": .null, "note": .null],
            ["id": "po_7", "userId": "usr_1", "email": "ola.korepetycje@example.com", "kind": "cash", "amountCents": 90_000,
             "tokens": .null, "status": "paid", "iban": "PL61109010140000071219812874", "holder": "Aleksandra Nowicka",
             "createdAt": ms(40 * d), "processedAt": ms(39 * d), "note": .null],
            ["id": "po_6", "userId": "usr_3", "email": "kanal.matura@example.com", "kind": "tokens", "amountCents": 5_000,
             "tokens": 500_000, "status": "done", "iban": .null, "holder": .null,
             "createdAt": ms(15 * d), "processedAt": ms(15 * d), "note": .null],
            ["id": "po_5", "userId": "usr_2", "email": "fizyk.pro@example.com", "kind": "cash", "amountCents": 10_000,
             "tokens": .null, "status": "rejected", "iban": "PL00", "holder": "Marek Fizyk",
             "createdAt": ms(50 * d), "processedAt": ms(49 * d), "note": "Nieprawidłowy numer konta"],
        ]

        priceHistory = [
            ["id": "ph_2", "changedAt": ms(25 * d), "old": ["pln": 64900, "eur": 15900], "new": ["pln": 69900, "eur": 16900],
             "actor": "właściciel (sesja 3f9a1c22)", "reason": "Nowa wersja obudowy"],
            ["id": "ph_1", "changedAt": ms(120 * d), "old": ["pln": 59900, "eur": 14900], "new": ["pln": 64900, "eur": 15900],
             "actor": "właściciel (sesja 7b20e9d1)", "reason": ""],
        ]

        let nowMs = Date().timeIntervalSince1970 * 1000
        banners = [
            ["id": "6f1c2a9e-1b7d-4c55-9a7e-0c1d2e3f4a51", "text": ["pl": "Matura 2027: -10% z kodem MATURA27 do końca maja", "en": "Matura 2027: 10% off with MATURA27"],
             "linkUrl": "/sklep", "linkLabel": ["pl": "Kup teraz", "en": "Buy now"], "tone": "brand", "bg": "", "fg": "",
             "startsAt": .null, "endsAt": .number(nowMs + 160 * d * 1000), "active": true, "priority": 10, "dismissible": true,
             "couponCode": "MATURA27", "pages": "all", "version": 3, "createdAt": ms(30 * d), "updatedAt": ms(2 * d)],
            ["id": "8a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c52", "text": ["pl": "Wypożycz KalkMate na miesiąc — od 149 zł"],
             "linkUrl": "/wypozyczenie", "linkLabel": ["pl": "Sprawdź"], "tone": "info", "bg": "ink", "fg": "lime",
             "startsAt": .number(nowMs + 5 * d * 1000), "endsAt": .null, "active": true, "priority": 0, "dismissible": true,
             "couponCode": "", "pages": "home", "version": 1, "createdAt": ms(1 * d), "updatedAt": ms(1 * d)],
            ["id": "9b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d53", "text": ["pl": "Black Friday: darmowa dostawa"],
             "linkUrl": "", "linkLabel": [:], "tone": "warning", "bg": "", "fg": "",
             "startsAt": ms(30 * d), "endsAt": ms(25 * d), "active": true, "priority": 0, "dismissible": false,
             "couponCode": "", "pages": "all", "version": 2, "createdAt": ms(32 * d), "updatedAt": ms(25 * d)],
        ]

        func part(_ id: String, _ name: String, _ count: Int, per: Int = 1, min: Int? = nil, notes: String = "") -> [String: JSON] {
            ["id": .string(id), "name": .string(name), "count": .number(Double(count)), "notes": notes.isEmpty ? .null : .string(notes),
             "updatedAt": iso(2 * d), "kind": "component", "perUnit": .number(Double(per)), "required": true,
             "minAlert": min.map { JSON.number(Double($0)) } ?? .null]
        }
        inventory = [
            ["id": .string(Sales.stockId), "name": "KalkMate v3.0 — stan magazynowy (strona główna)", "count": 11, "notes": .null,
             "updatedAt": iso(5 * h), "kind": "product", "perUnit": 1, "required": false, "minAlert": .null],
            part("czesc-pcb", "PCB v4 (zmontowana)", 24, min: 10),
            part("czesc-bateria", "Bateria LiPo", 31, min: 10, notes: "LiPo 3.7 V"),
            part("czesc-oled", "OLED SSD1322 256×64", 9, min: 10),
            part("czesc-kamera", "Kamera OV2640", 40),
            part("czesc-obudowa", "Obudowa (komplet)", 18, min: 5),
            part("czesc-klawiatura", "Membrana klawiatury", 52),
            part("czesc-srubki", "Śrubki obudowy", 210, per: 4, min: 40),
            ["id": "pudelka", "name": "Pudełka z nadrukiem", "count": 85, "notes": "Drukarnia Kraków", "updatedAt": iso(9 * d),
             "kind": "other", "perUnit": 1, "required": false, "minAlert": .null],
            ["id": "ulotki", "name": "Ulotki z kodem rabatowym", "count": 400, "notes": .null, "updatedAt": iso(9 * d),
             "kind": "other", "perUnit": 1, "required": false, "minAlert": .null],
        ]
        movements = [
            ["id": "mv_5", "itemId": .string(Sales.stockId), "itemName": "KalkMate v3.0 — stan magazynowy (strona główna)", "delta": -1, "countAfter": 11,
             "reason": "manual", "actor": "właściciel", "note": .null, "createdAt": ms(5 * h)],
            ["id": "mv_4", "itemId": .string(Sales.stockId), "itemName": "KalkMate v3.0 — stan magazynowy (strona główna)", "delta": 5, "countAfter": 12,
             "reason": "build", "actor": "właściciel", "note": "Złożono 5 szt.", "createdAt": ms(2 * d)],
            ["id": "mv_3", "itemId": "czesc-oled", "itemName": "OLED SSD1322 256×64", "delta": -5, "countAfter": 9,
             "reason": "build", "actor": "właściciel", "note": "Złożono 5 szt.", "createdAt": ms(2 * d)],
            ["id": "mv_2", "itemId": "czesc-bateria", "itemName": "Bateria LiPo", "delta": 20, "countAfter": 36,
             "reason": "manual", "actor": "moderator: magazyn", "note": .null, "createdAt": ms(6 * d)],
            ["id": "mv_1", "itemId": "pudelka", "itemName": "Pudełka z nadrukiem", "delta": 100, "countAfter": 100,
             "reason": "edit", "actor": "właściciel", "note": .null, "createdAt": ms(9 * d)],
        ]

        let codes = ["k7mx3pqa9tzr2bnd", "h4wc8ksv2ejy6qfm", "p9tr2xna5gkd3hzu", "e6ub3jmw8rsc4ytn", "z2qf7dhk4vmx9aep", "m5yn9cra2tbw6jkx"]
        licenses = codes.enumerated().map { i, code -> [String: JSON] in
            let used = i >= 3
            return [
                "id": .string("lic_\(i)"), "code": .string(code),
                "description": .string(i < 3 ? "Partia grudzień 2026 (pudełka)" : "Partia listopad 2026"),
                "isUsed": .bool(used), "usedBy": used ? .string("usr_\(i)") : .null,
                "usedAt": used ? iso(Double(i) * d) : .null, "createdAt": iso(Double(10 + i * 5) * d),
                "tokenValue": 2_000_000, "tokensGrantedAt": used && i != 5 ? iso(Double(i) * d) : .null,
                "tokensGranted": used && i != 5 ? 2_000_000 : 0,
                "usedByUser": used ? ["id": .string("usr_\(i)"), "email": .string(["", "", "", "zuzia.w@example.com", "michal.k@example.com", "julia.z@example.com"][i]), "name": .null] : .null,
            ]
        }
    }
}
