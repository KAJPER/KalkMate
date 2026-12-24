import KMProto
import SwiftUI
import UIKit

struct BluetoothView: View {
    @Environment(AppModel.self) private var model
    @State private var cfg = BleConfig()
    @State private var error: String?
    @State private var confirmOff = false

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            Section {
                Picker("Bluetooth w kalkulatorze", selection: Binding(get: { cfg.mode ?? "ai" }, set: { v in
                    if v == "off" { confirmOff = true } else { Task { await set(BleConfig(mode: v)) } }
                })) {
                    Text("Tylko w trybie AI").tag("ai")
                    Text("Zawsze").tag("always")
                    Text("Wyłączony").tag("off")
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } header: { KMHeader {
                Text("Bluetooth w kalkulatorze")
            }} footer: { KMFooter {
                Text("„Tylko w trybie AI” — w trybie zwykłego kalkulatora Bluetooth nie działa. „Zawsze” pozwala też zmienić kod AI z telefonu, gdy klawisz z cyfrą kodu przestanie działać. Klawisz panic zawsze rozłącza telefon.")
            }}
            .kmRow()

            Section {
                Picker("Wysyłka zadań", selection: Binding(get: { cfg.netPref ?? "ask" }, set: { v in Task { await set(BleConfig(netPref: v)) } })) {
                    Text("Pytaj, gdy brak Wi-Fi").tag("ask")
                    Text("Automatycznie przez telefon").tag("auto")
                    Text("Najpierw przez telefon").tag("phone")
                    Text("Tylko Wi-Fi").tag("wifi")
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } header: { KMHeader {
                Text("Wysyłka zadań")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Bluetooth")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.canUse) { if model.canUse { await load() } }
        .confirmationDialog("Wyłączyć Bluetooth w kalkulatorze?", isPresented: $confirmOff, titleVisibility: .visible) {
            Button("Wyłącz", role: .destructive) { Task { await set(BleConfig(mode: "off")) } }
        } message: {
            Text("Telefon zostanie rozłączony. Włączysz go ponownie tylko z menu kalkulatora.")
        }
    }

    private func load() async {
        guard model.requireUnlocked() else { return }
        do { cfg = try await model.run { try await $0.call(BleConfig.self, "ble.get") } } catch { self.error = ErrorText.describe(error) }
    }

    private func set(_ c: BleConfig) async {
        var args: [String: JSONValue] = [:]
        if let m = c.mode { args["mode"] = .string(m) }
        if let n = c.netPref { args["netPref"] = .string(n) }
        do {
            cfg = try await model.run { try await $0.call(BleConfig.self, "ble.set", args) }
            error = nil
        } catch { self.error = ErrorText.describe(error) }
    }
}

struct BondsView: View {
    @Environment(AppModel.self) private var model
    @State private var bonds: [BondInfo] = []
    @State private var maxBonds = 3
    @State private var loading = true
    @State private var error: String?
    @State private var removing: BondInfo?
    @State private var removedSelf = false

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            Section {
                if loading { LoadingRow() }
                ForEach(bonds) { b in
                    HStack(spacing: 12) {
                        Image(systemName: b.isSelf ? "iphone.gen3" : "iphone")
                            .foregroundStyle(b.isSelf ? Color.kmLime : Color.kmMuted)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: b.name.isEmpty ? L("Telefon") : b.name)
                            if b.isSelf {
                                Text("Ten telefon").font(.caption).foregroundStyle(Color.kmLime)
                            } else if let t = b.lastSeen, t > 0 {
                                Text(L("Ostatnio: %@", Date(timeIntervalSince1970: TimeInterval(t)).formatted(date: .abbreviated, time: .omitted)))
                                    .font(.caption).foregroundStyle(Color.kmMuted)
                            }
                        }
                        Spacer()
                        Button(role: .destructive) { removing = b } label: { Image(systemName: "trash") }
                            .buttonStyle(.borderless)
                            .accessibilityLabel(L("Usuń %@", b.name))
                    }
                }
            } header: { KMHeader {
                Text(L("Sparowane z kalkulatorem (%d/%d)", bonds.count, maxBonds))
            }} footer: { KMFooter {
                Text("Aby dodać nowy telefon przy komplecie, usuń jeden z listy. Nowy telefon parujesz z menu kalkulatora: Ustawienia → WiFi i konto → Telefon → Połącz z telefonem.")
            }}
            .kmRow()
            if removedSelf {
                Section { ForgetDeviceHelp() }.listRowBackground(Color.clear)
            }
        }
        .kmList()
        .navigationTitle("Sparowane telefony")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.canUse) { if model.canUse { await load() } }
        .confirmationDialog(Text(L("Usunąć %@ z kalkulatora?", removing?.name ?? "")),
                            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible) {
            Button("Usuń", role: .destructive) { if let r = removing { Task { await remove(r) } } }
        } message: {
            if removing?.isSelf == true {
                Text("To ten telefon — połączenie zostanie zakończone. Potem usuń kalkulator także w Ustawieniach iOS → Bluetooth.")
            }
        }
    }

    private func load() async {
        guard model.requireUnlocked() else { loading = false; return }
        do {
            let r = try await model.run { try await $0.call(BondsResponse.self, "bonds.list") }
            bonds = r.bonds
            maxBonds = r.max ?? 3
            error = nil
        } catch { self.error = ErrorText.describe(error) }
        loading = false
    }

    private func remove(_ b: BondInfo) async {
        do {
            _ = try await model.run { try await $0.call("bonds.remove", ["id": .string(b.id)]) }
            if b.isSelf { removedSelf = true; bonds.removeAll { $0.id == b.id } } else { await load() }
        } catch { self.error = ErrorText.describe(error) }
    }
}

