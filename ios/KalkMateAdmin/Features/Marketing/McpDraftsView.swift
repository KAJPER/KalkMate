import SwiftUI

/// Mailing → „Szkice z MCP”: szkice newslettera przygotowane przez konektor MCP (Claude).
/// Wysyłka WYŁĄCZNIE po decyzji właściciela: zatwierdź (start kampanii, tylko osoby ze zgodą),
/// odrzuć albo popraw treść PL. API: `GET /api/admin/mcp/newsletter-drafts?status=`,
/// `POST /api/admin/mcp/newsletter-drafts/{id} {action: preview|edit|approve|reject}`.
struct McpDraftsList: View {
    @Environment(APIClient.self) private var api

    @State private var filter: McpDraftFilter = .awaiting
    @State private var drafts: [McpDraft] = []
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?

    var body: some View {
        List {
            Section {
                Picker("Status", selection: $filter) {
                    ForEach(McpDraftFilter.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.menu)
            }
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if drafts.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView("Brak szkiców", systemImage: "tray",
                                               description: Text(filter == .awaiting ? "Nic nie czeka na Twoją zgodę." : "W tym widoku nie ma szkiców."))
                    }
                }
                ForEach(drafts) { d in
                    NavigationLink {
                        McpDraftDetailView(draft: d) { await load() }
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(d.subject).font(.subheadline.weight(.semibold)).lineLimit(2)
                            HStack(spacing: 6) {
                                StatusBadge(text: d.badge.0, tone: d.badge.1)
                                Text(d.languages.map { $0.uppercased() }.joined(separator: " · ")).font(.caption2).foregroundStyle(.secondary)
                                Spacer()
                                Text(Fmt.relative(d.requestedAt ?? d.updatedAt)).font(.caption2).foregroundStyle(.secondary)
                            }
                            if !d.note.isEmpty {
                                Text(d.note).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            } footer: {
                Text("Szkice tworzy Claude przez konektor MCP. Do klientów trafiają tylko po Twoim zatwierdzeniu.")
            }
        }
        .refreshable { await load() }
        .task(id: filter) { await load() }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            drafts = try await api.get("/api/admin/mcp/newsletter-drafts\(filter.query)", as: McpDraftsResponse.self).drafts
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }
}

struct McpDraftDetailView: View {
    @State var draft: McpDraft
    var onChange: () async -> Void = {}

    @Environment(APIClient.self) private var api

    @State private var lang = "pl"
    @State private var preview: MailPreview?
    @State private var previewError: String?
    @State private var busy: String?
    @State private var toast: ToastMessage?
    @State private var confirmApprove = false
    @State private var confirmReject = false
    @State private var editing = false
    @State private var fullScreen = false

