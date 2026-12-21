import SwiftUI

/// Kupony rabatowe: lista, statystyki per kupon, tworzenie, włącz/wyłącz, usuwanie.
/// Kody osobiste (flow mailingowe: `email` + `source`) w osobnym filtrze.
/// API: `GET/POST /api/admin/coupons`, `PATCH|DELETE /api/admin/coupons?id=`.
@MainActor
@Observable
final class CouponsStore {
    var coupons: [Sales.Coupon] = []
    var loading = false
    var loadedOnce = false
    var error: String?
    var busyId: String?

    func load(_ api: APIClient) async {
        loading = true
        defer { loading = false }
        do {
            coupons = try await api.sales("/api/admin/coupons", as: Sales.CouponsResponse.self).coupons
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }

    func setActive(_ api: APIClient, _ c: Sales.Coupon, _ active: Bool) async throws {
        busyId = c.id
        defer { busyId = nil }
        _ = try await api.sales("PATCH", "/api/admin/coupons?id=\(enc(c.id))", ["active": .bool(active)])
        if let i = coupons.firstIndex(where: { $0.id == c.id }) { coupons[i].active = active }
    }

    func delete(_ api: APIClient, _ c: Sales.Coupon) async throws {
        busyId = c.id
        defer { busyId = nil }
        _ = try await api.sales("DELETE", "/api/admin/coupons?id=\(enc(c.id))")
        coupons.removeAll { $0.id == c.id }
    }
}

enum CouponFilter: String, CaseIterable, Hashable {
    case active, manual, personal, inactive, all

    var label: String {
        switch self {
        case .active: return "Aktywne"
        case .manual: return "Ręczne"
        case .personal: return "Osobiste"
        case .inactive: return "Nieaktywne"
        case .all: return "Wszystkie"
        }
    }

    func matches(_ c: Sales.Coupon, now: Date) -> Bool {
        let usable = c.active && !c.expired(now: now) && !c.usedUp
        switch self {
        case .active: return usable
        case .manual: return !c.isPersonal
        case .personal: return c.isPersonal
        case .inactive: return !usable
        case .all: return true
        }
    }
}

struct CouponsView: View {
    @Environment(APIClient.self) private var api
    @State private var store = CouponsStore()
    @State private var filter: CouponFilter = .manual
    @State private var query = ""
    @State private var creating = false
    @State private var confirm: SalesConfirm?
    @State private var toast: ToastMessage?

    private var shown: [Sales.Coupon] {
        let now = Date()
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return store.coupons.filter { c in
            filter.matches(c, now: now)
                && (q.isEmpty || "\(c.code) \(c.email ?? "") \(c.source ?? "")".lowercased().contains(q))
        }
    }

