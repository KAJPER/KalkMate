import SwiftUI

/// Odbiorcy newslettera wg filtra (jak karta „Odbiorcy” w desktopie): liczniki, języki,
/// wyszukiwarka, ręczne wypisanie / przywrócenie (np. klient poprosił mailem).
/// API: `GET /api/admin/newsletter/recipients?…`, `POST /api/admin/newsletter/unsubscribe`.
struct NewsletterRecipientsView: View {
    @Environment(APIClient.self) private var api

    @State var filter = NewsletterFilter()
    @State private var data: NewsletterRecipientsResponse?
    @State private var query = ""
    @State private var loading = false
    @State private var error: String?
    @State private var toast: ToastMessage?
    @State private var pending: NewsletterRecipient?

    private var shown: [NewsletterRecipient] {
        let all = data?.recipients ?? []
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !q.isEmpty else { return all }
        return all.filter { "\($0.email) \($0.name)".lowercased().contains(q) }
    }

    var body: some View {
        List {
            Section {
                NewsletterFilterFields(filter: $filter)
            } header: {
                Text("Filtr")
            }
            Section {
                RecipientsSummary(data: data, loading: loading, error: error)
            }
            Section {
                ForEach(shown) { r in
                    RecipientRow(recipient: r)
                        .swipeActions(edge: .trailing) {
                            if r.unsubscribed {
                                Button { pending = r } label: { Label("Przywróć", systemImage: "arrow.uturn.backward") }.tint(.green)
                            } else {
                                Button { pending = r } label: { Label("Wypisz", systemImage: "person.fill.xmark") }.tint(.red)
                            }
                        }
                }
                if data != nil && shown.isEmpty {
                    Text(query.isEmpty ? "Brak odbiorców dla tego filtra." : "Nic nie znaleziono.").foregroundStyle(.secondary)
                }
            } header: {
                Text("Lista (\(shown.count))")
            } footer: {
                Text("Przesuń w lewo, by wypisać albo przywrócić adres. Przywracaj tylko na wyraźną prośbę tej osoby.")
            }
        }
        .navigationTitle("Odbiorcy")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, prompt: "Szukaj adresu / imienia")
        .refreshable { await load() }
        .task(id: filter) { await load() }
        .confirmationDialog(pending?.unsubscribed == true ? "Przywrócić do newslettera?" : "Wypisać z newslettera?",
                            isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } }),
                            titleVisibility: .visible, presenting: pending) { r in
            if r.unsubscribed {
                Button("Przywróć") { Task { await toggle(r) } }
            } else {
                Button("Wypisz", role: .destructive) { Task { await toggle(r) } }
            }
        } message: { r in
            Text(r.unsubscribed
                 ? "Przywrócić \(r.email)? Rób to tylko, jeśli ta osoba sama o to poprosiła."
                 : "Wypisać \(r.email) z newslettera? Nie dostanie kolejnych kampanii.")
        }
        .toast($toast)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            data = try await api.get("/api/admin/newsletter/recipients?\(filter.query)", as: NewsletterRecipientsResponse.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func toggle(_ r: NewsletterRecipient) async {
        let unsub = !r.unsubscribed
        let ok = await mkRun($toast, success: unsub ? "Wypisano \(r.email)" : "Przywrócono \(r.email)") {
            _ = try await api.post("/api/admin/newsletter/unsubscribe", ["email": .string(r.email), "unsubscribed": .bool(unsub)])
        }
        if ok { await load() }
    }
}

/// Pola filtra odbiorców (wspólne dla listy i kreatora kampanii).
struct NewsletterFilterFields: View {
    @Binding var filter: NewsletterFilter

    var body: some View {
        Toggle("Zarejestrowani", isOn: $filter.registered)
        Toggle("…tylko z potwierdzonym e-mailem", isOn: $filter.verifiedOnly)
            .disabled(!filter.registered)
            .padding(.leading, 12)
        Toggle("Kupujący (urządzenie / tokeny)", isOn: $filter.buyers)
        Picker("Kraj zamówienia", selection: $filter.country) {
            Text("Wszyscy").tag("all")
            Text("Polska").tag("PL")
            Text("Zagranica").tag("foreign")
        }
        VStack(alignment: .leading, spacing: 4) {
            Toggle("Tylko ze zgodą marketingową", isOn: $filter.consentOnly)
            Text(filter.consentOnly
                 ? "Bezpieczne dla promocji, rabatów i kuponów."
                 : "Także osoby bez zgody — tylko informacje o produkcie, który już mają (bez promocji i kuponów; art. 398 PKE, RODO).")
                .font(.caption)
                .foregroundStyle(filter.consentOnly ? Color.secondary : Color.orange)
        }
    }
}

/// Licznik odbiorców: aktywni, wypisani, języki.
struct RecipientsSummary: View {
    let data: NewsletterRecipientsResponse?
    let loading: Bool
    let error: String?

    var body: some View {
        if let error, data == nil {
            Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(.red).font(.callout)
        } else if let d = data {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(Fmt.int(d.active.count)).font(.title2.weight(.bold).monospacedDigit()).foregroundStyle(Color.accentColor)
                    Text("odbiorców").foregroundStyle(.secondary)
                    if loading { ProgressView().controlSize(.small) }
                }
                if d.unsubscribedCount > 0 {
                    Text("\(Fmt.int(d.unsubscribedCount)) wypisanych (pominięci)").font(.caption).foregroundStyle(.secondary)
                }
                if !d.byLang.isEmpty {
                    Text("Języki: " + d.byLang.map { "\($0.0.uppercased()) \($0.1)" }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            .accessibilityElement(children: .combine)
        } else {
            HStack { ProgressView(); Text("Liczę…").foregroundStyle(.secondary) }
        }
    }
}

private struct RecipientRow: View {
    let recipient: NewsletterRecipient

    var body: some View {
        let r = recipient
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(r.email).font(.subheadline).foregroundStyle(r.unsubscribed ? Color.secondary : Color.primary)
                    .strikethrough(r.unsubscribed).lineLimit(1)
                Spacer()
                Text(r.lang.uppercased()).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            }
            HStack(spacing: 6) {
                if !r.name.isEmpty { Text(r.name).font(.caption).foregroundStyle(.secondary) }
                if r.registered { StatusBadge(text: "konto", tone: .info) }
                if r.buyer { StatusBadge(text: "kupił", tone: .success) }
                if r.consent { StatusBadge(text: "zgoda", tone: .accent) }
                if r.unsubscribed { StatusBadge(text: "wypisany", tone: .danger) }
                if !r.country.isEmpty { Text(r.country).font(.caption2).foregroundStyle(.secondary) }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
