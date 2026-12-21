import XCTest
@testable import KalkMateAdmin

/// Dekodowanie odpowiedzi sekcji „Sprzedaż” na przykładach z kształtów w website/
/// (`api/admin/rentals`, `coupons`, `affiliates`, `shop/price`, `banners`, `inventory`,
/// `inventory/plan`, `inventory/movements`, `stock-notify`, `licenses/list`) i logika
/// pomocnicza (walidacja kuponu, IBAN, kody licencji) + tryb demo.
final class SalesDecodingTests: XCTestCase {
    // MARK: - Wypożyczenia

    func testRentals() throws {
        let json = """
        {
          "ok": true,
          "rentals": [
            {
              "id": "r1", "rentalNumber": "WYP-2026-029", "status": "active", "days": 30, "feeGrosze": 14900,
              "depositGrosze": 30000, "customerName": "Bartek Sikora", "customerEmail": "b@example.com",
              "customerPhone": "+48 600 000 000", "addressStreet": "", "addressPostcode": "", "addressCity": "",
              "pickupPoint": "WAW21M", "pickupPointAddress": "ul. Prosta 1, Warszawa", "orderId": "ord_9",
              "deviceId": "A4CF12E8B9D0", "pendingDeviceId": null, "startAt": "2026-11-01T10:00:00.000Z",
              "endAt": "2026-12-01T10:00:00.000Z", "pickedUpAt": "2026-11-01T10:00:00.000Z",
              "createdAt": "2026-10-30T09:00:00.000Z", "paidAt": "2026-10-30T09:10:00.000Z", "returnedAt": null,
              "depositRefundedAt": null, "notes": null, "identityStatus": "approved", "identityName": "Bartek Sikora",
              "charges": [
                {"id": "c1", "rentalId": "r1", "lines": [{"itemId": "cable", "label": "Brak kabla USB-C", "qty": 1, "unitGrosze": 2500},
                  {"label": "Naprawa", "qty": 2, "unitGrosze": 1050}], "note": "", "amountGrosze": 4600, "status": "open",
                 "createdAt": "2026-12-02T10:00:00.000Z", "emailedAt": null, "paidAt": null, "paidHow": null, "cancelledAt": null},
                {"id": "c2", "lines": [], "amountGrosze": 1000, "status": "paid", "paidHow": "ręcznie: przelew"}
              ]
            },
            {"id": "r2", "rentalNumber": "WYP-2026-031", "status": "paid", "days": "7", "depositGrosze": 30000,
             "createdAt": "2026-12-15T09:00:00.000Z", "charges": []},
            {"id": "r3", "rentalNumber": "WYP-2026-019", "status": "returned", "depositGrosze": 30000, "deviceId": "X",
             "depositRefundedAt": null, "createdAt": "2026-12-10T09:00:00.000Z"}
          ],
          "config": {"plans": [{"id": "week", "days": 7, "feeGrosze": 7900, "label": "Tydzień"}], "deposit": 30000, "bufferDays": 3}
        }
        """
        let r = try Sales.RentalsResponse.decode(json)
        XCTAssertEqual(r.rentals.count, 3)
        XCTAssertEqual(r.plans.first?.fee, 7900)
        XCTAssertEqual(r.deposit, 30000)
        XCTAssertEqual(r.bufferDays, 3)

        let a = r.rentals[0]
        XCTAssertEqual(a.rentalNumber, "WYP-2026-029")
        XCTAssertEqual(a.deviceId, "A4CF12E8B9D0")
        XCTAssertNil(a.pendingDeviceId)
        XCTAssertEqual(a.orderId, "ord_9")
        XCTAssertEqual(a.charges.count, 2)
        XCTAssertEqual(a.openCharges.count, 1)
        XCTAssertEqual(a.openChargesTotal, 4600)
        XCTAssertEqual(a.charges[0].linesText, "Brak kabla USB-C, Naprawa ×2")
        XCTAssertTrue(a.charges[1].paidManually)
        XCTAssertTrue(a.oldTerms)
        let now = try XCTUnwrap(JSONDate.parse("2026-12-05T10:00:00Z"))
        XCTAssertTrue(a.isOverdue(now: now))
        XCTAssertEqual(a.daysLeft(now: now), -4)
        XCTAssertTrue(a.needsWork(now: now))
        XCTAssertTrue(a.canCharge)
        XCTAssertTrue(a.canAssign)

        let b = r.rentals[1]
        XCTAssertEqual(b.days, 7)
        XCTAssertFalse(b.oldTerms)
        XCTAssertTrue(b.needsWork(now: now))
        XCTAssertFalse(b.canCharge)
        XCTAssertTrue(b.canCancel)

        let c = r.rentals[2]
        XCTAssertTrue(c.depositDue)
        XCTAssertTrue(c.depositRefundable)
        XCTAssertFalse(c.canCancel)
        XCTAssertEqual(Sales.Rental.statusBadge("paid").0, "Do wysłania")
        XCTAssertEqual(Sales.parseZl("12,50"), 1250)
        XCTAssertEqual(Sales.parseZl("x"), 0)
    }

