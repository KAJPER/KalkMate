import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Edytor maila (odpowiedź i nowa wiadomość) — odpowiednik `pages-mail/src/editor.rs`:
/// szablony, szkic AI (z notatek w polu treści), tłumaczenie na język klienta, załączniki
/// (zdjęcia/PDF, base64 w JSON jak w WWW), wysyłka z kontakt@kalkmate.pl.
/// API: `POST /api/admin/mailbox/{uid}/draft-reply`, `/draft-new`, `/translate`,
/// `/{uid}/reply`, `/send`.
struct MailComposerView: View {
    enum Mode: Equatable {
        case reply(uid: Int, folder: String, reference: String)
        case new
    }

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    let mode: Mode
    @State var to: String
    @State var subject: String
    @State var text: String = ""
    /// Dodatkowy kontekst dla AI przy nowej wiadomości (np. zapis rozmowy z czatu na stronie).
    var aiContext: String = ""
    var onSent: () -> Void = {}

    @State private var cc = ""
    @State private var showCc = false
    @State private var attachments: [ComposerAttachment] = []
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var importing = false
    @State private var busy: Busy?
    @State private var status: String?
    @State private var ordersFound: Int?
    @State private var confirmDiscard = false

    private enum Busy { case sending, ai, translating, attaching }

    static let maxFiles = 10
    static let maxTotal = 15 * 1024 * 1024

    private var isReply: Bool { if case .reply = mode { return true } else { return false } }