    var body: some View {
        let now = Date()
        List {
            SalesChips(selection: $filter, chips: CouponFilter.allCases.map { f in
                SalesChip(value: f, label: f.label, count: store.coupons.filter { f.matches($0, now: now) }.count)
            })
            if let error = store.error {
                Section {
                    ErrorBanner(message: error) { Task { await store.load(api) } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if store.loadedOnce && filter != .personal {
                Section {
                    summary
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if !store.loadedOnce {
                    SalesLoadingRow(text: "Ładowanie kuponów…")
                } else if shown.isEmpty && store.error == nil {
                    ContentUnavailableView(query.isEmpty ? "Brak kuponów" : "Nic nie znaleziono", systemImage: "ticket",
                                           description: Text(query.isEmpty ? "W tym widoku nie ma kuponów." : "Spróbuj innego kodu lub e-maila."))
                }
                ForEach(shown) { c in
                    NavigationLink {
                        CouponDetailView(store: store, couponId: c.id)
                    } label: {
                        CouponRow(coupon: c, now: now)
                    }
                    .swipeActions(edge: .trailing) {
                        Button("Usuń", systemImage: "trash", role: .destructive) { askDelete(c) }
                        Button(c.active ? "Wyłącz" : "Włącz", systemImage: c.active ? "pause.circle" : "play.circle") {
                            toggle(c)
                        }
                        .tint(c.active ? .orange : .green)
                    }
                    .contextMenu {
                        Button("Kopiuj kod", systemImage: "doc.on.doc") { UIPasteboard.general.string = c.code }
                        Button(c.active ? "Wyłącz" : "Włącz", systemImage: c.active ? "pause.circle" : "play.circle") { toggle(c) }
                        Button("Usuń", systemImage: "trash", role: .destructive) { askDelete(c) }
                    }
                }
            } footer: {
                if filter == .personal {
                    Text("Kody osobiste tworzą flow mailingowe (np. przypomnienie o płatności) — działają tylko dla adresu klienta.")
                }
            }
        }
        .navigationTitle("Kupony")
        .searchable(text: $query, prompt: "Kod, e-mail, źródło")
        .refreshable { await store.load(api) }
        .task { await store.load(api) }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Nowy kupon", systemImage: "plus") { creating = true }
            }
        }
        .sheet(isPresented: $creating) {
            CouponFormView { code in
                toast = ToastMessage(text: "Utworzono kupon \(code)")
                Task { await store.load(api) }
            }
        }
        .salesConfirm($confirm)
        .toast($toast)
    }

    private var summary: some View {
        let manual = store.coupons.filter { !$0.isPersonal }
        let paid = manual.reduce(0) { $0 + ($1.stats?.paid ?? 0) }
        var pln = 0, eur = 0, discPln = 0, discEur = 0
        for c in manual {
            for cur in c.stats?.currencies ?? [] {
                if cur.code.lowercased() == "eur" { eur += cur.revenue; discEur += cur.discount } else { pln += cur.revenue; discPln += cur.discount }
            }
        }
        return TileGrid {
            StatTile(title: "Opłacone z kuponem", value: Fmt.int(paid), symbol: "cart")
            StatTile(title: "Przychód", value: Fmt.moneyPair(pln: pln, eur: eur), tone: .success, symbol: "banknote")
            StatTile(title: "Udzielone rabaty", value: Fmt.moneyPair(pln: discPln, eur: discEur), symbol: "percent")
            StatTile(title: "Aktywne kody", value: Fmt.int(manual.filter { $0.active && !$0.expired() && !$0.usedUp }.count), symbol: "ticket")
        }
        .padding(.vertical, 4)
    }

    private func toggle(_ c: Sales.Coupon) {
        Task {
            do {
                try await store.setActive(api, c, !c.active)
                toast = ToastMessage(text: c.active ? "Kupon \(c.code) wyłączony" : "Kupon \(c.code) włączony")
            } catch {
                toast = ToastMessage(text: APIError.describe(error), isError: true)
            }
        }
    }

    private func askDelete(_ c: Sales.Coupon) {
        confirm = SalesConfirm(title: "Usunąć kupon \(c.code)?",
                               message: "Kupon zniknie na zawsze (statystyki zamówień zostaną). Jeśli chcesz go tylko zatrzymać — wyłącz go.",
                               confirm: "Usuń kupon", destructive: true) {
            Task {
                do {
                    try await store.delete(api, c)
                    toast = ToastMessage(text: "Usunięto kupon \(c.code)")
                } catch {
                    toast = ToastMessage(text: APIError.describe(error), isError: true)
                }
            }
        }
    }
}

struct CouponRow: View {
    let coupon: Sales.Coupon
    var now = Date()

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(coupon.code).font(.subheadline.monospaced().weight(.semibold)).lineLimit(1)
                Text(coupon.describe).font(.subheadline.weight(.semibold)).foregroundStyle(Color.accentColor)
                Spacer(minLength: 4)
                StatusBadge(coupon.statusBadge(now: now)).fixedSize()
            }
            // Każda informacja w całości („do 31.05.2027”, „11 349,00 zł”) — gdy brakuje miejsca,
            // przechodzi do następnej linii zamiast łamać się w środku.
            FlowLayout(spacing: 10, lineSpacing: 2) {
                Label(coupon.usesText, systemImage: "person.2")
                if let e = coupon.expiresAt {
                    Label("do\(Fmt.nbsp)\(Fmt.date(JSONDate.parse(e), tz: Fmt.warsaw))", systemImage: "calendar")
                }
                if let s = coupon.stats, s.paid > 0 {
                    Label(s.revenueText, systemImage: "banknote")
                }
            }
            // Jawny styl: w niestandardowym `Layout` etykiety domyślnie pokazywały same ikony.
            .labelStyle(.titleAndIcon)
            .lineLimit(1)
            .font(.caption)
            .foregroundStyle(.secondary)
            if let email = coupon.email {
                Text(email + (coupon.source.map { " · \($0)" } ?? "")).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
        .padding(.vertical, 2)
    }
}

struct CouponDetailView: View {
    let store: CouponsStore
    let couponId: String

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss
    @State private var confirm: SalesConfirm?
    @State private var toast: ToastMessage?

    var body: some View {
        Group {
            if let c = store.coupons.first(where: { $0.id == couponId }) {
                form(c)
            } else {
                ContentUnavailableView("Kupon usunięty", systemImage: "ticket")
            }
        }
        .navigationTitle(store.coupons.first { $0.id == couponId }?.code ?? "Kupon")
        .navigationBarTitleDisplayMode(.inline)
        .salesConfirm($confirm)
        .toast($toast)
    }

