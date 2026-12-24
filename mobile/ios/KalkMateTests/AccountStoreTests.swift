import XCTest
@testable import KalkMate

@MainActor
final class AccountStoreTests: XCTestCase {
    func testDemoAccountSignedInWithSampleData() async throws {
        let s = AccountStore(demo: true, demoScreen: "konto")
        XCTAssertTrue(s.isSignedIn)
        try await s.reloadProfile()
        XCTAssertEqual(s.user?.email, "kasia@example.com")
        let orders = try await s.orders()
        XCTAssertEqual(orders.first?.stage, "shipped")
        XCTAssertEqual(orders.first?.steps.map(\.key), ["placed", "paid", "packing", "shipped", "delivered"])
        XCTAssertNotNil(orders.first?.tracking?.url)
        let tokens = try await s.tokensInfo()
        XCTAssertGreaterThan(tokens.balance, 0)
        let solves = try await s.solves()
        XCTAssertFalse(solves.items.isEmpty)
        let notes = try await s.notes()
        XCTAssertFalse(notes.isEmpty)
        let referral = try await s.referral()
        XCTAssertNotNil(referral.code)
        let affiliate = try await s.affiliate()
        XCTAssertEqual(affiliate.code, "KASIA")
        let p = try await s.setNotificationPrefs(marketing: false)
        XCTAssertFalse(p.marketing)
    }

    func testDemoDeviceOwnershipMatchesBluetoothDeviceID() async throws {
        let s = AccountStore(demo: true, demoScreen: "konto")
        await s.loadDevices()
        XCTAssertEqual(s.owns(deviceId: "68FE71E43B94"), true)
        XCTAssertEqual(s.owns(deviceId: "68:fe:71:e4:3b:94"), true)
        XCTAssertEqual(s.owns(deviceId: "AABBCCDDEEFF"), false)
        try await s.unassignDevice(deviceId: "68FE71E43B94")
        XCTAssertEqual(s.owns(deviceId: "68FE71E43B94"), false)
        try await s.assignDevice(deviceId: "68FE71E43B94", aiCode: "1234")
        XCTAssertEqual(s.owns(deviceId: "68FE71E43B94"), true)
    }

    func testDemoSignInScreenAndDeleteAccount() async throws {
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie")
        XCTAssertFalse(s.isSignedIn)
        XCTAssertNil(s.owns(deviceId: "68FE71E43B94"))
        try await s.signIn(email: "Ola@Example.com", password: "haslo1234")
        XCTAssertEqual(s.user?.email, "ola@example.com")
        do {
            try await s.deleteAccount(password: "")
            XCTFail("puste hasło powinno zostać odrzucone")
        } catch let e as AccountError {
            XCTAssertEqual(e.code, "wrong_password")
        }
        XCTAssertTrue(s.isSignedIn)
        try await s.deleteAccount(password: "haslo1234")
        XCTAssertFalse(s.isSignedIn)
    }

