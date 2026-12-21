import SwiftUI

/// Mailing (tylko właściciel) — trzy zakładki jak w desktopie: automatyczne maile (flow:
/// włącz / wyłącz, statystyki, przychód, podgląd per język, test), szkice newslettera z MCP
/// (zatwierdź / odrzuć / popraw) i połączenia MCP (aplikacje, zgody, dziennik).
/// API: `GET|POST /api/admin/mailing`, `/api/admin/mcp/*`.
struct MailingView: View {
    enum Tab: String, CaseIterable { case flows = "Automatyczne", drafts = "Szkice z MCP", mcp = "Połączenia MCP" }

    @State private var tab: Tab = {
        switch AdminSection.mailing.demoSubscreen {
        case "szkice": return .drafts
        case "mcp": return .mcp
        default: return .flows
        }
    }()

    var body: some View {
        VStack(spacing: 0) {
            Picker("Zakładka", selection: $tab) {
                ForEach(Tab.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal)
            .padding(.vertical, 8)
            switch tab {
            case .flows: MailFlowsList()
            case .drafts: McpDraftsList()
            case .mcp: McpConnectionsView()
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Mailing")
        .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Automatyczne maile

private struct MailFlowsList: View {
    @Environment(APIClient.self) private var api

    @State private var data: MailFlowsResponse?
    @State private var loading = false
    @State private var error: String?
    @State private var toast: ToastMessage?
    @State private var toggling: String?
    @State private var confirmEnable: MailFlow?

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if let d = data {
                Section {
                    TileGrid {
                        StatTile(title: "Włączone", value: "\(d.enabledCount) / \(d.flows.count)", subtitle: "automatyczne maile", symbol: "power")
                        StatTile(title: "Wysłane (30 dni)", value: Fmt.int(d.sent30), subtitle: d.failed30 > 0 ? "błędy: \(d.failed30)" : "bez błędów",
                                 tone: d.failed30 > 0 ? .warning : .neutral, symbol: "paperplane")
                        StatTile(title: "Przychód z maili (30 dni)", value: d.revenue30.text,
                                 subtitle: Fmt.plural(d.orders30, "zamówienie", "zamówienia", "zamówień"), tone: .success, symbol: "banknote")
                        StatTile(title: "Zamówienia z maili (90 dni)", value: Fmt.int(d.orders90),
                                 subtitle: "\(d.revenue90.text) · last-touch utm_campaign", symbol: "cart")
                    }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }
                Section {
                    if d.flows.isEmpty {
                        ContentUnavailableView("Brak automatycznych maili", systemImage: "paperplane",
                                               description: Text("Serwer nie ma jeszcze zarejestrowanych flow."))
                    }
                    ForEach(d.flows) { f in
                        HStack(spacing: 12) {
                            NavigationLink {
                                MailFlowDetailView(flow: f)
                            } label: {
                                MailFlowRow(flow: f)
                            }
                            Toggle("Włączony", isOn: Binding(get: { f.enabled }, set: { on in
                                if on { confirmEnable = f } else { Task { await toggle(f, false) } }
                            }))
                            .labelsHidden()
                            .disabled(toggling != nil)
                        }
                    }
                } header: {
                    Text("Automatyczne maile")
                } footer: {
                    Text("Przychód: opłacone zamówienia, których ostatnie wejście miało utm_campaign = id maila. Dotknij maila, by zobaczyć podgląd i wysłać test.")
                }
            } else if loading || error == nil {
                HStack { Spacer(); ProgressView("Ładowanie automatycznych maili…"); Spacer() }.padding()
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .confirmationDialog("Włączyć „\(confirmEnable?.name ?? "")”?", isPresented: Binding(get: { confirmEnable != nil }, set: { if !$0 { confirmEnable = nil } }),
                            titleVisibility: .visible, presenting: confirmEnable) { f in
            Button("Włącz") { Task { await toggle(f, true) } }
        } message: { f in
            Text("Serwer zacznie automatycznie wysyłać ten mail klientom (sprawdza co godzinę). "
                 + (f.isMarketing ? "Mail marketingowy — pójdzie tylko do osób z aktywną zgodą, z linkiem wypisu." : "Mail serwisowy (transakcyjny)."))
        }
        .toast($toast)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            data = try await api.get("/api/admin/mailing", as: MailFlowsResponse.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func toggle(_ f: MailFlow, _ on: Bool) async {
        toggling = f.id
        defer { toggling = nil }
        let ok = await mkRun($toast, success: on ? "Mail włączony" : "Mail wyłączony") {
            _ = try await api.post("/api/admin/mailing", ["action": "toggle", "flowId": .string(f.id), "enabled": .bool(on)])
        }
        if ok, let i = data?.flows.firstIndex(where: { $0.id == f.id }) {
            data?.flows[i].enabled = on
        }
        await load()
    }
}

struct MailFlowCategoryBadge: View {
    let flow: MailFlow
    var body: some View {
        StatusBadge(text: flow.isMarketing ? "marketing" : "transakcyjny", tone: flow.isMarketing ? .accent : .info)
    }
}

private struct MailFlowRow: View {
    let flow: MailFlow

    var body: some View {
        let f = flow
        VStack(alignment: .leading, spacing: 4) {
            Text(f.name).font(.subheadline.weight(.semibold)).lineLimit(2)
            HStack(spacing: 6) {
                MailFlowCategoryBadge(flow: f)
                if !f.automatic { StatusBadge(text: "ręczny", tone: .neutral) }
                if f.failed30d > 0 { StatusBadge(text: "\(f.failed30d) bł.", tone: .danger) }
            }
            Text("Wysłane 7/30/∑: \(f.sent7d) / \(f.sent30d) / \(f.sentTotal) · \(Fmt.relative(f.lastSentAt))")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)
            if let r = f.revenue30, r.orders > 0 || !(f.revenue90?.amount.values.isEmpty ?? true) {
                Text("Przychód 30 dni: \(r.amount.text) · \(r.orders) zam.")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.green)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
