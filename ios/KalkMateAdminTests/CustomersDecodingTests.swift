import XCTest
@testable import KalkMateAdmin

/// Dekodowanie odpowiedzi API sekcji grupy Klienci — przykłady z kształtów w website/
/// (`api/admin/users`, `users/[id]/purchases`, `mailbox/**`, `mailbox/pocztamaster/**`,
/// `support/**`, `assistant`) i admin desktop (Rust).
final class CustomersDecodingTests: XCTestCase {
    // MARK: - Użytkownicy

    func testUserList() throws {
        let json = """
        {
          "users": [
            {
              "id": "cm9abc", "email": "jan@example.com", "name": "Jan Kowalski",
              "createdAt": "2026-12-01T10:00:00.000Z",
              "subscription": { "status": "trial", "trialEndsAt": "2026-12-08T10:00:00.000Z", "plan": "monthly" },
              "licensesUsed": 1, "ordersCount": 2, "tokenBalance": 1500000,
              "tokensPurchased": 2000000, "tokenPurchaseCount": "2"
            },
            { "id": "cm9def", "email": "ola@example.com", "name": null, "createdAt": "2026-11-01T10:00:00.000Z",
              "subscription": null, "licensesUsed": 0, "ordersCount": 0, "tokenBalance": 0,
              "tokensPurchased": 0, "tokenPurchaseCount": 0 }
          ],
          "total": 120, "limit": 50, "offset": 0, "hasMore": true
        }
        """
        let r = try UserListResponse.decode(json)
        XCTAssertEqual(r.users.count, 2)
        XCTAssertEqual(r.total, 120)
        XCTAssertTrue(r.hasMore)
        let u = r.users[0]
        XCTAssertEqual(u.id, "cm9abc")
        XCTAssertEqual(u.tokenBalance, 1_500_000)
        XCTAssertEqual(u.tokenPurchaseCount, 2)
        XCTAssertEqual(u.subscriptionStatus, "trial")
        XCTAssertEqual(u.subscriptionLabel?.0, "Trial")
        XCTAssertNotNil(u.createdAt)
        XCTAssertEqual(r.users[1].displayName, "Brak imienia")
        XCTAssertNil(r.users[1].subscriptionStatus)
    }

    func testUserPurchases() throws {
        let json = """
        {
          "orders": [
            { "id": "ord_1", "orderNumber": "KM-2026-0042", "status": "paid", "amount": 54900, "currency": "pln",
              "paymentProvider": "p24", "createdAt": "2026-12-10T08:00:00.000Z", "paidAt": "2026-12-10T08:01:00.000Z",
              "fulfillmentStatus": "shipped" }
          ],
          "tokenPurchases": [
            { "id": "tp1", "sessionId": "cs_1", "provider": "stripe", "userId": "u1", "tokens": 2000000, "amount": 1990,
              "currency": "pln", "status": "paid", "createdAt": 1765000000000, "paidAt": 1765000100000 }
          ],
          "licenses": [ { "code": "KM-AI-XXXX", "usedAt": "2026-12-02T10:00:00.000Z", "description": null } ]
        }
        """
        let p = try UserPurchases.decode(json)
        XCTAssertEqual(p.orders.first?.orderNumber, "KM-2026-0042")
        XCTAssertEqual(p.orders.first?.statusLabel.0, "Opłacone")
        XCTAssertEqual(p.tokenPurchases.first?.tokens, 2_000_000)
        XCTAssertNotNil(p.tokenPurchases.first?.paidAt)
        XCTAssertEqual(p.licenses.first?.code, "KM-AI-XXXX")
        XCTAssertEqual(p.licenses.first?.description, "")
    }

