import XCTest
@testable import KalkMateAdmin

/// Dekodowanie odpowiedzi sekcji Marketing — przykłady w kształtach z website/src/app/api/admin/
/// (`conversion`, `analytics/visits`, `blog`, `newsletter/*`, `mailing`, `mcp/*`, `reviews`)
/// i typów Rust (pages-insights, pages-blog, pages-mail, pages-extra/reviews.rs).
final class MarketingDecodingTests: XCTestCase {
    // MARK: - Konwersja

    func testConversionReport() throws {
        let json = """
        {
          "days": 30,
          "period": {"fromMs": 1, "toMs": 2, "from": "2026-11-22", "to": "2026-12-21"},
          "previous": {"from": "2026-10-23", "to": "2026-11-21"},
          "steps": [
            {"key": "landing_view", "label": "Wejście na landing", "count": 4820, "prev": 4410, "deltaPct": 9.3, "rateFromPrev": null, "prevRateFromPrev": null},
            {"key": "paid", "label": "", "count": "79", "prev": 66, "deltaPct": 19.7, "rateFromPrev": 47.9, "prevRateFromPrev": 43.7}
          ],
          "overall": {"landingToPaid": 1.6, "prevLandingToPaid": 1.5, "landingToPayment": 3.4, "prevLandingToPayment": null, "paymentToPaid": 47.9, "prevPaymentToPaid": 43.7},
          "byDevice": [{"key": "mobile", "landing_view": 3420, "view_buy": 1460, "form_open": 390, "form_submit": 131, "payment_start": 98, "paid": 0,
                        "rates": {"viewToOpen": 26.7, "landingToPayment": 2.9, "landingToPaid": null}}],
          "byLang": [], "bySource": [], "byCampaign": [],
          "scrollDepth": [{"key": "25", "count": 3900, "pctOfLanding": 80.9}],
          "sections": [], "ctaClicks": [], "faqOpens": [], "planInteractions": [{"key": "qty_2", "count": 88, "pctOfFormOpen": 14.4}],
          "coupon": [{"key": "ok", "count": 41, "pctOfCouponAttempts": 61.2}],
          "checkoutErrors": [{"key": "pickup_point", "count": 96, "pctOfErrors": 41.0, "perFormOpen": 15.7}],
          "checkoutClose": [{"key": "success", "count": 70, "pctOfCloses": 14.6}],
          "timeToAction": {"view_buy": [{"key": "lt10s", "count": 220}], "form_open": [], "form_submit": [{"key": "gt10m", "count": 46}]},
          "timeToPay": [{"key": "lt5m", "count": 52, "pctOfPaid": 65.8}],
          "daily": [{"day": "2026-12-21", "landing_view": 160, "view_buy": 71, "form_open": 20, "form_submit": 7, "payment_start": 5, "paid": 3}],
          "payments": {"days": 30, "providers": [{"provider": "p24", "label": "Przelewy24", "paymentStarts": 128, "paid": 61}],
                       "total": {"provider": "all", "paymentStarts": 165, "paid": 79, "recoveredRevenue": {"pln": 329400, "eur": 0}},
                       "returns": [], "reminderCoupons": {"issued": 29, "used": 4}, "p24MedianMinutesToPay": 3.5, "stripeRetentionDays": 90},
          "paymentsBySource": [{"key": "winback_30d", "kind": "flow", "channel": "email", "paymentStart": 8, "paymentStartP24": 6,
                                "paymentStartStripe": 2, "paid": 4, "revenuePln": 219600, "revenueEur": 0, "startToPaid": 50}]
        }
        """
        let r = try ConversionReport.decode(json)
        XCTAssertEqual(r.days, 30)
        XCTAssertEqual(r.period.from, "2026-11-22")
        XCTAssertEqual(r.steps.count, 2)
        XCTAssertEqual(r.steps[0].title, "Wejście na landing")
        XCTAssertNil(r.steps[0].rateFromPrev)
        XCTAssertEqual(r.steps[1].count, 79, "liczba jako tekst")
        XCTAssertEqual(r.steps[1].title, "Zamówienie opłacone")
        XCTAssertEqual(r.overall.paymentToPaid, 47.9)
        XCTAssertNil(r.overall.prevLandingToPayment)
        XCTAssertEqual(r.byDevice.first?.landingView, 3420)
        XCTAssertEqual(r.byDevice.first?.viewToOpen, 26.7)
        XCTAssertNil(r.byDevice.first?.landingToPaid)
        XCTAssertEqual(r.scrollDepth.first?.pct, 80.9)
        XCTAssertEqual(r.planInteractions.first?.pct, 14.4, "pctOfFormOpen")
        XCTAssertEqual(r.coupon.first?.pct, 61.2, "pctOfCouponAttempts")
        XCTAssertEqual(r.checkoutErrors.first?.perFormOpen, 15.7)
        XCTAssertEqual(r.checkoutClose.first?.pct, 14.6)
        XCTAssertEqual(r.timeToBuy.first?.key, "lt10s")
        XCTAssertTrue(r.timeToOpen.isEmpty)
        XCTAssertEqual(r.timeToSubmit.first?.count, 46)
        XCTAssertEqual(r.timeToPay.first?.pct, 65.8)
        XCTAssertEqual(r.daily.first?.paid, 3)
        XCTAssertNotNil(r.daily.first?.date)
        XCTAssertEqual(r.payments?.total.paid, 79)
        XCTAssertEqual(r.payments?.reminderCouponsIssued, 29)
        XCTAssertEqual(r.paymentsBySource.first?.kindLabel.0, "mail automatyczny")
        XCTAssertEqual(r.paymentsBySource.first?.revenuePln, 219600)
        XCTAssertFalse(r.isEmpty)
    }

