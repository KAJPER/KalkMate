import Foundation

/// Stuby trybu demo dla grupy Klienci: Użytkownicy, Poczta, Pocztamaster, Czat klientów,
/// Asystent AI (kształty jak w website/src/app/api/admin/{users,mailbox,support,assistant}).
/// Dane przykładowe — bez prawdziwych klientów.
extension DemoStubs {
    @objc static func stubCustomers(_ r: DemoRequest) -> DemoReply? {
        DemoBackend.customersStub(method: r.method, route: r.route, query: r.query, body: r.body, now: r.now)
    }
}

extension DemoBackend {
    static func customersStub(method: String, route: String, query: [String: String], body: JSON?, now: Date) -> DemoReply? {
        func ok(_ j: JSON) -> DemoReply { DemoReply(j) }

        switch (method, route) {
        // Użytkownicy
        case ("GET", "/api/admin/users"):
            let q = (query["q"] ?? "").lowercased()
            let all = demoUsers(now).filter { u in
                q.isEmpty || u["email"].str.lowercased().contains(q) || u["name"].str.lowercased().contains(q)
            }
            let offset = Int(query["offset"] ?? "") ?? 0
            let limit = Int(query["limit"] ?? "") ?? 100
            let page = Array(all.dropFirst(offset).prefix(limit))
            return ok(["users": .array(page), "total": .number(Double(all.count)), "limit": .number(Double(limit)),
                       "offset": .number(Double(offset)), "hasMore": .bool(offset + page.count < all.count)])
        case ("GET", "/api/admin/devices"):
            guard let q = query["q"], q.hasPrefix("demo_user_") else { return nil }
            let devices = demoDevices(now).filter { $0["userId"].str == q }
            return ok(["ok": true, "q": .string(q), "devices": .array(devices), "total": .number(Double(devices.count))])
        case ("PATCH", "/api/admin/devices"):
            guard let id = query["deviceId"], demoDevices(now).contains(where: { $0["deviceId"].str == id }) else { return nil }
            return ok(["ok": true, "deviceId": .string(id), "action": .string(query["action"] ?? "unpair")])

        // Poczta
        case ("GET", "/api/admin/mailbox"):
            let folder = query["folder"] ?? "INBOX"
            let list = demoMailList(folder: folder, now: now)
            return ok(["ok": true, "folder": .string(folder), "total": .number(Double(list.count)), "messages": .array(list)])
        case ("POST", "/api/admin/mailbox/translate"):
            let mode = body?["mode"].str ?? "to-polish"
            return ok(["ok": true, "translated": .string(mode == "match-language"
                ? "Hallo Lena,\n\nvielen Dank für Ihre Nachricht! Ihre Bestellung wurde heute verschickt — die Sendungsnummer finden Sie in der Versandbestätigung.\n\nViele Grüße\nKalkMate-Team"
                : "Dzień dobry, chciałabym zapytać, czy kalkulator działa też z niemieckimi arkuszami maturalnymi (Abitur) i ile trwa wysyłka do Berlina. Pozdrawiam, Lena")])
        case ("POST", "/api/admin/mailbox/draft-new"):
            return ok(["ok": true, "ordersFound": 0, "draft": .string(
                "Dzień dobry,\n\ndziękujemy za pytanie z czatu na naszej stronie. Kalkulator KalkMate rozwiązuje zadania maturalne z matematyki, fizyki, chemii i biologii — wystarczy zrobić zdjęcie zadania. Tokeny AI można doładować na kalkmate.pl po zalogowaniu.\n\nPozdrawiamy,\nZespół KalkMate")])
        case ("POST", "/api/admin/mailbox/send"):
            return ok(["ok": true])

        // Pocztamaster
        case ("GET", "/api/admin/mailbox/pocztamaster"):
            return ok(["ok": true, "items": .array(demoMailmasterQueue(now)), "skipped": 4, "provider": "Claude"])
        case ("POST", "/api/admin/mailbox/pocztamaster/card"):
            let key = body?["key"].str ?? ""
            return ok(["ok": true, "card": demoMailmasterCard(key: key, now: now)])
        case ("POST", "/api/admin/mailbox/pocztamaster/send"):
            return ok(["ok": true, "to": "klient@example.com"])
        case ("POST", "/api/admin/mailbox/pocztamaster/skip"):
            return ok(["ok": true])

        // Czat klientów
        case ("GET", "/api/admin/support"):
            return ok(["ok": true, "chats": .array(demoChats(now))])

        // Asystent AI
        case ("POST", "/api/admin/assistant"):
            return ok(["ok": true, "lookups": [["kind": "order", "label": "KM-2026-1201"]], "reply": """
            Zamówienie **KM-2026-1201** jest opłacone i właśnie się pakuje — nadanie planowane dziś do Paczkomatu POZ08M.

            ---
            Dzień dobry,

            dziękujemy za cierpliwość! Pani/Pana zamówienie KM-2026-1201 jest już pakowane i jeszcze dziś zostanie nadane do Paczkomatu POZ08M. Numer przesyłki prześlemy mailem.

            Pozdrawiamy,
            Zespół KalkMate
            ---

            Jeśli klient pyta o fakturę — jest w załączniku maila z potwierdzeniem zamówienia.
            """])
        default:
            break
        }

        // /api/admin/users/{id}[/purchases]
        if route.hasPrefix("/api/admin/users/") {
            let rest = route.dropFirst("/api/admin/users/".count).split(separator: "/").map(String.init)
            guard let id = rest.first, let user = demoUsers(now).first(where: { $0["id"].str == id }) else {
                return DemoReply(["error": "User not found"], status: 404)
            }
            switch (method, rest.dropFirst().first ?? "") {
            case ("GET", "purchases"):
                return ok(demoPurchases(userId: id, now: now))
            case ("PATCH", ""):
                if body?["action"].str == "addTokens" {
                    let delta = body?["data"]["tokens"].int ?? 0
                    return ok(["success": true, "tokenBalance": .number(Double(max(0, (user["tokenBalance"].int ?? 0) + delta)))])
                }
                return ok(["success": true, "user": [
                    "id": .string(id), "email": .string(body?["data"]["email"].string ?? user["email"].str),
                    "name": .string(body?["data"]["name"].string ?? user["name"].str),
                ]])
            case ("DELETE", ""):
                return ok(["success": true])
            default:
                return DemoReply(["error": ""], status: 404)
            }
        }

        // /api/admin/mailbox/{uid}[/…]
        if route.hasPrefix("/api/admin/mailbox/") {
            let rest = route.dropFirst("/api/admin/mailbox/".count).split(separator: "/").map(String.init)
            guard let uid = rest.first.flatMap({ Int($0) }) else { return nil }
            let folder = query["folder"] ?? body?["folder"].string ?? "INBOX"
            switch (method, rest.dropFirst().first ?? "") {
            case ("GET", ""):
                guard let m = demoMailMessage(uid: uid, folder: folder, now: now) else {
                    return DemoReply(["ok": false, "error": "Nie znaleziono wiadomosci"], status: 404)
                }
                return ok(["ok": true, "message": m])
            case ("GET", "thread"):
                return ok(["ok": true, "messages": .array(demoThread(uid: uid, now: now))])
            case ("GET", "attachment"):
                return DemoReply(data: samplePDF)
            case ("POST", "draft-reply"):
                return ok(["ok": true, "ordersFound": 1, "draft": .string(demoReplyDraft(uid: uid))])
            case ("POST", "reply"):
                return ok(["ok": true])
            default:
                return nil
            }
        }

        // /api/admin/support/{id}
        if route.hasPrefix("/api/admin/support/") {
            let id = String(route.dropFirst("/api/admin/support/".count))
            guard let chat = demoChats(now).first(where: { $0["id"].str == id }) else {
                return DemoReply(["ok": false, "error": "Nie ma takiej rozmowy."], status: 404)
            }
            switch method {
            case "GET": return ok(demoChatDetail(chat, now: now))
            case "DELETE": return ok(["ok": true])
            default: return nil
            }
        }
        return nil
    }