    // MARK: - Kupony

    func testCoupons() throws {
        let json = """
        {
          "ok": true,
          "coupons": [
            {"id": "c1", "code": "MATURA27", "type": "percent", "value": 10, "active": 1, "maxUses": null, "usedCount": 27,
             "expiresAt": "2027-05-31", "createdAt": "2026-10-01 10:00:00", "email": null, "source": null},
            {"id": "c2", "code": "WIOSNA50", "type": "fixed", "value": 5000, "active": 1, "maxUses": 10, "usedCount": 10,
             "expiresAt": "2026-11-30T00:00:00.000Z", "createdAt": 1766300000000},
            {"id": "c3", "code": "KM-ABN-3K8M", "type": "fixed", "value": 3050, "active": 0, "maxUses": 1, "usedCount": 0,
             "expiresAt": null, "email": "a@example.com", "source": "cart_abandon"}
          ],
          "stats": {
            "MATURA27": {"paidOrders": 23, "unpaidOrders": 4, "lastUsedAt": "2026-12-20T10:00:00.000Z",
                         "byCurrency": {"pln": {"revenueCents": 1134900, "discountCents": 126100}, "eur": {"revenueCents": 15300, "discountCents": 1700}}}
          }
        }
        """
        let r = try Sales.CouponsResponse.decode(json)
        XCTAssertEqual(r.coupons.count, 3)
        let a = r.coupons[0]
        XCTAssertTrue(a.isPercent)
        XCTAssertTrue(a.active)
        XCTAssertNil(a.maxUses)
        XCTAssertEqual(a.describe, "-10%")
        XCTAssertEqual(a.usesText, "27/∞")
        XCTAssertEqual(a.stats?.paid, 23)
        XCTAssertEqual(a.stats?.currencies.count, 2)
        XCTAssertFalse(a.isPersonal)
        let now = try XCTUnwrap(JSONDate.parse("2026-12-21T12:00:00Z"))
        XCTAssertFalse(a.expired(now: now))
        XCTAssertEqual(a.statusBadge(now: now).0, "aktywny")

        let b = r.coupons[1]
        XCTAssertFalse(b.isPercent)
        XCTAssertEqual(b.describe, "-50\u{00A0}zł")
        XCTAssertEqual(b.expiresAt, "2026-11-30")
        XCTAssertTrue(b.expired(now: now))
        XCTAssertTrue(b.usedUp)
        XCTAssertNil(b.stats)

        let c = r.coupons[2]
        XCTAssertTrue(c.isPersonal)
        XCTAssertEqual(c.describe, "-30,50\u{00A0}zł")
        XCTAssertEqual(c.statusBadge(now: now).0, "wyłączony")
    }

    func testCouponValidation() throws {
        let day = try XCTUnwrap(JSONDate.parse("2027-05-15"))
        guard case .success(let body) = Sales.couponBody(code: " matura27 ", percent: true, value: "10", maxUses: "100", expires: day) else {
            return XCTFail("powinno przejść")
        }
        XCTAssertEqual(body["code"].str, "MATURA27")
        XCTAssertEqual(body["type"].str, "percent")
        XCTAssertEqual(body["maxUses"].int, 100)
        XCTAssertEqual(body["expiresAt"].str, "2027-05-15")

        guard case .success(let fixed) = Sales.couponBody(code: "ZIMA", percent: false, value: "49,99", maxUses: "", expires: nil) else {
            return XCTFail("powinno przejść")
        }
        XCTAssertEqual(fixed["value"].double, 49.99)
        XCTAssertTrue(fixed["maxUses"].isNull)

        if case .success = Sales.couponBody(code: "AB", percent: true, value: "10", maxUses: "", expires: nil) { XCTFail("za krótki kod") }
        if case .success = Sales.couponBody(code: "ŻÓŁW", percent: true, value: "10", maxUses: "", expires: nil) { XCTFail("znaki spoza A-Z") }
        if case .success = Sales.couponBody(code: "ABC", percent: true, value: "150", maxUses: "", expires: nil) { XCTFail("procent > 100") }
        if case .success = Sales.couponBody(code: "ABC", percent: true, value: "10", maxUses: "0", expires: nil) { XCTFail("limit 0") }
    }

