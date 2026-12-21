import XCTest
@testable import KalkMate

/// Powiadomienia push: payload → ekran, API `/api/mobile/push/*` w trybie demo, `PushCenter` (demo, bez systemu).
@MainActor
final class PushTests: XCTestCase {
    func testPushLinkFromServerPayload() {
        XCTAssertEqual(PushLink.from(["type": "order_shipped", "category": "orders", "screen": "order", "orderId": "ord-1"]),
                       .order("ord-1"))
        XCTAssertEqual(PushLink.from(["screen": "order"]), .orders)
        XCTAssertEqual(PushLink.from(["type": "tokens_low", "category": "tokens", "screen": "tokens"]), .tokens)
        XCTAssertEqual(PushLink.from(["type": "firmware_available", "screen": "firmware", "version": "3.2.0"]), .firmware)
        XCTAssertEqual(PushLink.from(["category": "tokens"]), .tokens)
        XCTAssertEqual(PushLink.from(["orderId": "x"]), .order("x"))
        XCTAssertNil(PushLink.from(["type": "test", "aps": ["alert": ["title": "KalkMate"]]]))
        XCTAssertNil(PushLink.from([:]))
    }

    func testDeepLinkRoutes() {
        XCTAssertEqual(pushAccountRoutes(for: .order("o2")), [.orders, .orderId("o2")])
        XCTAssertEqual(pushAccountRoutes(for: .tokens), [.tokens])
        XCTAssertEqual(pushAccountRoutes(for: .orders), [.orders])
        XCTAssertNil(pushAccountRoutes(for: .firmware))
    }

    func testNestedBodyEncoding() throws {
        let body: RequestBody = ["token": .string("ab"), "prefs": .object(["orders": .bool(false)])]
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(body)) as? [String: Any]
        XCTAssertEqual((json?["prefs"] as? [String: Bool])?["orders"], false)
        XCTAssertEqual(json?["token"] as? String, "ab")
    }

    func testDemoPushEndpoints() async throws {
        let s = AccountStore(demo: true, demoScreen: "konto")
        let token = String(repeating: "a", count: 64)
        let r = try await s.registerPushDevice(token: token, env: "sandbox", bundle: "pl.kalkmate.app", lang: "en")
        XCTAssertEqual(r.configured, true)
        XCTAssertEqual(r.device.prefs, ["orders": true, "tokens": true, "firmware": true])
        let p = try await s.setPushPrefs(token: token, prefs: ["tokens": false, "nonsense": true])
        XCTAssertEqual(p.prefs["tokens"], false)
        XCTAssertNil(p.prefs["nonsense"])
        let g = try await s.pushPrefs(token: token)
        XCTAssertEqual(g.prefs["tokens"], false)
        let sent = try await s.sendTestPush(token: token)
        XCTAssertEqual(sent, 1)
        try await s.unregisterPushDevice(token: token)
    }

    func testPushCenterDemoRegistersAfterSignInAndSyncsToggles() async {
        let s = AccountStore(demo: true, demoScreen: "konto")
        let c = PushCenter.shared
        c.resetForTests()
        c.attach(s)
        XCTAssertTrue(c.isAttached(s))
        XCTAssertTrue(c.isAuthorized)
        await c.signedIn()
        XCTAssertTrue(c.registeredOnServer)
        XCTAssertEqual(c.serverConfigured, true)
        await c.setEnabled("firmware", false)
        XCTAssertFalse(c.isEnabled("firmware"))
        XCTAssertTrue(c.isEnabled("orders"))
        let msg = await c.sendTest()
        XCTAssertFalse(msg.isEmpty)
        c.open(["screen": "tokens"])
        XCTAssertEqual(c.pendingLink, .tokens)
        await s.signOut()
        XCTAssertFalse(c.registeredOnServer)
        c.resetForTests()
    }
}