    func testUserDevices() throws {
        let json = """
        { "ok": true, "devices": [
          { "id": "d1", "deviceId": "A4CF12F09B3C", "userId": "u1", "licenseCode": null,
            "firstSeen": "2026-12-01T10:00:00.000Z", "lastSeen": "2026-12-20T10:00:00.000Z", "requestCount": 37,
            "firmwareVersion": "3.1.2", "lastIp": "1.2.3.4", "User": {"id": "u1", "email": "a@b.pl", "name": null},
            "rentalUntil": null, "rentalLocked": true, "hasToken": true, "pairLockedUntil": null }
        ], "total": 1 }
        """
        let list = UserDevice.list(try JSON.parse(json))
        XCTAssertEqual(list.count, 1)
        XCTAssertEqual(list[0].deviceId, "A4CF12F09B3C")
        XCTAssertTrue(list[0].rentalLocked)
        XCTAssertEqual(list[0].requestCount, 37)
        XCTAssertNil(list[0].pairLockedUntil)
        XCTAssertNil(list[0].switchLockedUntil)
    }

    /// Blokada zmiany konta (raz na 30 dni): data, jawny null i brak pola (starsze API).
    func testUserDeviceSwitchLock() throws {
        let json = """
        { "ok": true, "devices": [
          { "id": "d1", "deviceId": "A4CF12F09B3C", "userId": "u1", "requestCount": 1,
            "switchLockedUntil": "2027-01-21T12:30:00.000Z" },
          { "id": "d2", "deviceId": "A4CF12F09B3D", "userId": "u1", "switchLockedUntil": null },
          { "id": "d3", "deviceId": "A4CF12F09B3E", "userId": "u1" }
        ] }
        """
        let list = UserDevice.list(try JSON.parse(json))
        XCTAssertEqual(list.count, 3)
        XCTAssertEqual(list[0].switchLockedUntil, ISO8601DateFormatter().date(from: "2027-01-21T12:30:00Z"))
        XCTAssertNil(list[1].switchLockedUntil)
        XCTAssertNil(list[2].switchLockedUntil)
        XCTAssertEqual(list[2].requestCount, 0)
    }

    func testTokenFormatting() {
        XCTAssertEqual(TokenFmt.short(900), "900")
        XCTAssertEqual(TokenFmt.short(2_000_000), "2\u{00A0}mln")
        XCTAssertEqual(TokenFmt.short(1_500_000), "1,5\u{00A0}mln")
        XCTAssertEqual(TokenFmt.short(250_000), "250\u{00A0}tys.")
    }

    // MARK: - Poczta

    func testMailList() throws {
        let json = """
        { "ok": true, "folders": [{"path": "INBOX", "label": "Odebrane"}], "folder": "INBOX", "total": 2,
          "messages": [
            { "uid": 101, "subject": "Pytanie", "from": {"name": "Jan", "address": "jan@example.com"},
              "to": [{"name": "", "address": "kontakt@kalkmate.pl"}], "date": "2026-12-20T10:00:00.000Z",
              "seen": false, "flagged": false, "answered": true, "messageId": "<a@b>" },
            { "uid": 100, "subject": "(brak tematu)", "from": null, "to": [], "date": null, "seen": true }
          ] }
        """
        let r = MailListResponse(json: try checkOK(try JSON.parse(json)))
        XCTAssertEqual(r.total, 2)
        XCTAssertEqual(r.messages[0].uid, 101)
        XCTAssertEqual(r.messages[0].from?.short, "Jan")
        XCTAssertEqual(r.messages[0].from?.full, "Jan <jan@example.com>")
        XCTAssertFalse(r.messages[0].seen)
        XCTAssertTrue(r.messages[0].answered)
        XCTAssertNil(r.messages[1].from)
    }