    // MARK: - Program partnerski

    func testAffiliates() throws {
        let json = """
        {
          "ok": true,
          "affiliates": [
            {"code": "OLAMATMA", "userId": "u1", "email": "ola@example.com", "active": 1, "units": 27, "earnedCents": 168300,
             "paidOutCents": 90000, "availableCents": 61200, "pendingCents": 17100, "tier": {"key": "gold", "pct": 11}},
            {"code": "STARY", "userId": "u2", "email": null, "active": 0, "units": "2", "tier": {"key": "start", "pct": 5}}
          ],
          "payouts": [
            {"id": "p1", "userId": "u1", "email": "ola@example.com", "kind": "cash", "amountCents": 40000, "tokens": null,
             "status": "requested", "iban": "PL61109010140000071219812874", "holder": "Aleksandra", "createdAt": 1766300000000,
             "processedAt": null, "note": null},
            {"id": "p2", "userId": "u3", "email": null, "kind": "tokens", "amountCents": 5000, "tokens": 500000, "status": "done",
             "iban": null, "holder": null, "createdAt": 1766300000000, "processedAt": 1766300000000, "note": "ok"}
          ]
        }
        """
        let r = try Sales.AffiliatesResponse.decode(json)
        XCTAssertEqual(r.affiliates.count, 2)
        XCTAssertTrue(r.affiliates[0].active)
        XCTAssertEqual(r.affiliates[0].tierKey, "gold")
        XCTAssertEqual(r.affiliates[0].tierPct, 11)
        XCTAssertEqual(r.affiliates[0].available, 61200)
        XCTAssertFalse(r.affiliates[1].active)
        XCTAssertEqual(r.affiliates[1].units, 2)
        XCTAssertEqual(r.affiliates[1].who, "u2")
        XCTAssertTrue(r.payouts[0].isTodo)
        XCTAssertNotNil(r.payouts[0].createdAt)
        XCTAssertFalse(r.payouts[1].isTodo)
        XCTAssertEqual(r.payouts[1].tokens, 500000)
        XCTAssertEqual(r.payouts[1].who, "u3")
        XCTAssertEqual(Sales.nextTier(units: 27)?.key, "diamond")
        XCTAssertNil(Sales.nextTier(units: 60))
        XCTAssertEqual(Sales.groupIBAN("PL61109010140000071219812874"), "PL61 1090 1014 0000 0712 1981 2874")
        XCTAssertEqual(Sales.maskIBAN("PL61109010140000071219812874"), "PL61 •••• •••• 2874")
        XCTAssertEqual(Sales.maskIBAN("PL61 1090"), "PL61 1090")
    }

    // MARK: - Sklep

    func testShopPrice() throws {
        let json = """
        {"cents": {"pln": 69900, "eur": 16900}, "defaults": {"pln": 69900, "eur": 16900}, "min": 100, "max": 1000000,
         "history": [{"id": "h1", "changedAt": 1766300000000, "old": {"pln": 64900, "eur": 15900}, "new": {"pln": 69900, "eur": 16900},
                      "actor": "właściciel (sesja 3f9a1c22)", "reason": "Nowa obudowa"}], "changed": true}
        """
        let p = try Sales.ShopPrice.decode(json)
        XCTAssertEqual(p.pln, 69900)
        XCTAssertEqual(p.eur, 16900)
        XCTAssertEqual(p.max, 1_000_000)
        XCTAssertTrue(p.changed)
        XCTAssertEqual(p.history.first?.oldPln, 64900)
        XCTAssertEqual(p.history.first?.newEur, 16900)
        XCTAssertEqual(p.history.first?.reason, "Nowa obudowa")
    }

