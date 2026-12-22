import SwiftUI

/// Szczegóły urządzenia: firmware i kanał OTA, transport (Wi-Fi / telefon BLE),
/// konto, rozwiązania, blokady (najem, AI, parowanie) i akcje jak w desktopie:
/// najem, blokada/odblokowanie AI, odpięcie, zerowanie tokenu, usunięcie, logi.
///
/// API: `GET /api/admin/devices?q=<id>` (wiersz), `PATCH /api/admin/devices?deviceId=&action=…`,
/// `DELETE /api/admin/devices?deviceId=`, `GET /api/admin/devices/{id}/logs`; kanał OTA
/// z `GET /api/admin/fw-update` (betaDevices), transport z `GET /api/admin/devices/ble-relay`.
struct DeviceDetailView: View {
    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    let deviceId: String

    @State private var device: SysDevice?
    @State private var relay: BleRelayDevice?
    @State private var relayKnown = false
    @State private var otaBeta: Bool?
    @State private var stableVersion = ""
    @State private var betaVersion = ""
    @State private var error: String?
    @State private var busy = false
    @State private var toast: ToastMessage?
    @State private var confirm: Confirm?
    @State private var rentalSheet = false
    @State private var deleteTyped = ""
    @State private var deleteSheet = false

    enum Confirm: String, Identifiable {
        case unpair, resetToken, unlockSwitch, lock
        var id: String { rawValue }
    }