    private var canSend: Bool {
        let hasBody = !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !attachments.isEmpty
        let hasTo = !to.trimmingCharacters(in: .whitespaces).isEmpty
        return busy == nil && hasBody && hasTo && (isReply || !subject.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(isReply ? "Do" : "Do (kilka adresów po przecinku)", text: $to)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !isReply {
                        if showCc {
                            TextField("DW (kopia)", text: $cc)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        } else {
                            Button("Dodaj DW", systemImage: "plus") { showCc = true }
                        }
                    }
                    TextField("Temat", text: $subject)
                } footer: {
                    if !isReply { Text("Od: KalkMate <kontakt@kalkmate.pl>") }
                }

                Section {
                    TextField(isReply ? "Treść odpowiedzi… albo notatki dla AI, np. „wysyłka w piątek, przeproś za opóźnienie”"
                                      : "Treść wiadomości… albo luźne notatki — „Napisz z AI” zrobi z nich maila",
                              text: $text, axis: .vertical)
                        .lineLimit(8...30)
                } header: {
                    HStack {
                        Text("Treść")
                        Spacer()
                        Menu {
                            ForEach(MailTemplate.all) { t in
                                Button(t.title) { insert(t) }
                            }
                        } label: {
                            Label("Szablon", systemImage: "text.badge.plus").font(.caption)
                        }
                        .textCase(nil)
                    }
                } footer: {
                    if let n = ordersFound {
                        Text(n > 0 ? "AI widziało zamówienia tego klienta: \(n)" : "AI nie znalazło zamówień tego adresu e-mail w bazie")
                    }
                }

                Section("Asystent") {
                    Button {
                        Task { await draftAI() }
                    } label: {
                        HStack {
                            Label(aiLabel, systemImage: "sparkles")
                            if busy == .ai { Spacer(); ProgressView() }
                        }
                    }
                    .disabled(busy != nil)
                    if case .reply = mode {
                        Button {
                            Task { await translate() }
                        } label: {
                            HStack {
                                Label("Przetłumacz na język klienta", systemImage: "character.book.closed")
                                if busy == .translating { Spacer(); ProgressView() }
                            }
                        }
                        .disabled(busy != nil || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }

                Section {
                    ForEach(attachments) { a in
                        HStack {
                            Image(systemName: a.contentType.hasPrefix("image/") ? "photo" : "doc.richtext")
                                .foregroundStyle(.secondary)
                            Text(a.filename).lineLimit(1)
                            Spacer()
                            Text(MailText.bytes(a.size)).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .onDelete { attachments.remove(atOffsets: $0) }
                    PhotosPicker(selection: $photoItems, maxSelectionCount: Self.maxFiles, matching: .images) {
                        Label("Dodaj zdjęcie", systemImage: "photo.badge.plus")
                    }
                    Button("Dodaj plik (PDF / obraz)", systemImage: "paperclip") { importing = true }
                    if busy == .attaching {
                        HStack { ProgressView(); Text("Dodaję…").foregroundStyle(.secondary) }
                    }
                } header: {
                    Text("Załączniki (\(attachments.count)/\(Self.maxFiles))")
                } footer: {
                    Text("Maks. \(Self.maxFiles) plików, łącznie 15 MB. Zdjęcia są zmniejszane przed wysyłką.")
                }

                if let status {
                    Section { Text(status).foregroundStyle(.red) }
                }
            }
            .navigationTitle(isReply ? "Odpowiedź" : "Nowa wiadomość")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Anuluj") {
                        if text.isEmpty && attachments.isEmpty { dismiss() } else { confirmDiscard = true }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if busy == .sending { ProgressView() } else {
                        Button("Wyślij", systemImage: "paperplane.fill") { Task { await send() } }
                            .disabled(!canSend)
                    }
                }
            }
            .confirmationDialog("Odrzucić wiadomość?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Odrzuć", role: .destructive) { dismiss() }
                Button("Pisz dalej", role: .cancel) {}
            }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.pdf, .image], allowsMultipleSelection: true) { result in
                Task { await importFiles(result) }
            }
            .onChange(of: photoItems) { _, items in
                guard !items.isEmpty else { return }
                Task { await importPhotos(items) }
            }
            .interactiveDismissDisabled(!text.isEmpty || !attachments.isEmpty)
        }
    }

    private var aiLabel: String {
        if busy == .ai { return "Generuję…" }
        if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "AI z moich notatek" }
        return isReply ? "Wygeneruj odpowiedź AI" : "Napisz z AI"
    }

    private func insert(_ t: MailTemplate) {
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            text = t.body
        } else {
            text += "\n\n" + t.body
        }
    }

    // MARK: - AI i tłumaczenie

    private func draftAI() async {
        let instruction = text.trimmingCharacters(in: .whitespacesAndNewlines)
        busy = .ai
        status = nil
        ordersFound = nil
        defer { busy = nil }
        do {
            switch mode {
            case .reply(let uid, let folder, _):
                let r = try checkOK(try await api.post("/api/admin/mailbox/\(uid)/draft-reply",
                                                       ["folder": .string(folder), "instruction": .string(instruction)]))
                let d = MailDraft(json: r)
                text = d.draft
                ordersFound = d.ordersFound
            case .new:
                if subject.trimmingCharacters(in: .whitespaces).isEmpty && instruction.isEmpty && aiContext.isEmpty {
                    status = "Wpisz temat albo kilka słów w treści — AI zrobi z tego maila."
                    return
                }
                var full = text
                if !aiContext.isEmpty {
                    full += "\n\nKontekst — rozmowa klienta z asystentem na stronie (odpowiedz na jego pytania):\n"
                        + String(aiContext.suffix(8000))
                }
                let r = try checkOK(try await api.post("/api/admin/mailbox/draft-new",
                                                       ["to": .string(to), "subject": .string(subject), "instruction": .string(full)]))
                text = MailDraft(json: r).draft
            }
        } catch {
            status = APIError.describe(error)
        }
    }

    private func translate() async {
        guard case .reply(_, _, let reference) = mode else { return }
        busy = .translating
        status = nil
        defer { busy = nil }
        do {
            let r = try checkOK(try await api.post("/api/admin/mailbox/translate", [
                "mode": "match-language", "text": .string(text), "referenceText": .string(reference),
            ]))
            if let t = r["translated"].string { text = t }
        } catch {
            status = APIError.describe(error)
        }
    }

    // MARK: - Załączniki

    private func add(_ list: [ComposerAttachment]) {
        guard !list.isEmpty else { return }
        if attachments.count + list.count > Self.maxFiles {
            status = "Maksymalnie \(Self.maxFiles) załączników."
            return
        }
        let total = (attachments + list).reduce(0) { $0 + $1.size }
        if total > Self.maxTotal {
            status = "Załączniki są za duże (maks. 15 MB łącznie)."
            return
        }
        status = nil
        attachments.append(contentsOf: list)
    }

    private func importPhotos(_ items: [PhotosPickerItem]) async {
        busy = .attaching
        defer { busy = nil; photoItems = [] }
        var out: [ComposerAttachment] = []
        for (i, item) in items.enumerated() {
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            if let a = ComposerAttachment.image(data: data, name: "zdjecie-\(i + 1)") { out.append(a) }
        }
        add(out)
    }

    private func importFiles(_ result: Result<[URL], Error>) async {
        guard case .success(let urls) = result else {
            if case .failure(let e) = result { status = e.localizedDescription }
            return
        }
        busy = .attaching
        defer { busy = nil }
        var out: [ComposerAttachment] = []
        for url in urls {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else { continue }
            let type = UTType(filenameExtension: url.pathExtension)
            if type?.conforms(to: .pdf) == true {
                out.append(ComposerAttachment(filename: url.lastPathComponent, contentType: "application/pdf", data: data))
            } else if let a = ComposerAttachment.image(data: data, name: url.deletingPathExtension().lastPathComponent) {
                out.append(a)
            }
        }
        add(out)
    }

    // MARK: - Wysyłka

    private func send() async {
        busy = .sending
        status = nil
        defer { busy = nil }
        let html = MailText.toHTML(text)
        let atts: JSON = .array(attachments.map(\.json))
        do {
            switch mode {
            case .reply(let uid, let folder, _):
                _ = try checkOK(try await api.post("/api/admin/mailbox/\(uid)/reply", [
                    "folder": .string(folder), "toAddress": .string(to.trimmingCharacters(in: .whitespaces)),
                    "subject": .string(subject), "html": .string(html), "attachments": atts,
                ]))
            case .new:
                _ = try checkOK(try await api.post("/api/admin/mailbox/send", [
                    "to": .string(to), "cc": .string(cc), "subject": .string(subject), "html": .string(html), "attachments": atts,
                ]))
            }
            onSent()
            dismiss()
        } catch APIError.http(413, _) {
            status = "Serwer odrzucił załączniki jako za duże. Usuń część zdjęć."
        } catch {
            status = APIError.describe(error)
        }
    }
}

