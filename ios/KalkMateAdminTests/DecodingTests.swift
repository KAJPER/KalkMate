import XCTest
@testable import KalkMateAdmin

/// Dekodowanie odpowiedzi API na przykładach skopiowanych z kształtów w website/
/// (`api/admin/orders`, `orders/[id]`, `mobile/summary`, `conversion/payments`, `tracking-sync`).
final class DecodingTests: XCTestCase {
    // MARK: - Lista zamówień

    func testOrderListResponse() throws {
        let json = """
        {
          "orders": [
            {
              "id": "ord_1", "order_number": "KM-2026-0042", "amount": 49900, "currency": "pln",
              "status": "succeeded", "created": 1766300000, "paid_at": 1766300600,
              "admin_notes": "", "customer_name": "Jan Kowalski", "customer_email": "jan@example.com",
              "customer_phone": "+48 600 000 000", "pickup_point": "WAW123M",
              "pickup_point_address": "ul. Prosta 1, Warszawa", "customer_country": "PL",
              "customer_address": "", "has_shipment": false, "furgonetka_status": "",
              "shipment_uncertain": false, "product": "KalkMate v3.0", "fulfillment_status": "unfulfilled",
              "shipped_at": null, "tracking_number": "", "payment_provider": "p24",
              "personalized_code": null, "personalized_name": null, "quantity": 2,
              "personalizations": [{"code": "1234", "name": "Ola"}, {"code": "5678", "name": ""}]
            },
            {
              "id": "ord_2", "order_number": "KM-2026-0043", "amount": "1999", "currency": "eur",
              "status": "requires_payment_method", "created": 1766300000000, "paid_at": null,
              "customer_country": "DE", "customer_address": "Hauptstr. 1, 10115, Berlin",
              "fulfillment_status": "", "quantity": null, "has_shipment": 0
            }
          ],
          "counts": { "to_ship": 7, "unpaid": "3", "packing": 1, "shipped": 12, "all": 100 },
          "has_more": true,
          "next_offset": 50
        }
        """
        let r = try OrderListResponse.decode(json)
        XCTAssertEqual(r.orders.count, 2)
        XCTAssertTrue(r.hasMore)
        XCTAssertEqual(r.nextOffset, 50)
        XCTAssertEqual(r.counts.toShip, 7)
        XCTAssertEqual(r.counts.unpaid, 3)
        XCTAssertEqual(r.counts.count(for: .shipped), 12)

        let a = r.orders[0]
        XCTAssertEqual(a.orderNumber, "KM-2026-0042")
        XCTAssertEqual(a.amount, 49900)
        XCTAssertEqual(a.paidAt, Date(timeIntervalSince1970: 1766300600))
        XCTAssertEqual(a.waitingSince, a.paidAt)
        XCTAssertEqual(a.quantity, 2)
        XCTAssertEqual(a.personalizations, [OrderUnit(code: "1234", name: "Ola"), OrderUnit(code: "5678", name: "")])
        XCTAssertEqual(a.unitNames, ["Ola"])
        XCTAssertNil(a.personalizedCode)
        XCTAssertTrue(a.canShipInPost)
        XCTAssertEqual(a.stage, "unfulfilled")

        let b = r.orders[1]
        XCTAssertEqual(b.amount, 1999, "kwota jako tekst")
        XCTAssertEqual(b.created, Date(timeIntervalSince1970: 1766300000), "milisekundy")
        XCTAssertNil(b.paidAt)
        XCTAssertEqual(b.waitingSince, b.created)
        XCTAssertEqual(b.quantity, 1, "brak ilości = 1 szt.")
        XCTAssertEqual(b.stage, "unfulfilled", "pusty status = nieruszone")
        XCTAssertEqual(b.country, "DE")
        XCTAssertFalse(b.hasShipment)
        XCTAssertFalse(b.canShipInPost)
        XCTAssertFalse(b.isPaid)
    }

    func testEmptyAndGarbageBodies() throws {
        let r = try OrderListResponse.decode("")
        XCTAssertTrue(r.orders.isEmpty)
        XCTAssertFalse(r.hasMore)
        XCTAssertThrowsError(try OrderListResponse.decode("<html>Not found</html>"))
    }

    // MARK: - Szczegóły zamówienia

