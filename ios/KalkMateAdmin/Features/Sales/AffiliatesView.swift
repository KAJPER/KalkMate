import SwiftUI

/// Program partnerski — kody partnerów, poziomy prowizji, saldo i wypłaty.
/// Odpowiednik `pages-extra/src/affiliates.rs` (`/admin/partnerzy` w WWW).
/// API: `GET /api/admin/affiliates`, `PATCH ?payout=ID { status: paid|rejected, note? }`
/// (mail do klienta wysyła serwer), `PATCH ?code=KOD { active }`.
/// IBAN to dana wrażliwa — domyślnie zamaskowany, podgląd i kopiowanie na żądanie.
struct AffiliatesView: View {
    @Environment(APIClient.self) private var api

    enum Tab: String, CaseIterable, Hashable {
        case payouts, partners, history, tiers
        var label: String {
            switch self {
            case .payouts: return "Do wypłaty"
            case .partners: return "Partnerzy"
            case .history: return "Historia"
            case .tiers: return "Poziomy"
            }
        }
    }

    @State private var affiliates: [Sales.Affiliate] = []
    @State private var payouts: [Sales.Payout] = []
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var tab: Tab = .payouts
    @State private var query = ""
    @State private var revealed: Set<String> = []
    @State private var busyKey: String?
    @State private var confirm: SalesConfirm?
    @State private var prompt: SalesPrompt?
    @State private var toast: ToastMessage?

    private var todo: [Sales.Payout] { payouts.filter(\.isTodo) }
    private var history: [Sales.Payout] { payouts.filter { !$0.isTodo } }

    private func chipCount(_ t: Tab) -> Int? {
        switch t {
        case .payouts: return todo.count
        case .partners: return affiliates.count
        case .history: return history.count
        case .tiers: return nil
        }
    }

    private func matches(_ text: String) -> Bool {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty || text.lowercased().contains(q)
    }