    // MARK: - Dane: użytkownicy

    private static func at(_ now: Date, _ secondsAgo: Double) -> JSON {
        .string(ISO8601DateFormatter().string(from: now.addingTimeInterval(-secondsAgo)))
    }

    private static let day: Double = 86_400
    private static let hour: Double = 3600

    static func demoUsers(_ now: Date) -> [JSON] {
        let rows: [(String, String, String, Double, Int, Int, Int, Int, Int)] = [
            // id, e-mail, imię, dni temu, saldo, kupione, ile doładowań, zamówienia, licencje
            ("demo_user_01", "kacper.nowak@example.com", "Kacper Nowak", 1, 1_840_500, 2_000_000, 1, 1, 0),
            ("demo_user_02", "zuzia.w@example.com", "Zuzanna Wiśniewska", 4, 620_000, 1_000_000, 1, 1, 0),
            ("demo_user_03", "michal.k@example.com", "Michał Kowalczyk", 6, 3_250_000, 5_000_000, 2, 1, 1),
            ("demo_user_04", "julia.z@example.com", "Julia Zielińska", 9, 0, 0, 0, 1, 0),
            ("demo_user_05", "antek.l@example.com", "Antoni Lewandowski", 12, 145_200, 500_000, 1, 1, 0),
            ("demo_user_06", "natalia.d@example.com", "Natalia Dąbrowska", 21, 2_000_000, 0, 0, 1, 1),
            ("demo_user_07", "ola.mazur@example.com", "", 33, 50_000, 0, 0, 0, 0),
            ("demo_user_08", "lena.schmidt@example.de", "Lena Schmidt", 40, 980_000, 1_000_000, 1, 1, 0),
            ("demo_user_09", "szymon.m@example.com", "Szymon Mazur", 55, 4_120_000, 6_000_000, 3, 2, 0),
            ("demo_user_10", "hania.w@example.com", "Hanna Wójcik", 70, 0, 0, 0, 0, 0),
        ]
        return rows.map { r in
            [
                "id": .string(r.0), "email": .string(r.1), "name": r.2.isEmpty ? .null : .string(r.2),
                "createdAt": at(now, r.3 * day), "subscription": .null,
                "tokenBalance": .number(Double(r.4)), "tokensPurchased": .number(Double(r.5)),
                "tokenPurchaseCount": .number(Double(r.6)), "ordersCount": .number(Double(r.7)),
                "licensesUsed": .number(Double(r.8)),
            ]
        }
    }

