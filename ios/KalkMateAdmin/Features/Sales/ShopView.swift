import SwiftUI

/// Sklep — cena kalkulatora (PLN/EUR, tylko właściciel) i banery promocyjne na górze strony.
/// Odpowiednik `pages-shop` (price.rs, banners.rs).
/// API: `GET/PUT /api/admin/shop/price`, `GET/POST /api/admin/banners`,
/// `PATCH|DELETE /api/admin/banners/{id}`.
struct ShopView: View {
    @Environment(APIClient.self) private var api

    @State private var price: Sales.ShopPrice?
    @State private var priceError: String?
    @State private var plnText = ""
    @State private var eurText = ""
    @State private var reason = ""
    @State private var savingPrice = false
    @State private var confirmPrice = false
    @State private var showHistory = false

    @State private var banners: Sales.BannersResponse?
    @State private var bannersError: String?
    @State private var editing: BannerEdit?
    @State private var busyBanner: String?

    @State private var confirm: SalesConfirm?
    @State private var toast: ToastMessage?

    struct BannerEdit: Identifiable {
        let id = UUID()
        var banner: Sales.Banner?
    }

    var body: some View {
        List {
            priceSection
            bannersSection
        }
        .navigationTitle("Sklep")
        .refreshable { await loadAll() }
        .task { await loadAll() }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Link(destination: URL(string: api.baseURL) ?? URL(string: "https://kalkmate.pl")!) {
                    Image(systemName: "safari")
                }
                .accessibilityLabel("Podgląd strony")
            }
        }
        .sheet(item: $editing) { e in
            if let cfg = banners {
                BannerEditView(config: cfg, banner: e.banner) { saved in
                    toast = ToastMessage(text: e.banner == nil ? "Baner dodany" : "Baner zapisany")
                    _ = saved
                    Task { await loadBanners() }
                }
            }
        }
        .confirmationDialog("Zmienić cenę?", isPresented: $confirmPrice, titleVisibility: .visible) {
            Button("Zapisz nową cenę") { Task { await savePrice() } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text(priceConfirmText)
        }
        .salesConfirm($confirm)
        .toast($toast)
    }

    // MARK: - Cena

    private var newPln: Int? { Self.cents(plnText) }
    private var newEur: Int? { Self.cents(eurText) }

    /// „699” / „699,00” → grosze.
    private static func cents(_ s: String) -> Int? {
        let t = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".").replacingOccurrences(of: " ", with: "")
        guard !t.isEmpty, let v = Double(t), v.isFinite, v > 0 else { return nil }
        return Int((v * 100).rounded())
    }

    private static func text(_ cents: Int) -> String {
        cents % 100 == 0 ? "\(cents / 100)" : String(format: "%.2f", Double(cents) / 100).replacingOccurrences(of: ".", with: ",")
    }

    private var priceChanged: Bool {
        guard let p = price else { return false }
        return newPln != p.pln || newEur != p.eur
    }

    private var priceValidation: String? {
        guard let p = price else { return nil }
        guard let pln = newPln, (p.min...p.max).contains(pln) else {
            return "Cena PLN: \(Fmt.money(p.min, "pln"))–\(Fmt.money(p.max, "pln"))."
        }
        guard let eur = newEur, (p.min...p.max).contains(eur) else {
            return "Cena EUR: \(Fmt.money(p.min, "eur"))–\(Fmt.money(p.max, "eur"))."
        }
        if reason.count > 300 { return "Powód: najwyżej 300 znaków." }
        return nil
    }

    private var bigChange: Bool {
        guard let p = price, let pln = newPln, let eur = newEur else { return false }
        func big(_ a: Int, _ b: Int) -> Bool { b > 0 && (a > b * 2 || a * 2 < b) }
        return big(pln, p.pln) || big(eur, p.eur)
    }

    private var priceConfirmText: String {
        guard let p = price, let pln = newPln, let eur = newEur else { return "" }
        return "PLN: \(Fmt.money(p.pln, "pln")) → \(Fmt.money(pln, "pln"))\nEUR: \(Fmt.money(p.eur, "eur")) → \(Fmt.money(eur, "eur"))\n\nNowa cena działa od razu w sklepie. Płatności w toku zachowują cenę z chwili utworzenia."
    }

    @ViewBuilder
    private var priceSection: some View {
        Section {
            if let priceError {
                ErrorBanner(message: priceError) { Task { await loadPrice() } }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            if let p = price {
                LabeledContent("Obecna cena") {
                    Text("\(Fmt.money(p.pln, "pln")) · \(Fmt.money(p.eur, "eur"))").monospacedDigit()
                }
                HStack {
                    Text("PLN")
                    TextField("699", text: $plnText).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    Text("zł").foregroundStyle(.secondary)
                }
                HStack {
                    Text("EUR")
                    TextField("169", text: $eurText).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    Text("€").foregroundStyle(.secondary)
                }
                TextField("Powód zmiany (opcjonalnie, do historii)", text: $reason)
                if priceChanged, let msg = priceValidation {
                    Text(msg).font(.footnote).foregroundStyle(.red)
                } else if priceChanged && bigChange {
                    Text("Duża zmiana ceny (ponad dwukrotna) — sprawdź, czy nie ma literówki (kwoty są w zł / €, nie w groszach).")
                        .font(.footnote).foregroundStyle(.orange)
                }
                HStack {
                    Button("Zapisz cenę") { confirmPrice = true }
                        .buttonStyle(.borderedProminent)
                        .disabled(!priceChanged || priceValidation != nil || savingPrice)
                    if priceChanged {
                        Button("Przywróć") { fillPrice(p) }.buttonStyle(.bordered)
                    }
                    Spacer()
                    if savingPrice { ProgressView() }
                }
                if p.pln != p.defaultPln || p.eur != p.defaultEur {
                    Button("Wstaw cenę domyślną (\(Fmt.money(p.defaultPln, "pln")) / \(Fmt.money(p.defaultEur, "eur")))") {
                        plnText = Self.text(p.defaultPln)
                        eurText = Self.text(p.defaultEur)
                    }
                    .font(.footnote)
                }
                if !p.history.isEmpty {
                    DisclosureGroup("Historia zmian (\(p.history.count))", isExpanded: $showHistory) {
                        ForEach(p.history) { h in
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(Fmt.money(h.oldPln, "pln")) → \(Fmt.money(h.newPln, "pln")) · \(Fmt.money(h.oldEur, "eur")) → \(Fmt.money(h.newEur, "eur"))")
                                    .font(.footnote.monospacedDigit())
                                Text("\(Fmt.dateTime(h.changedAt)) · \(h.actor)\(h.reason.isEmpty ? "" : " · \(h.reason)")")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            } else if priceError == nil {
                SalesLoadingRow(text: "Ładowanie ceny…")
            }
        } header: {
            Text("Cena kalkulatora")
        } footer: {
            Text("Tylko właściciel (moderator nie ma dostępu). Kwoty w zł / €.")
        }
    }

    // MARK: - Banery

    @ViewBuilder
    private var bannersSection: some View {
        Section {
            if let bannersError {
                ErrorBanner(message: bannersError) { Task { await loadBanners() } }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            if let cfg = banners {
                if cfg.banners.isEmpty {
                    ContentUnavailableView("Brak banerów", systemImage: "rectangle.topthird.inset.filled",
                                           description: Text("Dodaj pasek z promocją na górze strony."))
                }
                ForEach(cfg.banners) { b in
                    Button {
                        editing = BannerEdit(banner: b)
                    } label: {
                        BannerRow(banner: b, colors: cfg.colors(for: b), busy: busyBanner == b.id)
                    }
                    .buttonStyle(.plain)
                    .swipeActions(edge: .trailing) {
                        Button("Usuń", systemImage: "trash", role: .destructive) { askDelete(b) }
                        Button(b.active ? "Wyłącz" : "Włącz", systemImage: b.active ? "pause.circle" : "play.circle") {
                            setActive(b, !b.active)
                        }
                        .tint(b.active ? .orange : .green)
                    }
                    .contextMenu {
                        Button("Edytuj", systemImage: "pencil") { editing = BannerEdit(banner: b) }
                        Button(b.active ? "Wyłącz" : "Włącz", systemImage: b.active ? "pause.circle" : "play.circle") { setActive(b, !b.active) }
                        Button("Usuń", systemImage: "trash", role: .destructive) { askDelete(b) }
                    }
                }
                Button("Nowy baner", systemImage: "plus") { editing = BannerEdit(banner: nil) }
                    .disabled(cfg.banners.count >= cfg.maxBanners)
            } else if bannersError == nil {
                SalesLoadingRow(text: "Ładowanie banerów…")
            }
        } header: {
            Text("Banery (\(banners?.banners.count ?? 0))")
        } footer: {
            Text("Na stronie widać najwyżej 3 banery naraz (wg priorytetu). Przesuń w lewo, aby włączyć/wyłączyć lub usunąć.")
        }
    }

    // MARK: - Ładowanie i akcje

    private func loadAll() async {
        await loadPrice()
        await loadBanners()
    }

    private func fillPrice(_ p: Sales.ShopPrice) {
        plnText = Self.text(p.pln)
        eurText = Self.text(p.eur)
        reason = ""
    }

    private func loadPrice() async {
        do {
            let p = try await api.sales("/api/admin/shop/price", as: Sales.ShopPrice.self)
            let untouched = price.map { !priceChangedFrom($0) } ?? true
            price = p
            if untouched { fillPrice(p) }
            priceError = nil
        } catch is CancellationError {
        } catch {
            priceError = APIError.describe(error)
        }
    }

    private func priceChangedFrom(_ p: Sales.ShopPrice) -> Bool {
        newPln != p.pln || newEur != p.eur
    }

    private func loadBanners() async {
        do {
            banners = try await api.sales("/api/admin/banners", as: Sales.BannersResponse.self)
            bannersError = nil
        } catch is CancellationError {
        } catch {
            bannersError = APIError.describe(error)
        }
    }

    private func savePrice() async {
        guard let pln = newPln, let eur = newEur else { return }
        savingPrice = true
        defer { savingPrice = false }
        do {
            var body: [String: JSON] = ["pln": .number(Double(pln)), "eur": .number(Double(eur))]
            let r = reason.trimmingCharacters(in: .whitespaces)
            if !r.isEmpty { body["reason"] = .string(r) }
            let p = Sales.ShopPrice(json: try await api.sales("PUT", "/api/admin/shop/price", .object(body)))
            price = p
            fillPrice(p)
            toast = ToastMessage(text: p.changed ? "Cena zapisana: \(Fmt.money(p.pln, "pln")) / \(Fmt.money(p.eur, "eur"))" : "Cena bez zmian")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func setActive(_ b: Sales.Banner, _ active: Bool) {
        Task {
            busyBanner = b.id
            defer { busyBanner = nil }
            do {
                _ = try await api.sales("PATCH", "/api/admin/banners/\(enc(b.id))", ["active": .bool(active)])
                toast = ToastMessage(text: active ? "Baner włączony" : "Baner wyłączony")
            } catch {
                toast = ToastMessage(text: APIError.describe(error), isError: true)
            }
            await loadBanners()
        }
    }

    private func askDelete(_ b: Sales.Banner) {
        confirm = SalesConfirm(title: "Usunąć baner?", message: "„\(b.textPl)” zniknie ze strony i z listy. Tego nie da się cofnąć.",
                               confirm: "Usuń baner", destructive: true) {
            Task {
                busyBanner = b.id
                defer { busyBanner = nil }
                do {
                    _ = try await api.sales("DELETE", "/api/admin/banners/\(enc(b.id))")
                    toast = ToastMessage(text: "Baner usunięty")
                } catch {
                    toast = ToastMessage(text: APIError.describe(error), isError: true)
                }
                await loadBanners()
            }
        }
    }
}

/// Wiersz banera z podglądem paska w kolorach strony.
struct BannerRow: View {
    let banner: Sales.Banner
    let colors: (bg: String, fg: String)
    var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Text(banner.textPl)
                    .font(.footnote.weight(.semibold))
                    .lineLimit(2)
                if !banner.labelPl.isEmpty {
                    Text(banner.labelPl + " →").font(.footnote.weight(.bold)).underline()
                }
                Spacer(minLength: 0)
                if banner.dismissible { Image(systemName: "xmark").font(.caption2) }
            }
            .foregroundStyle(Color(salesHex: colors.fg))
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(salesHex: colors.bg), in: RoundedRectangle(cornerRadius: 8))
            .opacity(banner.status == "live" ? 1 : 0.55)

            HStack(spacing: 8) {
                StatusBadge(Sales.Banner.statusBadge(banner.status))
                if banner.pages == "home" { Text("tylko strona główna").font(.caption2).foregroundStyle(.secondary) }
                if !banner.couponCode.isEmpty {
                    Label(banner.couponCode, systemImage: "ticket").font(.caption2.monospaced()).foregroundStyle(.secondary)
                }
                if banner.priority != 0 { Text("prio \(banner.priority)").font(.caption2).foregroundStyle(.secondary) }
                Spacer()
                if busy { ProgressView().controlSize(.small) }
            }
            if !banner.startsAtLocal.isEmpty || !banner.endsAtLocal.isEmpty {
                Text("\(banner.startsAtLocal.isEmpty ? "od zaraz" : "od \(banner.startsAtLocal)") · \(banner.endsAtLocal.isEmpty ? "bez końca" : "do \(banner.endsAtLocal)")")
                    .font(.caption2).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}
