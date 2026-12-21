import SwiftUI

/// Logowanie: adres serwera + kod z Google Authenticator (6 cyfr);
/// opcjonalnie hasło administratora (gdy serwer go wymaga) albo login moderatora.
struct LoginView: View {
    @Environment(APIClient.self) private var api

    @State private var server = ""
    @State private var code = ""
    @State private var password = ""
    @State private var username = ""
    @State private var asModerator = false
    @State private var showPassword = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field { case server, code, password, username }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(spacing: 10) {
                        Image(systemName: "shippingbox.and.arrow.backward")
                            .font(.system(size: 40))
                            .foregroundStyle(Color.accentColor)
                            .accessibilityHidden(true)
                        Text("KalkMate Admin").font(.title2.weight(.bold))
                        Text("Zamówienia, realizacja i powiadomienia sklepu.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                    .listRowBackground(Color.clear)
                }

                Section("Serwer") {
                    TextField("https://kalkmate.pl", text: $server)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .server)
                        .accessibilityLabel("Adres serwera")
                }

                Section {
                    Toggle("Loguję się jako moderator", isOn: $asModerator.animation())
                    if asModerator {
                        TextField("Login moderatora", text: $username)
                            .textContentType(.username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focus, equals: .username)
                    }
                }

                Section {
                    TextField("123456", text: $code)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                        .font(.title2.monospacedDigit())
                        .focused($focus, equals: .code)
                        .accessibilityLabel("Kod z aplikacji Authenticator, 6 cyfr")
                        .onChange(of: code) { _, new in
                            let digits = String(new.filter(\.isNumber).prefix(6))
                            if digits != new { code = digits }
                            if digits.count == 6 && !busy && (!showPassword || !password.isEmpty) {
                                Task { await submit() }
                            }
                        }
                    if showPassword && !asModerator {
                        SecureField("Hasło administratora", text: $password)
                            .textContentType(.password)
                            .focused($focus, equals: .password)
                            .onSubmit { Task { await submit() } }
                    }
                } header: {
                    Text("Kod z Google Authenticator")
                } footer: {
                    if !asModerator {
                        Button(showPassword ? "Bez hasła" : "Serwer wymaga hasła?") {
                            withAnimation { showPassword.toggle() }
                        }
                        .font(.footnote)
                    }
                }

                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                            .accessibilityLabel("Błąd: \(error)")
                    }
                }

                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            Spacer()
                            if busy { ProgressView().padding(.trailing, 6) }
                            Text(busy ? "Logowanie…" : "Zaloguj").font(.headline)
                            Spacer()
                        }
                    }
                    .disabled(busy || code.count != 6 || (asModerator && username.trimmingCharacters(in: .whitespaces).isEmpty))
                }
            }
            .navigationTitle("Logowanie")
            .navigationBarTitleDisplayMode(.inline)
            .onAppear {
                if server.isEmpty { server = api.baseURL }
                focus = .code
            }
        }
    }

    private func submit() async {
        guard !busy, code.count == 6 else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try api.setBaseURL(server)
            server = api.baseURL
            try await api.login(
                token: code,
                password: showPassword && !asModerator ? password : nil,
                username: asModerator ? username : nil
            )
            code = ""
            password = ""
        } catch let APIError.login(message, passwordRequired) {
            if passwordRequired && !showPassword {
                withAnimation { showPassword = true }
                focus = .password
                error = "Serwer wymaga hasła administratora — wpisz hasło i nowy kod."
            } else {
                error = message
            }
            code = ""
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
