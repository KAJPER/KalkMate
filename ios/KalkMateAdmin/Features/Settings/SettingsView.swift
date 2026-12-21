import SwiftUI
import UserNotifications

/// Ustawienia: serwer, powiadomienia (typy, test), Face ID, wylogowanie, wersja.
struct SettingsView: View {
    @Environment(APIClient.self) private var api
    @Environment(PushManager.self) private var push
    @Environment(AppLock.self) private var lock
    @Environment(\.openURL) private var openURL

    @State private var confirmLogout = false
    @State private var testing = false
    @State private var toast: ToastMessage?

    var body: some View {
        @Bindable var lock = lock
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Adres", value: api.baseURL)
                    LabeledContent("Konto", value: api.isModerator ? "Moderator" : "Właściciel")
                } header: {
                    Text("Serwer")
                } footer: {
                    Text("Adres serwera zmienisz na ekranie logowania (po wylogowaniu).")
                }

                notificationsSection

                Section {
                    Toggle(isOn: $lock.enabled) {
                        Label("Blokada \(lock.biometryName)", systemImage: lock.biometrySymbol)
                    }
                } header: {
                    Text("Bezpieczeństwo")
                } footer: {
                    Text("Przy otwarciu aplikacji i powrocie z tła wymagane jest \(lock.biometryName) albo kod telefonu.")
                }

                Section {
                    Button("Wyloguj", role: .destructive) { confirmLogout = true }
                }

                Section("O aplikacji") {
                    LabeledContent("Wersja", value: "\(AppInfo.version) (\(AppInfo.build))")
                    LabeledContent("Powiadomienia APNs", value: PushManager.apnsEnvironment)
                }
            }
            .navigationTitle("Ustawienia")
            .confirmationDialog("Wylogować?", isPresented: $confirmLogout, titleVisibility: .visible) {
                Button("Wyloguj", role: .destructive) {
                    Task {
                        await push.unregister()
                        await api.logout()
                    }
                }
                Button("Anuluj", role: .cancel) {}
            } message: {
                Text("Sesja zostanie unieważniona na serwerze, a ten telefon przestanie dostawać powiadomienia.")
            }
            .task { await push.refreshAuthorization() }
            .toast($toast)
        }
    }

    @ViewBuilder private var notificationsSection: some View {
        Section {
            switch push.authorization {
            case .notDetermined:
                Button {
                    Task { await push.requestAuthorization() }
                } label: {
                    Label("Włącz powiadomienia", systemImage: "bell.badge")
                }
            case .denied:
                Button {
                    if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                } label: {
                    Label("Powiadomienia wyłączone — otwórz Ustawienia iOS", systemImage: "bell.slash")
                }
            default:
                LabeledContent {
                    Text(push.registeredOnServer ? "Zarejestrowany" : (push.deviceToken == nil ? "Czekam na token" : "Niezarejestrowany"))
                        .foregroundStyle(push.registeredOnServer ? Color.green : Color.secondary)
                } label: {
                    Label("Ten telefon", systemImage: "iphone")
                }
            }

            ForEach(PushEventType.all) { type in
                Toggle(isOn: Binding(
                    get: { push.isEnabled(type.key) },
                    set: { on in Task { await push.setEnabled(type.key, on) } }
                )) {
                    VStack(alignment: .leading, spacing: 2) {
                        Label(type.title, systemImage: type.symbol)
                        Text(type.detail).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .disabled(push.authorization == .denied)
            }

            Button {
                Task { await sendTest() }
            } label: {
                HStack {
                    Label("Wyślij testowe powiadomienie", systemImage: "paperplane")
                    if testing { Spacer(); ProgressView() }
                }
            }
            .disabled(testing || push.deviceToken == nil)
        } header: {
            Text("Powiadomienia")
        } footer: {
            VStack(alignment: .leading, spacing: 4) {
                if push.serverConfigured == false {
                    Text("APNs nie jest jeszcze skonfigurowane na serwerze (website/docs/apns-push.md).")
                        .foregroundStyle(.orange)
                }
                if let e = push.lastError {
                    Text(e).foregroundStyle(.red)
                }
            }
        }
    }

    private func sendTest() async {
        testing = true
        defer { testing = false }
        do {
            toast = ToastMessage(text: try await push.sendTest())
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}
