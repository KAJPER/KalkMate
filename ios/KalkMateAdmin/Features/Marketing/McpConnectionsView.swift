import SwiftUI

/// Mailing → „Połączenia MCP”: adres konektora dla claude.ai, zakresy i narzędzia,
/// połączone aplikacje (klienci OAuth) z ich zgodami, odłączanie / unieważnianie
/// (pojedynczo i awaryjnie wszystko) oraz dziennik wywołań z filtrem i stronicowaniem.
/// API: `GET /api/admin/mcp/status`, `GET|DELETE /api/admin/mcp/clients[?all=1]`,
/// `DELETE /api/admin/mcp/clients/{id}`, `DELETE /api/admin/mcp/grants/{familyId}`,
/// `GET /api/admin/mcp/audit?limit=&before=&tool=`.
struct McpConnectionsView: View {
    private static let auditPage = 100

    @Environment(APIClient.self) private var api

    @State private var status: McpStatus?
    @State private var clients: [McpClient] = []
    @State private var audit: [McpAuditEntry] = []
    @State private var nextBefore: Int?
    @State private var toolFilter = ""
    @State private var error: String?
    @State private var auditError: String?
    @State private var loading = false
    @State private var loadingMore = false
    @State private var busy = false
    @State private var showTools = false
    @State private var toast: ToastMessage?
    @State private var pendingRevoke: Revoke?

    enum Revoke: Identifiable {
        case client(McpClient)
        case grant(McpGrant, clientName: String)
        case all

        var id: String {
            switch self {
            case .client(let c): return "c:\(c.id)"
            case .grant(let g, _): return "g:\(g.familyId)"
            case .all: return "all"
            }
        }

        var title: String {
            switch self {
            case .client(let c): return "Odłączyć „\(c.name)”?"
            case .grant: return "Unieważnić zgodę?"
            case .all: return "Unieważnić wszystkie tokeny MCP?"
            }
        }

        var message: String {
            switch self {
            case .client: return "Aplikacja zostanie odłączona, a wszystkie jej tokeny unieważnione. Claude będzie musiał połączyć się od nowa i przejść zgodę."
            case .grant(_, let name): return "Wszystkie tokeny tego połączenia (\(name)) przestaną działać. Aplikacja zostaje zarejestrowana."
            case .all: return "Awaryjnie: każda połączona aplikacja straci dostęp natychmiast."
            }
        }

        var button: String {
            switch self {
            case .client: return "Odłącz"
            case .grant: return "Unieważnij"
            case .all: return "Unieważnij wszystko"
            }
        }
    }

