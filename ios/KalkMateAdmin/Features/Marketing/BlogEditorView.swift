import SwiftUI

/// Edytor wpisu bloga: Markdown z paskiem formatowania, podgląd, pola SEO (slug, opis meta,
/// okładka + alt, canonical, autor, tagi) i lista kontrolna SEO (jak `pages-blog` w desktopie).
/// Zapis szkicu / publikacja / cofnięcie publikacji / usunięcie.
/// API: `GET|PATCH|DELETE /api/admin/blog/{id}`, `POST /api/admin/blog`.
struct BlogEditorView: View {
    /// `nil` = nowy wpis.
    let postId: String?
    /// Po zapisie / usunięciu — odśwież listę.
    var onChange: () async -> Void = {}

    enum Pane: String, CaseIterable { case edit = "Treść", details = "SEO i okładka", preview = "Podgląd" }

    private static let tagSuggestions = ["matura", "matematyka", "fizyka", "chemia", "biologia", "plan nauki", "AI w nauce"]
    private static let faqSnippet = "\n## Najczęstsze pytania\n\n### Pytanie pierwsze?\n\nKrótka odpowiedź w 2–4 zdaniach.\n\n### Pytanie drugie?\n\nKrótka odpowiedź w 2–4 zdaniach.\n"
    private static let tableSnippet = "\n| Temat | Czas | Uwagi |\n|---|---|---|\n| Pierwszy | 2 dni | — |\n| Drugi | 3 dni | — |\n"

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State private var post = BlogPost()
    @State private var saved = BlogPost()
    @State private var tagsText = ""
    @State private var savedTags = ""
    @State private var slugTouched = false
    @State private var keyword = ""
    @State private var pane: Pane = AdminSection.blog.demoSubscreen == "seo" ? .details : .edit
    @State private var loading = false
    @State private var saving = false
    @State private var loadError: String?
    @State private var toast: ToastMessage?
    @State private var confirmDelete = false
    @State private var confirmLeave = false
    @State private var controller = MkTextController()

    private var currentId: String? { post.id.isEmpty ? postId : post.id }
    private var isNew: Bool { currentId == nil }
    private var dirty: Bool { post != saved || tagsText != savedTags }

    var body: some View {
        Group {
            if let loadError, post.id.isEmpty, postId != nil {
                ContentUnavailableView {
                    Label("Nie udało się wczytać wpisu", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(loadError)
                } actions: {
                    Button("Ponów") { Task { await load() } }.buttonStyle(.borderedProminent)
                }
            } else if loading && post.id.isEmpty {
                ProgressView("Wczytuję wpis…")
            } else {
                form
            }
        }
        .navigationTitle(isNew ? "Nowy wpis" : "Edycja wpisu")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(dirty)
        .toolbar { toolbar }
        .formattingKeyboardToolbar(controller, extra: [
            ("H3", "\n### "), ("Produkt", "[KalkMate](/#kup-teraz)"), ("FAQ", Self.faqSnippet),
            ("Tabela", Self.tableSnippet), ("Obraz", "![opis obrazu](https://)"), ("Wzór", "$x^2$"),
        ])
        .task { await load() }
        .confirmationDialog("Usunąć wpis?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Usuń wpis", role: .destructive) { Task { await delete() } }
        } message: {
            Text("„\(post.title)” zostanie usunięty na stałe. Tej operacji nie można cofnąć.")
        }
        .confirmationDialog("Porzucić zmiany?", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button("Porzuć zmiany", role: .destructive) { dismiss() }
            Button("Zapisz szkic") { Task { if await save(status: post.status) { dismiss() } } }
        } message: {
            Text("Masz niezapisane zmiany w tym wpisie. Po wyjściu zostaną utracone.")
        }
        .toast($toast)
    }