    func testOrderDetailResponse() throws {
        let json = """
        {
          "order": {
            "id": "ord_9", "order_number": "KM-9", "amount": 54900, "currency": "pln", "status": "succeeded",
            "created": 1766000000, "metadata": {}, "customer_name": "Anna Nowak",
            "customer_email": "anna@example.com", "customer_phone": "",
            "customer_address_street": "ul. Długa 5/2", "customer_address_postcode": "00-001",
            "customer_address_city": "Warszawa", "customer_country": "", "pickup_point": "",
            "pickup_point_address": "", "product": "KalkMate v3.0", "fulfillment_status": "packing",
            "shipped_at": "2026-12-20T10:15:30.000Z", "tracking_number": "620012345678901234567890",
            "admin_notes": "Pilne", "furgonetka_package_id": "BC-77", "furgonetka_order_uuid": "",
            "furgonetka_status": "basecourier", "shipment_uncertain": false,
            "invoice_sent_at": null, "invoice_filename": "", "payment_provider": "stripe",
            "stripe_payment_intent_id": "pi_1", "p24_session_id": null,
            "personalized_code": "4321", "personalized_name": "Kuba", "quantity": 1, "personalizations": [],
            "attribution": {
              "method": "last_touch",
              "first": { "channel": "Google", "source": "google", "campaign": null, "landing": "/", "at": "2026-12-01T08:00:00Z" },
              "last": null
            }
          }
        }
        """
        let o = try OrderDetailResponse.decode(json).order
        XCTAssertEqual(o.id, "ord_9")
        XCTAssertEqual(o.customerAddress, "ul. Długa 5/2, 00-001, Warszawa")
        XCTAssertEqual(o.country, "PL")
        XCTAssertTrue(o.hasShipment, "basecourier + package id = przesyłka")
        XCTAssertFalse(o.canShipInPost)
        XCTAssertEqual(o.stage, "packing")
        XCTAssertNotNil(o.shippedAt)
        XCTAssertTrue(o.looksLikeInPostNumber)
        XCTAssertEqual(o.trackingURL?.absoluteString, "https://inpost.pl/sledzenie-przesylek?number=620012345678901234567890")
        XCTAssertEqual(o.units, [OrderUnit(code: "4321", name: "Kuba")], "stara para pól, gdy brak personalizacji")
        XCTAssertEqual(o.attributionFirst?.channel, "Google")
        XCTAssertNil(o.attributionLast)
    }

    func testUncertainShipmentBlocksInPost() throws {
        let o = Order(json: try JSON.parse("""
        { "id": "x", "status": "succeeded", "pickup_point": "KRA01M", "furgonetka_status": "basecourier_pending" }
        """))
        XCTAssertTrue(o.shipmentUncertain)
        XCTAssertFalse(o.canShipInPost)
    }

    // MARK: - Pulpit

    func testMobileSummary() throws {
        let json = """
        {
          "generatedAt": "2026-12-21T09:30:00.000Z",
          "push": { "configured": true },
          "sales": {
            "today": { "orders": 2, "revenue": { "pln": 99800, "eur": 0 } },
            "days7": { "orders": 9, "revenue": { "pln": 449100, "eur": 4990 } },
            "days30": { "orders": 31, "revenue": { "pln": 1546900, "eur": 9980 } }
          },
          "toShip": {
            "total": 6,
            "byStatus": { "unfulfilled": 3, "in_progress": 2, "packing": 1 },
            "oldestDays": 4,
            "oldest": [
              { "id": "o1", "orderNumber": "KM-1", "waitingDays": 4, "fulfillmentStatus": "unfulfilled" },
              { "id": "o2", "orderNumber": "KM-2", "waitingDays": 1, "fulfillmentStatus": "in_progress" }
            ]
          },
          "unpaid": 5,
          "conversion7d": { "paymentStarts": 40, "paid": 9, "startToPaidPct": 22.5 },
          "recovered30d": { "orders": 3, "revenue": { "pln": 149700, "eur": 0 }, "remindersSent": 20, "recoveryPct": 15 }
        }
        """
        let s = try MobileSummary.decode(json)
        XCTAssertEqual(s.salesToday, SalesBucket(count: 2, pln: 99800, eur: 0))
        XCTAssertEqual(s.sales7d?.count, 9)
        XCTAssertEqual(s.sales7d?.eur, 4990)
        XCTAssertEqual(s.sales30d?.pln, 1546900)
        XCTAssertEqual(s.queue.total, 6)
        XCTAssertEqual(s.queue.unfulfilled, 3)
        XCTAssertEqual(s.queue.inProgress, 2)
        XCTAssertEqual(s.queue.packing, 1)
        XCTAssertEqual(s.queue.oldestDays, 4)
        XCTAssertEqual(s.queue.oldest.map(\.orderNumber), ["KM-1", "KM-2"])
        XCTAssertEqual(s.queue.oldest.last?.fulfillmentStatus, "in_progress")
        XCTAssertEqual(s.oldestText, "4\u{00A0}dni")
        XCTAssertEqual(s.oldestTone, .danger)
        XCTAssertEqual(s.unpaid, 5)
        XCTAssertEqual(s.pushConfigured, true)
        XCTAssertEqual(s.conversion7d?.starts, 40)
        XCTAssertEqual(s.conversion7d?.paid, 9)
        XCTAssertEqual(s.conversion7d?.pct, 22.5)
        XCTAssertEqual(s.recovered30d?.count, 3)
        XCTAssertEqual(s.recovered30d?.pln, 149700)
        XCTAssertEqual(s.recovered30d?.remindersSent, 20)
        XCTAssertEqual(s.recovered30d?.recoveryPct, 15)
        XCTAssertNotNil(s.generatedAt)
    }

