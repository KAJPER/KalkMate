import QuickLook
import SwiftUI
import WebKit

/// Wiadomość z Poczty: nagłówki, treść (tekst; oryginał HTML w bezpiecznym podglądzie),
/// tłumaczenie na polski, załączniki (podgląd QuickLook), rozmowa (wątek), zamówienia klienta,
/// odpowiedź z szablonem / szkicem AI.
/// API: `GET /api/admin/mailbox/{uid}?folder=` (serwer oznacza jako przeczytaną),
/// `/{uid}/thread`, `/{uid}/attachment/{i}`, `POST /translate`, `GET /api/admin/orders?q=`.
struct MailMessageView: View {
    @Environment(APIClient.self) private var api

    let uid: Int
    let folder: MailFolder
    var onOpened: () -> Void = {}
    var onReplied: () -> Void = {}

    @State private var message: MailMessage?
    @State private var error: String?
    @State private var thread: [ThreadMessage] = []
    @State private var orders: [Order] = []
    @State private var translation: String?
    @State private var translating = false
    @State private var replying = false
    @State private var downloading: Int?
    @State private var previewURL: URL?
    @State private var toast: ToastMessage?

    var body: some View {
        Group {
            if let message {
                content(message)
            } else if let error {
                ContentUnavailableView {
                    Label("Nie udało się otworzyć", systemImage: "envelope.badge.shield.half.filled")
                } description: {
                    Text(error)
                } actions: {
                    Button("Ponów") { Task { await load() } }.buttonStyle(.bordered)
                }
            } else {
                ProgressView()
            }
        }
        .navigationTitle(message?.subject ?? "Wiadomość")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .quickLookPreview($previewURL)
        .sheet(isPresented: $replying) {
            if let m = message {
                MailComposerView(mode: .reply(uid: uid, folder: folder.rawValue, reference: m.bodyText),
                                 to: m.customer?.address ?? "", subject: m.replySubject) {
                    onReplied()
                    toast = ToastMessage(text: "Wysłano odpowiedź")
                    Task { await loadThread() }
                }
            }
        }
        .toast($toast)
    }