    func testBanners() throws {
        let json = """
        {
          "banners": [
            {"id": "6f1c2a9e-1b7d-4c55-9a7e-0c1d2e3f4a51", "text": {"pl": "Matura -10%", "en": "Matura 10% off"}, "linkUrl": "/sklep",
             "linkLabel": {"pl": "Kup"}, "tone": "brand", "bg": "ink", "fg": "lime", "startsAt": null, "endsAt": 1798000000000,
             "active": true, "priority": 10, "dismissible": false, "couponCode": "MATURA27", "pages": "home", "version": 2,
             "createdAt": 1766300000000, "updatedAt": 1766300000000, "status": "live", "startsAtLocal": "", "endsAtLocal": "2026-12-23 12:00"}
          ],
          "tones": ["brand", "info", "success", "warning", "danger"],
          "palette": {"lime": "#D8FF3D", "ink": "#0B0B0B"},
          "toneColors": {"brand": {"bg": "#D8FF3D", "fg": "#0B0B0B"}},
          "pages": ["all", "home"],
          "limits": {"text": 200, "label": 60, "banners": 50},
          "now": 1766300000000
        }
        """
        let r = try Sales.BannersResponse.decode(json)
        XCTAssertEqual(r.banners.count, 1)
        let b = r.banners[0]
        XCTAssertEqual(b.textPl, "Matura -10%")
        XCTAssertEqual(b.textDe, "")
        XCTAssertEqual(b.labelPl, "Kup")
        XCTAssertEqual(b.priority, 10)
        XCTAssertFalse(b.dismissible)
        XCTAssertEqual(b.pages, "home")
        XCTAssertNil(b.startsAt)
        XCTAssertNotNil(b.endsAt)
        XCTAssertEqual(b.endsAtLocal, "2026-12-23 12:00")
        XCTAssertEqual(r.palette.count, 2)
        XCTAssertEqual(r.maxText, 200)
        XCTAssertEqual(r.colors(for: b).bg, "#0B0B0B")
        XCTAssertEqual(r.colors(for: b).fg, "#D8FF3D")
        XCTAssertEqual(Sales.Banner.statusBadge("scheduled").0, "zaplanowany")
    }

    // MARK: - Magazyn

    func testInventory() throws {
        let json = """
        {
          "ok": true,
          "items": [
            {"id": "czesc-oled", "name": "OLED", "count": 9, "notes": null, "updatedAt": "2026-12-20 10:00:00", "kind": "component",
             "perUnit": 1, "required": 1, "minAlert": 10},
            {"id": "kalkmate-v1-stock", "name": "KalkMate v3.0", "count": 11, "notes": null, "kind": "product", "perUnit": 1,
             "required": 0, "minAlert": null},
            {"id": "pudelka", "name": "Pudełka", "count": "85", "kind": "other", "perUnit": 0, "required": false, "minAlert": null}
          ],
          "stats": {"totalItems": 3, "totalUnits": 105},
          "summary": {"buildable": 9, "requiredCount": 1, "bottleneck": {"id": "czesc-oled", "name": "OLED", "enough": 9},
                      "limiting": [{"id": "czesc-oled", "name": "OLED"}], "stock": 11,
                      "lowStock": [{"id": "czesc-oled", "name": "OLED", "count": 9, "minAlert": 10}]}
        }
        """
        let r = try Sales.InventoryResponse.decode(json)
        XCTAssertEqual(r.items.count, 3)
        XCTAssertEqual(r.totalUnits, 105)
        XCTAssertEqual(r.summary.buildable, 9)
        XCTAssertEqual(r.summary.bottleneckName, "OLED")
        XCTAssertEqual(r.summary.stock, 11)
        XCTAssertEqual(r.stockItem?.count, 11)
        XCTAssertEqual(r.components.map(\.id), ["czesc-oled"])
        XCTAssertEqual(r.others.map(\.id), ["pudelka"])
        XCTAssertEqual(r.lowStock.map(\.id), ["czesc-oled"])
        XCTAssertTrue(r.items[0].required)
        XCTAssertEqual(r.items[2].count, 85)
        XCTAssertEqual(r.items[2].perUnit, 1, "perUnit < 1 → 1")

        let plan = try Sales.BuildPlan.decode("""
        {"ok": true, "target": 20, "buildable": 9, "missing": [{"id": "czesc-oled", "name": "OLED", "perUnit": 1, "have": 9, "need": 20, "missing": 11}]}
        """)
        XCTAssertEqual(plan.target, 20)
        XCTAssertEqual(plan.missing.first?.missing, 11)
        XCTAssertEqual(plan.shoppingList, "OLED: 11 szt.")

        let moves = try Sales.MovementsResponse.decode("""
        {"ok": true, "movements": [{"id": "m1", "itemId": "czesc-oled", "itemName": "OLED", "delta": -5, "countAfter": 9,
          "reason": "build", "actor": "właściciel", "note": "Złożono 5 szt.", "createdAt": 1766300000000}]}
        """)
        XCTAssertEqual(moves.movements.first?.delta, -5)
        XCTAssertEqual(moves.movements.first?.reasonLabel, "złożenie")
        XCTAssertNotNil(moves.movements.first?.createdAt)

        let notify = try Sales.StockNotify.decode("""
        {"ok": true, "total": 14, "products": [{"productKey": "kalkmate-v3", "pending": 14, "oldestAt": 1766300000000}]}
        """)
        XCTAssertEqual(notify.total, 14)
        XCTAssertEqual(notify.products.first?.pending, 14)
    }

