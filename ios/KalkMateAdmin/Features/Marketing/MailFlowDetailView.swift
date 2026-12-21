import SwiftUI

/// Szczegóły automatycznego maila: opis, statystyki, kody, przychód 30/90 dni,
/// podgląd HTML w wybranym języku i wysyłka testu na podany adres.
/// API: `POST /api/admin/mailing {action: "preview" | "test", flowId, locale[, to]}`.
struct MailFlowDetailView: View {
    let flow: MailFlow

    private static let testKey = "marketing.mailingTestTo"

    @Environment(APIClient.self) private var api

    @State private var locale = "pl"
    @State private var preview: MailPreview?
    @State private var previewError: String?
    @State private var loading = false
    @State private var testTo = UserDefaults.standard.string(forKey: MailFlowDetailView.testKey) ?? ""
    @State private var sending = false
    @State private var toast: ToastMessage?
    @State private var fullScreen = false

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        MailFlowCategoryBadge(flow: flow)
                        StatusBadge(text: flow.enabled ? "włączony" : "wyłączony", tone: flow.enabled ? .success : .neutral)
                        if !flow.automatic { StatusBadge(text: "ręczny", tone: .neutral) }
                    }
                    if !flow.description.isEmpty { Text(flow.description).font(.callout) }
                    Text(flow.id).font(.caption.monospaced()).foregroundStyle(.secondary).textSelection(.enabled)
                }
            }
            Section("Statystyki wysyłek") {
                InfoRow(label: "7 dni", value: Fmt.int(flow.sent7d))
                InfoRow(label: "30 dni", value: Fmt.int(flow.sent30d))
                InfoRow(label: "Łącznie", value: Fmt.int(flow.sentTotal))
                InfoRow(label: "Błędy (30 dni)", value: Fmt.int(flow.failed30d))
                InfoRow(label: "Ostatnio", value: flow.lastSentAt.map { "\(Fmt.dateTime($0)) (\(Fmt.relative($0)))" } ?? "—")
                if let issued = flow.couponsIssued {
                    InfoRow(label: "Kody osobiste (użyte / wydane)", value: "\(flow.couponsUsed ?? 0) / \(issued)")
                }
            }
            if flow.revenue30 != nil || flow.revenue90 != nil {
                Section {
                    InfoRow(label: "30 dni", value: "\(flow.revenue30?.amount.text ?? "—") · \(flow.revenue30?.orders ?? 0) zam.")
                    InfoRow(label: "90 dni", value: "\(flow.revenue90?.amount.text ?? "—") · \(flow.revenue90?.orders ?? 0) zam.")
                } header: {
                    Text("Przychód z maila")
                } footer: {
                    Text("Opłacone zamówienia, których ostatnie wejście miało utm_campaign = \(flow.id).")
                }
            }
            Section {
                Picker("Język", selection: $locale) {
                    ForEach(MailLocales.all, id: \.code) { Text("\($0.name) (\($0.code))").tag($0.code) }
                }
                if let p = preview {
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
                TextField("adres@przyklad.pl", text: $testTo)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button {
                    Task { await sendTest() }
                } label: {
                    Label(sending ? "Wysyłam…" : "Wyślij test (\(locale.uppercased()))", systemImage: "paperplane")
                }
                .disabled(sending || !testTo.contains("@"))
            } header: {
                Text("Test")
            } footer: {
                Text("Mail testowy z przykładowymi danymi — nie trafia do klientów.")
            }
        }
        .navigationTitle(flow.name)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: locale) { await loadPreview() }
        .fullScreenCover(isPresented: $fullScreen) {
            NavigationStack {
                MkHTMLView(html: preview?.html ?? "")
                    .ignoresSafeArea(edges: .bottom)
                    .navigationTitle(preview?.subject ?? flow.name)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Gotowe") { fullScreen = false } } }
            }
        }
        .toast($toast)
    }

    private func loadPreview() async {
        loading = true
        defer { loading = false }
        preview = nil
        previewError = nil
        do {
            let json = try await api.post("/api/admin/mailing", ["action": "preview", "flowId": .string(flow.id), "locale": .string(locale)])
            preview = MailPreview(json: json)
        } catch is CancellationError {
        } catch {
            previewError = APIError.describe(error)
        }
    }

    private func sendTest() async {
        sending = true
        defer { sending = false }
        let to = testTo.trimmingCharacters(in: .whitespaces)
        UserDefaults.standard.set(to, forKey: Self.testKey)
        do {
            let r = try await api.post("/api/admin/mailing", ["action": "test", "flowId": .string(flow.id), "locale": .string(locale), "to": .string(to)])
            if r["ok"].bool == true {
                toast = ToastMessage(text: "Test wysłany na \(to)")
            } else {
                let status = r["status"].str
                let msg: String
                switch status {
                case "invalid": msg = "Nieprawidłowy adres e-mail"
                case "failed": msg = "Nie udało się wysłać (błąd SMTP)"
                default: msg = "Nie wysłano testu (\(status.isEmpty ? "?" : status))"
                }
                toast = ToastMessage(text: msg, isError: true)
            }
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}