struct DevicesView: View {
    @Environment(AppModel.self) private var model
    @State private var forgetting: KnownDevice?

    var body: some View {
        List {
            Section {
                ForEach(model.devices) { d in
                    Button { model.select(d) } label: {
                        HStack(spacing: 12) {
                            KalkMateMark(size: 34)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: d.name).foregroundStyle(Color.kmText)
                                if let fw = d.fw { Text(verbatim: "v\(fw)").font(.caption).foregroundStyle(Color.kmMuted) }
                            }
                            Spacer()
                            if d.id == model.currentID { Image(systemName: "checkmark").foregroundStyle(Color.kmLime) }
                        }
                    }
                    .swipeActions {
                        Button(role: .destructive) { forgetting = d } label: { Label("Usuń", systemImage: "trash") }
                    }
                }
                Button { model.beginPairing() } label: { Label("Dodaj kalkulator", systemImage: "plus") }
            } footer: { KMFooter {
                Text("Przesuń w lewo, aby usunąć kalkulator z aplikacji.")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Moje kalkulatory")
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog(Text(L("Usunąć %@ z aplikacji?", forgetting?.name ?? "")),
                            isPresented: Binding(get: { forgetting != nil }, set: { if !$0 { forgetting = nil } }),
                            titleVisibility: .visible) {
            Button("Usuń z aplikacji i z kalkulatora", role: .destructive) {
                if let d = forgetting { Task { await model.forget(d, removeBondOnCalculator: true) } }
            }
            Button("Usuń tylko z aplikacji") {
                if let d = forgetting { Task { await model.forget(d, removeBondOnCalculator: false) } }
            }
        } message: {
            Text("Parowanie w iOS usuniesz w Ustawieniach → Bluetooth → Zapomnij to urządzenie.")
        }
    }
}

// treść musi się zgadzać z polityką prywatności (3.21)
struct PrivacyView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        List {
            Section {
                Toggle("Zadania do AI przez telefon", isOn: Binding(get: { model.aiConsent == true }, set: { on in
                    if on { model.askAIConsent() } else { model.setAIConsent(false) }
                }))
                .tint(.kmLime)
            } footer: { KMFooter {
                Text("Zdjęcie lub treść zadania trafia przez serwer KalkMate do OpenRouter (USA) i dostawcy modelu AI, domyślnie Google (Gemini). Po wyłączeniu kalkulator nie skorzysta z internetu telefonu.")
            }}
            .kmRow()
            Section {
                Label("Aplikacja nie ma analityki, reklam ani trackerów.", systemImage: "eye.slash")
                Label("Historia i notatki są pobierane z kalkulatora tylko na czas połączenia — nie zapisujemy ich w telefonie.", systemImage: "memorychip")
                Label("„Internet przez telefon” przekazuje zaszyfrowane dane do api.kalkmate.pl — telefon nie widzi treści zadań.", systemImage: "lock")
                Label("Kod AI zapisujemy tylko na Twoje życzenie, w pęku kluczy iOS, chroniony Face ID / Touch ID, bez kopii w iCloud.", systemImage: "faceid")
                Label("Pobrany plik oprogramowania jest usuwany po instalacji, najpóźniej po 7 dniach.", systemImage: "trash")
                Label("Hasła Wi-Fi trafiają tylko do kalkulatora.", systemImage: "wifi")
                Label("Konto KalkMate jest opcjonalne. Po zalogowaniu token sesji jest w pęku kluczy iOS, tylko na tym urządzeniu — dane konta pobieramy z kalkmate.pl na bieżąco.", systemImage: "person.crop.circle")
                Label("„Zaloguj się przez Apple” przekazuje nam tylko identyfikator Apple, e-mail (także ukryty) i — za pierwszym razem — imię.", systemImage: "apple.logo")
                Label("„Zaloguj się przez Google” przekazuje nam tylko identyfikator Google, e-mail i imię.", systemImage: "globe")
            }
            .kmRow()
            Section {
                Link(destination: Links.privacy) {
                    Label("Polityka prywatności", systemImage: "doc.text")
                }
            }
            .kmRow()
        }
        .kmList()
        .navigationTitle("Prywatność")
        .navigationBarTitleDisplayMode(.inline)
    }
}