    static func demoPurchases(userId: String, now: Date) -> JSON {
        let orders: [JSON] = userId == "demo_user_09"
            ? [
                ["id": "demo_1170", "orderNumber": "KM-2026-1170", "status": "paid", "amount": 109800, "currency": "pln",
                 "paymentProvider": "p24", "createdAt": at(now, 8 * day), "paidAt": at(now, 8 * day), "fulfillmentStatus": "fulfilled"],
                ["id": "demo_1205", "orderNumber": "KM-2026-1205", "status": "pending", "amount": 54900, "currency": "pln",
                 "paymentProvider": "p24", "createdAt": at(now, 2 * hour), "paidAt": .null, "fulfillmentStatus": "unfulfilled"],
            ]
            : [
                ["id": "demo_1201", "orderNumber": "KM-2026-1201", "status": "paid", "amount": 54900, "currency": "pln",
                 "paymentProvider": "p24", "createdAt": at(now, 18 * hour), "paidAt": at(now, 18 * hour), "fulfillmentStatus": "packing"],
            ]
        let licenses: [JSON] = userId == "demo_user_03"
            ? [["code": "KM-AI-7Q4P-2LXD", "usedAt": at(now, 5 * day), "description": "Licencja z zestawu szkolnego"]]
            : []
        return [
            "orders": .array(orders),
            "tokenPurchases": [
                ["id": "tp_1", "provider": "stripe", "tokens": 2_000_000, "amount": 1990, "currency": "pln", "status": "paid",
                 "createdAt": at(now, 3 * day), "paidAt": at(now, 3 * day)],
                ["id": "tp_2", "provider": "p24", "tokens": 1_000_000, "amount": 1190, "currency": "pln", "status": "paid",
                 "createdAt": at(now, 20 * day), "paidAt": at(now, 20 * day)],
            ],
            "licenses": .array(licenses),
        ]
    }

