import KMProto
import SwiftUI

/// Sieci Wi-Fi kalkulatora (9.5): lista zapisanych (bez haseł), dodawanie, usuwanie, skan.
struct WifiView: View {
    @Environment(AppModel.self) private var model
    @State private var nets: [WifiNetwork] = []
    @State private var maxNets = 8
    @State private var aps: [AccessPoint] = []
    @State private var scanning = false
    @State private var loading = true
    @State private var error: String?
    @State private var adding: AddTarget?

    struct AddTarget: Identifiable {
        var ssid: String
        var auth: String
        var id: String { ssid + auth }
    }

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) }.listRowBackground(Color.clear)
            }
            Section {
                if loading { LoadingRow() }
                ForEach(nets) { n in
                    HStack {
                        Image(systemName: "wifi").foregroundStyle(n.idx == 0 ? Color.kmLime : Color.kmMuted)
                            .accessibilityHidden(true)
                        Text(verbatim: n.ssid)
                        Spacer()
                        if n.idx == 0 { Text("ostatnio używana").font(.caption).foregroundStyle(Color.kmMuted) }
                    }
                    .swipeActions {
                        Button(role: .destructive) { Task { await forget(n) } } label: { Label("Usuń", systemImage: "trash") }
                    }
                }
                if !loading && nets.isEmpty {
                    Text("Brak zapisanych sieci.").foregroundStyle(Color.kmMuted)
                }
            } header: { KMHeader {
                Text(L("Zapisane w kalkulatorze (%d/%d)", nets.count, maxNets))
            }} footer: { KMFooter {
                Text("Hasła są zapisywane tylko w kalkulatorze — aplikacja ich nie przechowuje i nie może odczytać.")
            }}
            .kmRow()

            Section {
                Button {
                    Task { await scan() }
                } label: {
                    HStack {
                        Label(scanning ? L("Skanowanie…") : L("Skanuj sieci w pobliżu kalkulatora"), systemImage: "magnifyingglass")
                        if scanning { Spacer(); ProgressView().tint(.kmLime) }
                    }
                }
                .disabled(scanning)
                ForEach(aps) { ap in
                    Button {
                        adding = AddTarget(ssid: ap.ssid, auth: ap.auth)
                    } label: {
                        HStack(spacing: 12) {
                            SignalBars(rssi: ap.rssi)
                            Text(verbatim: ap.ssid).foregroundStyle(Color.kmText)
                            Spacer()
                            if ap.saved == true { Image(systemName: "checkmark").foregroundStyle(Color.kmLime) }
                            if ap.auth != "open" { Image(systemName: "lock.fill").font(.caption).foregroundStyle(Color.kmMuted) }
                        }
                    }
                    .accessibilityLabel(L("%@, sygnał %d dBm%@", ap.ssid, ap.rssi, ap.auth == "open" ? "" : L(", zabezpieczona")))
                }
                Button { adding = AddTarget(ssid: "", auth: "wpa2") } label: {
                    Label("Dodaj sieć ręcznie", systemImage: "plus")
                }
            } header: { KMHeader {
                Text("Dodaj sieć")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Sieci Wi-Fi")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.canUse) {
            guard model.canUse else { return }
            await load()
            if model.demoScreen == "wifi" { await scan() }
        }
        .refreshable { await load() }
        .sheet(item: $adding) { t in
            AddWifiSheet(initialSSID: t.ssid, open: t.auth == "open") { await load() }
        }
    }

    private func load() async {
        guard model.requireUnlocked() else { loading = false; return }
        do {
            let r = try await model.run { try await $0.call(WifiListResponse.self, "wifi.list") }
            nets = r.nets
            maxNets = r.max ?? 8
            error = nil
        } catch { self.error = ErrorText.describe(error) }
        loading = false
    }

    private func scan() async {
        scanning = true
        defer { scanning = false }
        do {
            aps = try await model.run { try await $0.call(WifiScanResponse.self, "wifi.scan", ["max": 20]) }.aps
            error = nil
        } catch { self.error = ErrorText.describe(error) }
    }

    private func forget(_ n: WifiNetwork) async {
        do {
            _ = try await model.run { try await $0.call("wifi.forget", ["idx": .num(n.idx)]) }
            await load()
        } catch { self.error = ErrorText.describe(error) }
    }
}

struct SignalBars: View {
    let rssi: Int
    var level: Int { rssi > -55 ? 3 : rssi > -67 ? 2 : rssi > -78 ? 1 : 0 }
    var body: some View {
        Image(systemName: "wifi", variableValue: Double(level + 1) / 4)
            .foregroundStyle(Color.kmLime)
            .accessibilityHidden(true)
    }
}

private struct AddWifiSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var ssid: String
    let open: Bool
    let done: () async -> Void
    @State private var pass = ""
    @State private var test = true
    @State private var busy = false
    @State private var error: String?
    @State private var result: String?

    init(initialSSID: String, open: Bool, done: @escaping () async -> Void) {
        _ssid = State(initialValue: initialSSID)
        self.open = open
        self.done = done
    }

    var valid: Bool { Validation.isValidSSID(ssid) && Validation.isValidWifiPassword(pass) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Nazwa sieci (SSID)", text: $ssid)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !open {
                        SecureField("Hasło", text: $pass)
                            .textContentType(.password)
                    }
                    Toggle("Sprawdź połączenie po zapisaniu", isOn: $test).tint(.kmLime)
                } footer: { KMFooter {
                    if !pass.isEmpty && !Validation.isValidWifiPassword(pass) {
                        Text("Hasło: 8–63 znaki ASCII albo 64 znaki szesnastkowe.").foregroundStyle(Color.kmWarn)
                    } else {
                        Text("Kalkulator obsługuje tylko sieci 2,4 GHz.")
                    }
                }}
                .kmRow()
                if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
                if let result { Section { Text(result) }.kmRow() }
            }
            .kmList()
            .navigationTitle("Dodaj sieć")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView().tint(.kmLime) } else {
                        Button("Zapisz") { Task { await save() } }.disabled(!valid)
                    }
                }
            }
        }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            let r = try await model.run {
                try await $0.call(WifiAddResponse.self, "wifi.add",
                                  ["ssid": .string(ssid), "pass": .string(pass), "test": .bool(test)],
                                  timeout: test ? 30 : 5)
            }
            pass = ""
            await done()
            if test, r.connected == false {
                result = L("Zapisano, ale kalkulator nie połączył się z siecią (kod %d). Sprawdź hasło.", r.reason ?? 0)
            } else {
                dismiss()
            }
        } catch { self.error = ErrorText.describe(error) }
    }
}
