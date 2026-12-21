import Foundation

/// Stuby trybu demo dla grupy „Marketing” (Analityka, Blog, Newsletter, Mailing, Opinie).
/// Kształty jak w website/src/app/api/admin/{conversion,analytics/visits,blog,newsletter,mailing,mcp,reviews}.
/// Dane przykładowe — bez prawdziwych klientów.
extension DemoStubs {
    @objc static func stubMarketing(_ r: DemoRequest) -> DemoReply? {
        DemoMarketing.respond(r)
    }
}

enum DemoMarketing {
    private static let h: Double = 3600
    private static let d: Double = 86_400

    static func respond(_ r: DemoRequest) -> DemoReply? {
        guard let (status, value) = route(r) else { return nil }
        return DemoReply(value, status: status)
    }

    /// (status, JSON) albo `nil`, gdy trasa nie należy do Marketingu.
    static func route(_ r: DemoRequest) -> (Int, JSON)? {
        let now = r.now
        let days = Int(r.query["days"] ?? "") ?? 30
        switch (r.method, r.route) {
        case ("GET", "/api/admin/conversion"):
            return (200, conversion(days: days, now: now))
        case ("GET", "/api/admin/analytics/visits"):
            return (200, visits(days: days, now: now))

        case ("GET", "/api/admin/blog"):
            let status = r.query["status"] ?? ""
            let q = (r.query["q"] ?? "").lowercased()
            let list = posts(now).filter { p in
                (status.isEmpty || p["status"].str == status) && (q.isEmpty || p["title"].str.lowercased().contains(q))
            }.map { p -> JSON in
                var o = p.object ?? [:]
                o["wordCount"] = .number(Double(wordCount(p["content"].str)))
                o["content"] = nil
                return .object(o)
            }
            return (200, ["ok": true, "posts": .array(list)])
        case ("POST", "/api/admin/blog"):
            var o = r.body?.object ?? [:]
            o["id"] = "6f1d3c2a-0000-4000-8000-00000000demo"
            if (o["slug"]?.string ?? "").isEmpty { o["slug"] = .string(slug(o["title"]?.string ?? "wpis")) }
            o["createdAt"] = iso(now, 0)
            o["updatedAt"] = iso(now, 0)
            o["publishedAt"] = o["status"]?.string == "published" ? iso(now, 0) : .null
            return (200, ["ok": true, "post": .object(o)])

        case ("GET", "/api/admin/newsletter/recipients"):
            return (200, ["ok": true, "recipients": .array(recipients(consentOnly: r.query["consentOnly"] != "0", country: r.query["country"] ?? "all"))])
        case ("GET", "/api/admin/newsletter/campaigns"):
            return (200, ["ok": true, "campaigns": .array(campaigns(now))])
        case ("POST", "/api/admin/newsletter/campaigns"):
            return (200, ["ok": true, "id": "nl_demo_new", "total": 214])
        case ("POST", "/api/admin/newsletter/test"):
            return (200, ["ok": true])
        case ("POST", "/api/admin/newsletter/unsubscribe"):
            return (200, ["ok": true])
        case ("POST", "/api/admin/newsletter/translate"):
            let c = r.body?["content"] ?? [:]
            var out: [String: JSON] = [:]
            for (lang, prefix) in [("en", "[EN] "), ("de", "[DE] "), ("cs", "[CS] "), ("sk", "[SK] ")] {
                out[lang] = ["subject": .string(prefix + c["subject"].str), "preheader": c["preheader"],
                             "eyebrow": c["eyebrow"], "title": .string(prefix + c["title"].str),
                             "body": .string(prefix + c["body"].str), "ctaText": c["ctaText"]]
            }
            return (200, ["ok": true, "translations": .object(out)])
        case ("POST", "/api/admin/newsletter/compose"):
            return (200, ["ok": true, "draft": [
                "subject": "Ostatnie 100 dni do matury — plan z KalkMate",
                "preheader": "Jak rozłożyć powtórki i nie zwariować",
                "eyebrow": "Matura 2027", "title": "100 dni. Jeden plan.",
                "body": "Cześć {{imie}},\n\nzostało **100 dni** do matury. Przygotowaliśmy plan powtórek:\n\n## Co robić co tydzień\n- 3 arkusze CKE z matematyki\n- 1 dzień na błędy\n- krótkie powtórki z fizyki\n\nPowodzenia!",
                "ctaText": "Zobacz plan", "ctaUrl": "https://kalkmate.pl/blog/plan-100-dni",
            ]])

        case ("GET", "/api/admin/mailing"):
            return (200, ["flows": .array(flows(now))])
        case ("POST", "/api/admin/mailing"):
            let action = r.body?["action"].string ?? ""
            let flowId = r.body?["flowId"].string ?? ""
            switch action {
            case "toggle": return (200, ["ok": true, "enabled": r.body?["enabled"] ?? false])
            case "preview": return (200, flowPreview(flowId, locale: r.body?["locale"].string ?? "pl"))
            case "test": return (200, ["ok": true, "status": "sent"])
            default: return (400, ["error": "Nieznana akcja"])
            }

        case ("GET", "/api/admin/mcp/status"):
            return (200, mcpStatus())
        case ("GET", "/api/admin/mcp/clients"):
            return (200, ["clients": .array(mcpClients(now))])
        case ("DELETE", "/api/admin/mcp/clients"):
            return (200, ["ok": true, "revokedTokens": 3])
        case ("GET", "/api/admin/mcp/audit"):
            return (200, mcpAudit(now, tool: r.query["tool"] ?? "", before: Int(r.query["before"] ?? "")))
        case ("GET", "/api/admin/mcp/newsletter-drafts"):
            let status = r.query["status"] ?? ""
            return (200, ["drafts": .array(drafts(now).filter { status.isEmpty || $0["status"].str == status })])

        case ("GET", "/api/admin/reviews"):
            return (200, reviews(now))
        case ("PATCH", "/api/admin/reviews"), ("POST", "/api/admin/reviews"):
            if r.method == "POST" {
                return (200, ["ok": true, "email": "filip.k@example.com", "orderNumber": "KM-2026-1150"])
            }
            return (200, ["ok": true])
        default:
            break
        }

        // /api/admin/blog/{id}[/publish|/unpublish]
        if r.route.hasPrefix("/api/admin/blog/") {
            let rest = r.route.dropFirst("/api/admin/blog/".count).split(separator: "/").map(String.init)
            let id = rest.first ?? ""
            let all = posts(now)
            guard var post = all.first(where: { $0["id"].str == id })?.object else {
                return (404, ["ok": false, "error": "Nie ma takiego wpisu"])
            }
            switch (r.method, rest.dropFirst().first ?? "") {
            case ("GET", ""):
                return (200, ["ok": true, "post": .object(post)])
            case ("PUT", ""), ("PATCH", ""):
                for (k, v) in r.body?.object ?? [:] { post[k] = v }
                post["updatedAt"] = iso(now, 0)
                return (200, ["ok": true, "post": .object(post)])
            case ("DELETE", ""):
                return (200, ["ok": true])
            case ("POST", "publish"):
                post["status"] = "published"
                post["publishedAt"] = iso(now, 0)
                return (200, ["ok": true, "post": .object(post)])
            case ("POST", "unpublish"):
                post["status"] = "draft"
                return (200, ["ok": true, "post": .object(post)])
            default:
                return (404, ["ok": false, "error": ""])
            }
        }
        // /api/admin/newsletter/campaigns/{id}
        if r.route.hasPrefix("/api/admin/newsletter/campaigns/") {
            let id = String(r.route.dropFirst("/api/admin/newsletter/campaigns/".count))
            if r.method == "GET" {
                let failures: [JSON] = id == "nl_demo_2" ? [
                    ["email": "stary.adres@example.com", "error": "550 5.1.1 Mailbox does not exist"],
                    ["email": "pelna.skrzynka@example.com", "error": "452 4.2.2 Mailbox full"],
                ] : []
                return (200, ["ok": true, "content": sampleContent(), "failures": .array(failures)])
            }
            if r.body?["action"].string == "retry_failed" { return (200, ["ok": true, "requeued": 2]) }
            return (200, ["ok": true])
        }
        // /api/admin/mcp/clients/{id}, /api/admin/mcp/grants/{id}
        if r.method == "DELETE" && (r.route.hasPrefix("/api/admin/mcp/clients/") || r.route.hasPrefix("/api/admin/mcp/grants/")) {
            return (200, ["ok": true, "revokedTokens": 1])
        }
        // /api/admin/mcp/newsletter-drafts/{id}
        if r.route.hasPrefix("/api/admin/mcp/newsletter-drafts/") {
            let id = String(r.route.dropFirst("/api/admin/mcp/newsletter-drafts/".count))
            guard var draft = drafts(now).first(where: { $0["id"].str == id })?.object else {
                return (404, ["error": "Nie ma takiego szkicu."])
            }
            if r.method == "GET" { return (200, ["draft": .object(draft)]) }
            switch r.body?["action"].string ?? "" {
            case "preview":
                let lang = r.body?["lang"].string ?? "pl"
                return (200, ["subject": draft["subject"] ?? "", "html": .string(previewHTML(draft["content"] ?? [:], lang: lang)),
                              "translated": .bool(lang == "pl" || lang == "en" || lang == "de"), "lang": .string(lang),
                              "recipients": ["total": 214, "byLang": ["pl": 188, "en": 15, "de": 11]]])
            case "edit":
                var c = draft["content"]?.object ?? [:]
                for k in ["subject", "title", "preheader", "eyebrow", "body", "ctaText", "ctaUrl"] {
                    if let v = r.body?[k].string { c[k] = .string(v) }
                }
                draft["content"] = .object(c)
                draft["subject"] = c["subject"]
                return (200, ["ok": true, "draft": .object(draft)])
            case "approve":
                draft["status"] = "approved"
                draft["campaignId"] = "nl_demo_mcp"
                return (200, ["ok": true, "draft": .object(draft), "campaign": ["id": "nl_demo_mcp", "total": 214]])
            case "reject":
                draft["status"] = "rejected"
                return (200, ["ok": true, "draft": .object(draft), "campaign": .null])
            default:
                return (400, ["error": "action: approve | reject | preview | edit"])
            }
        }
        return nil
    }