    func testExpiredAccessTokenIsRefreshedOnceAndRetried() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        await t.set(["POST /api/mobile/auth/login": [(200, Self.auth("a1", "r1"))],
                     "GET /api/mobile/me": [(401, #"{"ok":false,"code":"unauthorized"}"#), (200, Self.userJSON)],
                     "POST /api/mobile/auth/refresh": [(200, Self.auth("a2", "r2"))]])
        try await s.signIn(email: "kasia@example.com", password: "x")
        try await s.reloadProfile()
        XCTAssertEqual(s.user?.email, "kasia@example.com")
        let log = await t.log
        XCTAssertEqual(log, ["POST /api/mobile/auth/login", "GET /api/mobile/devices a1", "GET /api/mobile/me a1",
                             "POST /api/mobile/auth/refresh", "GET /api/mobile/me a2"])
    }

    func testRejectedRefreshSignsOut() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        await t.set(["POST /api/mobile/auth/login": [(200, Self.auth("a1", "r1"))],
                     "GET /api/mobile/orders": [(401, "{}")],
                     "POST /api/mobile/auth/refresh": [(401, #"{"ok":false,"code":"invalid_refresh"}"#)]])
        try await s.signIn(email: "kasia@example.com", password: "x")
        XCTAssertTrue(s.isSignedIn)
        do {
            _ = try await s.orders()
            XCTFail("oczekiwano 401")
        } catch {
            XCTAssertEqual(error as? AccountError, .unauthorized)
        }
        XCTAssertFalse(s.isSignedIn)
    }

    func testRefreshWithoutNetworkKeepsSession() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        await t.set(["POST /api/mobile/auth/login": [(200, Self.auth("a1", "r1"))],
                     "GET /api/mobile/orders": [(401, "{}")]])
        try await s.signIn(email: "kasia@example.com", password: "x")
        await t.goOffline("POST /api/mobile/auth/refresh")
        do {
            _ = try await s.orders()
            XCTFail("oczekiwano braku sieci")
        } catch {
            XCTAssertEqual(error as? AccountError, .offline)
        }
        XCTAssertTrue(s.isSignedIn)
    }

    // odświeżenie zaczęte przed wylogowaniem kończy się już na innym koncie
    private func lateRefresh(status: Int, body: String) async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        await t.set(["POST /api/mobile/auth/login": [(200, Self.auth("a1", "r1")), (200, Self.auth("b1", "q1"))],
                     "GET /api/mobile/orders": [(401, "{}")],
                     "GET /api/mobile/me": [(200, Self.userJSON)],
                     "POST /api/mobile/auth/refresh": [(status, body)]])
        try await s.signIn(email: "kasia@example.com", password: "x")
        await t.hold("POST /api/mobile/auth/refresh")
        let old = Task { try await s.orders() }
        for _ in 0..<500 {
            if await t.isHolding { break }
            try await Task.sleep(nanoseconds: 10_000_000)
        }
        let holding = await t.isHolding
        XCTAssertTrue(holding)
        await s.signOut()
        XCTAssertFalse(s.isSignedIn)
        try await s.signIn(email: "ola@example.com", password: "x")
        await t.release()
        do {
            _ = try await old.value
            XCTFail("żądanie starej sesji nie może przejść na nową")
        } catch {
            XCTAssertEqual(error as? AccountError, .unauthorized)
        }
        XCTAssertTrue(s.isSignedIn)
        try await s.reloadProfile()
        let log = await t.log
        XCTAssertEqual(log.last, "GET /api/mobile/me b1")
        XCTAssertFalse(log.contains("GET /api/mobile/orders b1"))
    }

    func testLateRefreshDoesNotReplaceNewSession() async throws {
        try await lateRefresh(status: 200, body: Self.auth("a2", "r2"))
    }

    func testLateRejectedRefreshDoesNotSignOutNewSession() async throws {
        try await lateRefresh(status: 401, body: "{}")
    }

    func testServerErrorCodesAreLocalized() async throws {
        let t = ScriptedTransport()
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie", transport: t)
        await t.set(["POST /api/mobile/auth/login": [(403, #"{"ok":false,"code":"email_not_verified","error":"Email niezweryfikowany"}"#)]])
        do {
            try await s.signIn(email: "a@b.pl", password: "x")
            XCTFail()
        } catch let e as AccountError {
            XCTAssertEqual(e.code, "email_not_verified")
            XCTAssertFalse(e.localizedDescription.isEmpty)
        }
    }

    func testAppleNonceIsHashed() {
        let raw = AppleNonce.random()
        XCTAssertGreaterThanOrEqual(raw.count, 40)
        XCTAssertNotEqual(AppleNonce.random(), raw)
        XCTAssertEqual(AppleNonce.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    static func auth(_ a: String, _ r: String) -> String {
        #"{"ok":true,"accessToken":"\#(a)","refreshToken":"\#(r)","tokenType":"Bearer","expiresIn":3600,"user":\#(userJSON.dropFirst(8).dropLast())}"#
    }

    static let userJSON = #"{"user":{"id":"u1","email":"kasia@example.com","name":"Kasia","emailVerified":true,"createdAt":"2026-01-01T10:00:00.000Z","hasPassword":true,"providers":[],"privateRelayEmail":false,"tokenBalance":5000,"isAffiliate":false,"deviceCount":0}}"#
}

// klucz „METODA ścieżka”; ostatnia odpowiedź powtarza się bez końca
actor ScriptedTransport: AccountTransport {
    private var script: [String: [(Int, String)]] = [:]
    private(set) var log: [String] = []

    private var offlineKey: String?
    private var heldKey: String?
    private var waiting: CheckedContinuation<Void, Never>?
    var isHolding: Bool { waiting != nil }

    func set(_ s: [String: [(Int, String)]]) { script = s }

    func goOffline(_ key: String) { offlineKey = key }
    func hold(_ key: String) { heldKey = key }
    func release() { waiting?.resume(); waiting = nil }

    func send(_ request: AccountRequest) async throws -> (Int, Data) {
        let key = "\(request.method) \(request.path)"
        log.append(request.token.map { "\(key) \($0)" } ?? key)
        if key == offlineKey { throw AccountError.offline }
        if key == heldKey {
            heldKey = nil
            await withCheckedContinuation { waiting = $0 }
        }
        guard var queue = script[key], !queue.isEmpty else { return (404, Data("{}".utf8)) }
        let (status, body) = queue.removeFirst()
        script[key] = queue.isEmpty ? [(status, body)] : queue
        return (status, Data(body.utf8))
    }
}