    static func demoDevices(_ now: Date) -> [JSON] {
        [
            ["id": "dev_1", "deviceId": "A4CF12F09B3C", "userId": "demo_user_01", "firmwareVersion": "3.1.2",
             "lastSeen": at(now, 25 * 60), "firstSeen": at(now, day), "requestCount": 37, "rentalUntil": .null,
             "rentalLocked": false, "hasToken": true, "pairLockedUntil": .null],
            ["id": "dev_2", "deviceId": "A4CF12F0C771", "userId": "demo_user_03", "firmwareVersion": "3.1.2",
             "lastSeen": at(now, 3 * hour), "firstSeen": at(now, 6 * day), "requestCount": 212, "rentalUntil": .null,
             "rentalLocked": false, "hasToken": true, "pairLockedUntil": .null,
             "switchLockedUntil": at(now, -12 * day)],
            ["id": "dev_3", "deviceId": "A4CF12F0D018", "userId": "demo_user_03", "firmwareVersion": "3.0.4",
             "lastSeen": at(now, 2 * day), "firstSeen": at(now, 6 * day), "requestCount": 58,
             "rentalUntil": at(now, -30 * day), "rentalLocked": true, "hasToken": true, "pairLockedUntil": .null],
            ["id": "dev_4", "deviceId": "A4CF12F11E42", "userId": "demo_user_09", "firmwareVersion": "3.1.2",
             "lastSeen": at(now, 5 * hour), "firstSeen": at(now, 50 * day), "requestCount": 1_204, "rentalUntil": .null,
             "rentalLocked": false, "hasToken": true, "pairLockedUntil": .null],
        ]
    }

    // MARK: - Dane: poczta

    private static func addr(_ name: String, _ address: String) -> JSON {
        ["name": .string(name), "address": .string(address)]
    }

    private static let us: JSON = ["name": "KalkMate", "address": "kontakt@kalkmate.pl"]

    private struct DemoMail {
        var uid: Int
        var folder: String
        var subject: String
        var from: JSON
        var to: JSON
        var ago: Double
        var seen: Bool
        var answered = false
        var text: String
        var attachments: [JSON] = []
    }

    private static func demoMails() -> [DemoMail] {
        [
            DemoMail(uid: 4812, folder: "INBOX", subject: "Kiedy wysyłka zamówienia KM-2026-1201?",
                     from: addr("Kacper Nowak", "kacper.nowak@example.com"), to: us, ago: 40 * 60, seen: false,
                     text: "Dzień dobry,\n\nzamówiłem wczoraj kalkulator (KM-2026-1201) i chciałem zapytać, kiedy zostanie wysłany? Matura próbna jest w przyszłym tygodniu.\n\nPozdrawiam,\nKacper Nowak"),
            DemoMail(uid: 4811, folder: "INBOX", subject: "Frage zum Versand nach Berlin",
                     from: addr("Lena Schmidt", "lena.schmidt@example.de"), to: us, ago: 3 * hour, seen: false,
                     text: "Hallo,\n\nfunktioniert der Rechner auch mit deutschen Abitur-Aufgaben und wie lange dauert der Versand nach Berlin?\n\nViele Grüße\nLena"),
            DemoMail(uid: 4809, folder: "INBOX", subject: "Ekran nie włącza się po ładowaniu",
                     from: addr("Michał Kowalczyk", "michal.k@example.com"), to: us, ago: 9 * hour, seen: true,
                     text: "Cześć, po nocy na ładowarce ekran kalkulatora jest czarny, ale dioda ładowania się świeci. Zdjęcie w załączniku. Co mogę zrobić?",
                     attachments: [["index": 0, "filename": "ekran.jpg", "size": 482_113, "contentType": "image/jpeg"],
                                   ["index": 1, "filename": "faktura-KM-2026-1192.pdf", "size": 61_204, "contentType": "application/pdf"]]),
            DemoMail(uid: 4805, folder: "INBOX", subject: "Faktura na firmę",
                     from: addr("Szymon Mazur", "szymon.m@example.com"), to: us, ago: 1.2 * day, seen: true, answered: true,
                     text: "Dzień dobry, czy mogę prosić o fakturę na firmę do zamówienia KM-2026-1170? NIP w stopce.\n\nSzymon Mazur"),
            DemoMail(uid: 4799, folder: "INBOX", subject: "Pytanie o tokeny AI",
                     from: addr("", "ola.mazur@example.com"), to: us, ago: 2.5 * day, seen: true,
                     text: "Ile zadań rozwiążę za milion tokenów? I czy tokeny się przedawniają?"),
            DemoMail(uid: 4790, folder: "INBOX", subject: "Współpraca — szkoła w Lublinie",
                     from: addr("Anna Krawczyk", "sekretariat@lo-example.edu.pl"), to: us, ago: 4 * day, seen: true, answered: true,
                     text: "Szanowni Państwo, jesteśmy zainteresowani zakupem 20 kalkulatorów dla klasy maturalnej. Proszę o ofertę."),
            DemoMail(uid: 912, folder: "Sent", subject: "Re: Faktura na firmę",
                     from: us, to: addr("Szymon Mazur", "szymon.m@example.com"), ago: 1.1 * day, seen: true,
                     text: "Dzień dobry,\n\nfaktura w załączniku. Dziękujemy za zakup!\n\nZespół KalkMate"),
            DemoMail(uid: 905, folder: "Sent", subject: "Re: Współpraca — szkoła w Lublinie",
                     from: us, to: addr("Anna Krawczyk", "sekretariat@lo-example.edu.pl"), ago: 3.8 * day, seen: true,
                     text: "Dzień dobry,\n\ndziękujemy za zainteresowanie! Oferta dla szkół w załączniku."),
            DemoMail(uid: 77, folder: "Junk", subject: "Twoja paczka czeka — potwierdź dostawę",
                     from: addr("Kurier", "noreply@paczka-example.top"), to: us, ago: 6 * hour, seen: false,
                     text: "Kliknij link, aby potwierdzić dostawę."),
        ]
    }

