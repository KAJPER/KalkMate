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

    /// Token APNs się nie zmienia, ale serwer kasuje telefon z sesją — po ponownym logowaniu trzeba go zapisać znów.
    func testPhoneIsRegisteredAgainAfterSessionExpires() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        let register = "POST /api/mobile/push/device"
        let device = #"{"configured":true,"device":{"token":"x","prefs":{"orders":true}}}"#
        await t.set(["POST /api/mobile/auth/login": [(200, AccountStoreTests.auth("a1", "r1")), (200, AccountStoreTests.auth("a2", "r2"))],
                     "GET /api/mobile/orders": [(401, "{}")],
                     "POST /api/mobile/auth/refresh": [(401, "{}")],
                     register: [(200, device)]])
        try await s.signIn(email: "kasia@example.com", password: "x")
        let c = PushCenter.shared
        c.resetForTests()
        c.attach(s)
        defer { c.resetForTests() }
        await c.syncWithServer()
        XCTAssertTrue(c.registeredOnServer)

        _ = try? await s.orders()
        XCTAssertFalse(s.isSignedIn)
        XCTAssertFalse(c.registeredOnServer)

        try await s.signIn(email: "kasia@example.com", password: "x")
        c.didRegister(token: Data(repeating: 0xdd, count: 32)) // ten sam token co przed wylogowaniem
        for _ in 0..<200 where !c.registeredOnServer { try await Task.sleep(nanoseconds: 10_000_000) }
        XCTAssertTrue(c.registeredOnServer)
        let log = await t.log
        XCTAssertTrue(log.contains("\(register) a1"))
        XCTAssertTrue(log.contains("\(register) a2"))
    }

    /// Rejestracja zaczęta przed końcem sesji nie może oznaczyć telefonu jako zapisanego w następnej.
    func testRegistrationFinishedAfterSessionEndDoesNotCount() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto", transport: t)
        let register = "POST /api/mobile/push/device"
        await t.set([register: [(200, #"{"configured":true,"device":{"token":"x","prefs":{"orders":true}}}"#)]])
        let c = PushCenter.shared
        c.resetForTests()
        c.attach(s)
        defer { c.resetForTests() }
        await t.hold(register)
        let sync = Task { await c.syncWithServer() }
        for _ in 0..<500 {
            if await t.isHolding { break }
            try await Task.sleep(nanoseconds: 10_000_000)
        }
        let holding = await t.isHolding
        XCTAssertTrue(holding)
        await s.signOut()
        await t.release()
        await sync.value
        XCTAssertFalse(c.registeredOnServer)
    }

    func testPrefsReloadRegistersPhoneUnknownToServer() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto", transport: t)
        await t.set(["GET /api/mobile/push/prefs?token=\(String(repeating: "d", count: 64))":
                        [(200, #"{"configured":true,"registered":false,"prefs":{"orders":true}}"#)],
                     "POST /api/mobile/push/device": [(200, #"{"configured":true,"device":{"token":"x","prefs":{"orders":false}}}"#)]])
        let c = PushCenter.shared
        c.resetForTests()
        c.attach(s)
        defer { c.resetForTests() }
        await c.loadPrefs()
        XCTAssertTrue(c.registeredOnServer)
        XCTAssertFalse(c.isEnabled("orders"))
    }
}
