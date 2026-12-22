import AuthenticationServices
import CryptoKit
import SwiftUI

/// Logowanie do konta KalkMate: e-mail + hasło, „Zaloguj się przez Apple” / „przez Google”, zakładanie konta, reset hasła.
/// Konto jest dobrowolne — funkcje Bluetooth działają bez logowania.
struct SignInView: View {
    @Environment(AppModel.self) private var model
    enum Mode: Hashable { case signIn, register, forgot }

    @State private var mode: Mode = .signIn
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    @State private var marketing = false
    @State private var busy = false
    @State private var error: String?
    @State private var errorCode: String?
    @State private var info: String?
    @State private var nonce = ""
    @FocusState private var focus: Field?
    @Environment(\.colorScheme) private var scheme
    enum Field: Hashable { case email, password, name }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                if let info {
                    Label(info, systemImage: "envelope.badge")
                        .font(.callout)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.kmLime.opacity(0.10), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                if let error {
                    ErrorBanner(message: error)
                    if errorCode == "email_not_verified" {
                        Button("Wyślij link ponownie") { Task { await resend() } }
                            .buttonStyle(.kmSecondary)
                    }
                }
                form
                if mode == .signIn { appleButton }
                footer
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color.kmBackground.ignoresSafeArea())
        .disabled(busy)
        .onChange(of: mode) { _, _ in error = nil; errorCode = nil }
        .onAppear {
            // Zrzuty ekranu (CI): formularz wypełniony przykładowymi danymi.
            switch model.demoScreen {
            case "konto-logowanie-wypelnione":
                email = "kasia@example.com"; password = "maturka2026"
            case "konto-rejestracja":
                mode = .register; name = "Kasia"; email = "kasia@example.com"; password = "maturka2026"
            default: break
            }
        }
    }

    // MARK: Części

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            KalkMateMark(size: 56)
                .padding(.bottom, 6)
            switch mode {
            case .signIn:
                Text("Konto KalkMate").font(.kmDisplay)
                Text("Zamówienia, saldo tokenów AI, historia rozwiązań i notatki — to samo konto co na kalkmate.pl.")
                    .foregroundStyle(Color.kmMuted)
            case .register:
                Text("Załóż konto").font(.kmDisplay)
                Text("Po rejestracji wyślemy link — kliknij go, aby potwierdzić adres e-mail.")
                    .foregroundStyle(Color.kmMuted)
            case .forgot:
                Text("Reset hasła").font(.kmDisplay)
                Text("Wyślemy link do ustawienia nowego hasła na Twój adres e-mail.")
                    .foregroundStyle(Color.kmMuted)
            }
        }
    }

    @ViewBuilder
    private var form: some View {
        VStack(spacing: 12) {
            if mode == .register {
                TextField("Imię (opcjonalnie)", text: $name)
                    .textContentType(.givenName)
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .kmField()
            }
            TextField("E-mail", text: $email)
                .textContentType(.username)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .email)
                .submitLabel(mode == .forgot ? .send : .next)
                .onSubmit { if mode == .forgot { Task { await submit() } } else { focus = .password } }
                .kmField()
            if mode != .forgot {
                SecureField(mode == .register ? L("Hasło (min. 8 znaków)") : L("Hasło"), text: $password)
                    .textContentType(mode == .register ? .newPassword : .password)
                    .focused($focus, equals: .password)
                    .submitLabel(.go)
                    .onSubmit { Task { await submit() } }
                    .kmField()
            }
            if mode == .register {
                Toggle("Chcę dostawać e-mailem nowości i promocje KalkMate (możesz zrezygnować w każdej chwili)", isOn: $marketing)
                    .font(.footnote)
                    .tint(.kmLime)
            }
            Button {
                Task { await submit() }
            } label: {
                if busy { ProgressView().tint(Color.kmInk) } else { Text(primaryTitle) }
            }
            .buttonStyle(.kmPrimary)
            .disabled(!canSubmit)

            HStack {
                switch mode {
                case .signIn:
                    Button("Nie pamiętam hasła") { mode = .forgot }
                    Spacer()
                    Button("Załóż konto") { mode = .register }
                case .register, .forgot:
                    Button("Mam już konto — zaloguj się") { mode = .signIn }
                }
            }
            .font(.callout.weight(.semibold))
            .tint(.kmLime)
            .padding(.top, 4)
        }
    }

    private var appleButton: some View {
        VStack(spacing: 12) {
            HStack {
                Rectangle().fill(Color.kmStroke).frame(height: 1)
                Text("albo").font(.footnote).foregroundStyle(Color.kmMuted)
                Rectangle().fill(Color.kmStroke).frame(height: 1)
            }
            SignInWithAppleButton(.signIn) { request in
                let raw = AppleNonce.random()
                nonce = raw
                request.requestedScopes = [.fullName, .email]
                request.nonce = AppleNonce.sha256(raw)
            } onCompletion: { result in
                handleApple(result)
            }
            .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
            .id(scheme)
            .frame(height: 50)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay {
                // Demo: bez systemowego arkusza Apple (symulator / recenzja bez konta).
                if model.demo {
                    Color.clear.contentShape(Rectangle()).onTapGesture {
                        Task { await perform { try await model.account.demoAppleSignIn() } }
                    }
                }
            }
            if GoogleAuth.isConfigured || model.demo { googleButton }
        }
    }

    /// „Zaloguj się przez Google” — okno systemowe z kontem Google (GoogleSignIn.swift), bez SDK.
    private var googleButton: some View {
        Button {
            Task { await signInWithGoogle() }
        } label: {
            HStack(spacing: 10) {
                Text(verbatim: "G")
                    .font(.system(size: 20, weight: .bold, design: .rounded))
                    .accessibilityHidden(true)
                Text("Zaloguj się przez Google")
            }
        }
        .buttonStyle(.kmSecondary)
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Konto jest opcjonalne — połączenie z kalkulatorem przez Bluetooth działa bez logowania.")
            Link(destination: URL(string: "https://kalkmate.pl/polityka-prywatnosci")!) {
                Label("Polityka prywatności", systemImage: "doc.text")
            }
            .tint(.kmLime)
        }
        .font(.footnote)
        .foregroundStyle(Color.kmMuted)
        .padding(.top, 8)
    }

    // MARK: Logika

    private var primaryTitle: String {
        switch mode {
        case .signIn: return L("Zaloguj się")
        case .register: return L("Załóż konto")
        case .forgot: return L("Wyślij link")
        }
    }

    private var canSubmit: Bool {
        let e = email.trimmingCharacters(in: .whitespaces)
        guard e.contains("@"), e.contains(".") else { return false }
        switch mode {
        case .signIn: return !password.isEmpty
        case .register: return password.count >= 8
        case .forgot: return true
        }
    }

    private func perform(_ body: () async throws -> Void) async {
        busy = true
        defer { busy = false }
        error = nil
        errorCode = nil
        do {
            try await body()
        } catch let e as AccountError {
            error = e.localizedDescription
            errorCode = e.code
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func submit() async {
        guard canSubmit else { return }
        focus = nil
        info = nil
        let account = model.account
        switch mode {
        case .signIn:
            await perform { try await account.signIn(email: email, password: password) }
        case .register:
            await perform {
                try await account.register(email: email, password: password, name: name, marketing: marketing)
                info = L("Sprawdź skrzynkę %@ i kliknij link, aby potwierdzić adres. Potem zaloguj się tutaj.", email)
                password = ""
                mode = .signIn
            }
        case .forgot:
            await perform {
                try await account.forgotPassword(email: email)
                info = L("Jeśli konto istnieje, wysłaliśmy link do ustawienia nowego hasła. Otwórz go, ustaw hasło i wróć tutaj.")
                mode = .signIn
            }
        }
    }

    private func resend() async {
        let account = model.account
        await perform {
            try await account.resendVerification(email: email)
            info = L("Wysłaliśmy nowy link potwierdzający na %@.", email)
        }
    }

    private func signInWithGoogle() async {
        info = nil
        let account = model.account
        if model.demo {
            await perform { try await account.demoGoogleSignIn() }
            return
        }
        await perform {
            // nil = użytkownik zamknął okno Google — bez komunikatu.
            guard let r = try await GoogleSignInFlow().run() else { return }
            try await account.signInWithGoogle(idToken: r.idToken, nonce: r.nonce)
        }
    }

    private func handleApple(_ result: Result<ASAuthorization, Error>) {
        switch result {
        case .success(let auth):
            guard let cred = auth.credential as? ASAuthorizationAppleIDCredential,
                  let data = cred.identityToken, let token = String(data: data, encoding: .utf8) else {
                error = L("Logowanie przez Apple nie powiodło się. Spróbuj ponownie.")
                return
            }
            let code = cred.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
            let fullName = cred.fullName.map { PersonNameComponentsFormatter.localizedString(from: $0, style: .default) }
            let raw = nonce
            let account = model.account
            Task { await perform { try await account.signInWithApple(identityToken: token, nonce: raw, authorizationCode: code, fullName: fullName) } }
        case .failure(let e):
            if let ae = e as? ASAuthorizationError, ae.code == .canceled { return }
            error = L("Logowanie przez Apple nie powiodło się. Spróbuj ponownie.")
        }
    }
}

/// Losowy nonce dla Sign in with Apple (do Apple idzie SHA-256, do serwera surowa wartość).
enum AppleNonce {
    static func random() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        if SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) != errSecSuccess {
            bytes = (0..<32).map { _ in UInt8.random(in: 0...255) }
        }
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func sha256(_ s: String) -> String {
        SHA256.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

extension View {
    /// Pole formularza w stylu marki.
    func kmField() -> some View {
        padding(.horizontal, 16)
            .frame(minHeight: 52)
            .background(Color.kmCard, in: RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous).strokeBorder(Color.kmStroke))
    }
}

/// Arkusz logowania (z ekranu kalkulatora, po parowaniu, z ekranu powitalnego).
struct SignInSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            SignInView()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Zamknij") { dismiss() } }
                }
        }
        .presentationBackground(Color.kmBackground)
    }
}