    func testConversionWithoutPayments() throws {
        let r = try ConversionReport.decode(#"{"days": 7, "steps": [{"key": "landing_view", "count": 0}], "payments": null}"#)
        XCTAssertNil(r.payments)
        XCTAssertTrue(r.isEmpty)
        XCTAssertTrue(r.paymentsBySource.isEmpty)
    }

    func testConversionLabels() {
        XCTAssertEqual(MarketingLabels.map(MarketingLabels.errors, "pickup_point"), "Paczkomat nie wybrany")
        XCTAssertEqual(MarketingLabels.map(MarketingLabels.errors, "nowy_blad"), "nowy_blad")
        XCTAssertEqual(MarketingLabels.plan("qty_3"), "Ilość: 3 szt.")
        XCTAssertEqual(MarketingLabels.channel("ai"), "Asystenci AI")
        XCTAssertEqual(MarketingLabels.page("/"), "/ (Strona główna)")
    }

    // MARK: - Ruch i źródła

    func testVisitsReport() throws {
        let json = """
        {
          "sources": {
            "channels": [{"channel": "social", "label": "Social media", "sessions": 3120, "orders": 33, "pln": 1811700, "eur": 0}],
            "top": [{"source": "google", "label": "Wyszukiwarka", "channel": "search", "sessions": 2310, "orders": 27, "pln": 1427400, "eur": 25800}],
            "campaigns": [{"campaign": "matura2027", "source": "instagram", "sessions": 0, "orders": 2, "pln": 109800, "eur": 0}],
            "totalOrders": 79, "unattributed": 4, "trackedSessions": 9000
          },
          "period": {"days": 30, "since": "2026-11-21T23:00:00.000Z", "timezone": "Europe/Warsaw"},
          "overview": {"totalViews": 9340, "uniqueVisitors": 5410, "todayViews": 342, "todayUnique": 201, "yesterdayViews": 318, "avgDailyViews": 311},
          "daily": [{"date": "2026-12-20", "views": 300, "unique": 170}, {"date": "2026-12-21", "views": 342, "unique": 201}],
          "topPages": [{"page": "/", "views": 4810, "unique": 3000}],
          "referrers": [{"source": "google.com", "count": 2210}],
          "devices": {"mobile": 6720, "desktop": 2620},
          "funnel": {},
          "hourly": [{"hour": 0, "count": 20}, {"hour": 20, "count": 420}],
          "byDomain": [{"domain": "kalkmate.pl", "views": 8810, "unique": 5100}]
        }
        """
        let r = try VisitsReport.decode(json)
        XCTAssertEqual(r.totalViews, 9340)
        XCTAssertEqual(r.avgDailyViews, 311)
        XCTAssertEqual(r.daily.count, 2)
        XCTAssertNotNil(r.daily[1].day)
        XCTAssertEqual(r.topPages.first?.name, "/")
        XCTAssertEqual(r.referrers.first?.count, 2210)
        XCTAssertEqual(r.mobile, 6720)
        XCTAssertEqual(r.hourly.last?.name, "20")
        XCTAssertEqual(r.byDomain.first?.count, 8810)
        let s = try XCTUnwrap(r.sources)
        XCTAssertEqual(s.channels.first?.name, "Social media")
        XCTAssertEqual(s.top.first?.name, "google")
        XCTAssertEqual(s.top.first?.sub, "Wyszukiwarka")
        XCTAssertEqual(s.top.first?.revenueText, "14\u{00A0}274\u{00A0}zł + 258\u{00A0}€")
        XCTAssertEqual(s.campaigns.first?.conversionText, "—", "zamówienia bez wejść")
        XCTAssertEqual(s.channels.first?.conversionText, "1,1%")
        XCTAssertEqual(s.unattributed, 4)
    }

    func testUTMLink() {
        XCTAssertEqual(UTMLink.slug("Film Promo Październik"), "film-promo-pazdziernik")
        XCTAssertEqual(UTMLink.build(url: "https://kalkmate.pl/", source: "tiktok", medium: "social", campaign: "Film Promo Październik"),
                       "https://kalkmate.pl/?utm_source=tiktok&utm_medium=social&utm_campaign=film-promo-pazdziernik")
        XCTAssertEqual(UTMLink.build(url: "https://kalkmate.pl/?a=1&utm_source=x", source: "tiktok", medium: "social", campaign: "x"),
                       "https://kalkmate.pl/?a=1&utm_source=tiktok&utm_medium=social&utm_campaign=x")
        XCTAssertNil(UTMLink.build(url: "nie adres", source: "a", medium: "b", campaign: ""))
    }

    // MARK: - Blog

    func testBlogListAndPost() throws {
        let list = try BlogListResponse.decode("""
        {"ok": true, "posts": [
          {"id": "1b6f2e1c-0d6a-4c3e-9a51-2f1e7c0a1001", "slug": "jak-zdac", "title": "Jak zdać", "description": "Opis",
           "coverImage": null, "coverAlt": null, "tags": ["matura", "matematyka"], "status": "published",
           "publishedAt": "2099-01-01T08:00:00.000Z", "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-02T10:00:00.000Z",
           "author": "Zespół KalkMate", "locale": "pl", "canonical": null, "readingMinutes": 7, "wordCount": 1450},
          {"id": "x2", "slug": "szkic", "title": "Szkic", "status": "draft", "tags": null}
        ]}
        """)
        XCTAssertEqual(list.posts.count, 2)
        let a = list.posts[0]
        XCTAssertEqual(a.tags, ["matura", "matematyka"])
        XCTAssertEqual(a.coverImage, "")
        XCTAssertEqual(a.wordCount, 1450)
        XCTAssertTrue(a.isPublished)
        XCTAssertTrue(a.isScheduled(), "data publikacji w przyszłości")
        XCTAssertEqual(a.statusBadge.0, "zaplanowany")
        let b = list.posts[1]
        XCTAssertFalse(b.isPublished)
        XCTAssertEqual(b.author, BlogPost.defaultAuthor)
        XCTAssertTrue(b.tags.isEmpty)

        var post = BlogPost()
        post.title = " Tytuł "
        post.tags = BlogPost.parseTags("matura, , fizyka ")
        XCTAssertEqual(post.tags, ["matura", "fizyka"])
        let body = post.body(status: "draft", includeSlug: false)
        XCTAssertEqual(body["title"].string, "Tytuł")
        XCTAssertTrue(body["slug"].isNull, "nowy wpis bez ręcznego slugu — serwer nada sam")
        XCTAssertEqual(post.body(status: "published", includeSlug: true)["status"].string, "published")
    }

    func testBlogSEOChecklist() {
        var p = BlogPost()
        p.title = "Jak zdać maturę z matematyki — plan na 8 tygodni"
        p.content = "Matura z matematyki wymaga planu.\n\n## Plan\n" + String(repeating: "słowo ", count: 900)
            + "\n[kalkulator](/#kup-teraz)\n## FAQ\n### x\n![](https://x/a.png)"
        p.coverImage = "/a.png"
        p.coverAlt = "x"
        let checks = BlogSEO.run(keyword: "matura matematyka", post: p)
        func level(_ prefix: String) -> BlogSEO.Level? { checks.first { $0.label.hasPrefix(prefix) }?.level }
        XCTAssertEqual(level("Fraza w tytule"), .ok)
        XCTAssertEqual(level("Fraza w pierwszym"), .ok)
        XCTAssertEqual(level("Brak opisu"), .bad)
        XCTAssertEqual(level("Link do produktu"), .ok)
        XCTAssertEqual(level("Długość"), .ok)
        XCTAssertEqual(level("Sekcja FAQ"), .ok)
        XCTAssertEqual(level("Obrazy w treści"), .bad, "obraz bez alt")
        XCTAssertTrue(BlogSEO.containsPhrase("Kalkulator na maturę", "kalkulator na maturę"))
        XCTAssertFalse(BlogSEO.containsPhrase("Plan nauki", "kalkulator"))
        XCTAssertTrue(BlogSEO.isProductURL("https://kalkmate.pl/"))
        XCTAssertFalse(BlogSEO.isProductURL("https://kalkmate.pl/blog/x"))
        XCTAssertTrue(BlogSEO.isPostURL("/blog/x"))
        XCTAssertEqual(BlogText.slugify("Wzory z fizyki — co trzeba znać?"), "wzory-z-fizyki-co-trzeba-znac")
    }

    // MARK: - Newsletter

    func testNewsletterCampaignsAndDetail() throws {
        let r = try NewsletterCampaignsResponse.decode("""
        {"ok": true, "campaigns": [
          {"id": "c1", "subject": "Black Week", "audience": "{}", "status": "sending", "total": 214, "sent": 131, "failed": 2,
           "createdAt": "2026-12-21T10:00:00.000Z", "finishedAt": null, "pauseReason": null, "running": true},
          {"id": "c2", "subject": "Stara", "status": "sending", "total": "10", "sent": "4", "failed": 0, "running": false},
          {"id": "c3", "subject": "Gotowa", "status": "done", "total": 0, "sent": 0, "failed": 0}
        ]}
        """)
        XCTAssertEqual(r.campaigns.count, 3)
        let a = r.campaigns[0]
        XCTAssertTrue(a.canStop)
        XCTAssertFalse(a.canResume)
        XCTAssertEqual(a.progress, Double(133) / 214, accuracy: 0.0001)
        XCTAssertEqual(a.badge.0, "wysyłam…")
        XCTAssertTrue(r.campaigns[1].stalled)
        XCTAssertTrue(r.campaigns[1].canResume)
        XCTAssertEqual(r.campaigns[1].badge.0, "przerwana (restart serwera)")
        XCTAssertEqual(r.campaigns[2].progress, 0)
        XCTAssertFalse(r.campaigns[2].canResume)

        let d = try NewsletterCampaignDetail.decode("""
        {"ok": true, "content": {"subject": "S", "body": "B", "ctaUrl": "https://kalkmate.pl", "lang": "pl", "image": null,
                                 "translations": {"en": {"subject": "S-en", "body": "B-en"}, "de": null}},
         "failures": [{"email": "a@example.com", "error": "550"}, {"email": "b@example.com", "error": null}]}
        """)
        XCTAssertEqual(d.content.subject, "S")
        XCTAssertEqual(Set(d.content.translations.keys), ["en"])
        XCTAssertEqual(d.content.translations["en"]?.subject, "S-en")
        XCTAssertNil(d.content.image)
        XCTAssertEqual(d.failures.map(\.email), ["a@example.com", "b@example.com"])
        XCTAssertEqual(d.failures[1].error, "nieznany błąd")
    }

    func testNewsletterContentAndFilter() {
        var c = NewsletterContent()
        XCTAssertEqual(c.validationError, "Podaj temat.")
        c.subject = "Temat"
        XCTAssertEqual(c.validationError, "Wpisz treść.", "samo powitanie to nie treść")
        c.body = "Cześć {{imie}},\n\nnowość!"
        c.ctaUrl = "kalkmate.pl"
        XCTAssertEqual(c.validationError, "Link przycisku musi zaczynać się od https://")
        c.ctaUrl = "https://kalkmate.pl"
        XCTAssertNil(c.validationError)
        c.translations["en"] = NewsletterTexts()
        let j = c.json(withTranslations: false)
        XCTAssertEqual(j["lang"].string, "pl")
        XCTAssertEqual(j["translations"].object?.count, 0)
        XCTAssertTrue(j["image"].isNull)
        XCTAssertEqual(c.json()["translations"].object?.count, 1)

        var f = NewsletterFilter()
        XCTAssertEqual(f.query, "registered=1&verifiedOnly=0&buyers=1&country=all&consentOnly=1&serviceNotice=0")
        f.consentOnly = false
        XCTAssertEqual(f.json["serviceNotice"].bool, true, "bez zgody tylko jako komunikat serwisowy")
    }

    func testNewsletterRecipients() throws {
        let r = try NewsletterRecipientsResponse.decode("""
        {"ok": true, "recipients": [
          {"email": "a@example.com", "name": null, "registered": true, "buyer": false, "country": null, "unsubscribed": false, "consent": true, "lang": "pl"},
          {"email": "b@example.de", "name": "B", "registered": false, "buyer": true, "country": "DE", "unsubscribed": false, "consent": true, "lang": "de"},
          {"email": "c@example.com", "name": "C", "registered": true, "buyer": true, "country": "PL", "unsubscribed": true, "consent": false, "lang": "pl"},
          {"email": "d@example.com", "registered": true, "lang": "pl"}
        ]}
        """)
        XCTAssertEqual(r.recipients.count, 4)
        XCTAssertEqual(r.active.count, 3)
        XCTAssertEqual(r.unsubscribedCount, 1)
        XCTAssertEqual(r.byLang.first?.0, "pl")
        XCTAssertEqual(r.byLang.first?.1, 2)
        XCTAssertEqual(r.recipients[0].name, "")
        XCTAssertEqual(r.recipients[1].country, "DE")
    }

    // MARK: - Mailing

    func testMailingFlows() throws {
        let r = try MailFlowsResponse.decode("""
        {"flows": [
          {"id": "cart_reminder", "name": "Porzucony koszyk", "description": "…", "category": "transactional", "automatic": true, "enabled": true,
           "stats": {"flowId": "cart_reminder", "sent7d": 9, "sent30d": 29, "sentTotal": 214, "failed30d": 1, "lastSentAt": "2026-12-21T09:00:00.000Z"},
           "coupons": {"issued": 29, "used": 4},
           "revenue": {"flowId": "cart_reminder", "d30": {"orders": 3, "amount": {"pln": 164700}}, "d90": {"orders": 11, "amount": {"pln": 603900, "eur": 1290}}}},
          {"id": "winback_30d", "name": "Powrót", "category": "marketing", "enabled": false,
           "stats": {"sent7d": 0, "sent30d": 5, "sentTotal": 5, "failed30d": 0, "lastSentAt": null},
           "coupons": null, "revenue": {"d30": {"orders": 1, "amount": {"pln": 54900}}, "d90": {"orders": 1, "amount": {"pln": 54900}}}}
        ]}
        """)
        XCTAssertEqual(r.flows.count, 2)
        XCTAssertEqual(r.enabledCount, 1)
        XCTAssertEqual(r.sent30, 34)
        XCTAssertEqual(r.failed30, 1)
        XCTAssertEqual(r.orders30, 4)
        XCTAssertEqual(r.orders90, 12)
        XCTAssertEqual(r.revenue30.values["pln"], 219600)
        XCTAssertEqual(r.revenue90.text, "6\u{00A0}588,00\u{00A0}zł + 12,90\u{00A0}€")
        let a = r.flows[0]
        XCTAssertEqual(a.couponsIssued, 29)
        XCTAssertEqual(a.couponsUsed, 4)
        XCTAssertNotNil(a.lastSentAt)
        XCTAssertFalse(a.isMarketing)
        XCTAssertTrue(r.flows[1].isMarketing)
        XCTAssertNil(r.flows[1].couponsIssued)
        XCTAssertNil(r.flows[1].lastSentAt)
        XCTAssertEqual(CurrencyAmounts().text, "—")
    }

    func testMailPreviewAndDrafts() throws {
        let p = try MailPreview.decode("""
        {"subject": "Temat", "html": "<p>x</p>", "translated": false, "lang": "de", "recipients": {"total": 214, "byLang": {"pl": 188, "de": 11, "en": 15}}}
        """)
        XCTAssertEqual(p.recipientsTotal, 214)
        XCTAssertEqual(p.recipientsByLang.map(\.0), ["pl", "en", "de"])
        XCTAssertFalse(p.translated)
        XCTAssertNil(try MailPreview.decode(#"{"subject": "S", "html": ""}"#).recipientsTotal)

        let d = try McpDraftsResponse.decode("""
        {"drafts": [{"id": "nld_1", "subject": "100 dni", "status": "awaiting_approval",
          "audience": {"registered": true, "buyers": true, "verifiedOnly": false, "country": "PL", "consentOnly": true},
          "languages": ["pl", "en"], "createdAt": "2026-12-21T08:00:00.000Z", "updatedAt": "2026-12-21T08:05:00.000Z",
          "requestedAt": "2026-12-21T08:05:00.000Z", "decidedAt": null, "campaignId": null, "note": "Kalendarz sezonowy",
          "content": {"subject": "100 dni", "title": "T", "body": "Cześć {{imie}}", "ctaUrl": "https://kalkmate.pl", "translations": {"en": {"subject": "100 days", "body": "Hi"}}}}]}
        """)
        let x = try XCTUnwrap(d.drafts.first)
        XCTAssertEqual(x.badge.0, "czeka na zgodę")
        XCTAssertTrue(x.canApprove)
        XCTAssertTrue(x.canReject)
        XCTAssertEqual(x.languages, ["pl", "en"])
        XCTAssertEqual(x.audience.summary, "zarejestrowani · kupujący · Polska · tylko ze zgodą")
        XCTAssertEqual(x.content.translations["en"]?.subject, "100 days")
        XCTAssertEqual(x.campaignId, "")
        XCTAssertEqual(McpDraftFilter.awaiting.query, "?status=awaiting_approval")
        XCTAssertEqual(McpDraftFilter.all.query, "")
    }

    func testMcpStatusClientsAudit() throws {
        let s = try McpStatus.decode("""
        {"enabled": true, "connectorUrl": "https://kalkmate.pl/api/mcp", "issuer": "https://kalkmate.pl",
         "scopes": {"marketing:write": "Zapis", "marketing:read": "Odczyt"},
         "tools": [{"name": "get_sales_stats", "title": "Sprzedaż", "scope": "marketing:read", "readOnly": true}],
         "allowedRedirects": ["https://claude.ai/api/mcp/auth_callback"], "testEmail": "owner@example.com"}
        """)
        XCTAssertEqual(s.connectorURL, "https://kalkmate.pl/api/mcp")
        XCTAssertEqual(s.scopes.map(\.0), ["marketing:read", "marketing:write"])
        XCTAssertEqual(s.tools.first?.readOnly, true)

        let c = try McpClientsResponse.decode("""
        {"clients": [{"id": "c1", "name": "Claude", "redirectUris": ["https://claude.ai/cb"], "createdAt": 1766300000000,
          "lastUsedAt": 1766303600000, "revokedAt": null,
          "grants": [{"familyId": "f1", "scope": "marketing:read", "createdAt": 1766300000000, "lastUsedAt": null, "refreshExpiresAt": 1768900000000, "active": true},
                     {"familyId": "f2", "scope": "marketing:read", "active": false}]},
         {"id": "c2", "name": null, "revokedAt": 1766000000000, "grants": []}]}
        """)
        XCTAssertEqual(c.clients.count, 2)
        XCTAssertEqual(c.clients[0].activeGrants, 1)
        XCTAssertFalse(c.clients[0].isRevoked)
        XCTAssertEqual(c.clients[0].createdAt, Date(timeIntervalSince1970: 1766300000), "milisekundy")
        XCTAssertTrue(c.clients[1].isRevoked)
        XCTAssertEqual(c.clients[1].name, "Bez nazwy")

        let a = try McpAuditResponse.decode("""
        {"entries": [{"id": 1200, "at": 1766300000000, "clientName": "Claude", "tool": "create_coupon", "args": "{\\"percent\\":40}",
                      "status": "denied", "message": "Limit 20%", "durationMs": 12},
                     {"id": 1199, "at": 1766290000000, "clientName": null, "tool": "admin.revoke_all", "args": null, "status": "info"}],
         "nextBefore": 1199}
        """)
        XCTAssertEqual(a.entries.count, 2)
        XCTAssertEqual(a.entries[0].tone, .warning)
        XCTAssertEqual(a.entries[0].args, #"{"percent":40}"#)
        XCTAssertEqual(a.entries[1].tone, .info)
        XCTAssertEqual(a.entries[1].clientName, "")
        XCTAssertEqual(a.nextBefore, 1199)
    }

    // MARK: - Opinie

    func testReviews() throws {
        let r = try ReviewsResponse.decode("""
        {"ok": true,
         "pending": [{"id": "r1", "orderId": "o1", "orderNumber": "KM-2026-1170", "email": "a@example.com", "name": "Szymon", "rating": 5,
                      "text": "  Super!  ", "lang": "pl", "status": "submitted", "requestedAt": 1766000000000, "submittedAt": 1766100000000,
                      "moderatedAt": null, "resendCount": 0, "resentAt": null}],
         "history": [{"id": "r2", "orderId": "o2", "orderNumber": null, "email": "b@example.com", "name": "", "rating": null, "text": null,
                      "lang": "en", "status": "rejected", "requestedAt": 1765000000000, "submittedAt": 1765100000000, "moderatedAt": 1765200000000,
                      "resendCount": "2", "resentAt": 1765300000000}],
         "stats": {"requested": 318, "responded": 141, "responseRate": 0.443, "avgRating": 4.62, "approved": 118, "avgApprovedRating": null, "pending": 1}}
        """)
        XCTAssertEqual(r.pending.count, 1)
        XCTAssertTrue(r.resent.isEmpty, "starszy serwer bez pola resent")
        XCTAssertEqual(r.pending[0].text, "Super!")
        XCTAssertEqual(r.pending[0].rating, 5)
        XCTAssertEqual(r.pending[0].orderLabel, "KM-2026-1170")
        let h = r.history[0]
        XCTAssertEqual(h.orderLabel, "o2", "bez numeru zamówienia — id")
        XCTAssertEqual(h.displayName, "—")
        XCTAssertNil(h.rating)
        XCTAssertEqual(h.text, "")
        XCTAssertEqual(h.resendCount, 2)
        XCTAssertNotNil(h.moderatedAt)
        XCTAssertEqual(r.stats.responseRate, 0.443)
        XCTAssertNil(r.stats.avgApprovedRating)
    }

    // MARK: - Tryb demo

    func testDemoStubsDecode() throws {
        let now = Date()
        func get(_ path: String, _ method: String = "GET", body: JSON? = nil) throws -> JSON {
            let route = path.split(separator: "?").first.map(String.init) ?? path
            let query = DemoBackend.queryItems(path)
            let (status, value) = try XCTUnwrap(DemoMarketing.route(DemoRequest(method: method, route: route, query: query, body: body, now: now)), path)
            XCTAssertEqual(status, 200, path)
            return value
        }
        XCTAssertFalse(ConversionReport(json: try get("/api/admin/conversion?days=7")).isEmpty)
        XCTAssertEqual(ConversionReport(json: try get("/api/admin/conversion?days=90")).daily.count, 90)
        XCTAssertNotNil(VisitsReport(json: try get("/api/admin/analytics/visits?days=30")).sources)
        XCTAssertEqual(BlogListResponse(json: try get("/api/admin/blog?status=draft")).posts.count, 1)
        let post = BlogPost(json: try get("/api/admin/blog/1b6f2e1c-0d6a-4c3e-9a51-2f1e7c0a1001")["post"])
        XCTAssertFalse(post.content.isEmpty)
        XCTAssertFalse(NewsletterCampaignsResponse(json: try get("/api/admin/newsletter/campaigns")).campaigns.isEmpty)
        XCTAssertFalse(NewsletterRecipientsResponse(json: try get("/api/admin/newsletter/recipients?consentOnly=1")).active.isEmpty)
        XCTAssertFalse(MailFlowsResponse(json: try get("/api/admin/mailing")).flows.isEmpty)
        XCTAssertFalse(MailPreview(json: try get("/api/admin/mailing", "POST", body: ["action": "preview", "flowId": "cart_reminder", "locale": "de"])).html.isEmpty)
        XCTAssertFalse(McpDraftsResponse(json: try get("/api/admin/mcp/newsletter-drafts?status=awaiting_approval")).drafts.isEmpty)
        XCTAssertFalse(McpClientsResponse(json: try get("/api/admin/mcp/clients")).clients.isEmpty)
        XCTAssertFalse(McpAuditResponse(json: try get("/api/admin/mcp/audit?limit=100")).entries.isEmpty)
        XCTAssertFalse(ReviewsResponse(json: try get("/api/admin/reviews")).pending.isEmpty)
        XCTAssertNil(DemoMarketing.route(DemoRequest(method: "GET", route: "/api/admin/orders", query: [:], body: nil, now: now)))
    }
}