    private var anyActive: Bool { clients.contains { !$0.isRevoked && $0.activeGrants > 0 } }

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            connectorSection
            clientsSection
            auditSection
        }
        .refreshable { await load() }
        .task { await load() }
        .task(id: toolFilter) {
            if !toolFilter.isEmpty { try? await Task.sleep(for: .milliseconds(400)) }
            if Task.isCancelled { return }
            await loadAudit(reset: true)
        }
        .confirmationDialog(pendingRevoke?.title ?? "", isPresented: Binding(get: { pendingRevoke != nil }, set: { if !$0 { pendingRevoke = nil } }),
                            titleVisibility: .visible, presenting: pendingRevoke) { r in
            Button(r.button, role: .destructive) { Task { await revoke(r) } }
        } message: { r in
            Text(r.message)
        }
        .toast($toast)
    }

    // MARK: - Konektor

    @ViewBuilder private var connectorSection: some View {
        Section {
            if let s = status {
                VStack(alignment: .leading, spacing: 4) {
                    Text(s.connectorURL).font(.callout.monospaced()).textSelection(.enabled)
                    Text("Wklej ten adres w claude.ai → Ustawienia → Konektory → Dodaj własny.").font(.caption).foregroundStyle(.secondary)
                }
                Button {
                    UIPasteboard.general.string = s.connectorURL
                    toast = ToastMessage(text: "Skopiowano adres konektora")
                } label: { Label("Kopiuj adres", systemImage: "doc.on.doc") }
                if !s.testEmail.isEmpty { InfoRow(label: "Testy newslettera idą na", value: s.testEmail) }
                DisclosureGroup("Narzędzia (\(s.tools.count)) i zakresy", isExpanded: $showTools) {
                    ForEach(s.scopes, id: \.0) { scope in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(scope.0).font(.caption.monospaced().weight(.semibold))
                            Text(scope.1).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    ForEach(s.tools) { t in
                        HStack {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(t.title.isEmpty ? t.name : t.title).font(.subheadline)
                                Text("\(t.name) · \(t.scope)").font(.caption2.monospaced()).foregroundStyle(.secondary)
                            }
                            Spacer()
                            StatusBadge(text: t.readOnly ? "odczyt" : "zapis", tone: t.readOnly ? .info : .warning)
                        }
                    }
                    ForEach(s.allowedRedirects, id: \.self) { r in
                        Text(r).font(.caption2.monospaced()).foregroundStyle(.secondary)
                    }
                }
            } else if loading {
                HStack { Spacer(); ProgressView(); Spacer() }
            }
        } header: {
            Text("Konektor dla claude.ai")
        }
    }

    // MARK: - Aplikacje

    @ViewBuilder private var clientsSection: some View {
        Section {
            if clients.isEmpty && !loading {
                Text("Żadna aplikacja nie jest połączona.").foregroundStyle(.secondary)
            }
            ForEach(clients) { c in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(c.name).font(.subheadline.weight(.semibold))
                        Spacer()
                        if c.isRevoked {
                            StatusBadge(text: "odłączona", tone: .neutral)
                        } else {
                            StatusBadge(text: Fmt.plural(c.activeGrants, "aktywna zgoda", "aktywne zgody", "aktywnych zgód"),
                                        tone: c.activeGrants > 0 ? .success : .neutral)
                        }
                    }
                    Text("Połączona \(Fmt.date(c.createdAt)) · ostatnio \(Fmt.relative(c.lastUsedAt))")
                        .font(.caption).foregroundStyle(.secondary)
                    ForEach(c.redirectUris, id: \.self) { u in
                        Text(u).font(.caption2.monospaced()).foregroundStyle(.secondary).lineLimit(1)
                    }
                    ForEach(c.grants) { g in
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(g.scope).font(.caption.monospaced()).lineLimit(2)
                                Text("od \(Fmt.date(g.createdAt)) · użyta \(Fmt.relative(g.lastUsedAt)) · wygasa \(Fmt.date(g.refreshExpiresAt))")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if g.active && !c.isRevoked {
                                Button("Unieważnij") { pendingRevoke = .grant(g, clientName: c.name) }
                                    .buttonStyle(.bordered)
                                    .controlSize(.mini)
                                    .tint(.red)
                                    .disabled(busy)
                            } else {
                                StatusBadge(text: "nieaktywna", tone: .neutral)
                            }
                        }
                        .padding(8)
                        .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8))
                    }
                }
                .padding(.vertical, 2)
                .swipeActions(edge: .trailing) {
                    if !c.isRevoked {
                        Button(role: .destructive) { pendingRevoke = .client(c) } label: { Label("Odłącz", systemImage: "powerplug") }
                    }
                }
            }
            if anyActive {
                Button(role: .destructive) { pendingRevoke = .all } label: {
                    Label("Unieważnij wszystko", systemImage: "nosign")
                }
                .disabled(busy)
            }
        } header: {
            Text("Połączone aplikacje")
        } footer: {
            Text("Przesuń aplikację w lewo, by ją odłączyć.")
        }
    }

    // MARK: - Dziennik

    @ViewBuilder private var auditSection: some View {
        Section {
            TextField("Filtr narzędzia, np. newsletter", text: $toolFilter)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if let auditError {
                Label(auditError, systemImage: "exclamationmark.triangle").foregroundStyle(.red).font(.callout)
            }
            if audit.isEmpty && auditError == nil {
                Text(toolFilter.isEmpty ? "Brak wpisów." : "Brak wpisów dla tego narzędzia.").foregroundStyle(.secondary)
            }
            ForEach(audit) { e in
                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        Text(e.tool).font(.caption.monospaced().weight(.semibold))
                        StatusBadge(text: e.status, tone: e.tone)
                        Spacer()
                        Text(Fmt.shortDateTime(e.at)).font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                    }
                    if !e.message.isEmpty { Text(e.message).font(.caption) }
                    HStack(spacing: 8) {
                        if !e.clientName.isEmpty { Text(e.clientName) }
                        if let ms = e.durationMs { Text(ms >= 1000 ? "\(Fmt.decimal(ms / 1000)) s" : "\(Int(ms)) ms") }
                    }
                    .font(.caption2).foregroundStyle(.secondary)
                    if !e.args.isEmpty {
                        Text(e.args).font(.caption2.monospaced()).foregroundStyle(.secondary).lineLimit(3).textSelection(.enabled)
                    }
                }
                .accessibilityElement(children: .combine)
            }
            if let before = nextBefore, audit.count >= Self.auditPage {
                Button {
                    Task { await loadAudit(reset: false, before: before) }
                } label: {
                    HStack { Text(loadingMore ? "Ładuję…" : "Załaduj starsze"); if loadingMore { ProgressView() } }
                }
                .disabled(loadingMore)
            }
        } header: {
            Text("Dziennik wywołań")
        }
    }

    // MARK: - API

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            status = try await api.get("/api/admin/mcp/status", as: McpStatus.self)
            clients = try await api.get("/api/admin/mcp/clients", as: McpClientsResponse.self).clients
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        await loadAudit(reset: true)
    }

    private func loadAudit(reset: Bool, before: Int? = nil) async {
        var path = "/api/admin/mcp/audit?limit=\(Self.auditPage)"
        if let before { path += "&before=\(before)" }
        let t = toolFilter.trimmingCharacters(in: .whitespaces)
        if !t.isEmpty { path += "&tool=\(enc(t))" }
        if !reset { loadingMore = true }
        defer { loadingMore = false }
        do {
            let r = try await api.get(path, as: McpAuditResponse.self)
            if reset {
                audit = r.entries
            } else {
                let known = Set(audit.map(\.id))
                audit += r.entries.filter { !known.contains($0.id) }
            }
            nextBefore = r.nextBefore
            auditError = nil
        } catch is CancellationError {
        } catch {
            auditError = APIError.describe(error)
        }
    }

    private func revoke(_ r: Revoke) async {
        busy = true
        defer { busy = false }
        var revoked: Int?
        let ok = await mkRun($toast, success: nil) {
            let res: JSON
            switch r {
            case .client(let c): res = try await api.delete("/api/admin/mcp/clients/\(enc(c.id))")
            case .grant(let g, _): res = try await api.delete("/api/admin/mcp/grants/\(enc(g.familyId))")
            case .all: res = try await api.delete("/api/admin/mcp/clients?all=1")
            }
            revoked = res["revokedTokens"].int
        }
        if ok {
            switch r {
            case .client: toast = ToastMessage(text: "Aplikacja odłączona")
            default: toast = ToastMessage(text: "Unieważniono " + Fmt.plural(revoked ?? 0, "token", "tokeny", "tokenów"))
            }
        }
        await load()
    }
}
