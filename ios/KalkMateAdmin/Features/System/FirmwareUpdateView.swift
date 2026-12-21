import SwiftUI

/// Aktualizacje firmware: flota wg wersji, nieaktualne urządzenia, kampania
/// przypomnień „zaktualizuj kalkulator” (e-mail co N dni do terminu) i kanał beta OTA.
/// API: `GET /api/admin/fw-update`, `POST /api/admin/fw-update {action: start|stop|send|setBeta|clearBeta}`.
struct FirmwareUpdateView: View {
    @Environment(APIClient.self) private var api

    @State private var overview: FwOverview?
    @State private var error: String?
    @State private var busy = false
    @State private var toast: ToastMessage?
    @State private var campaignSheet = false
    @State private var betaSheet = false
    @State private var confirmStop = false
    @State private var confirmSend = false
    @State private var confirmClearBeta = false
    @State private var showAllOutdated = false

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if let o = overview {
                summary(o)
                campaign(o)
                beta(o)
                fleet(o)
                outdated(o)
            } else if error == nil {
                HStack { Spacer(); ProgressView(); Spacer() }.padding()
            }
        }
        .navigationTitle("Aktualizacje firmware")
        .refreshable { await load() }
        .task { await load() }
        .toast($toast)
        .disabled(busy)
        .overlay { if busy { ProgressView().controlSize(.large) } }
        .systemDestinations()
        .sheet(isPresented: $campaignSheet) {
            if let o = overview {
                FwCampaignSheet(overview: o) { target, deadline, interval in
                    await post(["action": "start", "targetVersion": .string(target),
                                "deadline": .number(floor(deadline.timeIntervalSince1970 * 1000)),
                                "intervalDays": .number(Double(interval))],
                               done: "Kampania wystartowała")
                }
            }
        }
        .sheet(isPresented: $betaSheet) {
            if let o = overview {
                FwBetaSheet(overview: o) { version, notes in
                    await post(["action": "setBeta", "version": .string(version), "notes": .string(notes)],
                               done: "Beta \(version) opublikowana")
                }
            }
        }
        .confirmationDialog("Zakończyć kampanię?", isPresented: $confirmStop, titleVisibility: .visible) {
            Button("Zakończ kampanię", role: .destructive) { Task { await post(["action": "stop"], done: "Kampania zakończona") } }
        } message: {
            Text("Przypomnienia przestaną być wysyłane.")
        }
        .confirmationDialog("Wysłać przypomnienia teraz?", isPresented: $confirmSend, titleVisibility: .visible) {
            Button("Wyślij teraz") { Task { await sendNow() } }
        } message: {
            Text("E-mail dostaną tylko ci, którym minął interwał od poprzedniego przypomnienia.")
        }
        .confirmationDialog("Wyłączyć betę?", isPresented: $confirmClearBeta, titleVisibility: .visible) {
            Button("Wyłącz betę", role: .destructive) { Task { await post(["action": "clearBeta"], done: "Beta wyłączona") } }
        } message: {
            Text("Urządzenia na kanale beta zobaczą wersję stabilną.")
        }
    }

    // MARK: - Sekcje

    @ViewBuilder
    private func summary(_ o: FwOverview) -> some View {
        let upToDate = o.versions.filter { !$0.version.isEmpty && FwVersion.compare($0.version, o.stableVersion) >= 0 }
            .reduce(0) { $0 + $1.count }
        Section {
            TileGrid {
                StatTile(title: "Wersja stabilna", value: o.stableVersion.isEmpty ? "—" : o.stableVersion,
                         tone: .accent, symbol: "checkmark.seal")
                StatTile(title: "Beta", value: o.beta?.version ?? "wyłączona",
                         subtitle: o.beta != nil ? "\(Fmt.int(o.betaCount)) urządzeń na becie" : "",
                         tone: o.beta != nil ? .warning : .neutral, symbol: "testtube.2")
                StatTile(title: "Aktualne", value: Fmt.int(upToDate),
                         subtitle: "z \(Fmt.int(o.totalDevices)) urządzeń", tone: .success, symbol: "arrow.down.circle")
                StatTile(title: "Do aktualizacji", value: Fmt.int(o.outdated.count),
                         subtitle: "aktywne: \(Fmt.int(o.outdated.filter(\.active).count))",
                         tone: o.outdated.isEmpty ? .neutral : .warning, symbol: "exclamationmark.arrow.circlepath")
            }
            .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
            .listRowBackground(Color.clear)
        }
    }

    @ViewBuilder
    private func campaign(_ o: FwOverview) -> some View {
        Section {
            if let c = o.campaign {
                HStack {
                    Text("Wersja docelowa \(c.targetVersion)").font(.headline)
                    Spacer()
                    StatusBadge(text: c.active ? "Trwa" : "Zakończona", tone: c.active ? .success : .neutral)
                }
                InfoRow(label: "Termin", value: Fmt.date(c.deadline))
                InfoRow(label: "Przypomnienie co", value: Fmt.plural(c.intervalDays, "dzień", "dni", "dni"))
                InfoRow(label: "Start", value: Fmt.dateTime(c.createdAt))
                if let stopped = c.stoppedAt { InfoRow(label: "Zakończona", value: Fmt.dateTime(stopped)) }
                if let s = o.stats {
                    let pct = s.targetsAtStart > 0 ? Double(s.usersUpdated) * 100 / Double(s.targetsAtStart) : nil
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text("Zaktualizowali")
                            Spacer()
                            Text("\(Fmt.int(s.usersUpdated)) / \(Fmt.int(s.targetsAtStart)) (\(Fmt.pct(pct)))")
                                .monospacedDigit().foregroundStyle(.secondary)
                        }
                        ProgressView(value: Double(s.usersUpdated), total: Double(max(1, s.targetsAtStart)))
                            .tint(.green)
                    }
                    InfoRow(label: "Wysłane maile", value: "\(Fmt.int(s.noticesSent)) do \(Fmt.int(s.usersNotified)) os.")
                    InfoRow(label: "Wciąż nieaktualni", value: Fmt.int(s.usersOutdatedNow))
                    InfoRow(label: "Dostaną mail w najbliższym przebiegu", value: Fmt.int(s.usersDueNow))
                }
                if c.active {
                    Button { confirmSend = true } label: { Label("Wyślij przypomnienia teraz", systemImage: "paperplane") }
                    Button(role: .destructive) { confirmStop = true } label: { Label("Zakończ kampanię", systemImage: "stop.circle") }
                }
            } else {
                Text("Brak kampanii. Kampania wysyła właścicielom nieaktualnych kalkulatorów e-mail z instrukcją aktualizacji.")
                    .font(.callout).foregroundStyle(.secondary)
            }
            Button { campaignSheet = true } label: {
                Label(o.activeCampaign != nil ? "Nowa kampania (zastąpi obecną)" : "Zaktualizuj — nowa kampania",
                      systemImage: "megaphone")
            }
        } header: {
            Text("Kampania „Zaktualizuj kalkulator”")
        }
    }

    @ViewBuilder
    private func beta(_ o: FwOverview) -> some View {
        Section {
            if let b = o.beta {
                HStack {
                    Text("Beta \(b.version)").font(.headline)
                    Spacer()
                    StatusBadge(text: "Opublikowana", tone: .warning, symbol: "testtube.2")
                }
                if !b.notes.isEmpty { Text(b.notes).font(.callout).foregroundStyle(.secondary) }
                InfoRow(label: "Od", value: Fmt.dateTime(b.updatedAt))
                Button(role: .destructive) { confirmClearBeta = true } label: {
                    Label("Wyłącz betę", systemImage: "xmark.circle")
                }
            } else {
                Text("Beta wyłączona — kanał beta dostaje wersję stabilną \(o.stableVersion).")
                    .font(.callout).foregroundStyle(.secondary)
            }
            Button { betaSheet = true } label: {
                Label(o.beta == nil ? "Opublikuj betę" : "Opublikuj inną betę", systemImage: "arrow.up.circle")
            }
            .disabled(o.betaCandidates.isEmpty)
            if o.betaCandidates.isEmpty {
                Text("Brak podpisanych buildów nowszych niż \(o.stableVersion) na serwerze.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        } header: {
            Text("Kanał beta OTA")
        }
        if !o.betaDevices.isEmpty {
            Section("Urządzenia na becie (\(Fmt.int(o.betaCount)))") {
                ForEach(o.betaDevices) { d in
                    NavigationLink(value: SystemRoute.deviceId(d.deviceId)) {
                        HStack {
                            Text(SysFmt.mac(d.deviceId)).font(.subheadline.monospaced())
                            Spacer()
                            StatusBadge(text: d.firmwareVersion.isEmpty ? "FW ?" : d.firmwareVersion,
                                        tone: d.firmwareVersion == o.beta?.version ? .warning : .neutral)
                            Text(Fmt.relative(d.lastSeen)).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func fleet(_ o: FwOverview) -> some View {
        Section("Flota wg wersji") {
            ForEach(o.versions) { b in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(b.version.isEmpty ? "brak wersji" : b.version)
                            .font(.subheadline.monospaced().weight(.semibold))
                        if b.version == o.stableVersion { StatusBadge(text: "stabilna", tone: .success) }
                        if b.version == o.beta?.version { StatusBadge(text: "beta", tone: .warning) }
                        Spacer()
                        Text("\(Fmt.int(b.count)) · \(Fmt.pct(o.share(b) * 100, digits: 0))")
                            .monospacedDigit().foregroundStyle(.secondary)
                    }
                    ProgressView(value: o.share(b))
                        .tint(FwVersion.compare(b.version, o.stableVersion) >= 0 ? .green : .orange)
                    Text("sparowane: \(Fmt.int(b.paired)) · ostatnio \(Fmt.relative(b.lastSeen))")
                        .font(.caption2).foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    @ViewBuilder
    private func outdated(_ o: FwOverview) -> some View {
        if !o.outdated.isEmpty {
            let list = showAllOutdated ? o.outdated : Array(o.outdated.prefix(20))
            Section {
                ForEach(list) { d in
                    NavigationLink(value: SystemRoute.deviceId(d.deviceId)) {
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(SysFmt.mac(d.deviceId)).font(.subheadline.monospaced())
                                Spacer()
                                StatusBadge(text: d.firmwareVersion.isEmpty ? "FW ?" : d.firmwareVersion, tone: .warning)
                            }
                            Text(d.email.isEmpty ? (d.userId.isEmpty ? "Niesparowane" : d.userId) : d.email)
                                .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            HStack(spacing: 6) {
                                if !d.active { StatusBadge(text: "nieaktywne", tone: .neutral) }
                                if d.noticeCount > 0 {
                                    StatusBadge(text: "maile: \(d.noticeCount)", tone: .info, symbol: "envelope")
                                }
                                Spacer()
                                Text(Fmt.relative(d.lastSeen)).font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                if o.outdated.count > 20 && !showAllOutdated {
                    Button("Pokaż wszystkie (\(Fmt.int(o.outdated.count)))") { showAllOutdated = true }
                }
            } header: {
                Text("Nieaktualne urządzenia (\(Fmt.int(o.outdated.count)))")
            }
        }
    }

    // MARK: - Akcje

    private func load() async {
        do {
            overview = try await api.get("/api/admin/fw-update", as: FwOverview.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func post(_ body: JSON, done: String) async {
        busy = true
        defer { busy = false }
        do {
            let r = try await api.post("/api/admin/fw-update", body)
            if r["overview"].isObject { overview = FwOverview(json: r) } else { await load() }
            toast = ToastMessage(text: done)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func sendNow() async {
        busy = true
        defer { busy = false }
        do {
            let r = try await api.post("/api/admin/fw-update", ["action": "send"])
            if r["overview"].isObject { overview = FwOverview(json: r) }
            let s = FwSendResult(json: r)
            let text = s.failed > 0
                ? "Wysłano \(s.sent), błędy: \(s.failed)"
                : (s.sent > 0 ? "Wysłano \(Fmt.plural(s.sent, "przypomnienie", "przypomnienia", "przypomnień"))" : "Nikomu nie minął jeszcze interwał")
            toast = ToastMessage(text: text, isError: s.failed > 0)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}

/// Nowa kampania: wersja docelowa, termin, interwał przypomnień.
private struct FwCampaignSheet: View {
    let overview: FwOverview
    let start: (String, Date, Int) async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var target: String
    @State private var deadline: Date
    @State private var interval: Int
    @State private var saving = false

    init(overview: FwOverview, start: @escaping (String, Date, Int) async -> Void) {
        self.overview = overview
        self.start = start
        _target = State(initialValue: overview.defaultTarget.isEmpty ? overview.stableVersion : overview.defaultTarget)
        _deadline = State(initialValue: Date().addingTimeInterval(Double(max(1, overview.defaultDurationDays)) * 86_400))
        _interval = State(initialValue: max(1, min(14, overview.defaultIntervalDays)))
    }

    private var affected: Int {
        guard FwVersion.isValid(target) else { return 0 }
        return overview.versions.filter { FwVersion.compare($0.version, target) < 0 }.reduce(0) { $0 + $1.count }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Wersja docelowa (X.Y.Z)", text: $target)
                        .keyboardType(.numbersAndPunctuation)
                        .autocorrectionDisabled()
                        .font(.body.monospaced())
                } header: {
                    Text("Wersja docelowa")
                } footer: {
                    if FwVersion.isValid(target) {
                        Text("Urządzeń poniżej \(target): \(Fmt.int(affected)).")
                    } else {
                        Text("Format X.Y.Z, np. \(overview.stableVersion.isEmpty ? "2.1.8" : overview.stableVersion).")
                            .foregroundStyle(.red)
                    }
                }
                Section {
                    DatePicker("Termin", selection: $deadline,
                               in: Date().addingTimeInterval(3600)...Date().addingTimeInterval(90 * 86_400),
                               displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "pl_PL"))
                    Stepper("Przypomnienie co \(Fmt.plural(interval, "dzień", "dni", "dni"))", value: $interval, in: 1...14)
                } footer: {
                    Text("Właściciele nieaktualnych kalkulatorów dostaną e-mail co wybrany interwał, aż do terminu. Nowa kampania kończy poprzednią.")
                }
            }
            .navigationTitle("Nowa kampania")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Start") {
                        saving = true
                        Task {
                            await start(target.trimmingCharacters(in: .whitespaces), deadline, interval)
                            saving = false
                            dismiss()
                        }
                    }
                    .disabled(saving || !FwVersion.isValid(target))
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// Publikacja bety: wybór podpisanego buildu nowszego niż stabilna + opis zmian.
private struct FwBetaSheet: View {
    let overview: FwOverview
    let publish: (String, String) async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var version: String
    @State private var notes = ""
    @State private var saving = false

    init(overview: FwOverview, publish: @escaping (String, String) async -> Void) {
        self.overview = overview
        self.publish = publish
        let candidates = overview.betaCandidates.sorted { FwVersion.compare($0.version, $1.version) > 0 }
        _version = State(initialValue: candidates.first?.version ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Build", selection: $version) {
                        ForEach(overview.betaCandidates.sorted { FwVersion.compare($0.version, $1.version) > 0 }) { b in
                            Text("\(b.version) · \(SysFmt.bytes(b.size))").tag(b.version)
                        }
                    }
                } footer: {
                    Text("Tylko buildy z podpisem (.sig) i wyższe niż stabilna \(overview.stableVersion).")
                }
                Section("Opis zmian (opcjonalnie)") {
                    TextField("Co nowego w becie", text: $notes, axis: .vertical)
                        .lineLimit(3...8)
                }
            }
            .navigationTitle("Opublikuj betę")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Publikuj") {
                        saving = true
                        Task {
                            await publish(version, notes.trimmingCharacters(in: .whitespacesAndNewlines))
                            saving = false
                            dismiss()
                        }
                    }
                    .disabled(saving || version.isEmpty)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