    private func form(_ c: Sales.Coupon) -> some View {
        Form {
            Section {
                HStack {
                    Text(c.code).font(.title2.monospaced().weight(.bold)).textSelection(.enabled)
                    Spacer()
                    StatusBadge(c.statusBadge())
                }
                Button("Kopiuj kod", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = c.code
                    toast = ToastMessage(text: "Skopiowano \(c.code)")
                }
            }
            Section("Rabat") {
                InfoRow(label: "Typ", value: c.isPercent ? "Procentowy" : "Kwotowy")
                InfoRow(label: "Wartość", value: c.describe)
                InfoRow(label: "Użycia", value: c.usesText)
                InfoRow(label: "Ważny do", value: c.expiresAt.map { Fmt.date(JSONDate.parse($0), tz: Fmt.warsaw) } ?? "bez terminu")
                InfoRow(label: "Utworzono", value: Fmt.dateTime(c.createdAt))
            }
            if c.isPersonal {
                Section("Kod osobisty") {
                    InfoRow(label: "Tylko dla", value: c.email ?? "—", copyable: true)
                    InfoRow(label: "Źródło", value: c.source ?? "—", monospaced: true)
                }
            }
            Section("Statystyki") {
                if let s = c.stats {
                    InfoRow(label: "Opłacone zamówienia", value: Fmt.int(s.paid))
                    InfoRow(label: "Nieopłacone", value: Fmt.int(s.unpaid))
                    InfoRow(label: "Przychód", value: s.revenueText)
                    InfoRow(label: "Udzielony rabat", value: s.discountText)
                    InfoRow(label: "Ostatnie użycie", value: Fmt.dateTime(s.lastUsed))
                } else {
                    Text("Kupon nie był jeszcze użyty w zamówieniu.").foregroundStyle(.secondary)
                }
            }
            Section {
                Toggle("Aktywny", isOn: Binding(get: { c.active }, set: { v in
                    Task {
                        do {
                            try await store.setActive(api, c, v)
                            toast = ToastMessage(text: v ? "Kupon włączony" : "Kupon wyłączony")
                        } catch {
                            toast = ToastMessage(text: APIError.describe(error), isError: true)
                        }
                    }
                }))
                .disabled(store.busyId == c.id)
                Button("Usuń kupon", systemImage: "trash", role: .destructive) {
                    confirm = SalesConfirm(title: "Usunąć kupon \(c.code)?", message: "Tej operacji nie da się cofnąć.",
                                           confirm: "Usuń kupon", destructive: true) {
                        Task {
                            do {
                                try await store.delete(api, c)
                                dismiss()
                            } catch {
                                toast = ToastMessage(text: APIError.describe(error), isError: true)
                            }
                        }
                    }
                }
            } footer: {
                Text("Serwer pozwala zmienić tylko stan kuponu. Inną wartość lub termin ustaw, tworząc nowy kod.")
            }
        }
    }
}

/// Nowy kupon (`POST /api/admin/coupons`) — walidacja jak na serwerze.
struct CouponFormView: View {
    let onCreated: @MainActor (String) -> Void

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var percent = true
    @State private var value = ""
    @State private var maxUses = ""
    @State private var hasExpiry = true
    @State private var expires = Calendar.current.date(byAdding: .day, value: 30, to: Date()) ?? Date()
    @State private var error: String?
    @State private var saving = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        TextField("Kod (np. MATURA27)", text: $code)
                            .font(.body.monospaced())
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .onChange(of: code) { _, v in
                                let up = v.uppercased().replacingOccurrences(of: " ", with: "")
                                if up != v { code = up }
                            }
                        Button("Losuj", systemImage: "dice") { code = Self.randomCode() }
                            .labelStyle(.iconOnly)
                    }
                } header: {
                    Text("Kod")
                } footer: {
                    Text("Min. 3 znaki: A–Z, 0–9, - i _. Kod nie może być kodem partnera.")
                }
                Section("Rabat") {
                    Picker("Typ", selection: $percent) {
                        Text("Procent").tag(true)
                        Text("Kwota (zł)").tag(false)
                    }
                    .pickerStyle(.segmented)
                    HStack {
                        TextField(percent ? "1–100" : "np. 50", text: $value).keyboardType(.decimalPad)
                        Text(percent ? "%" : "zł").foregroundStyle(.secondary)
                    }
                }
                Section {
                    TextField("Limit użyć (puste = bez limitu)", text: $maxUses).keyboardType(.numberPad)
                    Toggle("Termin ważności", isOn: $hasExpiry)
                    if hasExpiry {
                        DatePicker("Ważny do", selection: $expires, in: Date()..., displayedComponents: .date)
                    }
                } header: {
                    Text("Ograniczenia")
                } footer: {
                    Text("Kupon działa do końca wybranego dnia (czas polski).")
                }
                if let error {
                    Section { ErrorBanner(message: error).listRowInsets(EdgeInsets()).listRowBackground(Color.clear) }
                }
            }
            .navigationTitle("Nowy kupon")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button("Utwórz") { Task { await save() } } }
                }
            }
            .interactiveDismissDisabled(saving)
        }
    }

    private static func randomCode() -> String {
        let chars = Array("ABCDEFGHJKMNPQRSTUVWXYZ23456789")
        return "KM" + String((0..<6).map { _ in chars.randomElement() ?? "X" })
    }

    private func save() async {
        switch Sales.couponBody(code: code, percent: percent, value: value, maxUses: maxUses, expires: hasExpiry ? expires : nil) {
        case .failure(let e):
            error = e.errorDescription
        case .success(let body):
            saving = true
            defer { saving = false }
            do {
                let r = try await api.sales("POST", "/api/admin/coupons", body)
                onCreated(r["code"].string ?? code)
                dismiss()
            } catch {
                self.error = APIError.describe(error)
            }
        }
    }
}