    func testMobileSummaryTolerant() throws {
        // Puste kolejki, `null` w procentach, brak sekcji — bez wyjątku.
        let s = try MobileSummary.decode("""
        { "sales": { "today": { "orders": 0, "revenue": { "pln": 0, "eur": 0 } } },
          "toShip": { "total": 0, "byStatus": { "unfulfilled": 0, "in_progress": 0, "packing": 0 }, "oldestDays": null, "oldest": [] },
          "conversion7d": { "paymentStarts": 0, "paid": 0, "startToPaidPct": null } }
        """)
        XCTAssertEqual(s.salesToday?.count, 0)
        XCTAssertNil(s.sales7d)
        XCTAssertEqual(s.queue.total, 0)
        XCTAssertNil(s.queue.oldestDays)
        XCTAssertEqual(s.oldestText, "—")
        XCTAssertNil(s.conversion7d?.pct)
        XCTAssertNil(s.recovered30d)

        // Płaski wariant camelCase / ułamek zamiast procentu.
        let flat = try MobileSummary.decode("""
        { "salesToday": { "count": 1, "pln": 4990 }, "toShip": { "unfulfilled": 2, "packing": 1 },
          "conversion": { "starts": 10, "paid": 3, "rate": 0.3 } }
        """)
        XCTAssertEqual(flat.salesToday?.pln, 4990)
        XCTAssertEqual(flat.queue.total, 3, "suma statusów, gdy brak total")
        XCTAssertEqual(flat.conversion7d?.pct ?? 0, 30, accuracy: 0.0001)
    }

    // MARK: - Płatności i odzyskiwanie

    func testPaymentsReport() throws {
        let row = """
        { "provider": "%@", "label": "%@", "paymentStarts": 50, "ordersCreated": 45, "paid": 30,
          "paidWithoutReminder": 26, "abandoned": 15, "remindersSent": 12, "recovered": 4,
          "recoveredRevenue": { "pln": 199600, "eur": 0 }, "autoSettled": 1,
          "startToPaidPct": 60, "abandonPct": 30, "recoveryPct": 33.3 }
        """
        let json = """
        { "days": 30,
          "providers": [\(String(format: row, "p24", "Przelewy24")), \(String(format: row, "stripe", ""))],
          "total": \(String(format: row, "all", "")),
          "returns": [{ "provider": "p24", "paid": 3, "pending": 1, "failed": 0, "total": 4 }],
          "reminderCoupons": { "issued": 10, "used": 2 },
          "p24MedianMinutesToPay": 4.5, "stripeRetentionDays": 90 }
        """
        let p = try PaymentsReport.decode(json)
        XCTAssertEqual(p.days, 30)
        XCTAssertEqual(p.providers.count, 2)
        XCTAssertEqual(p.providers[0].title, "Przelewy24")
        XCTAssertEqual(p.providers[1].title, "Stripe")
        XCTAssertEqual(p.total.title, "Łącznie")
        XCTAssertEqual(p.total.paymentStarts, 50)
        XCTAssertEqual(p.total.recoveredRevenue.pln, 199600)
        XCTAssertEqual(p.total.recoveryPct, 33.3)
        XCTAssertEqual(p.reminderCouponsUsed, 2)
        XCTAssertEqual(p.p24MedianMinutesToPay, 4.5)
        XCTAssertEqual(p.stripeRetentionDays, 90)
    }

    // MARK: - Śledzenie

    func testTrackingSyncInPost() throws {
        let r = try JSON.parse("""
        { "ok": true, "courier": "inpost", "sync": null,
          "tracking": { "status": "out_for_delivery", "service": "inpost_locker_standard",
            "targetMachineId": "WAW123M", "updatedAt": "2026-12-20T12:00:00Z",
            "events": [ { "datetime": "2026-12-20T11:59:00Z", "status": "out_for_delivery" } ] } }
        """)
        let t = try XCTUnwrap(TrackingInfo(response: r))
        XCTAssertEqual(t.title, "InPost")
        XCTAssertEqual(t.targetMachine, "WAW123M")
        XCTAssertEqual(t.events.count, 1)
        XCTAssertEqual(t.events[0].text, "out_for_delivery")
        XCTAssertNotNil(t.events[0].when)
    }

