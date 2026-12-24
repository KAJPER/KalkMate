import KMProto
import XCTest
@testable import KalkMate

@MainActor
final class AppModelTests: XCTestCase {
    func waitFor(_ timeout: TimeInterval = 10, _ cond: @escaping @MainActor () -> Bool) async throws {
        let end = Date().addingTimeInterval(timeout)
        while !cond() {
            if Date() > end { XCTFail("timeout"); return }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
    }

    func testDemoConnectsAndUnlocks() async throws {
        let m = AppModel(demo: true, demoScreen: "kalkulator")
        m.start()
        try await waitFor { m.connection == .ready && !m.locked && m.status != nil }
        XCTAssertEqual(m.hello?.name, "KalkMate-3B94")
        XCTAssertEqual(m.status?.bat?.pct, 76)
        XCTAssertTrue(m.caps.contains("tun"))
    }

    func testDemoRelayLogsSolve() async throws {
        let m = AppModel(demo: true, demoScreen: "kalkulator")
        m.start()
        try await waitFor { m.connection == .ready && !m.locked }
        m.demoRelaySolve()
        try await waitFor { m.solves.first?.phase == "done" }
        XCTAssertEqual(m.tunnelActivity.open, 0)
        XCTAssertGreaterThan(m.tunnelActivity.totalDown, 0)
    }

    func testNoRelayWithoutAIConsent() async throws {
        let m = AppModel(demo: true, demoScreen: "kalkulator")
        XCTAssertTrue(m.relayNet.online)
        m.setAIConsent(false)
        XCTAssertFalse(m.relayNet.online)
        do {
            _ = try await m.tunnels.openSocket(host: "api.kalkmate.pl", port: 443, timeout: 1)
            XCTFail("tunel bez zgody")
        } catch {
            XCTAssertEqual(error as? KMTunnelOpenError, .net("offline"))
        }
        m.setAIConsent(true)
        _ = try await m.tunnels.openSocket(host: "api.kalkmate.pl", port: 443, timeout: 1)
    }

    func testPairingScreenAsksForConsentFirst() {
        XCTAssertNil(AppModel(demo: true, demoScreen: "parowanie-zgoda").aiConsent)
    }

    func testDemoFirmwareUpdate() async throws {
        let m = AppModel(demo: true, demoScreen: "kalkulator")
        m.start()
        try await waitFor { m.connection == .ready && !m.locked }
        await m.updater.check(m.session!)
        guard case .available(let t) = m.updater.phase else { return XCTFail("\(m.updater.phase)") }
        m.updater.download()
        try await waitFor { if case .ready = m.updater.phase { return true }; return false }
        await m.updater.install(m.session!)
        guard case .rebooting(let v) = m.updater.phase else { return XCTFail("\(m.updater.phase)") }
        XCTAssertEqual(v, t.version)
        try await waitFor(15) { if case .done = m.updater.phase { return true }; return false }
        XCTAssertEqual(m.hello?.fw, t.version)
    }

    func testEnglishLocalizationFormatsMatch() throws {
        let url = try XCTUnwrap(Bundle(for: AppModel.self).url(forResource: "Localizable", withExtension: "strings",
                                                                  subdirectory: nil, localization: "en"))
        let dict = try XCTUnwrap(NSDictionary(contentsOf: url) as? [String: String])
        XCTAssertGreaterThan(dict.count, 100)
        let spec = try NSRegularExpression(pattern: "%(\\d+\\$)?(lld|ld|d|@)")
        func specs(_ s: String) -> [String] {
            spec.matches(in: s, range: NSRange(s.startIndex..., in: s)).map { (s as NSString).substring(with: $0.range) }.sorted()
        }
        for (k, v) in dict {
            XCTAssertEqual(specs(k), specs(v), "format: \(k)")
        }
    }

    func testPluralForms() throws {
        func fmt(_ lang: String, _ key: String, _ n: Int) throws -> String {
            let path = try XCTUnwrap(Bundle(for: AppModel.self).path(forResource: lang, ofType: "lproj"))
            let b = try XCTUnwrap(Bundle(path: path))
            return String(format: b.localizedString(forKey: key, value: nil, table: nil), locale: Locale(identifier: lang), n)
        }
        let q = "Kalkulator ma %d zaległe zadania"
        XCTAssertEqual(try fmt("pl", q, 1), "Kalkulator ma 1 zaległe zadanie")
        XCTAssertEqual(try fmt("pl", q, 3), "Kalkulator ma 3 zaległe zadania")
        XCTAssertEqual(try fmt("pl", q, 5), "Kalkulator ma 5 zaległych zadań")
        XCTAssertEqual(try fmt("pl", q, 12), "Kalkulator ma 12 zaległych zadań")
        XCTAssertEqual(try fmt("pl", q, 22), "Kalkulator ma 22 zaległe zadania")
        XCTAssertEqual(try fmt("en", q, 1), "The calculator has 1 pending task")
        XCTAssertEqual(try fmt("en", q, 2), "The calculator has 2 pending tasks")
        let c = "%d znaków"
        XCTAssertEqual(try fmt("pl", c, 1), "1 znak")
        XCTAssertEqual(try fmt("pl", c, 4), "4 znaki")
        XCTAssertEqual(try fmt("pl", c, 0), "0 znaków")
        XCTAssertEqual(try fmt("pl", c, 111), "111 znaków")
        XCTAssertEqual(try fmt("en", c, 1), "1 character")
    }
}
