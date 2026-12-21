import SwiftUI

/// Opinie klientów (zweryfikowane zakupy; prośba 5–14 dni po dostawie). Moderacja
/// (zatwierdź / odrzuć / ukryj opublikowaną), ponowna prośba o opinię, gdy problem klienta
/// jest załatwiony, odpowiedź mailem do klienta, statystyki odpowiedzi i historia z filtrem.
/// API: `GET /api/admin/reviews`, `PATCH /api/admin/reviews?id=` `{status}`, `POST /api/admin/reviews` `{id, action: "resend"}`.
struct ReviewsView: View {
    enum HistoryFilter: String, CaseIterable { case rejected = "Odrzucone", approved = "Zatwierdzone", all = "Wszystkie" }

    @Environment(APIClient.self) private var api

    @State private var data: ReviewsResponse?
    @State private var loading = false
    @State private var error: String?
    @State private var toast: ToastMessage?
    @State private var busyId: String?
    @State private var historyFilter: HistoryFilter = .all
    @State private var pendingResend: CustomerReview?

    private var history: [CustomerReview] {
        (data?.history ?? []).filter { r in
            switch historyFilter {
            case .all: return true
            case .approved: return r.status == "approved"
            case .rejected: return r.status == "rejected"
            }
        }
    }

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
                    statTiles(d.stats)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
                Section {
                    if d.pending.isEmpty {
                        Label("Brak opinii czekających na moderację", systemImage: "checkmark.seal").foregroundStyle(.secondary)
                    }
                    ForEach(d.pending) { r in
                        ReviewCard(review: r, inHistory: false, busy: busyId == r.id, actions: actions(for: r, inHistory: false))
                    }
                } header: {
                    Text("Do moderacji (\(d.pending.count))")
                } footer: {
                    Text("Na stronie pojawiają się tylko zatwierdzone. Przesuń opinię, by szybko zatwierdzić lub odrzucić.")
                }
                if !d.resent.isEmpty {
                    Section("Ponowione prośby — czekają na odpowiedź (\(d.resent.count))") {
                        ForEach(d.resent) { r in
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Stars(rating: r.rating)
                                    Text(r.displayName).font(.subheadline.weight(.semibold))
                                    Text(r.lang.uppercased()).font(.caption2).foregroundStyle(.secondary)
                                }
                                Text("\(r.orderLabel) · \(r.email)").font(.caption).foregroundStyle(.secondary)
                                Text("Wysłano \(Fmt.dateTime(r.resentAt)) (\(r.resendCount)×)").font(.caption2).foregroundStyle(.secondary)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
                Section {
                    Picker("Filtr", selection: $historyFilter) {
                        ForEach(HistoryFilter.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    if history.isEmpty {
                        Text("Brak").foregroundStyle(.secondary)
                    }
                    ForEach(history) { r in
                        ReviewCard(review: r, inHistory: true, busy: busyId == r.id, actions: actions(for: r, inHistory: true))
                    }
                } header: {
                    Text("Historia (\(d.history.count))")
                }
            } else if loading || error == nil {
                HStack { Spacer(); ProgressView("Ładowanie opinii…"); Spacer() }.padding()
            }
        }
        .navigationTitle("Opinie")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                if loading { ProgressView() } else {
                    Button { Task { await load() } } label: { Label("Odśwież", systemImage: "arrow.clockwise") }
                }
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .confirmationDialog("Wysłać ponownie prośbę o opinię?", isPresented: Binding(get: { pendingResend != nil }, set: { if !$0 { pendingResend = nil } }),
                            titleVisibility: .visible, presenting: pendingResend) { r in
            Button("Wyślij prośbę") { Task { await resend(r) } }
        } message: { r in
            Text("Do \(r.email) pójdzie nowa prośba o opinię („zajęliśmy się Twoim zgłoszeniem — zaktualizujesz opinię?”).\n\nObecna opinia zniknie z moderacji i ze statystyk do czasu odpowiedzi, a stary link przestanie działać. Użyj, gdy problem klienta jest już załatwiony.")
        }
        .toast($toast)
    }

    private func statTiles(_ s: ReviewStats) -> some View {
        TileGrid {
            StatTile(title: "Wysłane prośby", value: Fmt.int(s.requested), subtitle: "po dostawie, 5–14 dni", symbol: "envelope")
            StatTile(title: "Odpowiedzi", value: Fmt.pct(s.responseRate * 100, digits: 0),
                     subtitle: "\(Fmt.int(s.responded)) z \(Fmt.int(s.requested))", symbol: "arrowshape.turn.up.left")
            StatTile(title: "Średnia ocena", value: s.avgRating.map { Fmt.decimal($0, digits: 2) } ?? "—",
                     subtitle: "ze wszystkich odpowiedzi", symbol: "star.leadinghalf.filled")
            StatTile(title: "Opublikowane", value: Fmt.int(s.approved),
                     subtitle: s.avgApprovedRating.map { "śr. \(Fmt.decimal($0, digits: 2)) · JSON-LD od 5 opinii" } ?? "JSON-LD od 5 opinii",
                     tone: .success, symbol: "checkmark.seal")
        }
    }

    private func actions(for r: CustomerReview, inHistory: Bool) -> ReviewCard.Actions {
        ReviewCard.Actions(
            approve: (!inHistory || r.status != "approved") ? { Task { await moderate(r, approve: true) } } : nil,
            reject: (!inHistory || r.status == "approved") ? { Task { await moderate(r, approve: false) } } : nil,
            resend: r.status != "approved" ? { pendingResend = r } : nil,
            rejectLabel: inHistory ? "Ukryj (odrzuć)" : "Odrzuć"
        )
    }

    // MARK: - API

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            data = try await api.get("/api/admin/reviews", as: ReviewsResponse.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func moderate(_ r: CustomerReview, approve: Bool) async {
        busyId = r.id
        defer { busyId = nil }
        _ = await mkRun($toast, success: approve ? "Opublikowano opinię: \(r.displayName)" : "Odrzucono opinię: \(r.displayName)") {
            _ = try await api.patch("/api/admin/reviews?id=\(enc(r.id))", ["status": .string(approve ? "approved" : "rejected")])
        }
        // Jak w WWW: po każdej próbie odświeżamy listę.
        await load()
    }

    private func resend(_ r: CustomerReview) async {
        busyId = r.id
        defer { busyId = nil }
        var email = r.email
        _ = await mkRun($toast, success: nil) {
            let res = try await api.post("/api/admin/reviews", ["id": .string(r.id), "action": "resend"])
            if res["ok"].bool == false { throw APIError.message(res["error"].string ?? "Błąd serwera") }
            email = res["email"].string ?? email
            toast = ToastMessage(text: "Wysłano ponownie prośbę o opinię do \(email)")
        }
        await load()
    }
}

/// Gwiazdki oceny 1–5.
private struct Stars: View {
    let rating: Int?
    var body: some View {
        HStack(spacing: 1) {
            ForEach(1...5, id: \.self) { i in
                Image(systemName: i <= (rating ?? 0) ? "star.fill" : "star")
                    .font(.caption2)
                    .foregroundStyle(i <= (rating ?? 0) ? Color.yellow : Color.secondary)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(rating.map { "Ocena \($0) na 5" } ?? "Brak oceny")
    }
}

private struct ReviewCard: View {
    struct Actions {
        var approve: (() -> Void)?
        var reject: (() -> Void)?
        var resend: (() -> Void)?
        var rejectLabel: String
    }

    let review: CustomerReview
    let inHistory: Bool
    let busy: Bool
    let actions: Actions

    var body: some View {
        let r = review
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Stars(rating: r.rating)
                Text(r.displayName).font(.subheadline.weight(.semibold))
                Text(r.lang.uppercased()).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                if r.status == "approved" { StatusBadge(text: "Opublikowana", tone: .success) }
                if r.status == "rejected" { StatusBadge(text: "Odrzucona", tone: .danger) }
                if busy { ProgressView().controlSize(.small) }
            }
            if r.text.isEmpty {
                Text("(sama ocena, bez treści)").italic().foregroundStyle(.secondary).font(.callout)
            } else {
                Text(r.text).font(.callout).textSelection(.enabled)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text("Zamówienie \(r.orderLabel) · \(r.email)")
                Text("Prośba: \(Fmt.dateTime(r.requestedAt)) · opinia: \(Fmt.dateTime(r.submittedAt))")
                if let m = r.moderatedAt { Text("Decyzja: \(Fmt.dateTime(m))") }
                if r.resendCount > 0 { Text("Ponowiono \(r.resendCount)× (\(Fmt.dateTime(r.resentAt)))") }
            }
            .font(.caption2)
            .foregroundStyle(.secondary)
            HStack(spacing: 8) {
                if let a = actions.approve {
                    Button(action: a) { Label("Zatwierdź", systemImage: "checkmark") }
                        .buttonStyle(.borderedProminent).tint(.green)
                }
                if let a = actions.reject {
                    Button(action: a) { Label(actions.rejectLabel, systemImage: "xmark") }
                        .buttonStyle(.bordered).tint(.red)
                }
                Menu {
                    if let a = actions.resend {
                        Button(action: a) { Label("Wyślij ponownie prośbę", systemImage: "paperplane") }
                    }
                    if let url = mailURL {
                        Link(destination: url) { Label("Odpowiedz mailem", systemImage: "envelope") }
                    }
                    Button { UIPasteboard.general.string = r.email } label: { Label("Kopiuj e-mail", systemImage: "doc.on.doc") }
                    Button { UIPasteboard.general.string = r.orderLabel } label: { Label("Kopiuj nr zamówienia", systemImage: "number") }
                } label: {
                    Image(systemName: "ellipsis.circle").imageScale(.large)
                }
                .accessibilityLabel("Więcej akcji")
            }
            .controlSize(.small)
            .buttonBorderShape(.capsule)
            .disabled(busy)
            .padding(.top, 2)
        }
        .padding(.vertical, 4)
        .swipeActions(edge: .leading) {
            if let a = actions.approve {
                Button(action: a) { Label("Zatwierdź", systemImage: "checkmark") }.tint(.green)
            }
        }
        .swipeActions(edge: .trailing) {
            if let a = actions.reject {
                Button(action: a) { Label(actions.rejectLabel, systemImage: "xmark") }.tint(.red)
            }
        }
    }

    /// Odpowiedź do klienta mailem (temat z numerem zamówienia).
    private var mailURL: URL? {
        guard !review.email.isEmpty else { return nil }
        var c = URLComponents()
        c.scheme = "mailto"
        c.path = review.email
        c.queryItems = [URLQueryItem(name: "subject", value: "Twoja opinia o KalkMate — zamówienie \(review.orderLabel)")]
        return c.url
    }
}
