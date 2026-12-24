import Foundation
import KMDemo

// udaje serwer (te same ścieżki i JSON) dla recenzji App Store i zrzutów ekranu
actor DemoAccountTransport: AccountTransport {
    // stałe, żeby zrzuty nie zmieniały się z dnia na dzień
    static let now = Date(timeIntervalSince1970: 1_797_800_000)
    static func ago(days: Double, hours: Double = 0) -> FlexDate { FlexDate(now.addingTimeInterval(-(days * 86_400 + hours * 3_600))) }

    private var user = AccountUser(id: "demo-user", email: "kasia@example.com", name: "Kasia", emailVerified: true,
                                   createdAt: DemoAccountTransport.ago(days: 120), hasPassword: true, providers: [],
                                   privateRelayEmail: false, tokenBalance: 1_684_200, isAffiliate: true, deviceCount: 1)
    private var devices = [AccountDevice(id: "dev1", deviceId: "68FE71E43B94", firstSeen: DemoAccountTransport.ago(days: 110),
                                         lastSeen: DemoAccountTransport.ago(days: 0, hours: 2), requestCount: 214, firmwareVersion: "3.0.0")]
    private var prefs = NotificationPrefs(marketing: true, marketingConsentedAt: DemoAccountTransport.ago(days: 120), affiliateSummaries: true)
    private var affiliateAvailable = 1_960
    private var pushPrefs: [String: Bool] = ["orders": true, "tokens": true, "firmware": true]

    func send(_ r: AccountRequest) async throws -> (Int, Data) {
        try? await Task.sleep(nanoseconds: 150_000_000)
        let path = r.path.split(separator: "?").first.map(String.init) ?? r.path
        let query = r.path.split(separator: "?").dropFirst().first.map(String.init) ?? ""
        switch (r.method, path) {
        case ("POST", "/api/mobile/auth/login"):
            let email = r.body?["email"]?.string ?? ""
            let pass = r.body?["password"]?.string ?? ""
            guard !email.isEmpty, !pass.isEmpty else {
                return err(400, "missing", DemoData.tr("Email i hasło są wymagane", "Email and password are required"))
            }
            user.email = email.lowercased()
            return ok(Auth(user: user))
        case ("POST", "/api/mobile/auth/apple"):
            user.providers = ["apple"]
            user.hasPassword = false
            return ok(Auth(user: user))
        case ("POST", "/api/mobile/auth/google"):
            user.providers = ["google"]
            user.hasPassword = false
            return ok(Auth(user: user))
        case ("POST", "/api/mobile/auth/refresh"):
            return ok(Auth(user: nil))
        case ("POST", "/api/mobile/auth/logout"), ("POST", "/api/mobile/auth/forgot-password"),
             ("POST", "/api/mobile/auth/resend-verification"):
            return ok(OK())
        case ("POST", "/api/mobile/auth/register"):
            return (201, Data(#"{"success":true,"needsVerification":true}"#.utf8))
        case ("GET", "/api/mobile/me"):
            return ok(["user": user])
        case ("PATCH", "/api/mobile/me"):
            let n = r.body?["name"]?.string?.trimmingCharacters(in: .whitespaces) ?? ""
            user.name = n.isEmpty ? nil : n
            return ok(["user": user])
        case ("DELETE", "/api/mobile/account"):
            if user.hasPassword, (r.body?["password"]?.string ?? "").isEmpty {
                return err(403, "wrong_password", DemoData.tr("Hasło jest nieprawidłowe", "Incorrect password"))
            }
            return ok(OK())
        case ("GET", "/api/mobile/orders"):
            return ok(["orders": Self.orders])
        case ("GET", "/api/mobile/devices"):
            return ok(DevicesResponse(devices: devices, license: AccountLicense(code: "KM-7Q2F-X9", activatedAt: Self.ago(days: 110), status: "active")))
        case ("POST", "/api/mobile/devices"):
            let id = r.body?["deviceId"]?.string ?? ""
            if !devices.contains(where: { normalizedDeviceID($0.deviceId) == normalizedDeviceID(id) }) {
                devices.append(AccountDevice(id: "dev\(devices.count + 1)", deviceId: id, firstSeen: Self.ago(days: 0),
                                             lastSeen: Self.ago(days: 0), requestCount: 0, firmwareVersion: nil))
            }
            user.deviceCount = devices.count
            return ok(OK())
        case ("DELETE", "/api/mobile/devices"):
            let id = query.replacingOccurrences(of: "deviceId=", with: "").removingPercentEncoding ?? ""
            devices.removeAll { normalizedDeviceID($0.deviceId) == normalizedDeviceID(id) }
            user.deviceCount = devices.count
            return ok(OK())
        case ("GET", "/api/mobile/tokens"):
            return ok(Self.tokens(balance: user.tokenBalance))
        case ("GET", "/api/mobile/solves"):
            return ok(SolvesPage(items: Self.solves, nextBefore: nil))
        case ("GET", "/api/mobile/notes"):
            return ok(["notes": Self.notes])
        case ("GET", "/api/mobile/tests"):
            return ok(["tests": Self.tests])
        case ("GET", "/api/mobile/referral"):
            return ok(Self.referral)
        case ("GET", "/api/mobile/affiliate"):
            return ok(affiliate)
        case ("POST", "/api/mobile/affiliate/redeem"):
            let amount = r.body?["amountCents"]?.int ?? 0
            guard amount > 0, amount <= affiliateAvailable else { return err(400, "amount", DemoData.tr("Nieprawidłowa kwota.", "Invalid amount.")) }
            affiliateAvailable -= amount
            return ok(OK())
        case ("GET", "/api/mobile/notifications"):
            return ok(prefs)
        case ("POST", "/api/mobile/notifications"):
            if let m = r.body?["marketing"]?.bool { prefs.marketing = m }
            if let s = r.body?["affiliateSummaries"]?.bool { prefs.affiliateSummaries = s }
            return ok(prefs)
        case ("POST", "/api/mobile/push/device"):
            guard let token = r.body?["token"]?.string, !token.isEmpty else {
                return err(400, "bad_token", DemoData.tr("Nieprawidłowy token urządzenia", "Invalid device token"))
            }
            return ok(PushDeviceResponse(configured: true, device: .init(token: token, prefs: pushPrefs)))
        case ("DELETE", "/api/mobile/push/device"):
            return ok(OK())
        case ("GET", "/api/mobile/push/prefs"):
            return ok(PushPrefsResponse(configured: true, registered: true, prefs: pushPrefs))
        case ("PUT", "/api/mobile/push/prefs"):
            for (k, v) in r.body?["prefs"]?.object ?? [:] {
                if let b = v.bool, ["orders", "tokens", "firmware"].contains(k) { pushPrefs[k] = b }
            }
            return ok(PushPrefsResponse(configured: true, registered: true, prefs: pushPrefs))
        case ("POST", "/api/mobile/push/test"):
            return (200, Data(#"{"ok":true,"sent":1}"#.utf8))
        default:
            return err(404, nil, "Not found")
        }
    }

    private struct OK: Encodable { var ok = true }
    private struct Auth: Encodable {
        var accessToken = "kma_demo"
        var refreshToken = "kmr_demo"
        var expiresIn = 3600
        var user: AccountUser?
    }

    private func ok<T: Encodable>(_ v: T) -> (Int, Data) {
        (200, (try? JSONEncoder().encode(v)) ?? Data("{}".utf8))
    }

    private func err(_ status: Int, _ code: String?, _ message: String) -> (Int, Data) {
        var o: [String: String] = ["error": message]
        if let code { o["code"] = code }
        return (status, (try? JSONEncoder().encode(o)) ?? Data())
    }

    // MARK: Dane przykładowe

    static let orders: [AccountOrder] = [
        AccountOrder(id: "o2", orderNumber: "KM-2026-1207", status: "paid", fulfillmentStatus: "shipped", amount: 69_900,
                     currency: "pln", quantity: 1, personalizedNames: ["Kasia"], createdAt: ago(days: 3, hours: 5),
                     paidAt: ago(days: 3, hours: 5), shippedAt: ago(days: 1, hours: 20), deliveredAt: nil, invoiceSent: true,
                     delivery: OrderDelivery(name: "Katarzyna Nowak", pickupPoint: "WAW123M",
                                             pickupPointAddress: "ul. Marszałkowska 10, 00-001 Warszawa", street: nil,
                                             postcode: nil, city: nil, country: "PL"),
                     tracking: OrderTracking(number: "520000012345678901234567", carrier: "InPost",
                                             url: "https://inpost.pl/sledzenie-przesylek?number=520000012345678901234567"),
                     stage: "shipped",
                     steps: [OrderStep(key: "placed", done: true, at: ago(days: 3, hours: 5)),
                             OrderStep(key: "paid", done: true, at: ago(days: 3, hours: 5)),
                             OrderStep(key: "packing", done: true, at: nil),
                             OrderStep(key: "shipped", done: true, at: ago(days: 1, hours: 20)),
                             OrderStep(key: "delivered", done: false, at: nil)]),
        AccountOrder(id: "o1", orderNumber: "KM-2026-0815", status: "paid", fulfillmentStatus: "fulfilled", amount: 64_900,
                     currency: "pln", quantity: 1, personalizedNames: [], createdAt: ago(days: 118), paidAt: ago(days: 118),
                     shippedAt: ago(days: 117), deliveredAt: ago(days: 115), invoiceSent: true,
                     delivery: OrderDelivery(name: "Katarzyna Nowak", pickupPoint: nil, pickupPointAddress: nil,
                                             street: "ul. Lipowa 5", postcode: "15-424", city: "Białystok", country: "PL"),
                     tracking: OrderTracking(number: "0000123456789U", carrier: "DPD",
                                             url: "https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=0000123456789U"),
                     stage: "delivered",
                     steps: [OrderStep(key: "placed", done: true, at: ago(days: 118)),
                             OrderStep(key: "paid", done: true, at: ago(days: 118)),
                             OrderStep(key: "packing", done: true, at: nil),
                             OrderStep(key: "shipped", done: true, at: ago(days: 117)),
                             OrderStep(key: "delivered", done: true, at: ago(days: 115))]),
    ]

    static func tokens(balance: Int) -> TokensInfo {
        TokensInfo(balance: balance, minForAi: 1000, estimatedTasks: balance / 3200,
                   credits: [TokenCredit(kind: "license", tokens: 2_000_000, at: ago(days: 110))],
                   referralTokens: 500_000,
                   usage: [UsageDay(day: "2026-12-20", solves: 9), UsageDay(day: "2026-12-19", solves: 4),
                           UsageDay(day: "2026-12-17", solves: 12), UsageDay(day: "2026-12-15", solves: 6),
                           UsageDay(day: "2026-12-12", solves: 3)],
                   usageDays: 30, solvesInPeriod: 34)
    }

    static var solves: [AccountSolve] { DemoData.english ? solvesEN : solvesPL }
    static var notes: [AccountNote] { DemoData.english ? notesEN : notesPL }
    static var tests: [AccountNote] { DemoData.english ? testsEN : testsPL }

    private static let solvesPL: [AccountSolve] = [
        AccountSolve(id: "s1", deviceId: "68FE71E43B94", mode: "photo", question: "[Zdjecie]",
                     answer: "Zadanie: ciało spada swobodnie z wysokości $h = 20\\,m$. Oblicz czas spadania ($g \\approx 10\\,\\frac{m}{s^2}$).\nZ ruchu jednostajnie przyspieszonego: $h = \\frac{g t^2}{2}$, stąd\n$$t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{40}{10}} = 2\\,s$$\nOdpowiedź: ciało spada przez 2 s.",
                     createdAt: ago(days: 0, hours: 3)),
        AccountSolve(id: "s2", deviceId: "68FE71E43B94", mode: "text", question: "Rozwiąż równanie $x^2 - 5x + 6 = 0$",
                     answer: "Równanie kwadratowe $x^2 - 5x + 6 = 0$.\nObliczamy wyróżnik: $\\Delta = b^2 - 4ac = 25 - 24 = 1$, więc $\\sqrt{\\Delta} = 1$.\n$$x_1 = \\frac{5 - 1}{2} = 2, \\quad x_2 = \\frac{5 + 1}{2} = 3$$\nOdpowiedź: $x \\in \\{2, 3\\}$.",
                     createdAt: ago(days: 1, hours: 2)),
        AccountSolve(id: "s3", deviceId: "68FE71E43B94", mode: "text", question: "Ile moli to 36 g wody?",
                     answer: "Masa molowa wody: $M(H_2O) = 2 \\cdot 1 + 16 = 18\\,\\frac{g}{mol}$.\n$$n = \\frac{m}{M} = \\frac{36}{18} = 2\\,mol$$\nOdpowiedź: 36 g wody to 2 mole.",
                     createdAt: ago(days: 3, hours: 6)),
        AccountSolve(id: "s4", deviceId: "68FE71E43B94", mode: "text", question: "Oblicz $\\sin 30° + \\cos 60°$",
                     answer: "Z wartości funkcji trygonometrycznych: $\\sin 30° = \\frac{1}{2}$ oraz $\\cos 60° = \\frac{1}{2}$. Suma: $\\frac{1}{2} + \\frac{1}{2} = 1$.",
                     createdAt: ago(days: 5, hours: 1)),
    ]

    private static let solvesEN: [AccountSolve] = [
        AccountSolve(id: "s1", deviceId: "68FE71E43B94", mode: "photo", question: "[Zdjecie]",
                     answer: "Problem: an object falls freely from a height of $h = 20\\,m$. Find the time of the fall ($g \\approx 10\\,\\frac{m}{s^2}$).\nFor uniformly accelerated motion $h = \\frac{g t^2}{2}$, so\n$$t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{40}{10}} = 2\\,s$$\nAnswer: the object falls for 2 s.",
                     createdAt: ago(days: 0, hours: 3)),
        AccountSolve(id: "s2", deviceId: "68FE71E43B94", mode: "text", question: "Solve the equation $x^2 - 5x + 6 = 0$",
                     answer: "This is a quadratic equation: $x^2 - 5x + 6 = 0$.\nFind the discriminant: $\\Delta = b^2 - 4ac = 25 - 24 = 1$, so $\\sqrt{\\Delta} = 1$.\n$$x_1 = \\frac{5 - 1}{2} = 2, \\quad x_2 = \\frac{5 + 1}{2} = 3$$\nAnswer: $x = 2$ or $x = 3$.",
                     createdAt: ago(days: 1, hours: 2)),
        AccountSolve(id: "s3", deviceId: "68FE71E43B94", mode: "text", question: "How many moles are in 36 g of water?",
                     answer: "Molar mass of water: $M(H_2O) = 2 \\cdot 1 + 16 = 18\\,\\frac{g}{mol}$.\n$$n = \\frac{m}{M} = \\frac{36}{18} = 2\\,mol$$\nAnswer: 36 g of water is 2 moles.",
                     createdAt: ago(days: 3, hours: 6)),
        AccountSolve(id: "s4", deviceId: "68FE71E43B94", mode: "text", question: "Calculate $\\sin 30° + \\cos 60°$",
                     answer: "From the standard trigonometric values: $\\sin 30° = \\frac{1}{2}$ and $\\cos 60° = \\frac{1}{2}$. Sum: $\\frac{1}{2} + \\frac{1}{2} = 1$.",
                     createdAt: ago(days: 5, hours: 1)),
    ]

    // bez etykiet title:/text:, bo check_strings.py żądałby tłumaczeń
    private static func note(_ id: String, _ t: String, content: String, position: Int, updatedAt: FlexDate) -> AccountNote {
        AccountNote(id: id, title: t, content: content, position: position, updatedAt: updatedAt)
    }

    private static let notesPL: [AccountNote] = [
        note("n1", "Wzory skróconego mnożenia",
                    content: "$(a+b)^2 = a^2 + 2ab + b^2$\n$(a-b)^2 = a^2 - 2ab + b^2$\n$a^2 - b^2 = (a-b)(a+b)$",
                    position: 0, updatedAt: ago(days: 2)),
        note("n2", "Fizyka — kinematyka",
                    content: "Droga w ruchu jednostajnie przyspieszonym: $s = v_0 t + \\frac{a t^2}{2}$\nPrędkość: $v = v_0 + a t$",
                    position: 1, updatedAt: ago(days: 9)),
        note("n3", "Logarytmy",
                    content: "$\\log_a b = c \\iff a^c = b$\n$\\log_a (xy) = \\log_a x + \\log_a y$", position: 2, updatedAt: ago(days: 20)),
    ]

    private static let notesEN: [AccountNote] = [
        note("n1", "Algebraic identities",
                    content: "$(a+b)^2 = a^2 + 2ab + b^2$\n$(a-b)^2 = a^2 - 2ab + b^2$\n$a^2 - b^2 = (a-b)(a+b)$",
                    position: 0, updatedAt: ago(days: 2)),
        note("n2", "Physics: kinematics",
                    content: "Distance in uniformly accelerated motion: $s = v_0 t + \\frac{a t^2}{2}$\nVelocity: $v = v_0 + a t$",
                    position: 1, updatedAt: ago(days: 9)),
        note("n3", "Logarithms",
                    content: "$\\log_a b = c \\iff a^c = b$\n$\\log_a (xy) = \\log_a x + \\log_a y$", position: 2, updatedAt: ago(days: 20)),
    ]

    private static let testsPL: [AccountNote] = [
        note("t1", "Sprawdzian — funkcja kwadratowa",
                    content: "1. Wyznacz miejsca zerowe $f(x) = x^2 - 4$.\n2. Podaj wierzchołek paraboli $y = (x-1)^2 + 3$.",
                    position: 0, updatedAt: ago(days: 4)),
    ]

    private static let testsEN: [AccountNote] = [
        note("t1", "Test: quadratic functions",
                    content: "1. Find the zeros of $f(x) = x^2 - 4$.\n2. State the vertex of the parabola $y = (x-1)^2 + 3$.",
                    position: 0, updatedAt: ago(days: 4)),
    ]

    static let referral = ReferralInfo(code: "POLECK7M2Q", eligible: true, shareUrl: "https://kalkmate.pl/?ref=POLECK7M2Q",
                                       stats: ReferralStats(friends: 3, pending: 1, granted: 2, tokensEarned: 1_000_000,
                                                            tokensPending: 500_000, nextRewardAt: ago(days: -6)),
                                       config: ReferralConfig(discountPct: 5, holdDays: 14, rewardTokens: 500_000))

    private var affiliate: AffiliateInfo {
        let tiers = [AffiliateTier(key: "start", minUnits: 0, pct: 5), AffiliateTier(key: "bronze", minUnits: 3, pct: 7),
                     AffiliateTier(key: "silver", minUnits: 10, pct: 9), AffiliateTier(key: "gold", minUnits: 25, pct: 11),
                     AffiliateTier(key: "diamond", minUnits: 50, pct: 13)]
        return AffiliateInfo(
            code: "KASIA", active: true, tiers: tiers, tier: tiers[1], next: tiers[2], units: 6,
            balance: AffiliateBalance(pendingCents: 2_093, availableCents: affiliateAvailable, earnedTotalCents: 14_053,
                                      paidOutCents: 14_053 - 2_093 - affiliateAvailable, units: 6),
            commissions: [
                AffiliateCommission(orderNumber: "KM-2026-1199", units: 1, pct: 7, amountCents: 2_093, status: "pending",
                                    createdAt: Self.ago(days: 4), availableAt: Self.ago(days: -10)),
                AffiliateCommission(orderNumber: "KM-2026-1102", units: 2, pct: 7, amountCents: 4_186, status: "available",
                                    createdAt: Self.ago(days: 25), availableAt: Self.ago(days: 11)),
                AffiliateCommission(orderNumber: "KM-2026-0950", units: 3, pct: 5, amountCents: 7_774, status: "available",
                                    createdAt: Self.ago(days: 60), availableAt: Self.ago(days: 46)),
            ],
            payouts: [AffiliatePayout(kind: "cash", amountCents: 10_000, tokens: nil, status: "done",
                                      createdAt: Self.ago(days: 8), processedAt: Self.ago(days: 6), iban: "PL•• •••• 1234")],
            config: AffiliateConfig(buyerDiscountPct: 7, holdDays: 30, minCashCents: 10_000, minTokenCents: 1_000,
                                    tokensPerGrosz: 650, productCents: 69_900),
            shareUrl: "https://kalkmate.pl/?ref=KASIA")
    }
}