    @ViewBuilder
    private func content(_ m: MailMessage) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(m.subject).font(.headline).textSelection(.enabled)
                    Text(Fmt.dateTime(m.date)).font(.caption).foregroundStyle(.secondary)
                }
                MailAddressRow(label: "Od", addresses: m.from.map { [$0] } ?? [], empty: "(brak nadawcy)")
                if let r = m.replyTo, r.address != m.from?.address {
                    MailAddressRow(label: "Odpowiedź do", addresses: [r])
                }
                MailAddressRow(label: "Do", addresses: m.to)
                if !m.cc.isEmpty {
                    MailAddressRow(label: "DW", addresses: m.cc)
                }
            }

            Section {
                Text(m.bodyText.isEmpty ? "(pusta wiadomość)" : m.bodyText)
                    .font(.body)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let translation {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("Tłumaczenie na polski", systemImage: "character.book.closed").font(.caption.weight(.semibold))
                            .foregroundStyle(.blue)
                        Text(translation).textSelection(.enabled)
                    }
                }
            } header: {
                Text("Treść")
            } footer: {
                HStack(spacing: 16) {
                    if translation == nil {
                        Button {
                            Task { await translate(m) }
                        } label: {
                            if translating { ProgressView().controlSize(.small) } else {
                                Label("Przetłumacz na polski", systemImage: "character.book.closed")
                            }
                        }
                        .disabled(translating || m.bodyText.isEmpty)
                    }
                    if m.hasHTML {
                        NavigationLink {
                            MailHTMLView(html: m.html ?? "").navigationTitle("Oryginał")
                        } label: {
                            Label("Oryginał (HTML)", systemImage: "doc.richtext")
                        }
                    }
                }
                .font(.footnote)
                .textCase(nil)
            }

            if !m.attachments.isEmpty {
                Section("Załączniki (\(m.attachments.count))") {
                    ForEach(m.attachments) { a in
                        Button {
                            Task { await open(a) }
                        } label: {
                            HStack {
                                Image(systemName: a.symbol).foregroundStyle(.secondary)
                                Text(a.filename).lineLimit(1).foregroundStyle(.primary)
                                Spacer()
                                if downloading == a.index { ProgressView() } else {
                                    Text(MailText.bytes(a.size)).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .disabled(downloading != nil)
                    }
                }
            }

            if thread.count > 1 {
                Section("Rozmowa (\(thread.count))") {
                    ForEach(thread) { t in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Label(t.isOutgoing ? "My" : (t.from?.short ?? "Klient"),
                                      systemImage: t.isOutgoing ? "arrowshape.turn.up.right" : "person")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(t.isOutgoing ? Color.accentColor : .secondary)
                                Spacer()
                                Text(Fmt.dateTime(t.date)).font(.caption2).foregroundStyle(.secondary)
                            }
                            Text(t.text.trimmingCharacters(in: .whitespacesAndNewlines))
                                .font(.callout)
                                .lineLimit(12)
                                .textSelection(.enabled)
                        }
                        .padding(.vertical, 2)
                    }
                }
            }

            if !orders.isEmpty {
                Section("Zamówienia klienta") {
                    ForEach(orders) { o in
                        NavigationLink {
                            OrderDetailView(orderId: o.id)
                        } label: {
                            OrderRow(order: o)
                        }
                    }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button {
                replying = true
            } label: {
                Label("Odpowiedz", systemImage: "arrowshape.turn.up.left.fill")
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 4)
            }
            .accentProminentButton()
            .padding(.horizontal)
            .padding(.vertical, 8)
            // Pasek z tłem — lista nie prześwituje pod przyciskiem, a `safeAreaInset`
            // dokłada odstęp, więc ostatni wiersz (zamówienia) da się przewinąć nad przycisk.
            .background(.bar)
            .disabled(m.customer == nil)
        }
        .refreshable { await load() }
    }

    // MARK: - Dane

    private func load() async {
        do {
            let r = try checkOK(try await api.get("/api/admin/mailbox/\(uid)?folder=\(enc(folder.rawValue))"))
            let m = MailMessage(json: r)
            message = m
            error = nil
            onOpened()
            await loadThread()
            if let email = m.customer?.address, !email.isEmpty {
                await loadOrders(email)
            }
        } catch is CancellationError {
        } catch {
            if message == nil { self.error = APIError.describe(error) }
        }
    }

    private func loadThread() async {
        if let r = try? checkOK(try await api.get("/api/admin/mailbox/\(uid)/thread?folder=\(enc(folder.rawValue))")) {
            thread = ThreadMessage.list(r)
        }
    }

    private func loadOrders(_ email: String) async {
        if let r = try? await api.get("/api/admin/orders?view=all&limit=10&q=\(enc(email))", as: OrderListResponse.self) {
            orders = r.orders
        }
    }

    private func translate(_ m: MailMessage) async {
        translating = true
        defer { translating = false }
        do {
            let r = try checkOK(try await api.post("/api/admin/mailbox/translate", ["mode": "to-polish", "text": .string(m.bodyText)]))
            translation = r["translated"].string ?? ""
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    /// Pobiera załącznik do pliku tymczasowego i otwiera podgląd QuickLook.
    private func open(_ a: MailAttachment) async {
        downloading = a.index
        defer { downloading = nil }
        do {
            let data = try await api.download("/api/admin/mailbox/\(uid)/attachment/\(a.index)?folder=\(enc(folder.rawValue))")
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("mail-\(uid)-\(a.index)", isDirectory: true)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let safe = a.filename.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_")
            let url = dir.appendingPathComponent(safe.isEmpty ? "zalacznik" : safe)
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            previewURL = url
        } catch {
            toast = ToastMessage(text: "Nie udało się pobrać załącznika: \(APIError.describe(error))", isError: true)
        }
    }
}

/// Bezpieczny podgląd HTML maila: bez JavaScriptu, bez zasobów z sieci (CSP), linki w Safari.
struct MailHTMLView: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.loadHTMLString(MailText.wrapForPreview(html), baseURL: nil)
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
            if navigationAction.navigationType == .other, navigationAction.request.url?.scheme == "about" {
                return .allow
            }
            if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) {
                await UIApplication.shared.open(url)
            }
            return .cancel
        }
    }
}

/// Wiersz nagłówka maila („Od”, „Do”…): etykieta nad adresami, każdy adres jako
/// nazwa + adres pod spodem, wyrównane do lewej (czytelne też przy dużym Dynamic Type).
private struct MailAddressRow: View {
    let label: String
    let addresses: [MailAddress]
    var empty = "—"

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption).foregroundStyle(.secondary)
            if addresses.isEmpty {
                Text(empty).foregroundStyle(.secondary)
            }
            ForEach(addresses, id: \.self) { a in
                VStack(alignment: .leading, spacing: 1) {
                    if !a.name.isEmpty {
                        Text(a.name).font(.body.weight(.medium))
                    }
                    Text(a.address).font(a.name.isEmpty ? .body : .subheadline)
                        .foregroundStyle(a.name.isEmpty ? .primary : .secondary)
                }
                .textSelection(.enabled)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .contextMenu {
            if !addresses.isEmpty {
                Button("Kopiuj adres", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = addresses.map(\.address).joined(separator: ", ")
                }
            }
        }
    }
}