    // MARK: - Pomocnicze

    private static func iso(_ now: Date, _ ago: Double) -> JSON {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return .string(f.string(from: now.addingTimeInterval(-ago)))
    }

    private static func ms(_ now: Date, _ ago: Double) -> JSON {
        .number(floor((now.timeIntervalSince1970 - ago) * 1000))
    }

    private static func day(_ now: Date, minus n: Int) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Warsaw")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: now.addingTimeInterval(-Double(n) * d))
    }

    private static func wordCount(_ s: String) -> Int {
        s.split { $0.isWhitespace }.count
    }

    private static func slug(_ s: String) -> String {
        let allowed = Set("abcdefghijklmnopqrstuvwxyz0123456789")
        var out = ""
        for ch in s.lowercased() {
            if allowed.contains(ch) { out.append(ch) } else if !out.hasSuffix("-") { out.append("-") }
        }
        return out.trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    }

    /// Deterministyczny „szum” do serii dziennych (bez losowości — zrzuty ekranu są powtarzalne).
    private static func wave(_ i: Int, _ base: Double, _ amp: Double) -> Int {
        let x = Double(i)
        return max(0, Int((base + amp * sin(x * 0.9) + amp * 0.5 * cos(x * 2.3) + (i % 7 == 5 || i % 7 == 6 ? -amp * 0.6 : 0)).rounded()))
    }

    // MARK: - Konwersja

    private static func rank(_ items: [(String, Int)], of total: Int, field: String) -> JSON {
        .array(items.map { k, c in
            JSON.object(["key": .string(k), "count": .number(Double(c)), field: .number((Double(c) * 1000 / Double(max(1, total))).rounded() / 10)])
        })
    }

    private static func breakdown(_ key: String, _ c: [Int], withPaid: Bool) -> JSON {
        func pct(_ a: Int, _ b: Int) -> JSON { b > 0 ? .number((Double(a) * 1000 / Double(b)).rounded() / 10) : .null }
        return [
            "key": .string(key), "landing_view": .number(Double(c[0])), "view_buy": .number(Double(c[1])),
            "form_open": .number(Double(c[2])), "form_submit": .number(Double(c[3])), "payment_start": .number(Double(c[4])),
            "paid": .number(Double(withPaid ? c[5] : 0)),
            "rates": ["viewToOpen": pct(c[2], c[1]), "landingToPayment": pct(c[4], c[0]), "landingToPaid": withPaid ? pct(c[5], c[0]) : .null],
        ]
    }

    static func conversion(days: Int, now: Date) -> JSON {
        let k = Double(days) / 30
        func n(_ v: Int) -> Int { max(0, Int((Double(v) * k).rounded())) }
        let counts = [n(4820), n(2140), n(612), n(214), n(165), n(79)]
        let prev = [n(4410), n(1980), n(590), n(188), n(151), n(66)]
        let keys = ["landing_view", "view_buy", "form_open", "form_submit", "payment_start", "paid"]
        var steps: [JSON] = []
        for (i, key) in keys.enumerated() {
            let rate: JSON = i == 0 ? .null : .number((Double(counts[i]) * 1000 / Double(max(1, counts[i - 1]))).rounded() / 10)
            let prate: JSON = i == 0 ? .null : .number((Double(prev[i]) * 1000 / Double(max(1, prev[i - 1]))).rounded() / 10)
            steps.append(["key": .string(key), "label": "", "count": .number(Double(counts[i])), "prev": .number(Double(prev[i])),
                          "deltaPct": .number((Double(counts[i] - prev[i]) * 1000 / Double(max(1, prev[i]))).rounded() / 10),
                          "rateFromPrev": rate, "prevRateFromPrev": prate])
        }
        let daily: [JSON] = (0..<days).reversed().map { i in
            let j = days - i
            return ["day": .string(day(now, minus: i)), "landing_view": .number(Double(wave(j, 160, 40))),
                    "view_buy": .number(Double(wave(j, 71, 18))), "form_open": .number(Double(wave(j, 20, 6))),
                    "form_submit": .number(Double(wave(j, 7, 3))), "payment_start": .number(Double(wave(j, 5.5, 2.5))),
                    "paid": .number(Double(wave(j + 3, 2.6, 1.6)))]
        }
        let landing = counts[0], formOpen = counts[2]
        let payments: JSON = [
            "days": .number(Double(days)),
            "providers": [
                provider("p24", "Przelewy24", starts: n(128), paid: n(61), abandoned: n(52), reminders: n(24), recovered: n(5), pln: n(274500)),
                provider("stripe", "Stripe", starts: n(37), paid: n(18), abandoned: n(15), reminders: n(5), recovered: n(1), pln: n(54900)),
            ],
            "total": provider("all", "", starts: n(165), paid: n(79), abandoned: n(67), reminders: n(29), recovered: n(6), pln: n(329400)),
            "returns": [],
            "reminderCoupons": ["issued": .number(Double(n(29))), "used": .number(Double(n(4)))],
            "p24MedianMinutesToPay": 3.5,
            "stripeRetentionDays": 90,
        ]
        return [
            "days": .number(Double(days)),
            "period": ["from": .string(day(now, minus: days - 1)), "to": .string(day(now, minus: 0))],
            "previous": ["from": .string(day(now, minus: 2 * days - 1)), "to": .string(day(now, minus: days))],
            "steps": .array(steps),
            "overall": ["landingToPaid": 1.6, "prevLandingToPaid": 1.5, "landingToPayment": 3.4, "prevLandingToPayment": 3.4,
                        "paymentToPaid": 47.9, "prevPaymentToPaid": 43.7],
            "byDevice": [breakdown("mobile", [n(3420), n(1460), n(390), n(131), n(98), 0], withPaid: false),
                         breakdown("desktop", [n(1310), n(650), n(214), n(81), n(66), 0], withPaid: false),
                         breakdown("unknown", [n(90), n(30), n(8), n(2), n(1), 0], withPaid: false)],
            "byLang": [breakdown("pl", [n(4310), n(1930), n(560), n(198), n(152), 0], withPaid: false),
                       breakdown("de", [n(290), n(130), n(33), n(10), n(9), 0], withPaid: false),
                       breakdown("en", [n(220), n(80), n(19), n(6), n(4), 0], withPaid: false)],
            "bySource": [breakdown("social", [n(2210), n(1010), n(270), n(92), n(71), n(33)], withPaid: true),
                         breakdown("search", [n(1320), n(610), n(190), n(70), n(55), n(28)], withPaid: true),
                         breakdown("direct", [n(780), n(330), n(102), n(34), n(26), n(12)], withPaid: true),
                         breakdown("email", [n(260), n(120), n(36), n(14), n(11), n(5)], withPaid: true),
                         breakdown("ai", [n(150), n(50), n(10), n(3), n(2), n(1)], withPaid: true),
                         breakdown("referral", [n(100), n(20), n(4), n(1), 0, 0], withPaid: true)],
            "byCampaign": [breakdown("matura2027", [n(1240), n(590), n(160), n(55), n(42), n(21)], withPaid: true),
                           breakdown("tiktok-film-promo", [n(640), n(280), n(70), n(22), n(17), n(7)], withPaid: true),
                           breakdown("winback_30d", [n(120), n(64), n(22), n(9), n(8), n(4)], withPaid: true)],
            "scrollDepth": rank([("25", n(3900)), ("50", n(3010)), ("75", n(2380)), ("100", n(1910))], of: landing, field: "pctOfLanding"),
            "sections": rank([("jak-dziala", n(3610)), ("przedmioty", n(3120)), ("hardware", n(2700)), ("galeria", n(2420)),
                              ("opinie", n(2190)), ("wypozyczenie", n(1630)), ("faq", n(1480))], of: landing, field: "pctOfLanding"),
            "ctaClicks": rank([("hero_buy", n(820)), ("sticky", n(540)), ("buy_order", n(410)), ("hero_how", n(260)),
                               ("nav_rent", n(120)), ("footer_buy", n(60))], of: landing, field: "pctOfLanding"),
            "faqOpens": rank([("3", n(410)), ("1", n(380)), ("7", n(220)), ("2", n(140))], of: landing, field: "pctOfLanding"),
            "planInteractions": rank([("qty_2", n(88)), ("coupon_toggle", n(74)), ("country_intl", n(31))], of: formOpen, field: "pctOfFormOpen"),
            "coupon": rank([("ok", n(41)), ("invalid", n(23)), ("rejected", n(3))], of: n(67), field: "pctOfCouponAttempts"),
            "checkoutErrors": .array([
                ["key": "pickup_point", "count": .number(Double(n(96))), "pctOfErrors": 41.0, "perFormOpen": 15.7],
                ["key": "address", "count": .number(Double(n(52))), "pctOfErrors": 22.2, "perFormOpen": 8.5],
                ["key": "personalize_code", "count": .number(Double(n(38))), "pctOfErrors": 16.2, "perFormOpen": 6.2],
                ["key": "payment_failed", "count": .number(Double(n(29))), "pctOfErrors": 12.4, "perFormOpen": 4.7],
                ["key": "coupon_rejected", "count": .number(Double(n(19))), "pctOfErrors": 8.1, "perFormOpen": 3.1],
            ]),
            "checkoutClose": rank([("form", n(240)), ("map", n(96)), ("payment", n(61)), ("success", n(70)), ("error", n(12))],
                                  of: n(479), field: "pctOfCloses"),
            "timeToAction": [
                "view_buy": rank([("lt10s", n(220)), ("10-30s", n(460)), ("30-60s", n(610)), ("1-3m", n(560)), ("3-10m", n(230)), ("gt10m", n(60))], of: counts[1], field: "pctOfLanding"),
                "form_open": rank([("10-30s", n(60)), ("30-60s", n(140)), ("1-3m", n(250)), ("3-10m", n(120)), ("gt10m", n(42))], of: counts[2], field: "pctOfLanding"),
                "form_submit": rank([("1-3m", n(70)), ("3-10m", n(98)), ("gt10m", n(46))], of: counts[3], field: "pctOfLanding"),
            ],
            "timeToPay": rank([("lt5m", n(52)), ("5-30m", n(12)), ("30m-2h", n(6)), ("2-24h", n(6)), ("gt24h", n(3))], of: counts[5], field: "pctOfPaid"),
            "daily": .array(daily),
            "payments": payments,
            "paymentsBySource": .array([
                paySource("matura2027", "campaign", "social", starts: n(42), paid: n(21), pln: n(1152900)),
                paySource("winback_30d", "flow", "email", starts: n(8), paid: n(4), pln: n(219600)),
                paySource("cart_reminder", "flow", "email", starts: n(6), paid: n(3), pln: n(164700)),
                paySource("search", "channel", "search", starts: n(55), paid: n(28), pln: n(1537200)),
                paySource("direct", "channel", "direct", starts: n(26), paid: n(12), pln: n(658800)),
            ]),
        ]
    }

    private static func provider(_ provider: String, _ label: String, starts: Int, paid: Int, abandoned: Int,
                                 reminders: Int, recovered: Int, pln: Int) -> JSON {
        [
            "provider": .string(provider), "label": .string(label),
            "paymentStarts": .number(Double(starts)), "ordersCreated": .number(Double(max(0, starts - 2))),
            "paid": .number(Double(paid)), "paidWithoutReminder": .number(Double(paid - recovered)),
            "abandoned": .number(Double(abandoned)), "remindersSent": .number(Double(reminders)),
            "recovered": .number(Double(recovered)), "recoveredRevenue": ["pln": .number(Double(pln)), "eur": 0],
            "autoSettled": 1,
            "startToPaidPct": .number(Double(paid) * 100 / Double(max(1, starts))),
            "abandonPct": .number(Double(abandoned) * 100 / Double(max(1, starts))),
            "recoveryPct": .number(Double(recovered) * 100 / Double(max(1, reminders))),
        ]
    }

    private static func paySource(_ key: String, _ kind: String, _ channel: String, starts: Int, paid: Int, pln: Int) -> JSON {
        [
            "key": .string(key), "kind": .string(kind), "channel": .string(channel),
            "paymentStart": .number(Double(starts)), "paymentStartP24": .number(Double(starts * 3 / 4)),
            "paymentStartStripe": .number(Double(starts - starts * 3 / 4)), "paid": .number(Double(paid)),
            "revenuePln": .number(Double(pln)), "revenueEur": 0,
            "startToPaid": .number((Double(paid) * 1000 / Double(max(1, starts))).rounded() / 10),
        ]
    }

    // MARK: - Ruch i źródła

    static func visits(days: Int, now: Date) -> JSON {
        let k = Double(days) / 30
        func n(_ v: Int) -> Int { max(0, Int((Double(v) * k).rounded())) }
        let daily: [JSON] = (0..<days).reversed().map { i in
            let j = days - i
            let views = wave(j, 310, 70)
            return ["date": .string(day(now, minus: i)), "views": .number(Double(views)), "unique": .number(Double(views * 58 / 100))]
        }
        let hourly: [JSON] = (0..<24).map { hour in
            let base = [4, 2, 1, 1, 1, 2, 6, 14, 22, 26, 28, 31, 35, 38, 44, 52, 60, 66, 71, 78, 84, 70, 41, 14][hour]
            return ["hour": .number(Double(hour)), "count": .number(Double(n(base * 5)))]
        }
        func agg(_ s: Int, _ o: Int, _ pln: Int, _ eur: Int = 0) -> [String: JSON] {
            ["sessions": .number(Double(n(s))), "orders": .number(Double(n(o))), "pln": .number(Double(n(pln))), "eur": .number(Double(n(eur)))]
        }
        func row(_ extra: [String: JSON], _ a: [String: JSON]) -> JSON { .object(extra.merging(a) { x, _ in x }) }
        return [
            "overview": ["totalViews": .number(Double(n(9340))), "uniqueVisitors": .number(Double(n(5410))),
                         "todayViews": 342, "todayUnique": 201, "yesterdayViews": 318,
                         "avgDailyViews": .number(Double(n(9340) / max(1, days)))],
            "daily": .array(daily),
            "topPages": .array([("/", 4810), ("/blog/jak-zdac-mature-z-matematyki", 1120), ("/wypozyczenie", 640),
                                ("/blog/plan-nauki-do-matury", 590), ("/konto", 410), ("/de", 280)].map {
                ["page": .string($0.0), "views": .number(Double(n($0.1)))]
            }),
            "referrers": .array([("google.com", 2210), ("tiktok.com", 1630), ("instagram.com", 940), ("chatgpt.com", 210),
                                 ("youtube.com", 180), ("facebook.com", 120)].map {
                ["source": .string($0.0), "count": .number(Double(n($0.1)))]
            }),
            "devices": ["mobile": .number(Double(n(6720))), "desktop": .number(Double(n(2620)))],
            "hourly": .array(hourly),
            "byDomain": .array([("kalkmate.pl", 8810), ("kalkmate.eu", 530)].map {
                ["domain": .string($0.0), "views": .number(Double(n($0.1))), "unique": .number(Double(n($0.1 * 6 / 10)))]
            }),
            "sources": [
                "channels": .array([
                    row(["label": "Social media"], agg(3120, 33, 1811700)),
                    row(["label": "Wyszukiwarka"], agg(2470, 28, 1482300, 25800)),
                    row(["label": "Wejście bezpośrednie"], agg(1410, 12, 658800)),
                    row(["label": "E-mail"], agg(380, 5, 274500)),
                    row(["label": "Asystenci AI"], agg(210, 1, 54900)),
                ]),
                "top": .array([
                    row(["source": "google", "label": "Wyszukiwarka"], agg(2310, 27, 1427400, 25800)),
                    row(["source": "tiktok", "label": "Social media"], agg(1880, 21, 1152900)),
                    row(["source": "instagram", "label": "Social media"], agg(990, 9, 494100)),
                    row(["source": "newsletter", "label": "E-mail"], agg(380, 5, 274500)),
                    row(["source": "chatgpt", "label": "Asystenci AI"], agg(210, 1, 54900)),
                ]),
                "campaigns": .array([
                    row(["campaign": "matura2027", "source": "instagram"], agg(1240, 21, 1152900)),
                    row(["campaign": "film-promo-grudzien", "source": "tiktok"], agg(640, 7, 384300)),
                    row(["campaign": "winback_30d", "source": "newsletter"], agg(120, 4, 219600)),
                ]),
                "totalOrders": .number(Double(n(79))),
                "unattributed": .number(Double(n(4))),
            ],
        ]
    }

    // MARK: - Blog

    static func posts(_ now: Date) -> [JSON] {
        let longBody = """
        Matura z matematyki to dla wielu osób najtrudniejszy egzamin. W tym poradniku pokazujemy, jak zdać maturę z matematyki z planem na 8 tygodni.

        ## Plan powtórek na 8 tygodni

        Zacznij od **arkuszy CKE** z ostatnich lat. Każdy tydzień zamykaj jednym pełnym arkuszem.

        - tydzień 1–2: funkcje i równania
        - tydzień 3–4: geometria
        - tydzień 5–6: prawdopodobieństwo i statystyka
        - tydzień 7–8: pełne arkusze

        ## Jak ćwiczyć zadania otwarte

        Zapisuj *każdy* krok rozwiązania — egzaminator ocenia tok rozumowania. Pomaga w tym [KalkMate](/#kup-teraz), który pokazuje rozwiązanie krok po kroku.

        > Najczęstszy błąd: brak odpowiedzi na końcu zadania.

        ## Najczęstsze pytania

        ### Ile arkuszy trzeba zrobić?

        Minimum 10 pełnych arkuszy. Więcej w [planie nauki](/blog/plan-nauki-do-matury).
        """
        return [
            ["id": "1b6f2e1c-0d6a-4c3e-9a51-2f1e7c0a1001", "slug": "jak-zdac-mature-z-matematyki",
             "title": "Jak zdać maturę z matematyki — plan na 8 tygodni (2027)",
             "description": "Sprawdzony plan powtórek do matury z matematyki: arkusze CKE, zadania otwarte i najczęstsze błędy. Ile arkuszy zrobić i jak ćwiczyć krok po kroku.",
             "content": .string(longBody), "coverImage": "/blog/matura-matematyka.jpg", "coverAlt": "Arkusz maturalny z matematyki i kalkulator",
             "tags": ["matura", "matematyka", "plan nauki"], "status": "published", "publishedAt": iso(now, 12 * d),
             "createdAt": iso(now, 14 * d), "updatedAt": iso(now, 2 * d), "author": "Kacper Popko", "locale": "pl",
             "canonical": .null, "readingMinutes": 7],
            ["id": "1b6f2e1c-0d6a-4c3e-9a51-2f1e7c0a1002", "slug": "plan-nauki-do-matury",
             "title": "Plan nauki do matury: 100 dni krok po kroku",
             "description": "Jak rozłożyć naukę do matury na 100 dni — tygodniowy plan dla matematyki, fizyki i chemii.",
             "content": "Plan nauki do matury warto zacząć 100 dni przed egzaminem.\n\n## Tydzień po tygodniu\n\nKrótki opis.",
             "coverImage": "", "coverAlt": "", "tags": ["matura", "plan nauki"], "status": "published",
             "publishedAt": iso(now, -2 * d), "createdAt": iso(now, 6 * d), "updatedAt": iso(now, 1 * d),
             "author": "Zespół KalkMate", "locale": "pl", "canonical": .null, "readingMinutes": 4],
            ["id": "1b6f2e1c-0d6a-4c3e-9a51-2f1e7c0a1003", "slug": "wzory-fizyka-matura",
             "title": "Wzory z fizyki na maturę — co trzeba znać na pamięć",
             "description": "",
             "content": "Karta wzorów CKE nie zawiera wszystkiego.\n\n## Kinematyka\n\n$v = s / t$",
             "coverImage": "", "coverAlt": "", "tags": ["matura", "fizyka"], "status": "draft",
             "publishedAt": .null, "createdAt": iso(now, 3 * h), "updatedAt": iso(now, 40 * 60),
             "author": "Zespół KalkMate", "locale": "pl", "canonical": .null, "readingMinutes": 1],
        ]
    }

    // MARK: - Newsletter

    private static func recipients(consentOnly: Bool, country: String) -> [JSON] {
        let base: [(String, String, Bool, Bool, String, Bool, Bool, String)] = [
            ("zuzia.w@example.com", "Zuzanna", true, true, "PL", false, true, "pl"),
            ("michal.k@example.com", "Michał", true, true, "PL", false, true, "pl"),
            ("lena.schmidt@example.de", "Lena", false, true, "DE", false, true, "de"),
            ("kacper.nowak@example.com", "Kacper", true, true, "PL", false, true, "pl"),
            ("julia.z@example.com", "Julia", true, false, "", false, true, "pl"),
            ("tom.baker@example.co.uk", "Tom", true, true, "GB", false, true, "en"),
            ("hania.w@example.com", "", true, false, "", true, true, "pl"),
            ("filip.k@example.com", "Filip", false, true, "PL", false, false, "pl"),
            ("petr.novak@example.cz", "Petr", false, true, "CZ", false, true, "cs"),
        ]
        return base.filter { r in
            (!consentOnly || r.6) && (country == "all" || (country == "PL" ? r.4 == "PL" : (!r.4.isEmpty && r.4 != "PL")))
        }.map { r in
            ["email": .string(r.0), "name": r.1.isEmpty ? .null : .string(r.1), "registered": .bool(r.2), "buyer": .bool(r.3),
             "country": r.4.isEmpty ? .null : .string(r.4), "unsubscribed": .bool(r.5), "consent": .bool(r.6), "lang": .string(r.7)]
        }
    }

    private static func campaigns(_ now: Date) -> [JSON] {
        [
            ["id": "nl_demo_3", "subject": "Black Week: −15% na KalkMate tylko do niedzieli", "audience": "{}", "status": "sending",
             "total": 214, "sent": 131, "failed": 2, "createdAt": iso(now, 25 * 60), "finishedAt": .null, "pauseReason": .null, "running": true],
            ["id": "nl_demo_2", "subject": "Aktualizacja 3.0.2 — szybsze AI i tryb nocny", "audience": "{}", "status": "paused",
             "total": 388, "sent": 240, "failed": 6, "createdAt": iso(now, 3 * d), "finishedAt": .null,
             "pauseReason": "Za dużo błędów SMTP z rzędu — sprawdź serwer pocztowy i wznów.", "running": false],
            ["id": "nl_demo_1", "subject": "Matura próbna — jak wykorzystać wyniki", "audience": "{}", "status": "done",
             "total": 362, "sent": 360, "failed": 2, "createdAt": iso(now, 21 * d), "finishedAt": iso(now, 21 * d - 2 * h),
             "pauseReason": .null, "running": false],
        ]
    }

    private static func sampleContent() -> JSON {
        [
            "subject": "Aktualizacja 3.0.2 — szybsze AI i tryb nocny", "preheader": "Co nowego w KalkMate",
            "eyebrow": "Nowość", "title": "KalkMate jest jeszcze szybszy",
            "body": "Cześć {{imie}},\n\nwłaśnie wydaliśmy **wersję 3.0.2**.\n\n## Co nowego\n- szybsze odpowiedzi AI\n- tryb nocny notatek\n\nAktualizacja przyjdzie sama przez Wi-Fi.",
            "ctaText": "Zobacz zmiany", "ctaUrl": "https://kalkmate.pl/aktualizacje", "lang": "pl", "image": .null,
            "translations": ["en": ["subject": "Update 3.0.2 — faster AI and night mode", "preheader": "What's new",
                                    "eyebrow": "New", "title": "KalkMate is even faster",
                                    "body": "Hi {{imie}},\n\nwe've just released **version 3.0.2**.",
                                    "ctaText": "See changes"]],
        ]
    }

    // MARK: - Mailing

    private static func flows(_ now: Date) -> [JSON] {
        func flow(_ id: String, _ name: String, _ desc: String, _ cat: String, enabled: Bool, auto: Bool = true,
                  sent: (Int, Int, Int), failed: Int, lastAgo: Double?, coupons: (Int, Int)?, rev: (Int, Int, Int, Int)?) -> JSON {
            [
                "id": .string(id), "name": .string(name), "description": .string(desc), "category": .string(cat),
                "automatic": .bool(auto), "enabled": .bool(enabled),
                "stats": ["flowId": .string(id), "sent7d": .number(Double(sent.0)), "sent30d": .number(Double(sent.1)),
                          "sentTotal": .number(Double(sent.2)), "failed30d": .number(Double(failed)),
                          "lastSentAt": lastAgo.map { iso(now, $0) } ?? .null],
                "coupons": coupons.map { ["issued": .number(Double($0.0)), "used": .number(Double($0.1))] } ?? .null,
                "revenue": rev.map { r in
                    ["flowId": .string(id), "d30": ["orders": .number(Double(r.0)), "amount": ["pln": .number(Double(r.1))]],
                     "d90": ["orders": .number(Double(r.2)), "amount": ["pln": .number(Double(r.3))]]]
                } ?? .null,
            ]
        }
        return [
            flow("cart_reminder", "Porzucony koszyk", "Przypomnienie 2 h po porzuceniu płatności P24 / Stripe, z kodem −5%.", "transactional",
                 enabled: true, sent: (9, 29, 214), failed: 0, lastAgo: 3 * h, coupons: (29, 4), rev: (3, 164700, 11, 603900)),
            flow("winback_30d", "Powrót po 30 dniach", "Do osób ze zgodą, które założyły konto, ale nie kupiły.", "marketing",
                 enabled: true, sent: (14, 61, 402), failed: 2, lastAgo: 9 * h, coupons: (61, 7), rev: (4, 219600, 9, 494100)),
            flow("review_request", "Prośba o opinię", "5–14 dni po dostawie — link do formularza opinii.", "transactional",
                 enabled: true, sent: (6, 27, 318), failed: 0, lastAgo: 1 * d, coupons: nil, rev: nil),
            flow("fw_update", "Nowa wersja firmware", "Informacja o aktualizacji dla właścicieli urządzeń.", "transactional",
                 enabled: false, auto: false, sent: (0, 0, 380), failed: 0, lastAgo: 40 * d, coupons: nil, rev: nil),
            flow("matura_countdown", "Odliczanie do matury", "100 / 30 / 7 dni przed maturą — wskazówki i promocja.", "marketing",
                 enabled: false, sent: (0, 0, 0), failed: 0, lastAgo: nil, coupons: nil, rev: (0, 0, 0, 0)),
        ]
    }

    private static func flowPreview(_ flowId: String, locale: String) -> JSON {
        let subjects = ["pl": "Dokończ zamówienie KalkMate — mamy dla Ciebie −5%", "en": "Complete your KalkMate order — 5% off",
                        "de": "Schließe deine KalkMate-Bestellung ab — 5 % Rabatt"]
        let subject = subjects[locale] ?? subjects["pl"] ?? ""
        let content: JSON = ["title": .string(subject), "body": "Cześć Jan,\n\nTwoje zamówienie czeka. Użyj kodu **WRACAM5** przy płatności.",
                             "ctaText": "Dokończ zamówienie", "eyebrow": .string(flowId)]
        return ["subject": .string(subject), "html": .string(previewHTML(content, lang: locale))]
    }

    /// Prosty HTML maila (jak szablon newslettera WWW: ciemne tło, limonkowy akcent).
    static func previewHTML(_ c: JSON, lang: String) -> String {
        func esc(_ s: String) -> String {
            s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
        }
        let tr = c["translations"][lang]
        let title = tr.isObject ? tr["title"].str : c["title"].str
        let body = (tr.isObject ? tr["body"].str : c["body"].str).replacingOccurrences(of: "{{imie}}", with: "Jan")
        let paragraphs = body.components(separatedBy: "\n\n").map { "<p style=\"color:#9C9890;font-size:15px;line-height:1.6\">\(esc($0).replacingOccurrences(of: "\n", with: "<br>"))</p>" }.joined()
        let cta = c["ctaText"].string.map { "<p><a style=\"display:inline-block;background:#D8FF3D;color:#0B0B0B;padding:12px 20px;border-radius:10px;font-weight:700;text-decoration:none\">\(esc($0))</a></p>" } ?? ""
        return """
        <!doctype html><html lang="\(lang)"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
        <body style="margin:0;background:#0B0B0B;font-family:-apple-system,Inter,sans-serif">
        <div style="max-width:560px;margin:0 auto;padding:24px">
        <div style="color:#D8FF3D;font-weight:800;letter-spacing:2px;font-size:12px">KALKMATE · \(esc(c["eyebrow"].str.uppercased()))</div>
        <div style="background:#141414;border:1px solid #2A2A2A;border-radius:16px;padding:22px;margin-top:12px">
        <h1 style="color:#F2EDE3;font-size:24px;margin:0 0 14px">\(esc(title))</h1>\(paragraphs)\(cta)</div>
        <p style="color:#6B6863;font-size:12px">Wypisz się z newslettera · kalkmate.pl</p></div></body></html>
        """
    }

    // MARK: - MCP

    private static func mcpStatus() -> JSON {
        [
            "enabled": true, "connectorUrl": "https://kalkmate.pl/api/mcp", "issuer": "https://kalkmate.pl",
            "scopes": ["marketing:read": "Odczyt statystyk sprzedaży i kampanii", "marketing:write": "Szkice kuponów, banerów i newslettera",
                       "blog:write": "Szkice wpisów na blogu"],
            "tools": .array([
                ("get_sales_stats", "Statystyki sprzedaży", "marketing:read", true),
                ("get_conversion_funnel", "Lejek konwersji", "marketing:read", true),
                ("get_traffic_sources", "Źródła ruchu", "marketing:read", true),
                ("create_newsletter_draft", "Szkic newslettera", "marketing:write", false),
                ("request_newsletter_send", "Prośba o wysyłkę", "marketing:write", false),
                ("create_coupon", "Nowy kupon", "marketing:write", false),
                ("create_blog_draft", "Szkic wpisu", "blog:write", false),
            ].map { ["name": .string($0.0), "title": .string($0.1), "scope": .string($0.2), "readOnly": .bool($0.3)] }),
            "allowedRedirects": ["https://claude.ai/api/mcp/auth_callback", "loopback (localhost / 127.0.0.1, dowolny port)"],
            "testEmail": "wlasciciel@example.com",
            "couponLimits": ["maxPercent": 20, "maxDays": 30],
        ]
    }

    private static func mcpClients(_ now: Date) -> [JSON] {
        [
            ["id": "mcpc_claude_ai", "name": "Claude", "redirectUris": ["https://claude.ai/api/mcp/auth_callback"],
             "createdAt": ms(now, 40 * d), "lastUsedAt": ms(now, 2 * h), "revokedAt": .null,
             "grants": [
                ["familyId": "fam_7c21", "scope": "marketing:read marketing:write blog:write", "createdAt": ms(now, 12 * d),
                 "lastUsedAt": ms(now, 2 * h), "refreshExpiresAt": ms(now, -18 * d), "active": true],
                ["familyId": "fam_1a08", "scope": "marketing:read", "createdAt": ms(now, 40 * d),
                 "lastUsedAt": ms(now, 30 * d), "refreshExpiresAt": ms(now, 10 * d), "active": false],
             ]],
            ["id": "mcpc_local_dev", "name": "MCP Inspector (lokalnie)", "redirectUris": ["http://localhost:6274/oauth/callback"],
             "createdAt": ms(now, 60 * d), "lastUsedAt": ms(now, 58 * d), "revokedAt": ms(now, 50 * d), "grants": []],
        ]
    }

    private static func mcpAudit(_ now: Date, tool: String, before: Int?) -> JSON {
        let rows: [(String, String, String, Double, Double)] = [
            ("get_sales_stats", "ok", "", 2 * h, 184), ("get_conversion_funnel", "ok", "", 2 * h + 60, 412),
            ("create_newsletter_draft", "ok", "Szkic „Ostatnie 100 dni do matury” zapisany.", 2 * h + 300, 96),
            ("request_newsletter_send", "info", "Poproszono właściciela o zgodę na wysyłkę (214 odbiorców).", 2 * h + 360, 51),
            ("create_coupon", "denied", "Rabat 40% przekracza limit 20%.", 1 * d, 12),
            ("get_traffic_sources", "error", "Przekroczono czas zapytania do bazy.", 1 * d + 600, 30_000),
            ("admin.newsletter_reject", "info", "Szkic odrzucony.", 3 * d, 0),
        ]
        let base = 1200
        let entries: [JSON] = rows.enumerated().compactMap { i, r in
            let id = base - i
            if let b = before, id >= b { return nil }
            if !tool.isEmpty && !r.0.contains(tool) { return nil }
            return ["id": .number(Double(id)), "at": ms(now, r.3), "clientName": r.0.hasPrefix("admin.") ? .null : "Claude",
                    "tool": .string(r.0), "args": r.0 == "create_coupon" ? "{\"code\":\"MATURA40\",\"percent\":40}" : .null,
                    "status": .string(r.1), "message": r.2.isEmpty ? .null : .string(r.2), "durationMs": .number(r.4)]
        }
        return ["entries": .array(entries), "nextBefore": .null]
    }

    private static func drafts(_ now: Date) -> [JSON] {
        func content(_ subject: String, _ title: String, _ body: String, tr: Bool) -> JSON {
            var o: [String: JSON] = ["subject": .string(subject), "title": .string(title), "preheader": "Plan powtórek od KalkMate",
                                     "eyebrow": "Matura 2027", "body": .string(body), "ctaText": "Zobacz plan",
                                     "ctaUrl": "https://kalkmate.pl/blog/plan-nauki-do-matury?utm_campaign=mcp-100dni"]
            if tr { o["translations"] = ["en": ["subject": "100 days to the exam", "title": "100 days. One plan.", "body": "Hi {{imie}}, …"],
                                         "de": ["subject": "100 Tage bis zum Abitur", "title": "100 Tage. Ein Plan.", "body": "Hallo {{imie}}, …"]] }
            return .object(o)
        }
        let audience: JSON = ["registered": true, "buyers": true, "verifiedOnly": false, "country": "all", "consentOnly": true]
        return [
            ["id": "nld_demo_1", "subject": "Ostatnie 100 dni do matury — plan z KalkMate", "status": "awaiting_approval",
             "audience": audience, "languages": ["pl", "en", "de"], "createdAt": iso(now, 2 * h + 300), "updatedAt": iso(now, 2 * h),
             "requestedAt": iso(now, 2 * h), "decidedAt": .null, "campaignId": .null,
             "note": "Kalendarz sezonowy: 100 dni do matury. Kupon MATURA100 (−10%, 7 dni) do decyzji.",
             "content": content("Ostatnie 100 dni do matury — plan z KalkMate", "100 dni. Jeden plan.",
                                "Cześć {{imie}},\n\nzostało **100 dni** do matury.\n\n## Plan na każdy tydzień\n- 3 arkusze CKE\n- 1 dzień na błędy\n\nPowodzenia!", tr: true)],
            ["id": "nld_demo_2", "subject": "Ferie z KalkMate — powtórka fizyki", "status": "draft",
             "audience": audience, "languages": ["pl"], "createdAt": iso(now, 1 * d), "updatedAt": iso(now, 1 * d),
             "requestedAt": .null, "decidedAt": .null, "campaignId": .null, "note": .null,
             "content": content("Ferie z KalkMate — powtórka fizyki", "Ferie bez stresu", "Cześć {{imie}},\n\nferie to dobry moment na fizykę.", tr: false)],
            ["id": "nld_demo_0", "subject": "Black Friday −40%", "status": "rejected",
             "audience": audience, "languages": ["pl"], "createdAt": iso(now, 30 * d), "updatedAt": iso(now, 29 * d),
             "requestedAt": iso(now, 30 * d), "decidedAt": iso(now, 29 * d), "campaignId": .null, "note": "Za duży rabat.",
             "content": content("Black Friday −40%", "−40% tylko dziś", "Cześć {{imie}},\n\n…", tr: false)],
        ]
    }

    // MARK: - Opinie

    private static func reviews(_ now: Date) -> JSON {
        func rv(_ id: String, _ order: String, _ email: String, _ name: String, _ rating: Int?, _ text: String?, _ lang: String,
                _ status: String, req: Double, sub: Double?, mod: Double? = nil, resend: Int = 0, resent: Double? = nil) -> JSON {
            ["id": .string(id), "orderId": .string("ord_" + order), "orderNumber": .string(order), "email": .string(email),
             "name": .string(name), "rating": rating.map { .number(Double($0)) } ?? .null, "text": text.map { .string($0) } ?? .null,
             "lang": .string(lang), "status": .string(status), "requestedAt": ms(now, req),
             "submittedAt": sub.map { ms(now, $0) } ?? .null, "moderatedAt": mod.map { ms(now, $0) } ?? .null,
             "resendCount": .number(Double(resend)), "resentAt": resent.map { ms(now, $0) } ?? .null]
        }
        return [
            "ok": true,
            "pending": [
                rv("rev_1", "KM-2026-1170", "szymon.m@example.com", "Szymon", 5,
                   "Kalkulator uratował mi próbną maturę z fizyki. Rozwiązania krok po kroku są czytelne, bateria trzyma cały dzień.", "pl",
                   "submitted", req: 3 * d, sub: 5 * h),
                rv("rev_2", "KM-2026-1162", "ola.p@example.com", "Ola", 4,
                   "Bardzo pomocny, ale chciałabym jaśniejszy ekran w słońcu.", "pl", "submitted", req: 6 * d, sub: 1 * d),
                rv("rev_3", "KM-2026-1158", "lena.schmidt@example.de", "Lena", 5, nil, "de", "submitted", req: 7 * d, sub: 2 * d),
            ],
            "resent": [
                rv("rev_9", "KM-2026-1150", "filip.k@example.com", "Filip", 2, "Paczka szła 6 dni.", "pl", "requested",
                   req: 14 * d, sub: nil, resend: 1, resent: 2 * d),
            ],
            "history": [
                rv("rev_4", "KM-2026-1131", "natalia.d@example.com", "Natalia", 5, "Polecam każdemu maturzyście!", "pl", "approved",
                   req: 20 * d, sub: 18 * d, mod: 17 * d),
                rv("rev_5", "KM-2026-1120", "igor.z@example.com", "Igor", 1, "Spam spam spam", "pl", "rejected",
                   req: 25 * d, sub: 24 * d, mod: 24 * d),
                rv("rev_6", "KM-2026-1112", "tom.baker@example.co.uk", "Tom", 5, "Great device for exam prep.", "en", "approved",
                   req: 30 * d, sub: 27 * d, mod: 26 * d),
            ],
            "stats": ["requested": 318, "responded": 141, "responseRate": 0.443, "avgRating": 4.62, "approved": 118,
                      "avgApprovedRating": 4.81, "pending": 3],
        ]
    }
}
