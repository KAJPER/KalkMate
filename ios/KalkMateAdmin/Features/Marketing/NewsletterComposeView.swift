import PhotosUI
import SwiftUI

/// Nowa kampania newslettera (jak strona Newsletter w desktopie): treść PL z formatowaniem
/// (pogrubienie, kursywa, link, śródtytuł, lista, {{imie}}), zdjęcie, przycisk, „Napisz z AI”,
/// tłumaczenia z ręczną poprawką i podglądem per język, odbiorcy z filtrem, test do siebie
/// i wysyłka z potwierdzeniem. Szkic zapisuje się lokalnie (przetrwa zamknięcie aplikacji).
/// API: `POST /api/admin/newsletter/{compose,translate,test,campaigns}`, `GET …/recipients`.
struct NewsletterComposeView: View {
    /// Treść startowa („Użyj ponownie”); `nil` = zapisany szkic albo pusty.
    let seed: NewsletterContent?
    /// Po uruchomieniu wysyłki — odśwież historię.
    var onSent: () async -> Void = {}

    enum Pane: String, CaseIterable { case content = "Treść", preview = "Podgląd", send = "Wysyłka" }

    private static let draftKey = "marketing.newsletterDraft"
    private static let testKey = "marketing.newsletterTestTo"

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State private var content = NewsletterContent()
    @State private var translatedFrom: String?
    @State private var pane: Pane = .content
    @State private var previewLang = "pl"
    @State private var filter = NewsletterFilter()
    @State private var recipients: NewsletterRecipientsResponse?
    @State private var recipientsLoading = false
    @State private var recipientsError: String?
    @State private var testTo = UserDefaults.standard.string(forKey: NewsletterComposeView.testKey) ?? ""
    @State private var busy: String?
    @State private var toast: ToastMessage?
    @State private var confirmSend = false
    @State private var confirmClear = false
    @State private var showCompose = false
    @State private var brief = ""
    @State private var serviceBrief = false
    @State private var editingLang: String?
    @State private var photo: PhotosPickerItem?
    @State private var controller = MkTextController()
    @State private var requestId = UUID().uuidString
    @State private var started = false

    private var trFresh: Bool { translatedFrom == content.sourceKey && !content.translations.isEmpty }
    private var activeCount: Int { recipients?.active.count ?? 0 }

