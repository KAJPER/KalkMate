import XCTest
@testable import KalkMate

/// „Zaloguj się przez Google” bez SDK: PKCE, adresy OAuth, powrót z okna Google i tryb demo.
@MainActor
final class GoogleSignInTests: XCTestCase {
    let clientID = "1234-abc.apps.googleusercontent.com"

    func testRedirectSchemeFromClientID() {
        XCTAssertEqual(GoogleAuth.redirectScheme(for: clientID), "com.googleusercontent.apps.1234-abc")
        XCTAssertEqual(GoogleAuth.redirectURI(scheme: "com.googleusercontent.apps.1234-abc"),
                       "com.googleusercontent.apps.1234-abc:/oauth2redirect")
        XCTAssertNil(GoogleAuth.redirectScheme(for: ""))
        XCTAssertNil(GoogleAuth.redirectScheme(for: "1234-abc"))
        XCTAssertNil(GoogleAuth.redirectScheme(for: ".apps.googleusercontent.com"))
        XCTAssertNil(GoogleAuth.redirectScheme(for: "12 34.apps.googleusercontent.com"))
    }

    /// Wektor z RFC 7636, dodatek B.
    func testPkceChallengeMatchesRfc7636() {
        XCTAssertEqual(GoogleAuth.codeChallenge(for: "dBjftJeZ4CVP-mAJGnyuEJx2Lw1Ffz8kyG5V0GzXBnw"),
                       "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGF3Ft5vxM")
    }

    /// Do Google idzie SHA-256 (hex) surowego nonce — serwer liczy to samo (lib/googleSignIn.ts).
    func testNonceHashIsLowercaseHexSha256() {
        XCTAssertEqual(AppleNonce.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    func testAuthorizationURLParameters() throws {
        let url = try XCTUnwrap(GoogleAuth.authorizationURL(clientID: clientID, redirectURI: "com.googleusercontent.apps.1234-abc:/oauth2redirect",
                                                            verifier: "v", state: "s1", nonceHash: "n1"))
        let c = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(c.host, "accounts.google.com")
        let q = Dictionary(uniqueKeysWithValues: (c.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(q["client_id"], clientID)
        XCTAssertEqual(q["response_type"], "code")
        XCTAssertEqual(q["scope"], "openid email profile")
        XCTAssertEqual(q["code_challenge_method"], "S256")
        XCTAssertEqual(q["code_challenge"], GoogleAuth.codeChallenge(for: "v"))
        XCTAssertEqual(q["state"], "s1")
        XCTAssertEqual(q["nonce"], "n1")
        XCTAssertEqual(q["redirect_uri"], "com.googleusercontent.apps.1234-abc:/oauth2redirect")
    }

    func testCallbackParsing() throws {
        let ok = URL(string: "com.googleusercontent.apps.1234-abc:/oauth2redirect?state=s1&code=4%2Fabc")!
        XCTAssertEqual(try GoogleAuth.authorizationCode(from: ok, expectedState: "s1"), "4/abc")
        // Inny state = odpowiedź nie do tego logowania.
        XCTAssertThrowsError(try GoogleAuth.authorizationCode(from: ok, expectedState: "s2")) {
            XCTAssertEqual($0 as? GoogleAuthError, .failed)
        }
        let denied = URL(string: "com.googleusercontent.apps.1234-abc:/oauth2redirect?error=access_denied&state=s1")!
        XCTAssertThrowsError(try GoogleAuth.authorizationCode(from: denied, expectedState: "s1")) {
            XCTAssertEqual($0 as? GoogleAuthError, .cancelled)
        }
        XCTAssertNil(GoogleAuthError.cancelled.errorDescription)
    }

    func testTokenRequestBodyIsFormEncoded() {
        let body = String(decoding: GoogleAuth.tokenRequestBody(clientID: clientID, code: "4/a b", verifier: "v-1",
                                                                redirectURI: "com.googleusercontent.apps.1234-abc:/oauth2redirect"), as: UTF8.self)
        XCTAssertTrue(body.contains("client_id=1234-abc.apps.googleusercontent.com"))
        XCTAssertTrue(body.contains("code=4%2Fa%20b"))
        XCTAssertTrue(body.contains("code_verifier=v-1"))
        XCTAssertTrue(body.contains("redirect_uri=com.googleusercontent.apps.1234-abc%3A%2Foauth2redirect"))
        XCTAssertTrue(body.contains("grant_type=authorization_code"))
    }

    func testDemoGoogleSignIn() async throws {
        let s = AccountStore(demo: true, demoScreen: "konto-logowanie")
        try await s.demoGoogleSignIn()
        XCTAssertTrue(s.isSignedIn)
        XCTAssertEqual(s.user?.providers, ["google"])
    }
}