    private static func mailSummary(_ m: DemoMail, now: Date) -> JSON {
        ["uid": .number(Double(m.uid)), "subject": .string(m.subject), "from": m.from, "to": .array([m.to]),
         "date": at(now, m.ago), "seen": .bool(m.seen), "flagged": false, "answered": .bool(m.answered),
         "messageId": .string("<demo-\(m.uid)@kalkmate.pl>")]
    }

    static func demoMailList(folder: String, now: Date) -> [JSON] {
        demoMails().filter { $0.folder == folder }.map { mailSummary($0, now: now) }
    }

    static func demoMailMessage(uid: Int, folder: String, now: Date) -> JSON? {
        guard let m = demoMails().first(where: { $0.uid == uid }) else { return nil }
        return ["uid": .number(Double(uid)), "folder": .string(folder), "subject": .string(m.subject), "from": m.from,
                "replyTo": .null, "to": .array([m.to]), "cc": [], "date": at(now, m.ago), "html": .null,
                "text": .string(m.text), "messageId": .string("<demo-\(uid)@kalkmate.pl>"), "references": [],
                "attachments": .array(m.attachments)]
    }

    static func demoThread(uid: Int, now: Date) -> [JSON] {
        guard uid == 4805 else { return [] }
        return [
            ["uid": 4805, "direction": "in", "from": addr("Szymon Mazur", "szymon.m@example.com"), "to": [us],
             "date": at(now, 1.2 * day), "text": "Dzień dobry, czy mogę prosić o fakturę na firmę do zamówienia KM-2026-1170?"],
            ["uid": 912, "direction": "out", "from": us, "to": [addr("Szymon Mazur", "szymon.m@example.com")],
             "date": at(now, 1.1 * day), "text": "Dzień dobry,\n\nfaktura w załączniku. Dziękujemy za zakup!\n\nZespół KalkMate"],
        ]
    }

    static func demoReplyDraft(uid: Int) -> String {
        switch uid {
        case 4812:
            return "Dzień dobry,\n\ndziękujemy za zamówienie! KM-2026-1201 jest już pakowane i jeszcze dziś zostanie nadane do Paczkomatu POZ08M — zdąży przed maturą próbną. Numer przesyłki prześlemy mailem.\n\nPozdrawiamy,\nZespół KalkMate"
        case 4809:
            return "Cześć Michał,\n\nprzykro nam! Spróbuj przytrzymać przycisk zasilania przez 10 sekund przy podłączonej ładowarce. Jeśli ekran dalej będzie czarny, odpisz — wymienimy kalkulator.\n\nPozdrawiamy,\nZespół KalkMate"
        default:
            return "Dzień dobry,\n\ndziękujemy za wiadomość! Wracamy z odpowiedzią.\n\nPozdrawiamy,\nZespół KalkMate"
        }
    }

    // MARK: - Dane: Pocztamaster

