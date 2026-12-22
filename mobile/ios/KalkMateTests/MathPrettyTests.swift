import XCTest
@testable import KalkMate

/// Upiększanie zadań wpisanych na kalkulatorze (bez `$`) — tylko typografia, bez zmiany sensu.
final class MathPrettyTests: XCTestCase {
    func testPowersAndMinus() {
        XCTAssertEqual("Rozwiąż równanie x^2 - 5x + 6 = 0".plainMathPretty, "Rozwiąż równanie x² − 5x + 6 = 0")
        XCTAssertEqual("x^-1 + 2^10 = y".plainMathPretty, "x⁻¹ + 2¹⁰ = y")
        XCTAssertEqual("f(x) = √(x - 2)".plainMathPretty, "f(x) = √(x − 2)")
    }

    func testProseUntouched() {
        XCTAssertEqual("Ile moli to 36 g wody?".plainMathPretty, "Ile moli to 36 g wody?")
        XCTAssertEqual("Zadanie 3 - fizyka".plainMathPretty, "Zadanie 3 - fizyka")
        XCTAssertEqual("x^a".plainMathPretty, "x^a")
    }

    func testLatexSourceKeepsMarkup() {
        XCTAssertEqual("Oblicz $x^2$".mathPreview, "Oblicz x²")
    }
}
