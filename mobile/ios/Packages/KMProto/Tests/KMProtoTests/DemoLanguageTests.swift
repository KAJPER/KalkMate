import KMDemo
import KMProto
import XCTest

@MainActor
final class DemoLanguageTests: XCTestCase {
    override func tearDown() async throws { DemoData.english = false }

    func testEnglishDataMirrorsPolish() {
        XCTAssertFalse(DemoData.english)
        let pl = (DemoData.history, DemoData.notes, DemoData.tests)
        DemoData.english = true
        let en = (DemoData.history, DemoData.notes, DemoData.tests)
        XCTAssertEqual(en.0.map(\.upS), pl.0.map(\.upS))
        XCTAssertEqual(en.0.map { $0.q == "[Zdjecie]" }, pl.0.map { $0.q == "[Zdjecie]" })
        XCTAssertEqual(en.1.map(\.i), pl.1.map(\.i))
        XCTAssertEqual(en.1.map(\.idx), pl.1.map(\.idx))
        XCTAssertEqual(en.2.count, pl.2.count)
        let c = DemoCalculator()
        XCTAssertEqual(c.settings.language, 1)
        let all = en.0.flatMap { [$0.q, $0.a] } + en.1.flatMap { [$0.t, $0.c] } + en.2.flatMap { [$0.t, $0.c] }
            + c.wifiSaved + c.scanList.map(\.ssid) + c.bonds.map(\.name)
        for s in all {
            XCTAssertNil(s.rangeOfCharacter(from: CharacterSet(charactersIn: "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ")), s)
        }
    }
}