    static func demoMailmasterQueue(_ now: Date) -> [JSON] {
        [
            ["uid": 4812, "key": "INBOX:4812", "subject": "Kiedy wysyłka zamówienia KM-2026-1201?",
             "from": addr("Kacper Nowak", "kacper.nowak@example.com"), "date": at(now, 40 * 60), "hasCard": true],
            ["uid": 4811, "key": "INBOX:4811", "subject": "Frage zum Versand nach Berlin",
             "from": addr("Lena Schmidt", "lena.schmidt@example.de"), "date": at(now, 3 * hour), "hasCard": true],
            ["uid": 4799, "key": "INBOX:4799", "subject": "Pytanie o tokeny AI",
             "from": addr("", "ola.mazur@example.com"), "date": at(now, 2.5 * day), "hasCard": false],
        ]
    }

    static func demoMailmasterCard(key: String, now: Date) -> JSON {
        switch key {
        case "INBOX:4811":
            return [
                "uid": 4811, "key": .string(key), "subject": "Frage zum Versand nach Berlin",
                "from": addr("Lena Schmidt", "lena.schmidt@example.de"), "replyTo": .null, "date": at(now, 3 * hour),
                "bodyText": "Hallo,\n\nfunktioniert der Rechner auch mit deutschen Abitur-Aufgaben und wie lange dauert der Versand nach Berlin?\n\nViele Grüße\nLena",
                "orders": [["orderNumber": "KM-2026-1195", "status": "paid", "fulfillmentStatus": "unfulfilled",
                            "trackingNumber": .null, "createdAt": at(now, day)]],
                "ai": [
                    "language": "de", "languageName": "niemiecki",
                    "translationPl": "Dzień dobry, czy kalkulator działa też z niemieckimi zadaniami maturalnymi (Abitur) i ile trwa wysyłka do Berlina? Pozdrawiam, Lena",
                    "summaryPl": "Klientka z Niemiec pyta o zgodność z Abitur i czas wysyłki do Berlina.",
                    "needsReply": true, "noReplyReason": "",
                    "replyDraft": "Hallo Lena,\n\nvielen Dank für Ihre Nachricht! KalkMate löst Aufgaben in Mathematik, Physik, Chemie und Biologie — auch auf Deutsch. Der Versand nach Berlin dauert in der Regel 3–5 Werktage.\n\nViele Grüße\nKalkMate-Team",
                    "replyDraftPl": "Dzień dobry Leno, dziękujemy za wiadomość! KalkMate rozwiązuje zadania z matematyki, fizyki, chemii i biologii — także po niemiecku. Wysyłka do Berlina trwa zwykle 3–5 dni roboczych.",
                ],
                "instruction": "", "provider": "Claude", "updatedAt": .number(now.timeIntervalSince1970 * 1000),
            ]
        case "INBOX:4799":
            return [
                "uid": 4799, "key": .string(key), "subject": "Pytanie o tokeny AI",
                "from": addr("", "ola.mazur@example.com"), "replyTo": .null, "date": at(now, 2.5 * day),
                "bodyText": "Ile zadań rozwiążę za milion tokenów? I czy tokeny się przedawniają?",
                "orders": [],
                "ai": [
                    "language": "pl", "languageName": "polski", "translationPl": "",
                    "summaryPl": "Pytanie o liczbę zadań na milion tokenów i ważność tokenów.",
                    "needsReply": true, "noReplyReason": "",
                    "replyDraft": "Dzień dobry,\n\nza milion tokenów rozwiąże Pani zwykle kilkaset zadań — zależy to od długości zadania i rozwiązania. Tokeny nie mają terminu ważności.\n\nPozdrawiamy,\nZespół KalkMate",
                    "replyDraftPl": "",
                ],
                "instruction": "", "provider": "Claude", "updatedAt": .number(now.timeIntervalSince1970 * 1000),
            ]
        default:
            return [
                "uid": 4812, "key": .string(key), "subject": "Kiedy wysyłka zamówienia KM-2026-1201?",
                "from": addr("Kacper Nowak", "kacper.nowak@example.com"), "replyTo": .null, "date": at(now, 40 * 60),
                "bodyText": "Dzień dobry,\n\nzamówiłem wczoraj kalkulator (KM-2026-1201) i chciałem zapytać, kiedy zostanie wysłany? Matura próbna jest w przyszłym tygodniu.\n\nPozdrawiam,\nKacper Nowak",
                "orders": [["orderNumber": "KM-2026-1201", "status": "paid", "fulfillmentStatus": "packing",
                            "trackingNumber": "620347182936450918273645", "createdAt": at(now, 18 * hour)]],
                "ai": [
                    "language": "pl", "languageName": "polski", "translationPl": "",
                    "summaryPl": "Klient pyta o termin wysyłki opłaconego zamówienia przed maturą próbną.",
                    "needsReply": true, "noReplyReason": "",
                    "replyDraft": .string(demoReplyDraft(uid: 4812)), "replyDraftPl": "",
                ],
                "instruction": "", "provider": "Claude", "updatedAt": .number(now.timeIntervalSince1970 * 1000),
            ]
        }
    }