    // MARK: - Pasek narzędzi

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        if dirty {
            ToolbarItem(placement: .cancellationAction) {
                Button { confirmLeave = true } label: { Label("Wróć", systemImage: "chevron.backward") }
            }
        }
        ToolbarItem(placement: .confirmationAction) {
            if saving {
                ProgressView()
            } else {
                Button("Zapisz") { Task { await save(status: post.status) } }
                    .disabled(post.title.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        ToolbarItem(placement: .primaryAction) {
            Menu {
                if post.isPublished {
                    Button { Task { await save(status: "draft") } } label: { Label("Cofnij publikację", systemImage: "eye.slash") }
                } else {
                    Button { Task { await save(status: "published") } } label: { Label("Publikuj", systemImage: "globe") }
                }
                if let url = publicURL {
                    Link(destination: url) { Label("Otwórz na stronie", systemImage: "safari") }
                    ShareLink(item: url) { Label("Udostępnij link", systemImage: "square.and.arrow.up") }
                }
                if !isNew {
                    Button(role: .destructive) { confirmDelete = true } label: { Label("Usuń wpis", systemImage: "trash") }
                }
            } label: {
                Label("Więcej", systemImage: "ellipsis.circle")
            }
            .disabled(saving)
        }
    }

    private var publicURL: URL? {
        guard saved.isPublished, !saved.slug.isEmpty else { return nil }
        return api.url("/blog/\(enc(saved.slug))")
    }

    // MARK: - Formularz

    private var form: some View {
        Form {
            Section {
                Picker("Widok", selection: $pane) {
                    ForEach(Pane.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            } footer: {
                HStack(spacing: 6) {
                    StatusBadge(text: post.statusBadge.0, tone: post.statusBadge.1)
                    if post.isScheduled(), let at = post.publishedAt { Text("publikacja \(Fmt.dateTime(at))") }
                    if dirty { Text("· niezapisane zmiany").foregroundStyle(.orange) }
                    Spacer()
                    Text("\(Fmt.int(BlogText.wordCount(post.content))) słów")
                }
                .font(.caption)
                .padding(.top, 6)
            }

            switch pane {
            case .edit: editPane
            case .details: detailsPane
            case .preview: previewPane
            }
        }
    }

    @ViewBuilder private var editPane: some View {
        Section("Tytuł (H1)") {
            TextField("np. Jak zdać maturę z matematyki — plan na 8 tygodni", text: $post.title, axis: .vertical)
                .onChange(of: post.title) { _, t in
                    if isNew && !slugTouched { post.slug = BlogText.slugify(t) }
                }
            counter(BlogSEO.length(post.title), BlogSEO.titleRange, "znaków")
        }
        Section {
            MkTextEditor(text: $post.content, controller: controller, monospaced: true)
                .frame(minHeight: 380)
        } header: {
            Text("Treść (Markdown)")
        } footer: {
            Text("Zaznacz tekst i użyj paska nad klawiaturą: **pogrubienie**, *kursywa*, [link](adres), „## ” sekcja, „- ” lista, FAQ, tabela, obraz z alt.")
        }
    }

    @ViewBuilder private var detailsPane: some View {
        Section {
            HStack {
                Text("/blog/").foregroundStyle(.secondary).font(.body.monospaced())
                TextField("adres-wpisu", text: Binding(get: { post.slug }, set: {
                    post.slug = $0
                    slugTouched = true
                }))
                .font(.body.monospaced())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            }
            Button("Wygeneruj z tytułu") {
                post.slug = BlogText.slugify(post.title)
                slugTouched = true
            }
        } header: {
            Text("Adres (slug)")
        } footer: {
            if post.isPublished { Text("Zmiana adresu opublikowanego wpisu zepsuje istniejące linki.").foregroundStyle(.orange) }
        }
        Section {
            TextField("Konkret + zachęta do kliknięcia (120–160 znaków)", text: $post.description, axis: .vertical)
                .lineLimit(3...6)
            counter(BlogSEO.length(post.description), BlogSEO.descRange, "znaków")
        } header: {
            Text("Opis meta (snippet w Google)")
        } footer: {
            Text("Wymagany do publikacji.")
        }
        Section {
            TextField("matura, matematyka", text: $tagsText)
                .textInputAutocapitalization(.never)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(Self.tagSuggestions.filter { !BlogPost.parseTags(tagsText).contains($0) }, id: \.self) { t in
                        Button("+ \(t)") {
                            let cur = BlogPost.parseTags(tagsText)
                            tagsText = (cur + [t]).joined(separator: ", ")
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.small)
                    }
                }
            }
        } header: {
            Text("Tagi (po przecinku, maks. 10)")
        }
        Section {
            TextField("https://… albo /blog/obraz.jpg", text: $post.coverImage)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField("Opis alternatywny (alt)", text: $post.coverAlt, axis: .vertical)
            if let url = coverURL {
                AsyncImage(url: url) { img in
                    img.resizable().aspectRatio(1200 / 630, contentMode: .fit)
                } placeholder: {
                    Color(.tertiarySystemFill).aspectRatio(1200 / 630, contentMode: .fit)
                }
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        } header: {
            Text("Okładka (1200×630)")
        }
        Section {
            TextField("Autor", text: $post.author)
            TextField("Canonical (opcjonalnie, https://…)", text: $post.canonical)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if let at = post.publishedAt { InfoRow(label: "Data publikacji", value: Fmt.dateTime(at)) }
            if let at = saved.updatedAt { InfoRow(label: "Ostatni zapis", value: Fmt.dateTime(at)) }
        } header: {
            Text("Autor i canonical")
        } footer: {
            Text("E-E-A-T: podpisuj prawdziwym autorem.")
        }
        Section {
            TextField("np. matura z matematyki", text: $keyword)
                .textInputAutocapitalization(.never)
            ForEach(BlogSEO.run(keyword: keyword, post: post)) { c in
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: c.level == .ok ? "checkmark.circle.fill" : c.level == .warn ? "exclamationmark.circle.fill" : "xmark.circle.fill")
                        .foregroundStyle(c.level == .ok ? Color.green : c.level == .warn ? Color.orange : Color.red)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.label).font(.subheadline)
                        if !c.hint.isEmpty { Text(c.hint).font(.caption).foregroundStyle(.secondary) }
                    }
                }
                .accessibilityElement(children: .combine)
            }
        } header: {
            Text("Lista kontrolna SEO")
        } footer: {
            Text("Fraza kluczowa nie jest zapisywana — służy tylko do sprawdzenia.")
        }
    }

    @ViewBuilder private var previewPane: some View {
        Section {
            VStack(alignment: .leading, spacing: 4) {
                Text(post.title.isEmpty ? "(bez tytułu)" : post.title).font(.headline).foregroundStyle(.blue).lineLimit(2)
                Text("kalkmate.pl › blog › \(post.slug)").font(.caption).foregroundStyle(.green)
                Text(post.description.isEmpty ? "Brak opisu meta" : post.description).font(.caption).foregroundStyle(.secondary).lineLimit(3)
            }
        } header: {
            Text("Wynik w Google")
        }
        Section {
            VStack(alignment: .leading, spacing: 12) {
                if let url = coverURL {
                    AsyncImage(url: url) { img in img.resizable().scaledToFit() } placeholder: { EmptyView() }
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                Text(post.title).font(.title.bold())
                Text("\(post.author) · \(max(1, BlogText.wordCount(post.content) / 200)) min czytania")
                    .font(.caption).foregroundStyle(.secondary)
                MkMarkdownView(text: post.content)
            }
            .padding(.vertical, 6)
        } header: {
            Text("Podgląd wpisu")
        }
    }

    private var coverURL: URL? {
        let raw = post.coverImage.trimmingCharacters(in: .whitespaces)
        if raw.hasPrefix("https://") { return URL(string: raw) }
        if raw.hasPrefix("/") { return api.url(raw) }
        return nil
    }

    private func counter(_ n: Int, _ range: ClosedRange<Int>, _ what: String) -> some View {
        let tone: Color = range.contains(n) ? .green : (n == 0 ? .secondary : .orange)
        return Text("\(n) \(what) · cel \(range.lowerBound)–\(range.upperBound)")
            .font(.caption.monospacedDigit())
            .foregroundStyle(tone)
    }

    // MARK: - API

    private func apply(_ p: BlogPost) {
        post = p
        saved = p
        tagsText = p.tags.joined(separator: ", ")
        savedTags = tagsText
        slugTouched = true
    }

    private func load() async {
        guard let id = postId, post.id.isEmpty else { return }
        loading = true
        defer { loading = false }
        do {
            let json = try await api.get("/api/admin/blog/\(enc(id))")
            apply(BlogPost(json: json["post"]))
            loadError = nil
        } catch is CancellationError {
        } catch {
            loadError = APIError.describe(error)
        }
    }

    @discardableResult
    private func save(status: String) async -> Bool {
        guard !saving else { return false }
        var draft = post
        draft.tags = BlogPost.parseTags(tagsText)
        if draft.title.trimmingCharacters(in: .whitespaces).isEmpty {
            toast = ToastMessage(text: "Tytuł jest wymagany.", isError: true)
            return false
        }
        if draft.tags.count > 10 {
            toast = ToastMessage(text: "Maksymalnie 10 tagów.", isError: true)
            return false
        }
        if status == "published" && draft.description.trimmingCharacters(in: .whitespaces).isEmpty {
            pane = .details
            toast = ToastMessage(text: "Do publikacji potrzebny jest opis meta.", isError: true)
            return false
        }
        saving = true
        defer { saving = false }
        let message: String = {
            if status == "published" && !saved.isPublished { return "Opublikowano wpis" }
            if status == "draft" && saved.isPublished { return "Cofnięto publikację" }
            return "Zapisano"
        }()
        var result: BlogPost?
        let ok = await mkRun($toast, success: message) {
            let body = draft.body(status: status, includeSlug: !isNew || slugTouched)
            let json: JSON
            if let id = currentId {
                json = try await api.patch("/api/admin/blog/\(enc(id))", body)
            } else {
                json = try await api.post("/api/admin/blog", body)
            }
            result = BlogPost(json: json["post"])
        }
        if ok, let p = result, !p.id.isEmpty {
            apply(p)
            await onChange()
        }
        return ok
    }

    private func delete() async {
        guard let id = currentId else { return }
        let ok = await mkRun($toast, success: nil) {
            _ = try await api.delete("/api/admin/blog/\(enc(id))")
        }
        if ok {
            await onChange()
            saved = post
            dismiss()
        }
    }
}
