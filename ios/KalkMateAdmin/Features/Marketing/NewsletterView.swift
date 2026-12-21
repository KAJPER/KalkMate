import SwiftUI

/// Newsletter — historia kampanii z postępem wysyłki (odświeżanie co kilka sekund, gdy coś
/// się wysyła), zatrzymanie / wznowienie / ponowienie nieudanych, lista błędów i „Użyj ponownie”.
/// Nowa kampania: `NewsletterComposeView`; odbiorcy i wypisy: `NewsletterRecipientsView`.
/// API: `GET /api/admin/newsletter/campaigns`, `GET|POST /api/admin/newsletter/campaigns/{id}`.
struct NewsletterView: View {
    @Environment(APIClient.self) private var api

    @State private var campaigns: [NewsletterCampaign] = []
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var toast: ToastMessage?
    @State private var busyId: String?
    @State private var failures: FailuresSheet?
    @State private var composeSeed: NewsletterContent?
    @State private var composing = AdminSection.newsletter.demoSubscreen == "nowa"
    @State private var confirmStop: NewsletterCampaign?

    struct FailuresSheet: Identifiable {
        let campaign: NewsletterCampaign
        let failures: [NewsletterFailure]
        var id: String { campaign.id }
    }

    private var anyRunning: Bool { campaigns.contains { $0.running } }