    // MARK: - Dane: czat klientów

    static func demoChats(_ now: Date) -> [JSON] {
        [
            ["id": "chat_demo_1", "email": "julia.z@example.com", "lang": "pl", "createdAt": at(now, 22 * 60),
             "lastMessageAt": at(now, 6 * 60), "firstPage": "/produkt", "trackingConsent": true, "userMessages": 3,
             "adminReadAt": .null, "lastMessage": "A czy da się z niego korzystać na maturze próbnej w szkole?"],
            ["id": "chat_demo_2", "email": "", "lang": "pl", "createdAt": at(now, 2 * hour),
             "lastMessageAt": at(now, 100 * 60), "firstPage": "/", "trackingConsent": false, "userMessages": 1,
             "adminReadAt": .null, "lastMessage": "Ile kosztuje wysyłka do paczkomatu?"],
            ["id": "chat_demo_3", "email": "lena.schmidt@example.de", "lang": "de", "createdAt": at(now, 1.3 * day),
             "lastMessageAt": at(now, 1.2 * day), "firstPage": "/de", "trackingConsent": true, "userMessages": 4,
             "adminReadAt": at(now, day), "lastMessage": "Danke, das hilft mir sehr!"],
            ["id": "chat_demo_4", "email": "antek.l@example.com", "lang": "pl", "createdAt": at(now, 3 * day),
             "lastMessageAt": at(now, 3 * day), "firstPage": "/blog/matura-2027", "trackingConsent": true, "userMessages": 2,
             "adminReadAt": at(now, 2.9 * day), "lastMessage": "Tokeny doładujesz na kalkmate.pl w swoim koncie."],
        ]
    }

    static func demoChatDetail(_ chat: JSON, now: Date) -> JSON {
        var c = chat.object ?? [:]
        c["userAgent"] = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
        let ms = now.timeIntervalSince1970 * 1000
        c["journey"] = [
            ["t": .number(ms - 22 * 60_000), "kind": "page", "path": "/"],
            ["t": .number(ms - 21 * 60_000), "kind": "section", "path": "/", "section": "jak-to-dziala"],
            ["t": .number(ms - 19 * 60_000), "kind": "page", "path": "/produkt"],
            ["t": .number(ms - 15 * 60_000), "kind": "section", "path": "/produkt", "section": "faq"],
        ]
        c.removeValue(forKey: "lastMessage")
        let messages: [JSON] = [
            ["id": 1, "role": "user", "content": "Dzień dobry, czy kalkulator rozwiązuje zadania z fizyki?", "page": "/produkt",
             "createdAt": at(now, 20 * 60)],
            ["id": 2, "role": "assistant", "content": "Tak! KalkMate rozwiązuje zadania maturalne z matematyki, fizyki, chemii i biologii — wystarczy zrobić zdjęcie zadania.",
             "page": "/produkt", "createdAt": at(now, 20 * 60 - 5)],
            ["id": 3, "role": "user", "content": "Ile trwa dostawa?", "page": "/produkt", "createdAt": at(now, 12 * 60)],
            ["id": 4, "role": "assistant", "content": "Wysyłamy w ciągu 1–2 dni roboczych do Paczkomatu InPost.", "page": "/produkt",
             "createdAt": at(now, 12 * 60 - 4)],
            ["id": 5, "role": "user", "content": "A czy da się z niego korzystać na maturze próbnej w szkole?", "page": "/produkt",
             "createdAt": at(now, 6 * 60)],
        ]
        return ["ok": true, "chat": .object(c), "messages": .array(messages)]
    }
}