    var body: some View {
        List {
            SalesChips(selection: $tab, chips: Tab.allCases.map { t in
                SalesChip(value: t, label: t.label, count: chipCount(t))
            })
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if loadedOnce {
                Section {
                    tiles.listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                }
            }
            if !loadedOnce {
                SalesLoadingRow(text: "Ładowanie programu partnerskiego…")
            } else {
                switch tab {
                case .payouts: payoutsSection
                case .partners: partnersSection
                case .history: historySection
                case .tiers: tiersSection
                }
            }
        }
        .navigationTitle("Program partnerski")
        .searchable(text: $query, prompt: "Kod, e-mail, właściciel konta")
        .refreshable { await load() }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(30))
            }
        }
        .salesConfirm($confirm)
        .salesPrompt($prompt)
        .toast($toast)
    }

    private var tiles: some View {
        TileGrid {
            StatTile(title: "Do wypłaty", value: Fmt.money(todo.reduce(0) { $0 + $1.amount }, "pln"),
                     subtitle: Fmt.plural(todo.count, "zlecenie", "zlecenia", "zleceń"), tone: todo.isEmpty ? .neutral : .warning,
                     symbol: "banknote")
            StatTile(title: "Aktywni partnerzy", value: Fmt.int(affiliates.filter(\.active).count),
                     subtitle: "z \(affiliates.count)", symbol: "person.2.wave.2")
            StatTile(title: "Sprzedane sztuki", value: Fmt.int(affiliates.reduce(0) { $0 + $1.units }), symbol: "cart")
            StatTile(title: "Saldo partnerów", value: Fmt.money(affiliates.reduce(0) { $0 + $1.available }, "pln"),
                     subtitle: "w karencji \(Fmt.money(affiliates.reduce(0) { $0 + $1.pending }, "pln"))", symbol: "wallet.pass")
        }
        .padding(.vertical, 4)
    }

    // MARK: - Wypłaty do zrobienia

    @ViewBuilder
    private var payoutsSection: some View {
        let rows = todo.filter { matches("\($0.who) \($0.holder) \($0.iban)") }
        Section {
            if rows.isEmpty {
                ContentUnavailableView("Brak wypłat do zrobienia", systemImage: "checkmark.circle",
                                       description: Text("Nowe zlecenia wypłaty pojawią się tutaj."))
            }
            ForEach(rows) { p in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(Fmt.money(p.amount, "pln")).font(.title3.weight(.semibold).monospacedDigit())
                        Spacer()
                        Text(Fmt.relative(p.createdAt)).font(.caption).foregroundStyle(.secondary)
                    }
                    Text(p.who).font(.subheadline).lineLimit(1)
                    ibanRow(p)
                    if !p.holder.isEmpty {
                        Text("Odbiorca: \(p.holder)").font(.caption).foregroundStyle(.secondary)
                    }
                    HStack {
                        // Po przelewie w banku — potwierdzenie mówi, że to tylko oznaczenie wypłaty.
                        Button("Wypłać", systemImage: "checkmark") { askPaid(p) }
                            .accentProminentButton()
                        Button("Odrzuć", systemImage: "xmark", role: .destructive) { askReject(p) }
                            .buttonStyle(.bordered)
                        if busyKey == p.id { ProgressView() }
                    }
                    .controlSize(.small)
                    .disabled(busyKey != nil)
                }
                .padding(.vertical, 4)
            }
        } footer: {
            Text("Najpierw zrób przelew w banku, potem oznacz jako wypłacone — klient dostanie maila. Odrzucenie zwraca kwotę do salda partnera.")
        }
    }

    @ViewBuilder
    private func ibanRow(_ p: Sales.Payout) -> some View {
        if !p.iban.isEmpty {
            let shown = revealed.contains(p.id)
            HStack {
                Text(shown ? Sales.groupIBAN(p.iban) : Sales.maskIBAN(p.iban))
                    .font(.callout.monospaced())
                    .textSelection(.enabled)
                Spacer()
                Button(shown ? "Ukryj" : "Pokaż", systemImage: shown ? "eye.slash" : "eye") {
                    if shown { revealed.remove(p.id) } else { revealed.insert(p.id) }
                }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                Button("Kopiuj IBAN", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = p.iban.filter { !$0.isWhitespace }
                    toast = ToastMessage(text: "Skopiowano IBAN")
                }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
            }
        }
    }

    // MARK: - Partnerzy

    @ViewBuilder
    private var partnersSection: some View {
        let rows = affiliates.filter { matches("\($0.code) \($0.who)") }
        Section {
            if rows.isEmpty {
                ContentUnavailableView("Brak partnerów", systemImage: "person.2.wave.2")
            }
            ForEach(rows) { a in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(a.code).font(.subheadline.monospaced().weight(.semibold))
                        StatusBadge(text: "\(Sales.tierName(a.tierKey)) · \(a.tierPct)%", tone: .accent)
                        Spacer()
                        if !a.active { StatusBadge(text: "wyłączony", tone: .neutral) }
                    }
                    Text(a.who).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    HStack(spacing: 12) {
                        Label(Fmt.int(a.units), systemImage: "cart")
                        Label(Fmt.money(a.available, "pln"), systemImage: "wallet.pass")
                        if a.pending > 0 { Label(Fmt.money(a.pending, "pln"), systemImage: "hourglass") }
                    }
                    .font(.caption)
                    if let next = Sales.nextTier(units: a.units) {
                        ProgressView(value: Double(a.units), total: Double(max(1, next.minUnits))) {
                            Text("Do poziomu \(next.name) (\(next.pct)%): \(next.minUnits - a.units) szt.").font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                    DisclosureGroup("Szczegóły") {
                        InfoRow(label: "Zarobione", value: Fmt.money(a.earned, "pln"))
                        InfoRow(label: "Wypłacone", value: Fmt.money(a.paidOut, "pln"))
                        InfoRow(label: "Dostępne", value: Fmt.money(a.available, "pln"))
                        InfoRow(label: "W karencji", value: Fmt.money(a.pending, "pln"))
                        InfoRow(label: "Konto", value: a.userId, monospaced: true, copyable: true)
                    }
                    .font(.caption)
                }
                .padding(.vertical, 2)
                .swipeActions {
                    Button(a.active ? "Wyłącz" : "Włącz", systemImage: a.active ? "pause.circle" : "play.circle") { askToggle(a) }
                        .tint(a.active ? .orange : .green)
                }
                .contextMenu {
                    Button("Kopiuj kod", systemImage: "doc.on.doc") { UIPasteboard.general.string = a.code }
                    if let e = a.email { Button("Kopiuj e-mail", systemImage: "envelope") { UIPasteboard.general.string = e } }
                    Button(a.active ? "Wyłącz kod" : "Włącz kod", systemImage: a.active ? "pause.circle" : "play.circle") { askToggle(a) }
                }
            }
        } footer: {
            Text("Przesuń w lewo, aby wyłączyć lub włączyć kod partnera. Wyłączony kod nie daje rabatu ani prowizji.")
        }
    }

    // MARK: - Historia

    @ViewBuilder
    private var historySection: some View {
        let rows = history.filter { matches("\($0.who) \($0.holder) \($0.note)") }
        Section("Historia wypłat i wymian") {
            if rows.isEmpty {
                ContentUnavailableView("Brak historii", systemImage: "clock")
            }
            ForEach(rows) { p in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(p.kind == "tokens" ? "Tokeny AI" : "Przelew").font(.subheadline.weight(.semibold))
                        Text(Fmt.money(p.amount, "pln")).font(.subheadline.monospacedDigit())
                        Spacer()
                        StatusBadge(p.statusBadge)
                    }
                    Text(p.who).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    if let t = p.tokens {
                        Text("\(Sales.tokensText(t)) tokenów").font(.caption).foregroundStyle(.secondary)
                    }
                    ibanRow(p)
                    Text("Zlecono \(Fmt.dateTime(p.createdAt))\(p.processedAt != nil ? " · rozliczono \(Fmt.dateTime(p.processedAt))" : "")")
                        .font(.caption2).foregroundStyle(.secondary)
                    if !p.note.isEmpty {
                        Text("Uwaga: \(p.note)").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .padding(.vertical, 2)
            }
        }
    }

    // MARK: - Poziomy

    private var tiersSection: some View {
        Section {
            ForEach(Sales.affiliateTiers, id: \.key) { t in
                let n = affiliates.filter { $0.tierKey == t.key }.count
                HStack {
                    Text(t.name).font(.body.weight(.semibold))
                    Spacer()
                    Text("od \(Fmt.plural(t.minUnits, "sztuki", "sztuk", "sztuk"))").foregroundStyle(.secondary)
                    Text("\(t.pct)%").font(.body.monospacedDigit().weight(.semibold)).frame(width: 48, alignment: .trailing)
                }
                .badge(n)
            }
        } header: {
            Text("Poziomy prowizji")
        } footer: {
            Text("Poziom zależy od liczby sprzedanych sztuk z kodu partnera (lib/affiliates.ts). Liczba po prawej — ilu partnerów jest teraz na danym poziomie.")
        }
    }

    // MARK: - Akcje

    private func load() async {
        do {
            let r = try await api.sales("/api/admin/affiliates", as: Sales.AffiliatesResponse.self)
            affiliates = r.affiliates
            payouts = r.payouts
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }

    private func patch(_ key: String, _ path: String, _ body: JSON, ok: @escaping @MainActor (JSON) -> String) {
        Task {
            busyKey = key
            defer { busyKey = nil }
            do {
                let r = try await api.sales("PATCH", path, body)
                toast = ToastMessage(text: ok(r))
            } catch {
                toast = ToastMessage(text: APIError.describe(error), isError: true)
            }
            await load()
        }
    }

    private func askPaid(_ p: Sales.Payout) {
        confirm = SalesConfirm(title: "Oznaczyć jako wypłacone?",
                               message: "\(Fmt.money(p.amount, "pln")) dla \(p.who). Zrób to po wysłaniu przelewu — klient dostanie maila z potwierdzeniem.",
                               confirm: "Oznacz jako wypłacone") {
            patch(p.id, "/api/admin/affiliates?payout=\(enc(p.id))", ["status": "paid"]) { r in
                (r["mailed"].bool ?? false) ? "Wypłata oznaczona — mail wysłany." : "Wypłata oznaczona (mail NIE wyszedł)."
            }
        }
    }

    private func askReject(_ p: Sales.Payout) {
        prompt = SalesPrompt(title: "Odrzucić wypłatę?",
                             message: "\(Fmt.money(p.amount, "pln")) wróci do salda \(p.who). Powód trafi do maila (opcjonalnie).",
                             placeholder: "np. nieprawidłowy numer konta", confirm: "Odrzuć", destructive: true) { text in
            var body: [String: JSON] = ["status": "rejected"]
            let note = text.trimmingCharacters(in: .whitespaces)
            if !note.isEmpty { body["note"] = .string(note) }
            patch(p.id, "/api/admin/affiliates?payout=\(enc(p.id))", .object(body)) { r in
                (r["mailed"].bool ?? false) ? "Wypłata odrzucona — mail wysłany." : "Wypłata odrzucona (mail NIE wyszedł)."
            }
        }
    }

    private func askToggle(_ a: Sales.Affiliate) {
        let next = !a.active
        confirm = SalesConfirm(title: next ? "Włączyć kod \(a.code)?" : "Wyłączyć kod \(a.code)?",
                               message: next ? "Kod znów będzie dawał rabat i prowizję." : "Klienci nie użyją już tego kodu, a partner nie dostanie prowizji z nowych zamówień.",
                               confirm: next ? "Włącz" : "Wyłącz", destructive: !next) {
            patch(a.code, "/api/admin/affiliates?code=\(enc(a.code))", ["active": .bool(next)]) { _ in
                next ? "Kod \(a.code) włączony" : "Kod \(a.code) wyłączony"
            }
        }
    }
}