    func testTrackingSyncBaseCourier() throws {
        let r = try JSON.parse("""
        { "ok": true, "courier": "basecourier", "sync": {},
          "tracking": { "courierName": "DPD", "events": [ { "eventTime": "2026-12-19 08:10:00", "statusDesc": "Przesyłka odebrana" } ] } }
        """)
        let t = try XCTUnwrap(TrackingInfo(response: r))
        XCTAssertEqual(t.title, "DPD")
        XCTAssertEqual(t.events.first?.text, "Przesyłka odebrana")
        XCTAssertNotNil(t.events.first?.when)
        XCTAssertNil(TrackingInfo(response: try JSON.parse(#"{ "ok": true, "courier": "inpost", "tracking": null }"#)))
    }

    // MARK: - JSON

    func testJSONKeyNormalization() throws {
        let j = try JSON.parse(#"{ "paid_at": 5, "orderNumber": "A", "x": null, "flag": "true" }"#)
        XCTAssertEqual(j["paidAt"].int, 5)
        XCTAssertEqual(j["order_number"].str, "A")
        XCTAssertTrue(j["x"].isNull)
        XCTAssertEqual(j["flag"].bool, true)
        XCTAssertEqual(j.any("missing", "paid_at").int, 5)
        XCTAssertEqual(JSON.number(12).str, "12")
        XCTAssertEqual(JSON.string("2,5").double, 2.5)
    }

    func testJSONEncodingRoundTrip() throws {
        let body: JSON = ["fulfillment_status": "shipped", "events": ["order_paid"], "n": 3]
        let data = try JSONEncoder().encode(body)
        let back = try JSON.parse(data)
        XCTAssertEqual(back["fulfillment_status"].str, "shipped")
        XCTAssertEqual(back["events"].array.first?.str, "order_paid")
        XCTAssertEqual(back["n"].int, 3)
    }

    // MARK: - Push payload

    func testPushPayload() {
        XCTAssertEqual(PushManager.orderId(from: ["orderId": "ord_1", "type": "order_paid"]), "ord_1")
        XCTAssertEqual(PushManager.orderId(from: ["data": ["order_id": "ord_2"]]), "ord_2")
        XCTAssertNil(PushManager.orderId(from: ["type": "order_stuck", "view": "to_ship"]))
        XCTAssertEqual(PushManager.view(from: ["type": "order_stuck", "view": "to_ship"]), "to_ship")
        XCTAssertEqual(PushManager.badge(from: ["aps": ["badge": 4]]), 4)
        XCTAssertEqual(PushManager.hex(Data([0x0a, 0xff, 0x00])), "0aff00")
    }

    // MARK: - Adres serwera

    func testBaseURLNormalization() throws {
        XCTAssertEqual(try APIClient.normalizeBaseURL("kalkmate.pl/"), "https://kalkmate.pl")
        XCTAssertEqual(try APIClient.normalizeBaseURL(" https://KalkMate.pl "), "https://kalkmate.pl")
        XCTAssertEqual(try APIClient.normalizeBaseURL(""), APIClient.defaultBaseURL)
        XCTAssertEqual(try APIClient.normalizeBaseURL("http://localhost:3000"), "http://localhost:3000")
        XCTAssertThrowsError(try APIClient.normalizeBaseURL("http://kalkmate.pl"))
        XCTAssertThrowsError(try APIClient.normalizeBaseURL("https://kalkmate.pl/admin"))
    }

    func testErrorMessages() {
        XCTAssertEqual(APIError.http(status: 404, message: "").errorDescription,
                       "Serwer nie ma jeszcze tej funkcji (HTTP 404) — wdróż na serwer aktualną wersję strony z main")
        XCTAssertEqual(APIError.http(status: 404, message: "Order not found").errorDescription, "Order not found")
        XCTAssertEqual(APIError.http(status: 500, message: "").errorDescription, "Błąd serwera (HTTP 500)")
        XCTAssertEqual(APIError.unauthorized.errorDescription, "Sesja wygasła — zaloguj się ponownie")
    }

    func testURLComponentEncoding() {
        XCTAssertEqual(enc("jan kowalski@x.pl"), "jan%20kowalski%40x.pl")
        XCTAssertEqual(enc("Łódź"), "%C5%81%C3%B3d%C5%BA")
        XCTAssertEqual(enc("KM-1_a.b~"), "KM-1_a.b~")
    }
}