    private var path: String { "/api/admin/mcp/newsletter-drafts/\(enc(draft.id))" }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(draft.subject).font(.headline)
                    HStack(spacing: 6) {
                        StatusBadge(text: draft.badge.0, tone: draft.badge.1)
                        Text(draft.languages.map { $0.uppercased() }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary)
                    }
                }
                if !draft.note.isEmpty {
                    Label(draft.note, systemImage: "text.bubble").font(.callout)
                }
                InfoRow(label: "Odbiorcy", value: draft.audience.summary)
                InfoRow(label: "Utworzony", value: Fmt.dateTime(draft.createdAt))
                if let at = draft.requestedAt { InfoRow(label: "Prośba o zgodę", value: Fmt.dateTime(at)) }
                if let at = draft.decidedAt { InfoRow(label: "Decyzja", value: Fmt.dateTime(at)) }
                if !draft.campaignId.isEmpty { InfoRow(label: "Kampania", value: draft.campaignId, monospaced: true, copyable: true) }
            }
            Section {
                Picker("Język", selection: $lang) {
                    ForEach(draft.languages.isEmpty ? ["pl"] : draft.languages, id: \.self) { Text(MailLocales.name($0)).tag($0) }
                    ForEach(MailLocales.all.map(\.code).filter { !draft.languages.contains($0) }, id: \.self) {
                        Text("\(MailLocales.name($0)) (auto)").tag($0)
                    }
                }
                if let p = preview {
                    if let total = p.recipientsTotal {
                        InfoRow(label: "Odbiorców", value: "\(Fmt.int(total))" + (p.recipientsByLang.isEmpty ? "" : " · " + p.recipientsByLang.map { "\($0.0.uppercased()) \($0.1)" }.joined(separator: " · ")))
                    }
                    if !p.translated && lang != "pl" {
                        Label("Brak tłumaczenia — przy wysyłce serwer przetłumaczy automatycznie.", systemImage: "character.bubble")
                            .font(.caption).foregroundStyle(.orange)
                    }
                    InfoRow(label: "Temat", value: p.subject)
                    MkHTMLView(html: p.html)
                        .frame(height: 460)
                        .listRowInsets(EdgeInsets())
                    Button { fullScreen = true } label: { Label("Pełny ekran", systemImage: "arrow.up.left.and.arrow.down.right") }
                } else if let previewError {
                    Label(previewError, systemImage: "exclamationmark.triangle").foregroundStyle(.red).font(.callout)
                    Button("Ponów") { Task { await loadPreview() } }
                } else {
                    HStack { Spacer(); ProgressView(); Spacer() }
                }
            } header: {
                Text("Podgląd")
            }
            Section {
                if draft.canApprove {
                    Button { confirmApprove = true } label: {
                        Label("Zatwierdź i wyślij", systemImage: "paperplane.fill").font(.body.weight(.semibold))
                    }
                    .disabled(busy != nil)
                }
                if draft.canEdit {
                    Button { editing = true } label: { Label("Popraw treść", systemImage: "pencil") }
                        .disabled(busy != nil)
                }
                if draft.canReject {
                    Button(role: .destructive) { confirmReject = true } label: { Label("Odrzuć", systemImage: "nosign") }
                        .disabled(busy != nil)
                }
            } footer: {
                Text("Zatwierdzenie startuje wysyłkę do osób z aktywną zgodą marketingową. Odrzucony szkic Claude może poprawić i poprosić ponownie.")
            }
        }
        .navigationTitle("Szkic z MCP")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) { if busy != nil { ProgressView() } }
        }
        .task(id: lang) { await loadPreview() }
        .confirmationDialog("Zatwierdzić i wysłać?", isPresented: $confirmApprove, titleVisibility: .visible) {
            Button("Zatwierdź i wyślij", role: .destructive) { Task { await decide("approve") } }
        } message: {
            Text("„\(draft.subject)” pójdzie do \(preview?.recipientsTotal.map { Fmt.int($0) } ?? "wszystkich") odbiorców ze zgodą (\(draft.audience.summary)). Tego nie da się cofnąć.")
        }
        .confirmationDialog("Odrzucić szkic?", isPresented: $confirmReject, titleVisibility: .visible) {
            Button("Odrzuć", role: .destructive) { Task { await decide("reject") } }
        } message: {
            Text("„\(draft.subject)” nie zostanie wysłany.")
        }
        .sheet(isPresented: $editing) {
            McpDraftEditSheet(draft: draft) { updated in
                draft = updated
                preview = nil
                Task {
                    await loadPreview()
                    await onChange()
                }
            }
        }
        .fullScreenCover(isPresented: $fullScreen) {
            NavigationStack {
                MkHTMLView(html: preview?.html ?? "")
                    .ignoresSafeArea(edges: .bottom)
                    .navigationTitle(preview?.subject ?? draft.subject)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Gotowe") { fullScreen = false } } }
            }
        }
        .toast($toast)
    }

    private func loadPreview() async {
        preview = nil
        previewError = nil
        do {
            preview = MailPreview(json: try await api.post(path, ["action": "preview", "lang": .string(lang)]))
        } catch is CancellationError {
        } catch {
            previewError = APIError.describe(error)
        }
    }

    private func decide(_ action: String) async {
        busy = action
        defer { busy = nil }
        var updated: McpDraft?
        var total: Int?
        let ok = await mkRun($toast, success: nil) {
            let r = try await api.post(path, ["action": .string(action)])
            if r["draft"].isObject {
                var d = McpDraft(json: r["draft"])
                if !r["draft"]["content"].isObject { d.content = draft.content }
                updated = d
            }
            total = r["campaign"]["total"].int
        }
        guard ok else { return }
        if let updated { draft = updated }
        toast = ToastMessage(text: action == "approve"
                             ? "Wysyłka zatwierdzona" + (total.map { " — \(Fmt.int($0)) odbiorców" } ?? "")
                             : "Szkic odrzucony")
        await onChange()
    }
}

/// Poprawki wersji PL szkicu przed zatwierdzeniem.
private struct McpDraftEditSheet: View {
    let draft: McpDraft
    let onSaved: (McpDraft) -> Void

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State private var c = NewsletterContent()
    @State private var dropTranslations = false
    @State private var saving = false
    @State private var error: String?
    @State private var controller = MkTextController()

    var body: some View {
        NavigationStack {
            Form {
                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(.red) }
                }
                Section("Nagłówek") {
                    TextField("Temat *", text: $c.subject, axis: .vertical)
                    TextField("Zajawka", text: $c.preheader, axis: .vertical)
                    TextField("Nadtytuł", text: $c.eyebrow)
                    TextField("Tytuł", text: $c.title, axis: .vertical)
                }
                Section("Treść (PL)") {
                    MkTextEditor(text: $c.body, controller: controller).frame(minHeight: 260)
                }
                Section("Przycisk") {
                    TextField("Tekst przycisku", text: $c.ctaText)
                    TextField("https://…", text: $c.ctaUrl)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
                if !draft.content.translations.isEmpty {
                    Section {
                        Toggle("Usuń tłumaczenia (serwer przetłumaczy od nowa)", isOn: $dropTranslations)
                    } footer: {
                        Text("Po zmianie treści PL stare tłumaczenia mogą być nieaktualne.")
                    }
                }
            }
            .navigationTitle("Popraw szkic")
            .navigationBarTitleDisplayMode(.inline)
            .formattingKeyboardToolbar(controller, extra: [("{{imie}}", "{{imie}}")])
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else {
                        Button("Zapisz") { Task { await save() } }
                            .disabled(c.subject.trimmingCharacters(in: .whitespaces).isEmpty || c.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .onAppear { c = draft.content }
        }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            let r = try await api.post("/api/admin/mcp/newsletter-drafts/\(enc(draft.id))", [
                "action": "edit", "subject": .string(c.subject), "title": .string(c.title), "preheader": .string(c.preheader),
                "eyebrow": .string(c.eyebrow), "body": .string(c.body), "ctaText": .string(c.ctaText), "ctaUrl": .string(c.ctaUrl),
                "dropTranslations": .bool(dropTranslations),
            ])
            onSaved(r["draft"].isObject ? McpDraft(json: r["draft"]) : draft)
            dismiss()
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