    var body: some View {
        List {
            Section {
                Button {
                    composeSeed = nil
                    composing = true
                } label: {
                    Label("Nowa kampania", systemImage: "square.and.pencil").font(.body.weight(.semibold))
                }
                NavigationLink {
                    NewsletterRecipientsView()
                } label: {
                    Label("Odbiorcy i wypisani", systemImage: "person.2")
                }
            }
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if campaigns.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView("Jeszcze nic nie wysłano", systemImage: "envelope.open",
                                               description: Text("Utwórz pierwszą kampanię — najpierw wyślij test do siebie."))
                    }
                }
                ForEach(campaigns) { c in
                    CampaignRow(campaign: c, busy: busyId == c.id)
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            if c.canStop {
                                Button { confirmStop = c } label: { Label("Zatrzymaj", systemImage: "pause.fill") }.tint(.orange)
                            } else if c.canResume {
                                Button { Task { await act(c, "resume") } } label: { Label("Wznów", systemImage: "play.fill") }.tint(.green)
                            }
                        }
                        .swipeActions(edge: .leading) {
                            Button { Task { await reuse(c) } } label: { Label("Użyj ponownie", systemImage: "doc.on.doc") }.tint(.blue)
                        }
                        .contextMenu { menu(c) }
                }
            } header: {
                Text("Historia wysyłek")
            } footer: {
                Text("Maile idą po kolei w tle (kilka sekund przerwy) — możesz zamknąć aplikację. Wypisani są pomijani automatycznie.")
            }
        }
        .navigationTitle("Newsletter")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                if loading { ProgressView() } else {
                    Button { Task { await load() } } label: { Label("Odśwież", systemImage: "arrow.clockwise") }
                }
            }
        }
        .navigationDestination(isPresented: $composing) {
            NewsletterComposeView(seed: composeSeed) { await load() }
        }
        .refreshable { await load() }
        .task { await load() }
        .task(id: anyRunning) {
            // Postęp wysyłki: odpytywanie co 4 s, tylko gdy coś się wysyła.
            guard anyRunning else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                if Task.isCancelled { break }
                await load(quiet: true)
            }
        }
        .sheet(item: $failures) { f in failuresSheet(f) }
        .confirmationDialog("Zatrzymać wysyłkę?", isPresented: Binding(get: { confirmStop != nil }, set: { if !$0 { confirmStop = nil } }),
                            titleVisibility: .visible, presenting: confirmStop) { c in
            Button("Zatrzymaj", role: .destructive) { Task { await act(c, "stop") } }
        } message: { c in
            Text("„\(c.subject)” — wysłano \(c.sent) z \(c.total). Możesz wznowić później; nikt nie dostanie maila dwa razy.")
        }
        .toast($toast)
    }

    @ViewBuilder private func menu(_ c: NewsletterCampaign) -> some View {
        if c.canStop {
            Button { confirmStop = c } label: { Label("Zatrzymaj", systemImage: "pause") }
        }
        if c.canResume {
            Button { Task { await act(c, "resume") } } label: { Label("Wznów", systemImage: "play") }
        }
        if c.failed > 0 {
            Button { Task { await showFailures(c) } } label: { Label("Błędy (\(c.failed))", systemImage: "exclamationmark.triangle") }
            Button { Task { await act(c, "retry_failed") } } label: { Label("Ponów nieudane", systemImage: "arrow.clockwise") }
        }
        Button { Task { await reuse(c) } } label: { Label("Użyj ponownie", systemImage: "doc.on.doc") }
    }

    private func failuresSheet(_ f: FailuresSheet) -> some View {
        NavigationStack {
            List {
                if f.failures.isEmpty {
                    Text("Brak szczegółów błędów.").foregroundStyle(.secondary)
                }
                ForEach(f.failures) { x in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(x.email).font(.subheadline.weight(.medium)).textSelection(.enabled)
                        Text(x.error).font(.caption.monospaced()).foregroundStyle(.red)
                    }
                }
                if !f.failures.isEmpty {
                    Section {
                        Button {
                            failures = nil
                            Task { await act(f.campaign, "retry_failed") }
                        } label: {
                            Label("Ponów wysyłkę do nieudanych", systemImage: "arrow.clockwise")
                        }
                    } footer: {
                        Text("Nieudani odbiorcy (poza wypisanymi) wracają do kolejki i kampania wznawia wysyłkę.")
                    }
                }
            }
            .navigationTitle("Nieudane adresy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Gotowe") { failures = nil } }
            }
        }
        .presentationDetents([.medium, .large])
    }

    // MARK: - API

    private func load(quiet: Bool = false) async {
        if !quiet { loading = true }
        defer { if !quiet { loading = false } }
        do {
            campaigns = try await api.get("/api/admin/newsletter/campaigns", as: NewsletterCampaignsResponse.self).campaigns
            error = nil
        } catch is CancellationError {
        } catch {
            if !quiet || campaigns.isEmpty { self.error = APIError.describe(error) }
        }
        loadedOnce = true
    }

    private func act(_ c: NewsletterCampaign, _ action: String) async {
        busyId = c.id
        defer { busyId = nil }
        var requeued: Int?
        let label: String? = action == "stop" ? "Zatrzymano wysyłkę" : action == "resume" ? "Wznowiono wysyłkę" : nil
        let ok = await mkRun($toast, success: label) {
            let r = try await api.post("/api/admin/newsletter/campaigns/\(enc(c.id))", ["action": .string(action)])
            requeued = r["requeued"].int
        }
        if ok, action == "retry_failed" {
            toast = ToastMessage(text: "Ponowiono: \(Fmt.plural(requeued ?? 0, "adres", "adresy", "adresów")) w kolejce")
        }
        await load(quiet: true)
    }

    private func showFailures(_ c: NewsletterCampaign) async {
        busyId = c.id
        defer { busyId = nil }
        do {
            let d = try await api.get("/api/admin/newsletter/campaigns/\(enc(c.id))", as: NewsletterCampaignDetail.self)
            failures = FailuresSheet(campaign: c, failures: d.failures)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func reuse(_ c: NewsletterCampaign) async {
        busyId = c.id
        defer { busyId = nil }
        do {
            let d = try await api.get("/api/admin/newsletter/campaigns/\(enc(c.id))", as: NewsletterCampaignDetail.self)
            composeSeed = d.content
            composing = true
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}

private struct CampaignRow: View {
    let campaign: NewsletterCampaign
    var busy = false

    var body: some View {
        let c = campaign
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(c.subject).font(.subheadline.weight(.semibold)).lineLimit(2)
                Spacer()
                if busy { ProgressView().controlSize(.small) }
            }
            FlowLayout(spacing: 6) {
                StatusBadge(text: c.badge.0, tone: c.badge.1)
                Text(Fmt.dateTime(c.createdAt)).font(.caption).foregroundStyle(.secondary)
            }
            ProgressView(value: c.progress)
                .tint(c.status == "done" ? .green : .accentColor)
            HStack {
                Text("\(Fmt.int(c.sent)) / \(Fmt.int(c.total)) wysłanych")
                if c.failed > 0 { Text("· \(Fmt.int(c.failed)) nieudanych").foregroundStyle(.red) }
                Spacer()
                Text(Fmt.pct(c.progress * 100, digits: 0))
            }
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
            if !c.pauseReason.isEmpty && c.status != "done" {
                Label(c.pauseReason, systemImage: "pause.circle").font(.caption).foregroundStyle(.orange)
            }
        }
        .padding(.vertical, 3)
        .accessibilityElement(children: .combine)
    }
}