/// Załącznik gotowy do wysyłki (`data` = base64 bez prefiksu — format API).
struct ComposerAttachment: Identifiable, Hashable {
    let id = UUID()
    var filename: String
    var contentType: String
    var data: Data

    var size: Int { data.count }

    var json: JSON {
        ["filename": .string(filename), "contentType": .string(contentType), "data": .string(data.base64EncodedString())]
    }

    /// Zdjęcie zmniejszone do 1600 px dłuższego boku, JPEG (HEIC z aparatu → JPEG).
    static func image(data: Data, name: String, side: CGFloat = 1600) -> ComposerAttachment? {
        guard let img = UIImage(data: data) else { return nil }
        let longest = max(img.size.width, img.size.height, 1)
        let scale = min(1, side / longest)
        let size = CGSize(width: (img.size.width * scale).rounded(), height: (img.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        let resized = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
            img.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let jpeg = resized.jpegData(compressionQuality: 0.82) else { return nil }
        return ComposerAttachment(filename: "\(name).jpg", contentType: "image/jpeg", data: jpeg)
    }
}

/// Gotowe fragmenty odpowiedzi (szablony) — wstawiane do treści, do edycji przed wysyłką.
struct MailTemplate: Identifiable, Hashable {
    let id: String
    let title: String
    let body: String

    static let all: [MailTemplate] = [
        MailTemplate(id: "thanks", title: "Podziękowanie za kontakt", body: """
        Dzień dobry,

        dziękujemy za wiadomość!
        """),
        MailTemplate(id: "shipping", title: "Status wysyłki", body: """
        Dzień dobry,

        Pani/Pana zamówienie zostało już nadane. Numer przesyłki i link do śledzenia są w mailu z potwierdzeniem wysyłki.
        """),
        MailTemplate(id: "tokens", title: "Tokeny AI", body: """
        Tokeny AI można doładować na kalkmate.pl po zalogowaniu na swoje konto.
        """),
        MailTemplate(id: "reset", title: "Reset fabryczny (zablokowany kod)", body: """
        Jeśli kalkulator nie przyjmuje kodu: na ekranie „0” proszę przytrzymać klawisz C/CE przez 5 sekund i potwierdzić klawiszem OK — urządzenie wróci do ustawień fabrycznych (WiFi i kod trzeba będzie ustawić od nowa).
        """),
        MailTemplate(id: "return", title: "Zwrot / reklamacja", body: """
        Przykro nam, że coś nie działa. Prosimy o podanie numeru zamówienia i krótki opis problemu (najlepiej ze zdjęciem ekranu) — sprawdzimy sprawę i wrócimy z rozwiązaniem.
        """),
        MailTemplate(id: "signature", title: "Podpis", body: """
        Pozdrawiamy,
        Zespół KalkMate
        kalkmate.pl
        """),
    ]
}