    func testCheckOKThrows() {
        XCTAssertThrowsError(try checkOK(try JSON.parse(#"{"ok": false, "error": "Nieznany folder"}"#))) { e in
            XCTAssertEqual(APIError.describe(e), "Nieznany folder")
        }
    }

    func testMailMessage() throws {
        let json = """
        { "ok": true, "message": {
          "uid": 101, "folder": "INBOX", "subject": "Formularz kontaktowy",
          "from": {"name": "KalkMate", "address": "noreply@kalkmate.pl"},
          "replyTo": {"name": "Ola", "address": "ola@example.com"},
          "to": [{"name": "", "address": "kontakt@kalkmate.pl"}], "cc": [],
          "date": "2026-12-20T10:00:00.000Z",
          "html": "<p>Dzień dobry,<br>mam pytanie &amp; prośbę.</p><style>p{}</style>", "text": null,
          "messageId": "<x@y>", "references": [],
          "attachments": [{"index": 0, "filename": "zdjecie.jpg", "size": 2048, "contentType": "image/jpeg"}]
        } }
        """
        let m = try MailMessage.decode(json)
        XCTAssertEqual(m.uid, 101)
        XCTAssertEqual(m.customer?.address, "ola@example.com")
        XCTAssertEqual(m.replySubject, "Re: Formularz kontaktowy")
        XCTAssertTrue(m.hasHTML)
        XCTAssertEqual(m.bodyText, "Dzień dobry,\nmam pytanie & prośbę.")
        XCTAssertEqual(m.attachments.first?.symbol, "photo")
    }

    func testSentMessageCustomerIsRecipient() throws {
        let json = """
        { "message": { "uid": 5, "subject": "Re: Faktura", "from": {"name": "KalkMate", "address": "kontakt@kalkmate.pl"},
          "to": [{"name": "Jan", "address": "jan@example.com"}], "text": "Faktura w załączniku" } }
        """
        let m = try MailMessage.decode(json)
        XCTAssertEqual(m.customer?.address, "jan@example.com")
        XCTAssertEqual(m.replySubject, "Re: Faktura")
    }

    func testThreadAndDraft() throws {
        let thread = ThreadMessage.list(try JSON.parse("""
        { "ok": true, "messages": [
          { "uid": 1, "direction": "in", "from": {"name": "Jan", "address": "jan@example.com"}, "to": [], "date": "2026-12-19T10:00:00Z", "text": "Pytanie" },
          { "uid": 2, "direction": "out", "from": {"name": "", "address": "kontakt@kalkmate.pl"}, "to": [], "date": "2026-12-19T11:00:00Z", "text": "Odpowiedź" }
        ] }
        """))
        XCTAssertEqual(thread.count, 2)
        XCTAssertFalse(thread[0].isOutgoing)
        XCTAssertTrue(thread[1].isOutgoing)

        let d = try MailDraft.decode(#"{"ok": true, "draft": "Dzień dobry", "ordersFound": 2}"#)
        XCTAssertEqual(d.draft, "Dzień dobry")
        XCTAssertEqual(d.ordersFound, 2)
    }

    func testMailHTMLHelpers() {
        XCTAssertEqual(MailText.escape("<a & \"b\">"), "&lt;a &amp; &quot;b&quot;&gt;")
        XCTAssertTrue(MailText.toHTML("x<y").contains("x&lt;y"))
        XCTAssertTrue(MailText.wrapForPreview("<p>a</p>").contains("default-src 'none'"))
        XCTAssertEqual(MailText.bytes(2048), "2\u{00A0}kB")
    }

    // MARK: - Pocztamaster

    func testMailmasterQueueAndCard() throws {
        let q = MailmasterQueue(json: try JSON.parse("""
        { "ok": true, "items": [
          { "uid": 10, "key": "INBOX:10", "subject": "Hallo", "from": {"name": "Lena", "address": "lena@example.de"},
            "date": "2026-12-20T10:00:00.000Z", "hasCard": true },
          { "uid": 11, "key": "", "subject": "bez klucza" }
        ], "skipped": 3, "provider": "Claude" }
        """))
        XCTAssertEqual(q.items.count, 1)
        XCTAssertEqual(q.items[0].key, "INBOX:10")
        XCTAssertEqual(q.skipped, 3)
        XCTAssertEqual(q.provider, "Claude")

        let card = try MailmasterCard.decode("""
        { "ok": true, "card": {
          "uid": 10, "key": "INBOX:10", "subject": "Hallo", "from": {"name": "Lena", "address": "lena@example.de"},
          "replyTo": {"name": "", "address": "lena.privat@example.de"}, "date": "2026-12-20T10:00:00.000Z",
          "bodyText": "Hallo, wie lange dauert der Versand?",
          "orders": [{"orderNumber": "KM-1", "status": "paid", "fulfillmentStatus": "shipped", "trackingNumber": null, "createdAt": "2026-12-18T10:00:00Z"}],
          "ai": { "language": "de", "languageName": "niemiecki", "translationPl": "Ile trwa wysyłka?",
                  "summaryPl": "Pytanie o wysyłkę", "needsReply": true, "noReplyReason": "",
                  "replyDraft": "Hallo Lena", "replyDraftPl": "Cześć Lena" },
          "instruction": "", "provider": "Claude", "updatedAt": 1766300000000 } }
        """)
        XCTAssertEqual(card.recipient, "lena.privat@example.de")
        XCTAssertTrue(card.isTranslated)
        XCTAssertTrue(card.showsDraftPL)
        XCTAssertEqual(card.languageLabel, "niemiecki")
        XCTAssertEqual(card.replyDraft, "Hallo Lena")
        XCTAssertEqual(card.orders.first?.orderNumber, "KM-1")
        XCTAssertEqual(card.orders.first?.trackingNumber, "")
    }

    func testMailmasterPolishCardHasNoTranslation() throws {
        let card = try MailmasterCard.decode("""
        { "card": { "subject": "Pytanie", "from": {"name": "", "address": "a@b.pl"}, "bodyText": "<p>Treść<br>maila</p>",
          "orders": [], "ai": { "language": "pl", "translationPl": "Treść", "replyDraft": "Dzień dobry", "needsReply": false,
          "noReplyReason": "Podziękowanie" } } }
        """)
        XCTAssertFalse(card.isTranslated)
        XCTAssertFalse(card.needsReply)
        XCTAssertEqual(card.recipient, "a@b.pl")
        XCTAssertEqual(card.bodyText, "Treść\nmaila")
    }

    // MARK: - Czat klientów

    func testSupportList() throws {
        let list = SupportChatList(json: try JSON.parse("""
        { "ok": true, "chats": [
          { "id": "c1", "email": "jan@example.com", "lang": "pl", "createdAt": "2026-12-20T10:00:00.000Z",
            "lastMessageAt": "2026-12-20T10:05:00.000Z", "firstPage": "/produkt", "trackingConsent": true,
            "userMessages": 3, "adminReadAt": null, "lastMessage": "Ile kosztuje?" },
          { "id": "c2", "email": "", "lang": "de", "createdAt": "2026-12-19T10:00:00.000Z",
            "lastMessageAt": "2026-12-19T10:05:00.000Z", "firstPage": null, "trackingConsent": false,
            "userMessages": 1, "adminReadAt": "2026-12-19T12:00:00.000Z", "lastMessage": null }
        ] }
        """))
        XCTAssertEqual(list.chats.count, 2)
        XCTAssertEqual(list.unreadCount, 1)
        XCTAssertTrue(list.chats[0].isUnread)
        XCTAssertEqual(list.chats[1].title, "Anonimowy klient")
        XCTAssertFalse(list.chats[1].isUnread)
    }

    func testSupportDetail() throws {
        let d = try SupportChatDetail.decode("""
        { "ok": true,
          "chat": { "id": "c1", "email": "jan@example.com", "lang": "pl", "createdAt": "2026-12-20T10:00:00.000Z",
                    "lastMessageAt": "2026-12-20T10:05:00.000Z", "firstPage": "/", "userAgent": "Mozilla/5.0",
                    "journey": [{"t": 1766300000000, "kind": "page", "path": "/"}, {"t": 1766300005000, "kind": "section", "path": "/", "section": "faq"}],
                    "trackingConsent": true, "userMessages": 1, "adminReadAt": null },
          "messages": [
            { "id": 1, "role": "user", "content": "Cześć", "page": "/", "createdAt": "2026-12-20T10:00:00.000Z" },
            { "id": 2, "role": "assistant", "content": "Dzień dobry!", "page": null, "createdAt": "2026-12-20T10:00:03.000Z" }
          ] }
        """)
        XCTAssertEqual(d.chat.id, "c1")
        XCTAssertEqual(d.userAgent, "Mozilla/5.0")
        XCTAssertEqual(d.journey.count, 2)
        XCTAssertEqual(d.journey[1].section, "faq")
        XCTAssertNotNil(d.journey[0].time)
        XCTAssertTrue(d.messages[0].isCustomer)
        XCTAssertEqual(d.transcript, "Klient: Cześć\nAsystent: Dzień dobry!")
    }

    func testSupportPushChatId() {
        XCTAssertEqual(PushManager.supportChatId(from: ["type": "support_message", "chatId": "c1"]), "c1")
        XCTAssertEqual(PushManager.supportChatId(from: ["data": ["chatId": "c2"]]), "c2")
        XCTAssertNil(PushManager.supportChatId(from: ["type": "order_paid", "chatId": "c3"]))
        XCTAssertNil(PushManager.supportChatId(from: ["type": "support_message"]))
    }

    // MARK: - Asystent AI

    func testAssistantReplyAndDraftSplit() throws {
        let r = try AssistantReply.decode("""
        { "ok": true, "reply": "Zamówienie jest w drodze.\\n\\n---\\nDzień dobry,\\nprzesyłka jest w drodze.\\n---\\n\\nUwaga: sprawdź numer.",
          "lookups": [{"kind": "order", "label": "KM-2026-1"}, {"kind": "missing", "label": "x@y.pl"}] }
        """)
        XCTAssertEqual(r.lookups.count, 2)
        XCTAssertEqual(r.lookups[0].text, "Zamówienie KM-2026-1")
        XCTAssertEqual(r.lookups[1].tone, .warning)
        let parts = AssistantReply.splitDraft(r.reply)
        XCTAssertEqual(parts.before, "Zamówienie jest w drodze.")
        XCTAssertEqual(parts.draft, "Dzień dobry,\nprzesyłka jest w drodze.")
        XCTAssertEqual(parts.after, "Uwaga: sprawdź numer.")

        let plain = AssistantReply.splitDraft("Bez szkicu")
        XCTAssertNil(plain.draft)
        XCTAssertEqual(plain.before, "Bez szkicu")
    }

    // MARK: - Demo

    @MainActor
    func testDemoStubsDecode() throws {
        func get(_ path: String, _ method: String = "GET", _ body: JSON? = nil) throws -> JSON {
            let (status, data) = DemoBackend.respond(method: method, path: path, body: body)
            XCTAssertEqual(status, 200, path)
            return try JSON.parse(data)
        }
        XCTAssertFalse(UserListResponse(json: try get("/api/admin/users?limit=50&offset=0")).users.isEmpty)
        XCTAssertEqual(UserListResponse(json: try get("/api/admin/users?q=lena")).users.count, 1)
        XCTAssertFalse(UserPurchases(json: try get("/api/admin/users/demo_user_01/purchases")).orders.isEmpty)
        XCTAssertEqual(UserDevice.list(try get("/api/admin/devices?q=demo_user_03&limit=50")).count, 2)
        XCTAssertFalse(MailListResponse(json: try get("/api/admin/mailbox?folder=INBOX&limit=150")).messages.isEmpty)
        XCTAssertEqual(MailMessage(json: try get("/api/admin/mailbox/4809?folder=INBOX")).attachments.count, 2)
        XCTAssertEqual(MailmasterQueue(json: try get("/api/admin/mailbox/pocztamaster")).items.count, 3)
        XCTAssertFalse(MailmasterCard(json: try get("/api/admin/mailbox/pocztamaster/card", "POST", ["uid": 4811, "key": "INBOX:4811"])).replyDraft.isEmpty)
        XCTAssertEqual(SupportChatList(json: try get("/api/admin/support")).unreadCount, 2)
        XCTAssertEqual(SupportChatDetail(json: try get("/api/admin/support/chat_demo_1")).messages.count, 5)
        XCTAssertNotNil(AssistantReply.splitDraft(AssistantReply(json: try get("/api/admin/assistant", "POST", ["messages": []])).reply).draft)
    }
}