    var body: some View {
        Form {
            Section {
                Picker("Krok", selection: $pane) {
                    ForEach(Pane.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            switch pane {
            case .content: contentPane
            case .preview: previewPane
            case .send: sendPane
            }
        }
        .navigationTitle("Nowa kampania")
        .navigationBarTitleDisplayMode(.inline)
        .formattingKeyboardToolbar(controller, extra: [("{{imie}}", "{{imie}}")])
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { showCompose = true } label: { Label("Napisz z AI", systemImage: "sparkles") }
                    Button(role: .destructive) { confirmClear = true } label: { Label("Wyczyść szkic", systemImage: "eraser") }
                } label: {
                    if busy != nil { ProgressView() } else { Label("Więcej", systemImage: "ellipsis.circle") }
                }
            }
        }
        .onAppear(perform: restore)
        .onChange(of: content) { _, _ in persist() }
        .onChange(of: translatedFrom) { _, _ in persist() }
        .onChange(of: photo) { _, item in Task { await loadPhoto(item) } }
        .task(id: filter) { await loadRecipients() }
        .sheet(isPresented: $showCompose) { composeSheet }
        .sheet(item: Binding(get: { editingLang.map { LangRef(code: $0) } }, set: { editingLang = $0?.code })) { ref in
            TranslationEditSheet(lang: ref.code, texts: content.translations[ref.code] ?? NewsletterTexts()) { t in
                content.translations[ref.code] = t
                translatedFrom = content.sourceKey
            }
        }
        .confirmationDialog("Wysłać kampanię?", isPresented: $confirmSend, titleVisibility: .visible) {
            Button("Wyślij do \(Fmt.int(activeCount)) odbiorców", role: .destructive) { Task { await send() } }
        } message: {
            Text("„\(content.subject.trimmingCharacters(in: .whitespaces))” do \(Fmt.int(activeCount)) odbiorców (\(langSummary)).\n\nTego nie da się cofnąć. Najpierw wyślij test do siebie i sprawdź tłumaczenia w podglądzie.")
        }
        .confirmationDialog("Wyczyścić cały szkic?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Wyczyść", role: .destructive) {
                content = NewsletterContent()
                translatedFrom = nil
                photo = nil
            }
        } message: {
            Text("Treść, zdjęcie i przycisk zostaną usunięte. Tłumaczenia wygasną.")
        }
        .toast($toast)
    }

    private struct LangRef: Identifiable { let code: String; var id: String { code } }

    private var langSummary: String {
        recipients?.byLang.map { "\($0.0.uppercased()) \($0.1)" }.joined(separator: " · ") ?? "—"
    }

    // MARK: - Treść

    @ViewBuilder private var contentPane: some View {
        Section {
            TextField("Temat maila *", text: $content.subject, axis: .vertical)
            TextField("Zajawka w skrzynce (szary tekst obok tematu)", text: $content.preheader, axis: .vertical)
            TextField("Nadtytuł (mały), np. Nowość", text: $content.eyebrow)
            TextField("Tytuł (duży nagłówek)", text: $content.title, axis: .vertical)
        } header: {
            Text("Nagłówek")
        }
        Section {
            MkTextEditor(text: $content.body, controller: controller)
                .frame(minHeight: 260)
        } header: {
            Text("Treść (PL)")
        } footer: {
            Text("Pusta linia = nowy akapit · „## ” śródtytuł · „- ” lista · **pogrubienie** · {{imie}} = imię odbiorcy (gdy brak — znika). Odbiorcy dostają mail w swoim języku.")
        }
        Section("Przycisk (opcjonalnie)") {
            TextField("Tekst przycisku, np. Zobacz zmiany", text: $content.ctaText)
            TextField("https://kalkmate.pl/…", text: $content.ctaUrl)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
        Section {
            if let img = content.image, let data = Data(base64Encoded: img.data), let ui = UIImage(data: data) {
                Image(uiImage: ui).resizable().scaledToFit().frame(maxHeight: 180)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                Button("Usuń zdjęcie", role: .destructive) {
                    content.image = nil
                    photo = nil
                }
            }
            PhotosPicker(selection: $photo, matching: .images) {
                Label(content.image == nil ? "Dodaj zdjęcie" : "Zmień zdjęcie", systemImage: "photo")
            }
        } header: {
            Text("Zdjęcie")
        } footer: {
            Text("JPEG, zmniejszane do 1200 px szerokości (maks. ok. 2 MB).")
        }
        if let err = content.validationError {
            Section { Label(err, systemImage: "exclamationmark.circle").foregroundStyle(.orange).font(.callout) }
        }
    }

    // MARK: - Podgląd i tłumaczenia

    @ViewBuilder private var previewPane: some View {
        Section {
            Picker("Język", selection: $previewLang) {
                Text("Polski (PL)").tag("pl")
                ForEach(content.translations.keys.sorted(), id: \.self) { code in
                    Text("\(MailLocales.name(code)) (\(code.uppercased()))").tag(code)
                }
            }
            Button {
                Task { await translate() }
            } label: {
                Label(busy == "translate" ? "Tłumaczę…" : (content.translations.isEmpty ? "Przetłumacz na wszystkie języki" : "Przetłumacz ponownie"),
                      systemImage: "character.bubble")
            }
            .disabled(busy != nil || content.validationError != nil)
            if !content.translations.isEmpty && !trFresh {
                Label("Treść PL zmieniła się po tłumaczeniu — tłumaczenia są nieaktualne (przy wysyłce serwer przetłumaczy od nowa).",
                      systemImage: "exclamationmark.triangle").font(.caption).foregroundStyle(.orange)
            }
            if previewLang != "pl" {
                Button { editingLang = previewLang } label: { Label("Popraw tłumaczenie \(previewLang.uppercased())", systemImage: "pencil") }
            }
        } header: {
            Text("Wersja językowa")
        } footer: {
            Text("PL — Polska; DE — Niemcy, Austria, Szwajcaria; pozostałe kraje wg języka; reszta świata — EN.")
        }
        Section {
            let t = previewLang == "pl" ? content.plTexts : (content.translations[previewLang] ?? content.plTexts)
            NewsletterMailPreview(texts: t, ctaURL: content.ctaUrl, image: content.image)
        } header: {
            Text("Podgląd maila")
        }
    }

    // MARK: - Odbiorcy i wysyłka

    @ViewBuilder private var sendPane: some View {
        Section {
            NewsletterFilterFields(filter: $filter)
        } header: {
            Text("Odbiorcy")
        } footer: {
            Text("Filtr kraju bierze tylko osoby z zamówieniem (konta bez zamówienia nie mają kraju).")
        }
        Section {
            RecipientsSummary(data: recipients, loading: recipientsLoading, error: recipientsError)
            NavigationLink {
                NewsletterRecipientsView(filter: filter)
            } label: {
                Text("Pokaż listę odbiorców")
            }
        }
        Section {
            TextField("twoj@adres.pl", text: $testTo)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Button {
                Task { await sendTest() }
            } label: {
                Label(busy == "test" ? "Wysyłam…" : "Wyślij test (PL, EN, DE, CS)", systemImage: "paperplane")
            }
            .disabled(busy != nil || content.validationError != nil || !testTo.contains("@"))
        } header: {
            Text("1. Wyślij test do siebie")
        }
        Section {
            Button {
                confirmSend = true
            } label: {
                Label(busy == "send" ? "Uruchamiam…" : "Wyślij do \(Fmt.int(activeCount)) odbiorców", systemImage: "paperplane.fill")
                    .font(.body.weight(.semibold))
            }
            .disabled(busy != nil || content.validationError != nil || activeCount == 0 || recipientsLoading || started)
            if let err = content.validationError {
                Text(err).font(.caption).foregroundStyle(.orange)
            }
            if !filter.consentOnly {
                Label("Wysyłasz też do osób bez zgody — tylko informacje o produkcie, który już mają (bez promocji i kuponów).",
                      systemImage: "exclamationmark.shield").font(.caption).foregroundStyle(.orange)
            }
        } header: {
            Text("2. Wyślij do wszystkich")
        } footer: {
            Text("Każdy mail ma link „Wypisz się”; wypisani są pomijani automatycznie. Postęp zobaczysz w historii wysyłek.")
        }
    }

    // MARK: - Napisz z AI

    private var composeSheet: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Np. ogłoś aktualizację 3.0.2: szybsze AI, tryb nocny notatek; zachęć do aktualizacji przez Wi-Fi", text: $brief, axis: .vertical)
                        .lineLimit(4...10)
                    Toggle("Komunikat serwisowy (bez promocji)", isOn: $serviceBrief)
                } footer: {
                    Text("AI przygotuje szkic do przejrzenia — nic nie zostanie wysłane. Obecna treść zostanie zastąpiona.")
                }
            }
            .navigationTitle("Napisz z AI")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { showCompose = false } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy == "compose" { ProgressView() } else {
                        Button("Napisz") { Task { await composeAI() } }
                            .disabled(brief.trimmingCharacters(in: .whitespaces).count < 5)
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    // MARK: - Szkic lokalny

    private func restore() {
        guard !started else { return }
        if let seed {
            content = seed
            translatedFrom = seed.translations.isEmpty ? nil : seed.sourceKey
            return
        }
        guard let text = UserDefaults.standard.string(forKey: Self.draftKey), let json = try? JSON.parse(text) else { return }
        content = NewsletterContent(json: json["content"])
        translatedFrom = json["translatedFrom"].string
    }

    private func persist() {
        let json: JSON = ["content": content.json(), "translatedFrom": translatedFrom.map { .string($0) } ?? .null]
        if let data = try? JSONEncoder().encode(json) {
            UserDefaults.standard.set(String(decoding: data, as: UTF8.self), forKey: Self.draftKey)
        }
    }

    // MARK: - API

    private func loadRecipients() async {
        recipientsLoading = true
        defer { recipientsLoading = false }
        do {
            recipients = try await api.get("/api/admin/newsletter/recipients?\(filter.query)", as: NewsletterRecipientsResponse.self)
            recipientsError = nil
        } catch is CancellationError {
        } catch {
            recipientsError = APIError.describe(error)
        }
    }

    private func translate() async {
        busy = "translate"
        defer { busy = nil }
        let source = content.sourceKey
        var out: [String: NewsletterTexts] = [:]
        let ok = await mkRun($toast, success: "Przetłumaczono — sprawdź w podglądzie") {
            let r = try await api.post("/api/admin/newsletter/translate", ["content": content.json(withTranslations: false)])
            for (k, v) in r["translations"].object ?? [:] where v.isObject { out[k] = NewsletterTexts(json: v) }
        }
        if ok {
            content.translations = out
            translatedFrom = source
        }
    }

    private func sendTest() async {
        busy = "test"
        defer { busy = nil }
        let to = testTo.trimmingCharacters(in: .whitespaces)
        UserDefaults.standard.set(to, forKey: Self.testKey)
        _ = await mkRun($toast, success: "Test wysłany na \(to)") {
            _ = try await api.post("/api/admin/newsletter/test", [
                "content": content.json(withTranslations: trFresh), "to": .string(to),
                "langs": ["pl", "en", "de", "cs"],
            ])
        }
    }

    private func send() async {
        busy = "send"
        defer { busy = nil }
        var total = 0
        var duplicate = false
        let ok = await mkRun($toast, success: nil) {
            let r = try await api.post("/api/admin/newsletter/campaigns", [
                "content": content.json(withTranslations: trFresh), "filter": filter.json, "clientRequestId": .string(requestId),
            ])
            total = r["total"].int ?? 0
            duplicate = r["duplicate"].bool ?? false
        }
        guard ok else { return }
        started = true
        toast = ToastMessage(text: duplicate ? "Ta kampania już się wysyła" : "Wysyłka ruszyła: \(Fmt.plural(total, "odbiorca", "odbiorcy", "odbiorców"))")
        UserDefaults.standard.removeObject(forKey: Self.draftKey)
        await onSent()
        try? await Task.sleep(for: .seconds(1.2))
        dismiss()
    }

    private func composeAI() async {
        busy = "compose"
        defer { busy = nil }
        var draft: JSON = .null
        let ok = await mkRun($toast, success: "Szkic gotowy — przejrzyj i popraw") {
            let r = try await api.post("/api/admin/newsletter/compose", ["brief": .string(brief), "serviceNotice": .bool(serviceBrief)])
            draft = r["draft"]
        }
        guard ok, draft.isObject else { return }
        let image = content.image
        var c = NewsletterContent(json: draft)
        if c.ctaUrl.isEmpty { c.ctaUrl = "https://kalkmate.pl" }
        c.image = image
        content = c
        translatedFrom = nil
        showCompose = false
        pane = .content
    }

    private func loadPhoto(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        do {
            guard let data = try await item.loadTransferable(type: Data.self), let ui = UIImage(data: data) else {
                toast = ToastMessage(text: "Nie udało się wczytać zdjęcia.", isError: true)
                return
            }
            let maxW: CGFloat = 1200
            let scale = min(1, maxW / max(1, ui.size.width))
            let size = CGSize(width: (ui.size.width * scale).rounded(), height: (ui.size.height * scale).rounded())
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let resized = UIGraphicsImageRenderer(size: size, format: format).image { _ in ui.draw(in: CGRect(origin: .zero, size: size)) }
            guard let jpeg = resized.jpegData(compressionQuality: 0.82) else { return }
            let b64 = jpeg.base64EncodedString()
            guard b64.count <= 3_000_000 else {
                toast = ToastMessage(text: "Zdjęcie jest za duże (max ~2 MB).", isError: true)
                return
            }
            content.image = NewsletterImage(filename: "newsletter.jpg", contentType: "image/jpeg", data: b64)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}

/// Uproszczony podgląd maila newslettera (jak podgląd w aplikacji desktop).
struct NewsletterMailPreview: View {
    let texts: NewsletterTexts
    var ctaURL = ""
    var image: NewsletterImage?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(texts.subject.isEmpty ? "(bez tematu)" : texts.subject).font(.subheadline.weight(.semibold))
                if !texts.preheader.isEmpty { Text(texts.preheader).font(.caption).foregroundStyle(.secondary) }
            }
            Divider()
            if !texts.eyebrow.isEmpty {
                Text(texts.eyebrow.uppercased()).font(.caption.weight(.heavy)).tracking(1.5).foregroundStyle(Color.accentColor)
            }
            if !texts.title.isEmpty { Text(texts.title).font(.title2.bold()) }
            if let img = image, let data = Data(base64Encoded: img.data), let ui = UIImage(data: data) {
                Image(uiImage: ui).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 10))
            }
            MkMarkdownView(text: texts.body, personalize: true)
            if !texts.ctaText.isEmpty {
                Text(texts.ctaText)
                    .font(.body.weight(.bold))
                    .padding(.horizontal, 18)
                    .padding(.vertical, 10)
                    .background(Color.brandLime, in: RoundedRectangle(cornerRadius: 10))
                    .foregroundStyle(Color.brandBackground)
                if !ctaURL.isEmpty { Text(ctaURL).font(.caption2.monospaced()).foregroundStyle(.secondary) }
            }
            Text("Wypisz się z newslettera · kalkmate.pl").font(.caption2).foregroundStyle(.secondary).padding(.top, 6)
        }
        .padding(.vertical, 6)
    }
}

/// Ręczna poprawka tłumaczenia jednego języka.
private struct TranslationEditSheet: View {
    let lang: String
    @State var texts: NewsletterTexts
    let onSave: (NewsletterTexts) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Nagłówek") {
                    TextField("Temat", text: $texts.subject, axis: .vertical)
                    TextField("Zajawka", text: $texts.preheader, axis: .vertical)
                    TextField("Nadtytuł", text: $texts.eyebrow)
                    TextField("Tytuł", text: $texts.title, axis: .vertical)
                    TextField("Tekst przycisku", text: $texts.ctaText)
                }
                Section("Treść") {
                    TextEditor(text: $texts.body).frame(minHeight: 260)
                }
            }
            .navigationTitle("Tłumaczenie \(lang.uppercased())")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Zapisz") {
                        onSave(texts)
                        dismiss()
                    }
                }
            }
        }
    }
}