    init(deviceId: String, initial: SysDevice?) {
        self.deviceId = deviceId
        _device = State(initialValue: initial)
    }

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if let d = device {
                content(d)
            } else if error == nil {
                HStack { Spacer(); ProgressView(); Spacer() }.padding()
            }
        }
        .navigationTitle(SysFmt.mac(deviceId))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .toast($toast)
        .disabled(busy)
        .overlay { if busy { ProgressView().controlSize(.large) } }
        .confirmationDialog(confirmTitle, isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }),
                            titleVisibility: .visible, presenting: confirm) { c in
            switch c {
            case .unpair:
                Button("Odepnij", role: .destructive) { Task { await patch(action: "unpair", body: nil, done: "Urządzenie odpięte") } }
            case .resetToken:
                Button("Zeruj token", role: .destructive) { Task { await patch(action: "reset_token", body: nil, done: "Token urządzenia wyzerowany") } }
            case .unlockSwitch:
                Button("Zdejmij blokadę") { Task { await patch(action: "unlock_switch", body: nil, done: "Zdjęto blokadę zmiany konta") } }
            case .lock:
                Button("Zablokuj", role: .destructive) { Task { await patch(action: "rental", body: ["rentalLocked": true], done: "Urządzenie zablokowane") } }
            }
            Button("Anuluj", role: .cancel) {}
        } message: { c in
            switch c {
            case .unpair: Text("Zeruje konto i licencję — rekord zostaje, kalkulator można sparować ponownie.")
            case .resetToken: Text("Kalkulator dostanie nowy token przy następnej rejestracji. Do tego czasu jego zapytania będą odrzucane.")
            case .unlockSwitch: Text("Kalkulator będzie można od razu przypisać do innego konta (np. kupiony z drugiej ręki, prezent). Kolejna zmiana — znów po 30 dniach.")
            case .lock: Text("Dostęp do AI zostanie zablokowany natychmiast (do odblokowania).")
            }
        }
        .sheet(isPresented: $rentalSheet) {
            if let d = device {
                DeviceRentalSheet(device: d) { until, locked in
                    var body: [String: JSON] = ["rentalLocked": .bool(locked)]
                    body["rentalUntil"] = until.map { .string(Self.endOfDayISO($0)) } ?? .null
                    await patch(action: "rental", body: .object(body), done: "Zapisano najem")
                }
            }
        }
        .sheet(isPresented: $deleteSheet) { deleteConfirm }
    }

    private var confirmTitle: String {
        switch confirm {
        case .unpair: return "Odpiąć urządzenie?"
        case .resetToken: return "Wyzerować token urządzenia?"
        case .unlockSwitch: return "Zdjąć blokadę zmiany konta?"
        case .lock: return "Zablokować urządzenie natychmiast?"
        case nil: return ""
        }
    }

    @ViewBuilder
    private func content(_ d: SysDevice) -> some View {
        let now = Date()
        Section {
            FlowLayout(spacing: 8) {
                StatusBadge(text: d.isActive(now: now) ? "Aktywne teraz" : "Nieaktywne",
                            tone: d.isActive(now: now) ? .success : .neutral,
                            symbol: d.isActive(now: now) ? "dot.radiowaves.left.and.right" : nil)
                if d.aiBlocked(now: now) {
                    StatusBadge(text: d.rentalLocked ? "AI zablokowane" : "Najem wygasł", tone: .danger, symbol: "lock.fill")
                }
                if d.pairLockedUntil != nil {
                    StatusBadge(text: "Blokada parowania", tone: .warning)
                }
                if d.switchLockedUntil != nil {
                    StatusBadge(text: "Zmiana konta zablokowana", tone: .warning)
                }
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())
        }
        Section("Urządzenie") {
            InfoRow(label: "Device ID (MAC)", value: SysFmt.mac(d.deviceId), monospaced: true, copyable: true)
            InfoRow(label: "Ostatnio", value: d.lastSeen.map { "\(Fmt.dateTime($0)) (\(Fmt.relative($0, now: now)))" } ?? "")
            InfoRow(label: "Pierwszy kontakt", value: d.firstSeen.map { Fmt.dateTime($0) } ?? "")
            InfoRow(label: "Ostatnie IP", value: d.lastIp, monospaced: true, copyable: true)
            InfoRow(label: "Token urządzenia", value: d.hasToken ? "Zapisany" : "Brak")
        }
        Section("Firmware i OTA") {
            InfoRow(label: "Wersja firmware", value: d.firmwareVersion)
            LabeledContent("Kanał OTA") {
                if let beta = otaBeta {
                    StatusBadge(text: beta ? "Beta" : "Stabilny", tone: beta ? .warning : .neutral,
                                symbol: beta ? "testtube.2" : nil)
                } else {
                    Text("—").foregroundStyle(.secondary)
                }
            }
            if !stableVersion.isEmpty {
                let target = otaBeta == true && !betaVersion.isEmpty ? betaVersion : stableVersion
                let outdated = !d.firmwareVersion.isEmpty && FwVersion.compare(d.firmwareVersion, target) < 0
                LabeledContent("Dostępna wersja") {
                    HStack(spacing: 6) {
                        Text(target)
                        if outdated { StatusBadge(text: "Do aktualizacji", tone: .warning) }
                        else if !d.firmwareVersion.isEmpty { StatusBadge(text: "Aktualne", tone: .success) }
                    }
                }
            }
        }
        Section("Łączność") {
            LabeledContent("Ostatni transport") {
                if let r = relay, !r.lastTransport.isEmpty {
                    StatusBadge(text: r.lastTransport == "ble" ? "Telefon (BLE)" : "Wi-Fi",
                                tone: r.lastTransport == "ble" ? .info : .neutral,
                                symbol: r.lastTransport == "ble" ? "iphone.radiowaves.left.and.right" : "wifi")
                } else {
                    Text(relayKnown ? "Wi-Fi" : "—").foregroundStyle(.secondary)
                }
            }
            if let r = relay {
                InfoRow(label: "Ostatnio przez telefon", value: r.lastBleRelayAt.map { Fmt.relative($0, now: now) } ?? "")
                InfoRow(label: "Aplikacja", value: BleRelayStats.appLabel(r.lastRelayApp))
            } else if relayKnown {
                Text("Nie korzystało z „Internetu przez telefon” (ostatnie 50 urządzeń z relay).")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
        Section("Konto i licencja") {
            if d.isPaired {
                if let u = d.user {
                    InfoRow(label: "E-mail", value: u.email, copyable: true)
                    if !u.name.isEmpty { InfoRow(label: "Imię", value: u.name) }
                }
                InfoRow(label: "ID konta", value: d.userId, monospaced: true, copyable: true)
            } else {
                Text("Niesparowane z kontem").foregroundStyle(.secondary)
            }
            InfoRow(label: "Licencja", value: d.licenseCode, monospaced: true, copyable: true)
            InfoRow(label: "Rozwiązania (zapytania AI)", value: Fmt.int(d.requestCount))
        }
        Section("Najem i blokady") {
            if let until = d.rentalUntil {
                InfoRow(label: d.rentalExpired(now: now) ? "Najem wygasł" : "Najem do", value: Fmt.dateTime(until))
            } else {
                InfoRow(label: "Najem", value: "Brak")
            }
            InfoRow(label: "Dostęp do AI", value: d.rentalLocked ? "Zablokowany ręcznie" : (d.rentalExpired(now: now) ? "Zablokowany (koniec najmu)" : "Aktywny"))
            if let p = d.pairLockedUntil {
                InfoRow(label: "Blokada parowania do", value: Fmt.dateTime(p))
            }
            if let s = d.switchLockedUntil {
                InfoRow(label: "Zmiana konta możliwa od", value: Fmt.dateTime(s))
                Button { confirm = .unlockSwitch } label: {
                    Label("Zdejmij blokadę zmiany konta", systemImage: "arrow.left.arrow.right")
                }
            }
            Button { rentalSheet = true } label: {
                Label("Ustaw / zmień najem", systemImage: "calendar.badge.clock")
            }
            if d.rentalLocked {
                Button {
                    Task { await patch(action: "rental", body: ["rentalLocked": false], done: "Urządzenie odblokowane") }
                } label: { Label("Odblokuj dostęp do AI", systemImage: "lock.open") }
            } else {
                Button(role: .destructive) { confirm = .lock } label: {
                    Label("Zablokuj dostęp do AI", systemImage: "lock")
                }
            }
        }
        Section("Diagnostyka") {
            NavigationLink {
                DeviceLogsView(deviceId: d.deviceId)
            } label: {
                Label("Logi kalkulatora", systemImage: "scroll")
            }
            if AdminIdentityStore.shared.identity.map({ AdminSection.captures.visible(to: $0) }) ?? false {
                NavigationLink {
                    CapturesView(device: d.deviceId)
                } label: {
                    Label("Zdjęcia z tego kalkulatora", systemImage: "camera")
                }
            }
        }
        Section {
            if d.isPaired || !d.licenseCode.isEmpty {
                Button(role: .destructive) { confirm = .unpair } label: {
                    Label("Odepnij od konta", systemImage: "person.crop.circle.badge.xmark")
                }
            }
            if d.hasToken {
                Button(role: .destructive) { confirm = .resetToken } label: {
                    Label("Zeruj token urządzenia", systemImage: "key.slash")
                }
            }
            Button(role: .destructive) {
                deleteTyped = ""
                deleteSheet = true
            } label: {
                Label("Usuń z bazy", systemImage: "trash")
            }
        } header: {
            Text("Akcje")
        } footer: {
            Text("Usunięcie kasuje rekord razem z historią rozwiązań.")
        }
    }

    private var deleteConfirm: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Rekord urządzenia \(SysFmt.mac(deviceId)) zostanie usunięty razem z historią rozwiązań. Tego nie da się cofnąć.")
                    TextField("Wpisz ostatnie 4 znaki ID", text: $deleteTyped)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .font(.body.monospaced())
                } footer: {
                    Text("Potwierdź, wpisując: \(String(deviceId.suffix(4)))")
                }
            }
            .navigationTitle("Usunąć urządzenie?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { deleteSheet = false } }
                ToolbarItem(placement: .destructiveAction) {
                    Button("Usuń", role: .destructive) {
                        deleteSheet = false
                        Task { await delete() }
                    }
                    .disabled(deleteTyped.uppercased() != String(deviceId.suffix(4)).uppercased())
                }
            }
        }
        .presentationDetents([.medium])
    }

    // MARK: - Dane

    private func load() async {
        await loadRow()
        await loadExtras()
    }

    private func loadRow() async {
        do {
            let list: SysDeviceList = try await api.get("/api/admin/devices?q=\(enc(deviceId))&limit=20")
            let wanted = deviceId.uppercased()
            if let d = list.devices.first(where: { $0.deviceId.uppercased() == wanted }) {
                device = d
                error = nil
            } else if device == nil {
                error = "Nie znaleziono urządzenia \(deviceId)."
            }
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    /// Kanał OTA i transport — z innych endpointów; brak uprawnień = „—” bez błędu.
    private func loadExtras() async {
        let wanted = deviceId.uppercased()
        if let fw: FwOverview = try? await api.get("/api/admin/fw-update") {
            stableVersion = fw.stableVersion
            betaVersion = fw.beta?.version ?? ""
            // Lista betaDevices jest ucięta do 50 — poza nią nie wiemy na pewno.
            let onBeta = fw.betaDevices.contains { $0.deviceId.uppercased() == wanted }
            otaBeta = onBeta ? true : (fw.betaCount <= fw.betaDevices.count ? false : nil)
        }
        if let r: BleRelayStats = try? await api.get("/api/admin/devices/ble-relay") {
            relay = r.devices.first { $0.deviceId.uppercased() == wanted }
            relayKnown = true
        }
    }

    private func patch(action: String, body: JSON?, done: String) async {
        busy = true
        defer { busy = false }
        do {
            let path = "/api/admin/devices?deviceId=\(enc(deviceId))&action=\(action)"
            _ = try await api.patch(path, body ?? .object([:]))
            toast = ToastMessage(text: done)
            await loadRow()
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func delete() async {
        busy = true
        defer { busy = false }
        do {
            _ = try await api.delete("/api/admin/devices?deviceId=\(enc(deviceId))")
            dismiss()
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    /// Data → koniec dnia (czas lokalny) jako ISO UTC — jak `end_of_day_iso` w desktopie.
    static func endOfDayISO(_ day: Date) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let end = cal.date(bySettingHour: 23, minute: 59, second: 59, of: day) ?? day
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: end)
    }
}

/// Edycja najmu: data końca (opcjonalna) + blokada AI.
private struct DeviceRentalSheet: View {
    let device: SysDevice
    let save: (Date?, Bool) async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var hasEnd: Bool
    @State private var end: Date
    @State private var locked: Bool
    @State private var saving = false

    init(device: SysDevice, save: @escaping (Date?, Bool) async -> Void) {
        self.device = device
        self.save = save
        _hasEnd = State(initialValue: device.rentalUntil != nil)
        _end = State(initialValue: device.rentalUntil ?? Calendar.current.date(byAdding: .month, value: 1, to: Date()) ?? Date())
        _locked = State(initialValue: device.rentalLocked)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Data końca najmu", isOn: $hasEnd)
                    if hasEnd {
                        DatePicker("Koniec", selection: $end, displayedComponents: .date)
                            .environment(\.locale, Locale(identifier: "pl_PL"))
                    }
                } footer: {
                    Text("Po tym dniu (23:59) kalkulator traci dostęp do AI. Bez daty — najem bezterminowy.")
                }
                Section {
                    Toggle("Zablokuj dostęp do AI teraz", isOn: $locked)
                }
            }
            .navigationTitle("Najem \(SysFmt.mac(device.deviceId))")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Zapisz") {
                        saving = true
                        Task {
                            await save(hasEnd ? end : nil, locked)
                            saving = false
                            dismiss()
                        }
                    }
                    .disabled(saving)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// Dziennik zdarzeń kalkulatora (start, Wi-Fi, kamera…) — `GET /api/admin/devices/{id}/logs`.
struct DeviceLogsView: View {
    @Environment(APIClient.self) private var api
    let deviceId: String

    @State private var logs: [SysDeviceLog] = []
    @State private var loaded = false
    @State private var error: String?
    @State private var query = ""

    private var shown: [SysDeviceLog] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !q.isEmpty else { return logs }
        return logs.filter { "\($0.tag) \($0.message)".lowercased().contains(q) }
    }

    var body: some View {
        List {
            if let error {
                ErrorBanner(message: "Nie udało się pobrać logów: \(error)") { Task { await load() } }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            if !loaded {
                HStack { Spacer(); ProgressView("Ładowanie logów…"); Spacer() }.padding()
            } else if logs.isEmpty && error == nil {
                ContentUnavailableView("Brak logów", systemImage: "scroll",
                                       description: Text("Kalkulator jeszcze nic nie zgłosił (albo ma firmware bez dziennika zdarzeń)."))
            }
            ForEach(shown) { e in
                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        Text(e.tag.isEmpty ? "—" : e.tag)
                            .font(.caption.monospaced().weight(.semibold))
                            .foregroundStyle(Color.accentColor)
                        Spacer()
                        Text(Fmt.shortDateTime(e.receivedAt ?? e.deviceTs))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    Text(e.message)
                        .font(.callout.monospaced())
                        .textSelection(.enabled)
                }
            }
        }
        .navigationTitle("Logi")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, prompt: "Filtruj logi")
        .toolbar {
            if !logs.isEmpty {
                ToolbarItem(placement: .primaryAction) {
                    ShareLink(item: exportText) {
                        Label("Udostępnij", systemImage: "square.and.arrow.up")
                    }
                }
            }
        }
        .refreshable { await load() }
        .task { await load() }
    }

    private var exportText: String {
        logs.map { "\(Fmt.dateTime($0.receivedAt ?? $0.deviceTs))\t\($0.tag)\t\($0.message)" }
            .joined(separator: "\n")
    }

    private func load() async {
        do {
            logs = SysDeviceLog.list(try await api.get("/api/admin/devices/\(enc(deviceId))/logs"))
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        loaded = true
    }
}
