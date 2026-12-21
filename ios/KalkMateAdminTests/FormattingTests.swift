import XCTest
@testable import KalkMateAdmin

/// Formatowanie kwot, dat i czasu oczekiwania — zgodnie z aplikacją desktop (Rust `fmt`, `queue.rs`).
final class FormattingTests: XCTestCase {
    private let nb = "\u{00A0}"

    func testMoney() {
        XCTAssertEqual(Fmt.money(49900, "pln"), "499,00\(nb)zł")
        XCTAssertEqual(Fmt.money(123456789, "PLN"), "1\(nb)234\(nb)567,89\(nb)zł")
        XCTAssertEqual(Fmt.money(5, "eur"), "0,05\(nb)€")
        XCTAssertEqual(Fmt.money(-1050, ""), "-10,50\(nb)zł")
        XCTAssertEqual(Fmt.money(100, "usd"), "1,00\(nb)$")
        XCTAssertEqual(Fmt.money(100, "gbp"), "1,00\(nb)GBP")
        XCTAssertEqual(Fmt.money(100000, "pln"), "1\(nb)000,00\(nb)zł")
    }

    func testMoneyPair() {
        XCTAssertEqual(Fmt.moneyPair(pln: 0, eur: 0), "—")
        XCTAssertEqual(Fmt.moneyPair(pln: 1000, eur: 0), "10,00\(nb)zł")
        XCTAssertEqual(Fmt.moneyPair(pln: 0, eur: 4990), "49,90\(nb)€")
        XCTAssertEqual(Fmt.moneyPair(pln: 1000, eur: 500), "10,00\(nb)zł + 5,00\(nb)€")
    }

    func testIntAndPercent() {
        XCTAssertEqual(Fmt.int(0), "0")
        XCTAssertEqual(Fmt.int(1234567), "1\(nb)234\(nb)567")
        XCTAssertEqual(Fmt.int(-1500), "-1\(nb)500")
        XCTAssertEqual(Fmt.pct(22.5), "22,5%")
        XCTAssertEqual(Fmt.pct(33.333), "33,3%")
        XCTAssertEqual(Fmt.pct(15), "15%")
        XCTAssertEqual(Fmt.pct(nil), "—")
    }

    func testWaitText() {
        // Te same przypadki co `wait_text_formats` w Rust.
        XCTAssertEqual(Fmt.waitText(seconds: 35 * 60), "35\u{00A0}min")
        XCTAssertEqual(Fmt.waitText(seconds: 5 * Fmt.hour + 12 * 60), "5\u{00A0}h 12\u{00A0}min")
        XCTAssertEqual(Fmt.waitText(seconds: Fmt.day + 3 * Fmt.hour), "1\u{00A0}dzień 3\u{00A0}h")
        XCTAssertEqual(Fmt.waitText(seconds: 2 * Fmt.day + 5 * Fmt.hour + 59), "2\u{00A0}dni 5\u{00A0}h")
        XCTAssertEqual(Fmt.waitText(seconds: 3 * Fmt.day), "3\u{00A0}dni")
        XCTAssertEqual(Fmt.waitText(seconds: -10), "0\u{00A0}min")
    }

    func testWaitTone() {
        XCTAssertEqual(Fmt.waitTone(seconds: 23 * Fmt.hour), .neutral)
        XCTAssertEqual(Fmt.waitTone(seconds: Fmt.day), .warning)
        XCTAssertEqual(Fmt.waitTone(seconds: 3 * Fmt.day), .warning)
        XCTAssertEqual(Fmt.waitTone(seconds: 3 * Fmt.day + 1), .danger)
    }

    func testDates() {
        let tz = TimeZone(identifier: "Europe/Warsaw")!
        // 2026-12-21 13:05:00 UTC = 14:05 w Warszawie (zima, UTC+1).
        let d = Date(timeIntervalSince1970: 1797858300)
        XCTAssertEqual(Fmt.dateTime(d, tz: tz), "21.12.2026, 14:05")
        XCTAssertEqual(Fmt.date(d, tz: tz), "21.12.2026")
        XCTAssertEqual(Fmt.shortDateTime(d, tz: tz), "21.12 14:05")
        XCTAssertEqual(Fmt.dateTime(nil), "—")
        XCTAssertEqual(Fmt.longDay(d, tz: tz), "poniedziałek, 21 grudnia")
    }

    func testRelative() {
        let now = Date(timeIntervalSince1970: 1797858300)
        XCTAssertEqual(Fmt.relative(now.addingTimeInterval(-30), now: now), "przed chwilą")
        XCTAssertEqual(Fmt.relative(now.addingTimeInterval(-5 * 60), now: now), "5\u{00A0}min temu")
        XCTAssertEqual(Fmt.relative(now.addingTimeInterval(-3 * 3600), now: now), "3\u{00A0}godz. temu")
        XCTAssertEqual(Fmt.relative(now.addingTimeInterval(-30 * 3600), now: now), "wczoraj")
        XCTAssertEqual(Fmt.relative(now.addingTimeInterval(-4 * 86_400), now: now), "4\u{00A0}dni temu")
    }

    func testPlural() {
        XCTAssertEqual(Fmt.plural(1, "zamówienie", "zamówienia", "zamówień"), "1\u{00A0}zamówienie")
        XCTAssertEqual(Fmt.plural(3, "zamówienie", "zamówienia", "zamówień"), "3\u{00A0}zamówienia")
        XCTAssertEqual(Fmt.plural(5, "zamówienie", "zamówienia", "zamówień"), "5\u{00A0}zamówień")
        XCTAssertEqual(Fmt.plural(12, "zamówienie", "zamówienia", "zamówień"), "12\u{00A0}zamówień")
        XCTAssertEqual(Fmt.plural(22, "zamówienie", "zamówienia", "zamówień"), "22\u{00A0}zamówienia")
        XCTAssertEqual(Fmt.plural(0, "zamówienie", "zamówienia", "zamówień"), "0\u{00A0}zamówień")
    }

    func testDateParsing() {
        XCTAssertEqual(JSONDate.parse(.number(1_766_300_000)), Date(timeIntervalSince1970: 1_766_300_000))
        XCTAssertEqual(JSONDate.parse(.number(1_766_300_000_000)), Date(timeIntervalSince1970: 1_766_300_000))
        XCTAssertEqual(JSONDate.parse("2026-12-21T13:05:00Z"), Date(timeIntervalSince1970: 1797858300))
        XCTAssertEqual(JSONDate.parse("2026-12-21T13:05:00.000Z"), Date(timeIntervalSince1970: 1797858300))
        // Base Courier — czas lokalny PL.
        XCTAssertEqual(JSONDate.parse("2026-12-21 14:05:00"), Date(timeIntervalSince1970: 1797858300))
        XCTAssertNil(JSONDate.parse(""))
        XCTAssertNil(JSONDate.parse(.null))
    }
}
