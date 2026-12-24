import XCTest
@testable import KMProto

final class SolutionTests: XCTestCase {
    /// zapalone (0,0) i (9,1)
    private let img = "@IMG 10 2 " + Data([0x01, 0x00, 0x00, 0x02]).base64EncodedString()

    func testBitmap() throws {
        let f = try XCTUnwrap(FigureBitmap(line: img))
        XCTAssertEqual([f.width, f.height], [10, 2])
        XCTAssertTrue(f.isSet(x: 0, y: 0))
        XCTAssertTrue(f.isSet(x: 9, y: 1))
        XCTAssertFalse(f.isSet(x: 1, y: 0))
        for bad in ["", "@IMG 10 2", "@IMG 10 3 AQAAAg==", "@IMG 0 2 AQAAAg==", "@IMG 9999 2 AQAAAg==", "@IMG 10 2 ???"] {
            XCTAssertNil(FigureBitmap(line: bad), bad)
        }
    }

    func testPartsFromCalculator() throws {
        let f = try XCTUnwrap(FigureBitmap(line: img))
        XCTAssertEqual(Solution.parts("A\n\(img)\nB"), [.text("A"), .figure(f), .text("B")])
        XCTAssertEqual(Solution.parts("A\n@IMG 10 2 AQ\nB"), [.text("A\nB")])
        XCTAssertEqual(Solution.plainText("A\n\(img)\nB"), "A\nB")
    }

    func testPartsFromAccount() throws {
        let f = try XCTUnwrap(FigureBitmap(line: img))
        XCTAssertEqual(Solution.parts("A\n[Drawing]\nB\n[Rysunek]", figures: [img]),
                       [.text("A"), .figure(f), .text("B\n[Rysunek]")])
        XCTAssertEqual(Solution.parts("A\n[Rysunek]"), [.text("A\n[Rysunek]")])
        XCTAssertEqual(Solution.parts("x ∈\n[2,3]\n[1]", figures: [img]), [.text("x ∈\n[2,3]\n[1]")])
    }

    func testMatch() {
        let server = "1. Analyze: $f(x) = x^{2n}$\nThe graph below shows examples for $n=1$ and $n=2$.\n[Rysunek]\nAnswer: a U-shaped curve symmetric with respect to the y-axis."
        let calc = "1. Analyze: $f(x) = x^{2n}$\n\nThe graph below shows examples for $n=1$ and $n=2$.\n[Drawing]\nAnswer: a U-shaped curve symmetric with respect to the y-axis."
        XCTAssertEqual(Solution.match(calc, in: ["inne zadanie, inna odpowiedź", server]), 1)
        XCTAssertEqual(Solution.match(calc.replacingOccurrences(of: "[Drawing]", with: img), in: [server]), 0)
        XCTAssertEqual(Solution.match(String(calc.dropLast(12)), in: [server]), 0) // ucięte
        XCTAssertNil(Solution.match("Zupełnie inne rozwiązanie tego zadania", in: [server]))
        XCTAssertEqual(Solution.match("x=2", in: ["$x = 2$", "x=3"]), 0)
        XCTAssertNil(Solution.match("x=2", in: ["x=2", "x = 2"]))
    }
}
