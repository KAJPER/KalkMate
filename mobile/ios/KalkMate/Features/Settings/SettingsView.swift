import KMProto
import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    let switchDemo: (Bool) -> Void
    @State private var values = SettingsValues()
    @State private var applied = SettingsValues()
    @State private var langs: [LanguageOption] = []
    @State private var loaded = false
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        ScrollViewReader { proxy in
            list
                .task(id: loaded) {
                    guard loaded, model.demoScreen == "ustawienia-dol" else { return }
                    try? await Task.sleep(for: .milliseconds(600))
                    proxy.scrollTo(Self.lastRow, anchor: .bottom)
                }
        }
    }

    private static let lastRow = "wersja-aplikacji"

    private var list: some View {
        List {
            if model.isReady && !model.locked {
                calculatorSections
            } else {
                Section {
                    if model.isReady {
                        Button("Odblokuj, aby zmienić ustawienia kalkulatora") { model.showUnlock = true }
                    } else {
                        Text("Połącz się z kalkulatorem, aby zmienić jego ustawienia.").foregroundStyle(Color.kmMuted)
                    }
                } header: { KMHeader { Text("Kalkulator") }}
                .kmRow()
            }
            appSection
        }
        .kmList()
        .navigationTitle("Ustawienia")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.isReady && !model.locked) { await load() }
        .overlay(alignment: .top) {
            if saving { ProgressView().tint(.kmLime).padding(8) }
        }
    }

    // MARK: Kalkulator

    @ViewBuilder
    private var calculatorSections: some View {
        if let error {
            Section { ErrorBanner(message: error) { Task { await load() } } }
                .listRowBackground(Color.clear)
        }
        if !loaded {
            Section { LoadingRow() }.kmRow()
        } else {
            Section {
                VStack(alignment: .leading) {
                    Text(L("Jasność: %d", values.brightness ?? 0))
                    Slider(value: Binding(get: { Double(values.brightness ?? 0) },
                                          set: { values.brightness = Int($0.rounded()) }),
                           in: 0...15, step: 1, onEditingChanged: { editing in if !editing { apply() } })
                        .accessibilityLabel(L("Jasność ekranu"))
                }
                Toggle("Obróć ekran o 180°", isOn: bind(\.rotate180, false))
                Picker("Język kalkulatora", selection: bind(\.language, 0)) {
                    ForEach(langs) { Text(verbatim: $0.name).tag($0.i) }
                }
            } header: { KMHeader { Text("Ekran") } }
            .kmRow()

            Section {
                Toggle("Automatyczne uśpienie", isOn: bind(\.autoSleep, true))
                if values.autoSleep == true {
                    Picker("Uśpij po", selection: bind(\.sleepMinutes, 6)) {
                        ForEach(SettingsValues.sleepSeconds.indices, id: \.self) { i in
                            Text(sleepLabel(SettingsValues.sleepSeconds[i])).tag(i)
                        }
                    }
                }
                Picker("Wi-Fi podczas uśpienia", selection: bind(\.wifiKeep, 1)) {
                    Text("Rozłącz").tag(0)
                    Text("15 min").tag(1)
                    Text("1 h").tag(2)
                    Text("Zawsze").tag(3)
                }
            } header: { KMHeader { Text("Uśpienie") } }
            .kmRow()

            Section {
                Picker("Odpowiedź", selection: bind(\.solveMode, 0)) {
                    Text("Szczegółowa").tag(0)
                    Text("Tylko obliczenia").tag(1)
                    Text("Tylko wynik").tag(2)
                }
                Picker("Wysiłek AI", selection: bind(\.aiEffort, 0)) {
                    Text("Automatyczny").tag(0)
                    Text("Minimalny").tag(1)
                    Text("Krótki").tag(2)
                    Text("Średni").tag(3)
                    Text("Długi").tag(4)
                }
            } header: { KMHeader { Text("Rozwiązywanie") } }
            .kmRow()

            Section {
                Picker("Balans bieli", selection: bind(\.camWbMode, 0)) {
                    Text("Automatyczny").tag(0)
                    Text("Słonecznie").tag(1)
                    Text("Pochmurno").tag(2)
                    Text("Biuro").tag(3)
                    Text("Dom").tag(4)
                }
                Stepper(value: bind(\.camBrightness, 0), in: -2...2) {
                    Text(L("Jasność zdjęć: %@", signed(values.camBrightness ?? 0)))
                }
                Picker("Model kamery", selection: bind(\.camModel, 0)) {
                    Text("Automatycznie").tag(0)
                    Text(verbatim: "OV2640").tag(1)
                    Text(verbatim: "OV5640").tag(2)
                }
            } header: { KMHeader { Text("Kamera") } }
            .kmRow()

            Section {
                Toggle("Wersje beta", isOn: Binding(get: { values.otaBeta == 1 }, set: { values.otaBeta = $0 ? 1 : 0; apply() }))
                NavigationLink(value: Route.update) { Label("Aktualizacja oprogramowania", systemImage: "arrow.down.circle") }
            } header: { KMHeader {
                Text("Aktualizacje")
            }} footer: { KMFooter {
                Text("Beta daje wcześniejszy dostęp do nowości, ale może zawierać błędy. Po wyłączeniu bety aktualizacja zaproponuje powrót do wersji stabilnej.")
            }}
            .kmRow()
        }

        Section {
            NavigationLink(value: Route.wifi) { Label("Sieci Wi-Fi", systemImage: "wifi") }
            NavigationLink(value: Route.bluetooth) { Label("Bluetooth i wysyłka zadań", systemImage: "antenna.radiowaves.left.and.right") }
            NavigationLink(value: Route.security) { Label("Kod AI i klawisz panic", systemImage: "lock") }
            NavigationLink(value: Route.bonds) { Label("Sparowane telefony", systemImage: "iphone") }
        } header: { KMHeader { Text("Połączenia i bezpieczeństwo") } }
        .kmRow()
    }

    // MARK: Aplikacja

    private var appSection: some View {
        Section {
            NavigationLink(value: Route.howTo) { Label("Filmy instruktażowe", systemImage: "play.rectangle") }
            NavigationLink(value: Route.devices) { Label("Moje kalkulatory", systemImage: "candybarphone") }
            if model.hasSavedCode {
                Button(role: .destructive) { model.forgetSavedCode() } label: {
                    Label("Usuń zapamiętany kod AI", systemImage: "faceid")
                }
            }
            NavigationLink(value: Route.privacy) { Label("Prywatność", systemImage: "hand.raised") }
            Link(destination: Links.help) { Label("Pomoc", systemImage: "questionmark.circle") }
            Link(destination: Links.support) {
                Label { Text(verbatim: Links.supportMail) } icon: { Image(systemName: "envelope") }
            }
            .accessibilityLabel(L("Napisz do nas: %@", Links.supportMail))
            if model.demo {
                Button { switchDemo(false) } label: { Label("Zakończ tryb demo", systemImage: "xmark.circle") }
            }
            InfoRow(label: L("Wersja aplikacji"), value: appVersion)
                .id(Self.lastRow)
        } header: { KMHeader {
            Text("Aplikacja")
        }} footer: { KMFooter {
            VStack(alignment: .leading, spacing: 6) {
                if model.demo { Text("Tryb demo — emulowany kalkulator, bez Bluetooth.") }
                Text("KalkMate służy do nauki. Nie jest dopuszczony na maturze, egzaminach, sprawdzianach ani kartkówkach.")
            }
        }}
        .kmRow()
    }

    private var appVersion: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "1"
        return "\(v) (\(b))"
    }

    // MARK: Logika

    private func bind<T: Equatable>(_ kp: WritableKeyPath<SettingsValues, T?>, _ def: T) -> Binding<T> {
        Binding(get: { values[keyPath: kp] ?? def }, set: { values[keyPath: kp] = $0; apply() })
    }

    private func signed(_ v: Int) -> String { v > 0 ? "+\(v)" : "\(v)" }

    private func sleepLabel(_ s: Int) -> String {
        s < 60 ? L("%d s", s) : L("%d min", s / 60)
    }

    private func load() async {
        guard model.isReady, !model.locked else { return }
        do {
            let r = try await model.run { try await $0.call(SettingsResponse.self, "settings.get") }
            values = r.values
            applied = r.values
            langs = r.langs ?? []
            loaded = true
            error = nil
        } catch {
            self.error = ErrorText.describe(error)
        }
    }

    private func apply() {
        let diff = values.changes(from: applied)
        guard !diff.isEmpty, diff.invalidField() == nil else { return }
        Task {
            saving = true
            defer { saving = false }
            do {
                let r = try await model.run {
                    try await $0.call(SettingsResponse.self, "settings.set", ["values": try JSONValue.from(diff)])
                }
                applied = r.values
                values = r.values
                error = nil
                if diff.otaBeta != nil { await model.refreshStatus() }
            } catch {
                values = applied
                self.error = ErrorText.describe(error)
            }
        }
    }
}
