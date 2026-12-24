import XCTest
@testable import KMProto

final class MiscTests: XCTestCase {
    func testSHA256() {
        XCTAssertEqual(SHA256Digest.hex(Data("abc".utf8)),
                       "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        XCTAssertEqual(SHA256Digest.hex(Data()),
                       "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        let long = Data("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq".utf8)
        XCTAssertEqual(SHA256Digest.hex(long), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1")
        var s = SHA256Digest()
        for chunk in stride(from: 0, to: long.count, by: 7) { s.update(long.subdata(in: chunk..<min(long.count, chunk + 7))) }
        XCTAssertEqual(s.finalize().map { String(format: "%02x", $0) }.joined(), SHA256Digest.hex(long))
    }

    func testTunnelPolicy() {
        XCTAssertTrue(TunnelPolicy.isAllowed(host: "api.kalkmate.pl", port: 443))
        XCTAssertTrue(TunnelPolicy.isAllowed(host: "CA.kalkmate.pl", port: 443))
        XCTAssertTrue(TunnelPolicy.isAllowed(host: "kalkmate.pl", port: 443))
        XCTAssertFalse(TunnelPolicy.isAllowed(host: "api.kalkmate.pl", port: 80))
        XCTAssertFalse(TunnelPolicy.isAllowed(host: "evil.com", port: 443))
        XCTAssertFalse(TunnelPolicy.isAllowed(host: "api.kalkmate.pl.evil.com", port: 443))
        XCTAssertFalse(TunnelPolicy.isAllowed(host: "1.2.3.4", port: 443))
    }

    func testVersionNegotiation() {
        XCTAssertEqual(ProtocolVersion.negotiate(phoneP: 1, phonePm: 1, calcP: 1, calcPm: 1), .ok(1))
        XCTAssertEqual(ProtocolVersion.negotiate(phoneP: 2, phonePm: 1, calcP: 1, calcPm: 1), .ok(1))
        XCTAssertEqual(ProtocolVersion.negotiate(phoneP: 1, phonePm: 1, calcP: 3, calcPm: 2), .updateApp)
        XCTAssertEqual(ProtocolVersion.negotiate(phoneP: 3, phonePm: 3, calcP: 1, calcPm: 1), .updateCalculator)
    }

    func testValidation() {
        XCTAssertTrue(Validation.isValidAiCode("1"))
        XCTAssertTrue(Validation.isValidAiCode("12345678901"))
        XCTAssertFalse(Validation.isValidAiCode("123456789012"))
        XCTAssertFalse(Validation.isValidAiCode(""))
        XCTAssertFalse(Validation.isValidAiCode("12a"))
        XCTAssertTrue(Validation.isValidWifiPassword(""))
        XCTAssertFalse(Validation.isValidWifiPassword("1234567"))
        XCTAssertTrue(Validation.isValidWifiPassword("12345678"))
        XCTAssertTrue(Validation.isValidWifiPassword(String(repeating: "a", count: 63)))
        XCTAssertTrue(Validation.isValidWifiPassword(String(repeating: "a", count: 64)))
        XCTAssertFalse(Validation.isValidWifiPassword(String(repeating: "z", count: 64)))
        XCTAssertFalse(Validation.isValidWifiPassword("hasłohasło"))
        XCTAssertTrue(Validation.isValidSSID(String(repeating: "a", count: 32)))
        XCTAssertFalse(Validation.isValidSSID(String(repeating: "ż", count: 17)))
        XCTAssertEqual(Validation.truncateUTF8("Zażółć gęślą jaźń — iPhone", maxBytes: 8), "Zażół")
        XCTAssertEqual(Validation.utf16Length("😀a"), 3)
    }

    func testNumbersOutOfRangeDoNotTrap() throws {
        let v = try JSONValue.decode(Data(#"{"a":1e30,"b":-1e30,"c":2.9,"d":-7}"#.utf8))
        XCTAssertNil(v["a"]?.intValue)
        XCTAssertNil(v["b"]?.intValue)
        XCTAssertEqual(v["c"]?.intValue, 2)
        XCTAssertEqual(v["d"]?.intValue, -7)
    }

    func testSemVer() {
        XCTAssertLessThan(SemVer("2.9.9")!, SemVer("3.0.0")!)
        XCTAssertLessThan(SemVer("3.0.2")!, SemVer("3.0.10")!)
        XCTAssertNil(SemVer("3.0"))
    }

    func testSettingsValidationAndDiff() throws {
        var a = SettingsValues()
        a.brightness = 5; a.otaBeta = 0
        var b = a
        b.otaBeta = 1
        let d = b.changes(from: a)
        XCTAssertEqual(try JSONValue.from(d), ["otaBeta": 1])
        b.camBrightness = -3
        XCTAssertEqual(b.invalidField(), "camBrightness")
    }

    func testBondSelfKey() throws {
        let v = try JSONValue.decode(Data(#"{"id":"a1b2c3d4","name":"iPhone","self":true,"lastSeen":0}"#.utf8))
        XCTAssertTrue(try v.decode(BondInfo.self).isSelf)
    }

    func testLatexLite() {
        XCTAssertEqual(LatexLite.toUnicode("x^2 - 5x + 6 = 0"), "x² − 5x + 6 = 0")
        XCTAssertEqual(LatexLite.toUnicode("\\frac{5 - 1}{2}"), "(5 − 1)/2")
        XCTAssertEqual(LatexLite.toUnicode("\\frac{a}{b}"), "a/b")
        XCTAssertEqual(LatexLite.toUnicode("\\sqrt{\\Delta}"), "√Δ")
        XCTAssertEqual(LatexLite.toUnicode("x_1 \\cdot x_2"), "x₁ · x₂")
        XCTAssertEqual(LatexLite.toUnicode("10^{23}"), "10²³")
        XCTAssertEqual(LatexLite.toUnicode("H_2O"), "H₂O")
        XCTAssertEqual(LatexLite.toUnicode("x \\geq 2"), "x ≥ 2")
        XCTAssertEqual(LatexLite.toUnicode("\\sqrt[3]{8}"), "∛8")
        XCTAssertEqual(LatexLite.toUnicode("e^{i\\pi}"), "e^(iπ)")
        XCTAssertEqual(LatexLite.toUnicode("\\text{m/s}"), "m/s")
        XCTAssertEqual(LatexLite.segments("Wynik $x^2$ oraz $$y$$ za \\$5"),
                       [.text("Wynik "), .inlineMath("x²"), .text(" oraz "), .displayMath("y"), .text(" za $5")])
        XCTAssertEqual(LatexLite.segments("bez zamknięcia $x"), [.text("bez zamknięcia $x")])
    }
}