    // MARK: - Licencje

    func testLicenses() throws {
        let json = """
        {
          "licenses": [
            {"id": "l1", "code": "k7mx3pqa9tzr2bnd", "description": "Partia", "isUsed": true, "usedBy": "u1",
             "usedAt": "2026-12-01T10:00:00.000Z", "createdAt": "2026-11-01T10:00:00.000Z", "tokenValue": 2000000,
             "tokensGrantedAt": "2026-12-01T10:00:00.000Z", "tokensGranted": 2000000,
             "usedByUser": {"id": "u1", "email": "zuzia@example.com", "name": "Zuzia"}},
            {"id": "l2", "code": "h4wc8ksv2ejy6qfm", "description": null, "isUsed": true, "usedAt": "2026-01-01T10:00:00.000Z",
             "tokensGrantedAt": null, "usedByUser": null},
            {"id": "l3", "code": "p9tr2xna5gkd3hzu", "isUsed": false}
          ],
          "total": 3, "limit": 50, "offset": 0, "hasMore": false,
          "counts": {"total": 120, "used": 40, "unused": 80}
        }
        """
        let r = try Sales.LicensesResponse.decode(json)
        XCTAssertEqual(r.licenses.count, 3)
        XCTAssertEqual(r.countTotal, 120)
        XCTAssertEqual(r.countUnused, 80)
        XCTAssertFalse(r.hasMore)
        XCTAssertEqual(r.licenses[0].usedByEmail, "zuzia@example.com")
        XCTAssertFalse(r.licenses[0].legacyTime)
        XCTAssertTrue(r.licenses[1].legacyTime)
        XCTAssertEqual(r.licenses[1].usedByEmail, "")
        XCTAssertFalse(r.licenses[2].isUsed)
        XCTAssertEqual(r.licenses[0].printable, "K7MX 3PQA 9TZR 2BND")
        XCTAssertEqual(Sales.formatLicense("ab-c+1=%"), "ab-c+1=%")
        XCTAssertEqual(Sales.tokensText(2_000_000), "2 mln")

        let g = try Sales.GeneratedLicenses.decode("""
        {"success": true, "codes": ["abc", "def"], "count": 2, "tokenValue": 2000000}
        """)
        XCTAssertEqual(g.codes, ["abc", "def"])
        XCTAssertEqual(g.tokenValue, 2_000_000)
    }

    // MARK: - Tryb demo

    @MainActor
    func testDemoFlows() throws {
        let demo = DemoSales.shared
        // Lista wypożyczeń dekoduje się i zawiera „do zrobienia”.
        let (s1, list) = demo.respond(method: "GET", path: "/api/admin/rentals", body: nil)
        XCTAssertEqual(s1, 200)
        let rentals = Sales.RentalsResponse(json: list).rentals
        XCTAssertFalse(rentals.isEmpty)
        XCTAssertTrue(rentals.contains { $0.needsWork() })

        // Nieznana akcja → 400 z komunikatem.
        let (s2, err) = demo.respond(method: "PATCH", path: "/api/admin/rentals/rent_29", body: ["action": "nope"])
        XCTAssertEqual(s2, 400)
        XCTAssertEqual(err["error"].str, "Nieznana akcja.")

        // „Złożono” ponad stan części → 409 z listą braków.
        let (s3, build) = demo.respond(method: "POST", path: "/api/admin/inventory/build", body: ["quantity": 9999])
        XCTAssertEqual(s3, 409)
        XCTAssertFalse(build["missing"].array.isEmpty)

        // Wszystkie GET-y sekcji odpowiadają 200.
        for path in ["/api/admin/coupons", "/api/admin/affiliates", "/api/admin/shop/price", "/api/admin/banners",
                     "/api/admin/inventory", "/api/admin/inventory/movements?limit=30", "/api/admin/inventory/plan?target=20",
                     "/api/admin/stock-notify", "/api/admin/licenses/list?filter=all&limit=50&offset=0"] {
            XCTAssertEqual(demo.respond(method: "GET", path: path, body: nil).0, 200, path)
        }
    }
}
