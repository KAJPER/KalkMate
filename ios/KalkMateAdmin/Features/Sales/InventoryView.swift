import SwiftUI

/// Magazyn — gotowe kalkulatory, części (BOM), „Złożono N”, plan zakupów, dziennik ruchów
/// i ile osób czeka na powiadomienie o dostępności. Odpowiednik `pages-catalog/src/inventory.rs`.
/// API: `GET/POST /api/admin/inventory`, `PATCH|DELETE /api/admin/inventory?id=`,
/// `POST /api/admin/inventory/build`, `GET …/plan?target=`, `GET …/movements?limit=30`,
/// `GET /api/admin/stock-notify`.
struct InventoryView: View {
    @Environment(APIClient.self) private var api

    @State private var data: Sales.InventoryResponse?
    @State private var movements: [Sales.Movement] = []
    @State private var notify: Sales.StockNotify?
    @State private var error: String?
    @State private var busyId: String?
    @State private var editing: ItemEdit?
    @State private var prompt: SalesPrompt?
    @State private var confirm: SalesConfirm?
    @State private var toast: ToastMessage?
    @State private var buildShortage: String?

    @State private var planTarget = 10
    @State private var plan: Sales.BuildPlan?
    @State private var planError: String?
    @State private var showLog = false

    struct ItemEdit: Identifiable {
        let id = UUID()
        var item: Sales.InventoryItem?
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
                    tiles(d).listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                }
                if !d.lowStock.isEmpty {
                    Section {
                        SalesHint(text: "Niski stan: " + d.lowStock.map { "\($0.name) (\($0.count) / próg \($0.minAlert ?? 0))" }.joined(separator: ", "),
                                  symbol: "exclamationmark.triangle.fill", tone: .warning)
                    }
                }
                stockSection(d)
                itemsSection("Części do złożenia (\(d.components.count))", d.components,
                             footer: "Wymagane części liczą się do „Można złożyć” i są odejmowane przy „Złożono N”. Przesuń w lewo, aby usunąć.")
                if !d.others.isEmpty {
                    itemsSection("Inne (\(d.others.count))", d.others, footer: nil)
                }
                planSection(d)
                logSection
            } else if error == nil {
                SalesLoadingRow(text: "Ładowanie magazynu…")
            }
        }
        .navigationTitle("Magazyn")
        .refreshable { await load() }
        .task { await load() }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Dodaj pozycję", systemImage: "plus") { editing = ItemEdit(item: nil) }
            }
        }
        .sheet(item: $editing) { e in
            InventoryItemForm(item: e.item) { msg in
                toast = ToastMessage(text: msg)
                Task { await load() }
            }
        }
        .alert("Brakuje części", isPresented: Binding(get: { buildShortage != nil }, set: { if !$0 { buildShortage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(buildShortage ?? "")
        }
        .salesPrompt($prompt)
        .salesConfirm($confirm)
        .toast($toast)
    }

    private func tiles(_ d: Sales.InventoryResponse) -> some View {
        TileGrid {
            StatTile(title: "Gotowe kalkulatory", value: d.summary.stock.map(Fmt.int) ?? "—",
                     subtitle: "stan w sklepie", tone: (d.summary.stock ?? 0) == 0 ? .danger : .success, symbol: "shippingbox")
            StatTile(title: "Można złożyć", value: Fmt.int(d.summary.buildable),
                     subtitle: d.summary.bottleneckName.isEmpty ? "brak wymaganych części" : "ogranicza: \(d.summary.bottleneckName)",
                     tone: d.summary.buildable == 0 ? .warning : .neutral, symbol: "hammer")
            StatTile(title: "Czeka na powiadomienie", value: notify.map { Fmt.int($0.total) } ?? "—",
                     subtitle: "„Powiadom mnie” w sklepie", tone: (notify?.total ?? 0) > 0 ? .info : .neutral, symbol: "bell")
            StatTile(title: "Pozycji", value: Fmt.int(d.items.count), subtitle: "\(Fmt.int(d.totalUnits)) szt. łącznie", symbol: "list.bullet")
        }
        .padding(.vertical, 4)
    }

    // MARK: - Gotowe kalkulatory

    @ViewBuilder
    private func stockSection(_ d: Sales.InventoryResponse) -> some View {
        Section {
            if let s = d.stockItem {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Gotowe kalkulatory").font(.body.weight(.semibold))
                        Text("Z tego stanu czyta sklep").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    counter(s)
                }
                Button("Ustaw stan…", systemImage: "number") {
                    prompt = SalesPrompt(title: "Stan gotowych kalkulatorów", message: "Ustaw liczbę sztuk wprost (korekta po inwentaryzacji).",
                                         placeholder: "np. 12", text: "\(s.count)", confirm: "Ustaw", numeric: true) { text in
                        guard let n = Int(text.trimmingCharacters(in: .whitespaces)), n >= 0 else {
                            toast = ToastMessage(text: "Podaj liczbę całkowitą ≥ 0.", isError: true)
                            return
                        }
                        patch(s, ["count": .number(Double(n))], ok: "Stan ustawiony: \(n) szt.")
                    }
                }
            } else {
                Text("Brak wiersza stanu sklepu — pojawi się po pierwszym ustawieniu stanu.").foregroundStyle(.secondary)
            }
            Button("Złożono…", systemImage: "hammer.fill") { askBuild(d) }
                .disabled(d.summary.requiredCount == 0)
            if let n = notify, n.total > 0 {
                ForEach(n.products, id: \.productKey) { p in
                    LabeledContent {
                        Text(Fmt.int(p.pending)).monospacedDigit()
                    } label: {
                        Text("Czeka: \(p.productKey)")
                        if p.oldestAt != nil {
                            Text("najdłużej od \(Fmt.date(p.oldestAt))").font(.caption)
                        }
                    }
                }
            }
        } header: {
            Text("Sklep")
        } footer: {
            Text("„Złożono N” odejmuje wymagane części (× sztuk na kalkulator) i dodaje N gotowych. Powrót stanu z 0 wysyła powiadomienia „Powiadom mnie”.")
        }
    }

    private func counter(_ it: Sales.InventoryItem) -> some View {
        HStack(spacing: 10) {
            Button {
                patch(it, ["delta": -1], ok: nil)
            } label: {
                Image(systemName: "minus.circle.fill").font(.title2)
            }
            .disabled(it.count <= 0)
            .accessibilityLabel("Odejmij 1")
            if busyId == it.id {
                ProgressView().frame(minWidth: 36)
            } else {
                Text(Fmt.int(it.count))
                    .font(.title3.weight(.semibold).monospacedDigit())
                    .frame(minWidth: 36)
                    .foregroundStyle(it.isLow ? Color.orange : Color.primary)
            }
            Button {
                patch(it, ["delta": 1], ok: nil)
            } label: {
                Image(systemName: "plus.circle.fill").font(.title2)
            }
            .accessibilityLabel("Dodaj 1")
        }
        .buttonStyle(.borderless)
        .disabled(busyId != nil)
    }

    // MARK: - Części / inne

    private func itemsSection(_ title: String, _ items: [Sales.InventoryItem], footer: String?) -> some View {
        Section {
            if items.isEmpty {
                Text("Brak pozycji.").foregroundStyle(.secondary)
            }
            ForEach(items) { it in
                HStack {
                    Button {
                        editing = ItemEdit(item: it)
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(it.name).foregroundStyle(Color.primary)
                            HStack(spacing: 6) {
                                if it.kind == "component" {
                                    Text(it.required ? "wymagana · \(it.perUnit)/szt." : "opcjonalna")
                                    if let m = it.minAlert { Text("próg \(m)") }
                                    if it.perUnit > 0 && it.required { Text("starczy na \(it.count / max(1, it.perUnit))") }
                                }
                                if !it.notes.isEmpty { Text(it.notes).lineLimit(1) }
                            }
                            .font(.caption)
                            .foregroundStyle(it.isLow ? Color.orange : Color.secondary)
                        }
                    }
                    .buttonStyle(.plain)
                    Spacer()
                    counter(it)
                }
                .swipeActions(edge: .trailing) {
                    Button("Usuń", systemImage: "trash", role: .destructive) { askDelete(it) }
                    Button("Edytuj", systemImage: "pencil") { editing = ItemEdit(item: it) }.tint(.blue)
                }
            }
        } header: {
            Text(title)
        } footer: {
            if let footer { Text(footer) }
        }
    }

    // MARK: - Plan zakupów

    private func planSection(_ d: Sales.InventoryResponse) -> some View {
        Section {
            Stepper(value: $planTarget, in: 0...100_000, step: 5) {
                LabeledContent("Cel (łącznie złożonych)", value: Fmt.int(planTarget))
            }
            .onChange(of: planTarget) { _, _ in Task { await loadPlan() } }
            if let planError {
                Text(planError).font(.footnote).foregroundStyle(.red)
            } else if let p = plan {
                if d.summary.requiredCount == 0 {
                    Text("Brak części oznaczonych jako wymagane — nie ma z czego liczyć.").foregroundStyle(.secondary)
                } else if p.missing.isEmpty {
                    Label("Części wystarczą na \(Fmt.int(p.target)) szt. (teraz można złożyć \(Fmt.int(p.buildable))).", systemImage: "checkmark.circle")
                        .foregroundStyle(.green)
                } else {
                    ForEach(p.missing) { m in
                        LabeledContent {
                            Text("brak \(Fmt.int(m.missing))").foregroundStyle(.orange).monospacedDigit()
                        } label: {
                            Text(m.name)
                            Text("jest \(m.have), potrzeba \(m.need) (\(m.perUnit)/szt.)").font(.caption)
                        }
                    }
                    Button("Kopiuj listę zakupów", systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = p.shoppingList
                        toast = ToastMessage(text: "Skopiowano listę zakupów")
                    }
                }
            } else {
                ProgressView()
            }
        } header: {
            Text("Plan zakupów")
        } footer: {
            Text("Ile czego dokupić, żeby z obecnych części złożyć łącznie tyle kalkulatorów.")
        }
    }

    // MARK: - Dziennik

    private var logSection: some View {
        Section {
            DisclosureGroup("Ostatnie ruchy (\(movements.count))", isExpanded: $showLog) {
                if movements.isEmpty {
                    Text("Brak ruchów.").foregroundStyle(.secondary)
                }
                ForEach(movements) { m in
                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text(m.itemName).font(.subheadline).lineLimit(1)
                            Spacer()
                            Text(m.delta > 0 ? "+\(m.delta)" : "\(m.delta)")
                                .font(.subheadline.monospacedDigit().weight(.semibold))
                                .foregroundStyle(m.delta > 0 ? Color.green : m.delta < 0 ? Color.red : Color.secondary)
                            Text("→ \(m.countAfter)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                        }
                        Text("\(Fmt.relative(m.createdAt)) · \(m.reasonLabel) · \(m.actor)\(m.note.isEmpty ? "" : " · \(m.note)")")
                            .font(.caption2).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    // MARK: - Akcje

    private func load() async {
        do {
            data = try await api.sales("/api/admin/inventory", as: Sales.InventoryResponse.self)
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = APIError.describe(error)
        }
        // Dodatki — błąd nie blokuje głównej listy.
        movements = (try? await api.sales("/api/admin/inventory/movements?limit=30", as: Sales.MovementsResponse.self).movements) ?? movements
        notify = (try? await api.sales("/api/admin/stock-notify", as: Sales.StockNotify.self)) ?? notify
        await loadPlan()
    }

    private func loadPlan() async {
        do {
            plan = try await api.sales("/api/admin/inventory/plan?target=\(planTarget)", as: Sales.BuildPlan.self)
            planError = nil
        } catch is CancellationError {
        } catch {
            planError = APIError.describe(error)
        }
    }

    private func patch(_ it: Sales.InventoryItem, _ body: JSON, ok: String?) {
        Task {
            busyId = it.id
            defer { busyId = nil }
            do {
                _ = try await api.sales("PATCH", "/api/admin/inventory?id=\(enc(it.id))", body)
                if let ok { toast = ToastMessage(text: ok) }
            } catch {
                toast = ToastMessage(text: "\(it.name): \(APIError.describe(error))", isError: true)
            }
            await load()
        }
    }

    private func askBuild(_ d: Sales.InventoryResponse) {
        prompt = SalesPrompt(title: "Złożono kalkulatory",
                             message: "Ile sztuk złożyłeś? Części zostaną odjęte, gotowe kalkulatory dodane. Teraz można złożyć \(d.summary.buildable).",
                             placeholder: "1–10000", text: "1", confirm: "Zapisz", numeric: true) { text in
            guard let n = Int(text.trimmingCharacters(in: .whitespaces)), (1...10_000).contains(n) else {
                toast = ToastMessage(text: "Wpisz liczbę całkowitą od 1 do 10 000.", isError: true)
                return
            }
            Task {
                busyId = Sales.stockId
                defer { busyId = nil }
                do {
                    let r = try await api.sales("POST", "/api/admin/inventory/build", ["quantity": .number(Double(n))])
                    toast = ToastMessage(text: "Złożono \(n) szt. — gotowych: \(r["stock"].int.map(Fmt.int) ?? "?")")
                } catch APIError.http(409, let message) {
                    buildShortage = message
                } catch {
                    toast = ToastMessage(text: APIError.describe(error), isError: true)
                }
                await load()
            }
        }
    }

    private func askDelete(_ it: Sales.InventoryItem) {
        if it.id == Sales.stockId {
            toast = ToastMessage(text: "Tej pozycji nie można usunąć — z niej sklep czyta stan.", isError: true)
            return
        }
        confirm = SalesConfirm(title: "Usunąć „\(it.name)”?", message: "Pozycja zniknie z magazynu (dziennik ruchów zostaje).",
                               confirm: "Usuń", destructive: true) {
            Task {
                do {
                    _ = try await api.sales("DELETE", "/api/admin/inventory?id=\(enc(it.id))")
                    toast = ToastMessage(text: "Usunięto „\(it.name)”")
                } catch {
                    toast = ToastMessage(text: APIError.describe(error), isError: true)
                }
                await load()
            }
        }
    }
}

/// Dodanie / edycja pozycji magazynu.
struct InventoryItemForm: View {
    let item: Sales.InventoryItem?
    let onSaved: @MainActor (String) -> Void

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var count = ""
    @State private var notes = ""
    @State private var component = true
    @State private var perUnit = 1
    @State private var required = true
    @State private var hasAlert = false
    @State private var minAlert = 5
    @State private var error: String?
    @State private var saving = false
    @State private var filled = false

    private var isStock: Bool { item?.isStock ?? false }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Nazwa", text: $name)
                    TextField(item == nil ? "Stan początkowy (szt.)" : "Stan (szt.)", text: $count).keyboardType(.numberPad)
                    TextField("Notatka (dostawca, parametry…)", text: $notes, axis: .vertical).lineLimit(1...4)
                } footer: {
                    if item != nil {
                        Text("Zmiana stanu tutaj zapisze się w dzienniku jako korekta. Do bieżących zmian używaj −/+.")
                    }
                }
                if !isStock {
                    Section {
                        Picker("Rodzaj", selection: $component) {
                            Text("Część kalkulatora").tag(true)
                            Text("Inne").tag(false)
                        }
                        .pickerStyle(.segmented)
                        if component {
                            Toggle("Wymagana do złożenia", isOn: $required)
                            Stepper("Sztuk na kalkulator: \(perUnit)", value: $perUnit, in: 1...1000)
                            Toggle("Alert niskiego stanu", isOn: $hasAlert)
                            if hasAlert {
                                Stepper("Próg: \(minAlert) szt.", value: $minAlert, in: 0...100_000)
                            }
                        }
                    } header: {
                        Text("Złożenie (BOM)")
                    }
                }
                if let error {
                    Section { ErrorBanner(message: error).listRowInsets(EdgeInsets()).listRowBackground(Color.clear) }
                }
            }
            .navigationTitle(item == nil ? "Nowa pozycja" : "Edycja pozycji")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button("Zapisz") { Task { await save() } } }
                }
            }
            .interactiveDismissDisabled(saving)
            .onAppear(perform: fill)
        }
    }

    private func fill() {
        guard !filled else { return }
        filled = true
        guard let it = item else {
            count = "0"
            return
        }
        name = it.name
        count = "\(it.count)"
        notes = it.notes
        component = it.kind == "component"
        perUnit = it.perUnit
        required = it.required
        hasAlert = it.minAlert != nil
        minAlert = it.minAlert ?? 5
    }

    private func save() async {
        let n = name.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty else { error = "Podaj nazwę."; return }
        let c = count.trimmingCharacters(in: .whitespaces)
        let countValue = c.isEmpty ? nil : Int(c)
        if !c.isEmpty && (countValue == nil || countValue! < 0) { error = "Stan: liczba całkowita ≥ 0."; return }
        var body: [String: JSON] = ["name": .string(n), "notes": .string(notes.trimmingCharacters(in: .whitespacesAndNewlines))]
        if !isStock {
            body["kind"] = .string(component ? "component" : "other")
            if component {
                body["perUnit"] = .number(Double(perUnit))
                body["required"] = .bool(required)
                body["minAlert"] = hasAlert ? .number(Double(minAlert)) : .null
            }
        }
        if let v = countValue, v != item?.count { body["count"] = .number(Double(v)) }
        saving = true
        defer { saving = false }
        do {
            if let it = item {
                _ = try await api.sales("PATCH", "/api/admin/inventory?id=\(enc(it.id))", .object(body))
                onSaved("Zapisano „\(n)”")
            } else {
                _ = try await api.sales("POST", "/api/admin/inventory", .object(body))
                onSaved("Dodano „\(n)”")
            }
            dismiss()
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
