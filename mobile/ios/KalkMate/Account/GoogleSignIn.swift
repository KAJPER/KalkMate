import AuthenticationServices
import CryptoKit
import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// „Zaloguj się przez Google” bez SDK Google: systemowe okno logowania (ASWebAuthenticationSession)
/// + OAuth 2.0 z kodem i PKCE (S256) dla klienta typu iOS (bez sekretu). Token ID z Google idzie na
/// POST /api/mobile/auth/google razem z surowym nonce — do Google poszedł jego SHA-256 (hex), tak jak
/// na Androidzie (GoogleSignIn.kt) i jak sprawdza serwer (website/src/lib/googleSignIn.ts).
///
/// Identyfikator klienta: klucz Info.plist `KMGoogleClientID` (project.yml). Pusty = przycisk ukryty.
/// Serwer musi mieć ten identyfikator w GOOGLE_MOBILE_CLIENT_IDS (obok klienta Androida/www).
enum GoogleAuth {
    static let infoKey = "KMGoogleClientID"
    static let authorizeURL = "https://accounts.google.com/o/oauth2/v2/auth"
    static let tokenURL = URL(string: "https://oauth2.googleapis.com/token")!
    private static let clientSuffix = ".apps.googleusercontent.com"

    static var clientID: String {
        ((Bundle.main.object(forInfoDictionaryKey: infoKey) as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Przycisk Google widoczny tylko z poprawnym identyfikatorem klienta iOS.
    static var isConfigured: Bool { redirectScheme(for: clientID) != nil }

    /// `1234-abc.apps.googleusercontent.com` → `com.googleusercontent.apps.1234-abc` (schemat powrotu
    /// klienta iOS w Google). nil = to nie jest identyfikator klienta Google.
    static func redirectScheme(for clientID: String) -> String? {
        guard clientID.hasSuffix(clientSuffix) else { return nil }
        let prefix = clientID.dropLast(clientSuffix.count)
        guard !prefix.isEmpty, prefix.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }) else { return nil }
        return "com.googleusercontent.apps." + prefix
    }

    static func redirectURI(scheme: String) -> String { "\(scheme):/oauth2redirect" }

    /// PKCE S256: base64url(SHA-256(verifier)) bez dopełnienia (RFC 7636).
    static func codeChallenge(for verifier: String) -> String {
        base64URL(Data(SHA256Digest.hash(verifier)))
    }

    /// Adres okna logowania Google. `nonceHash` = SHA-256 (hex) surowego nonce.
    static func authorizationURL(clientID: String, redirectURI: String, verifier: String, state: String, nonceHash: String) -> URL? {
        var c = URLComponents(string: authorizeURL)
        c?.queryItems = [
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: codeChallenge(for: verifier)),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "nonce", value: nonceHash),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]
        return c?.url
    }

    /// Kod z adresu powrotu. `.cancelled` = użytkownik zamknął / odmówił (bez komunikatu błędu).
    static func authorizationCode(from callback: URL, expectedState: String) throws -> String {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        if let err = value("error") {
            throw err == "access_denied" ? GoogleAuthError.cancelled : GoogleAuthError.failed
        }
        guard value("state") == expectedState, let code = value("code"), !code.isEmpty else { throw GoogleAuthError.failed }
        return code
    }

    /// Treść żądania wymiany kodu na tokeny (application/x-www-form-urlencoded).
    static func tokenRequestBody(clientID: String, code: String, verifier: String, redirectURI: String) -> Data {
        let fields = [
            ("client_id", clientID), ("code", code), ("code_verifier", verifier),
            ("redirect_uri", redirectURI), ("grant_type", "authorization_code"),
        ]
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        let s = fields.map { "\($0.0)=\($0.1.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")" }.joined(separator: "&")
        return Data(s.utf8)
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

/// SHA-256 (CryptoKit) jako bajty — do wyzwania PKCE.
enum SHA256Digest {
    static func hash(_ s: String) -> [UInt8] { Array(SHA256.hash(data: Data(s.utf8))) }
}

enum GoogleAuthError: LocalizedError, Equatable {
    case cancelled, notConfigured, failed

    var errorDescription: String? {
        switch self {
        case .cancelled: return nil
        case .notConfigured, .failed: return L("Logowanie przez Google nie powiodło się. Spróbuj ponownie.")
        }
    }
}

/// Jedno logowanie Google: okno systemowe → kod → token ID. Wynik nil = anulowane przez użytkownika.
@MainActor
final class GoogleSignInFlow: NSObject, ASWebAuthenticationPresentationContextProviding {
    struct Result: Sendable { let idToken: String; let nonce: String }

    private var session: ASWebAuthenticationSession?

    func run(clientID: String = GoogleAuth.clientID) async throws -> Result? {
        guard let scheme = GoogleAuth.redirectScheme(for: clientID) else { throw GoogleAuthError.notConfigured }
        let redirectURI = GoogleAuth.redirectURI(scheme: scheme)
        let verifier = AppleNonce.random() + AppleNonce.random()   // 86 znaków base64url (PKCE: 43–128)
        let state = AppleNonce.random()
        let nonce = AppleNonce.random()
        guard let url = GoogleAuth.authorizationURL(clientID: clientID, redirectURI: redirectURI, verifier: verifier,
                                                    state: state, nonceHash: AppleNonce.sha256(nonce)) else {
            throw GoogleAuthError.failed
        }
        let callback: URL
        do {
            callback = try await authenticate(url: url, scheme: scheme)
        } catch GoogleAuthError.cancelled {
            return nil
        }
        let code: String
        do {
            code = try GoogleAuth.authorizationCode(from: callback, expectedState: state)
        } catch GoogleAuthError.cancelled {
            return nil
        }
        let idToken = try await exchange(clientID: clientID, code: code, verifier: verifier, redirectURI: redirectURI)
        return Result(idToken: idToken, nonce: nonce)
    }

    private func authenticate(url: URL, scheme: String) async throws -> URL {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<URL, Error>) in
            let s = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { callback, error in
                if let callback {
                    cont.resume(returning: callback)
                } else if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    cont.resume(throwing: GoogleAuthError.cancelled)
                } else {
                    cont.resume(throwing: GoogleAuthError.failed)
                }
            }
            s.presentationContextProvider = self
            // Wspólne ciasteczka z Safari — zalogowane tam konto Google jest od razu na liście.
            s.prefersEphemeralWebBrowserSession = false
            session = s
            if !s.start() { cont.resume(throwing: GoogleAuthError.failed) }
        }
    }

    private func exchange(clientID: String, code: String, verifier: String, redirectURI: String) async throws -> String {
        var req = URLRequest(url: GoogleAuth.tokenURL, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        req.httpBody = GoogleAuth.tokenRequestBody(clientID: clientID, code: code, verifier: verifier, redirectURI: redirectURI)
        struct TokenResponse: Decodable { let id_token: String? }
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard (resp as? HTTPURLResponse)?.statusCode == 200,
              let token = try? JSONDecoder().decode(TokenResponse.self, from: data).id_token, !token.isEmpty else {
            throw GoogleAuthError.failed
        }
        return token
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            #if canImport(UIKit)
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
            return windows.first(where: \.isKeyWindow) ?? windows.first ?? ASPresentationAnchor()
            #else
            return ASPresentationAnchor()
            #endif
        }
    }
}
