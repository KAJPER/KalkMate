import SwiftUI

/// Licencje (kody z pudełka): generator kodów i lista z wyszukiwaniem i stronicowaniem.
/// Model tokenowy — kod po aktywacji dodaje jednorazowo pulę tokenów AI, bez okresu dostępu.
/// Odpowiednik `pages-catalog/src/licenses.rs` (bez arkusza PDF do druku — to robi desktop).
/// API: `GET /api/admin/licenses/list?filter=&q=&limit=&offset=`, `POST /api/admin/licenses`.
struct LicensesView: View {
    @Environment(APIClient.self) private var api

    private static let pageSize = 50

    enum Filter: String, CaseIterable, Hashable {
        case all, unused, used
        var label: String {
            switch self {
            case .all: return "Wszystkie"
            case .unused: return "Nieużyte"
            case .used: return "Użyte"
            }
        }
    }

    @State private var filter: Filter = .unused
    @State private var query = ""
    @State private var rows: [Sales.License] = []
    @State private var counts: (total: Int, used: Int, unused: Int)?
    @State private var total = 0
    @State private var hasMore = false
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var generation = 0

    @State private var genCount = 5
    @State private var genDescription = ""
    @State private var generating = false
    @State private var confirmGenerate = false
    @State private var generated: GeneratedBatch?
    @State private var toast: ToastMessage?

    struct GeneratedBatch: Identifiable {
        let id = UUID()
        var codes: [String]
        var tokenValue: Int
    }

    var body: some View {
        List {
            SalesChips(selection: $filter, chips: Filter.allCases.map { f in
                SalesChip(value: f, label: f.label, count: counts.map { f == .all ? $0.total : f == .used ? $0.used : $0.unused })
            })
            generatorSection
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load(offset: 0) } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if rows.isEmpty {
                    if loading || !loadedOnce {
                        SalesLoadingRow(text: "Ładowanie licencji…")
                    } else if error == nil {
                        ContentUnavailableView(query.isEmpty ? "Brak licencji" : "Nic nie znaleziono", systemImage: "key",
                                               description: Text(query.isEmpty ? "W tym widoku nie ma kodów." : "Szukaj po fragmencie kodu, opisie albo e-mailu klienta."))
                    }
                }
                ForEach(rows) { l in
                    NavigationLink {
                        LicenseDetailView(license: l)
                    } label: {
                        LicenseRow(license: l)
                    }
                    .contextMenu {
                        Button("Kopiuj kod", systemImage: "doc.on.doc") { UIPasteboard.general.string = l.printable }
                    }
                    .onAppear {
                        if l.id == rows.last?.id && hasMore && !loading {
                            Task { await load(offset: rows.count) }
                        }
                    }
                }
                if hasMore {
                    HStack {
                        Spacer()
                        if loading { ProgressView() } else { Button("Załaduj więcej") { Task { await load(offset: rows.count) } } }
                        Spacer()
                    }
                }
            } header: {
                if loadedOnce { Text("\(Fmt.int(total)) w tym widoku") }
            }
        }
        .navigationTitle("Licencje")
        .searchable(text: $query, prompt: "Kod, opis, e-mail klienta")
        .refreshable { await load(offset: 0) }
        .task(id: "\(filter.rawValue)|\(query)") {
            if loadedOnce && !query.isEmpty {
                try? await Task.sleep(for: .milliseconds(400))
                if Task.isCancelled { return }
            }
            await load(offset: 0)
        }
        .confirmationDialog("Wygenerować kody?", isPresented: $confirmGenerate, titleVisibility: .visible) {
            Button("Generuj \(Fmt.plural(genCount, "kod", "kody", "kodów"))") { Task { await generate() } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Każdy kod po aktywacji dodaje klientowi jednorazowo pulę tokenów AI. Kody od razu trafiają do bazy.")
        }
        .sheet(item: $generated) { batch in
            GeneratedLicensesView(batch: batch)
        }
        .toast($toast)
    }

    private var generatorSection: some View {
        Section {
            Stepper(value: $genCount, in: 1...100) {
                LabeledContent("Liczba kodów", value: "\(genCount)")
            }
            HStack {
                ForEach([1, 5, 10, 25], id: \.self) { n in
                    Button("\(n)") { genCount = n }
                        .buttonStyle(.bordered)
                        .tint(genCount == n ? Color.accentColor : Color.secondary)
                }
            }
            TextField("Opis partii (np. Pudełka grudzień 2026)", text: $genDescription)
            Button {
                confirmGenerate = true
            } label: {
                HStack {
                    Label("Generuj kody", systemImage: "key.fill")
                    Spacer()
                    if generating { ProgressView() }
                }
            }
            .disabled(generating)
        } header: {
            Text("Generator")
        } footer: {
            Text("16 znaków bez mylących liter i cyfr. Arkusz PDF do druku kart zrobisz w aplikacji desktop.")
        }
    }

    private func load(offset: Int) async {
        if offset > 0 && loading { return }
        generation += 1
        let gen = generation
        loading = true
        defer { if gen == generation { loading = false } }
        var path = "/api/admin/licenses/list?filter=\(filter.rawValue)&limit=\(Self.pageSize)&offset=\(offset)"
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { path += "&q=\(enc(q))" }
        do {
            let r = try await api.sales(path, as: Sales.LicensesResponse.self)
            guard gen == generation else { return }
            if offset == 0 {
                rows = r.licenses
            } else {
                let known = Set(rows.map(\.id))
                rows.append(contentsOf: r.licenses.filter { !known.contains($0.id) })
            }
            total = r.total
            hasMore = r.hasMore
            counts = (r.countTotal, r.countUsed, r.countUnused)
            error = nil
        } catch is CancellationError {
            return
        } catch {
            guard gen == generation else { return }
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }

    private func generate() async {
        generating = true
        defer { generating = false }
        var body: [String: JSON] = ["count": .number(Double(genCount)), "durationDays": 30]
        let d = genDescription.trimmingCharacters(in: .whitespaces)
        if !d.isEmpty { body["description"] = .string(d) }
        do {
            let r = Sales.GeneratedLicenses(json: try await api.sales("POST", "/api/admin/licenses", .object(body)))
            generated = GeneratedBatch(codes: r.codes, tokenValue: r.tokenValue)
            genDescription = ""
            await load(offset: 0)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}

struct LicenseRow: View {
    let license: Sales.License

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(license.printable).font(.subheadline.monospaced().weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                Spacer()
                StatusBadge(text: license.isUsed ? (license.legacyTime ? "użyta (czasowa)" : "użyta") : "wolna",
                            tone: license.isUsed ? .neutral : .success)
            }
            if license.isUsed {
                Text("\(license.usedByEmail.isEmpty ? "—" : license.usedByEmail) · \(Fmt.date(license.usedAt))")
                    .font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            if !license.description.isEmpty {
                Text(license.description).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
        .padding(.vertical, 2)
    }
}

struct LicenseDetailView: View {
    let license: Sales.License
    @State private var toast: ToastMessage?

    var body: some View {
        Form {
            Section {
                Text(license.printable).font(.title3.monospaced().weight(.bold)).textSelection(.enabled)
                Button("Kopiuj kod", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = license.printable
                    toast = ToastMessage(text: "Skopiowano kod")
                }
                ShareLink(item: license.printable) { Label("Udostępnij", systemImage: "square.and.arrow.up") }
            }
            Section("Licencja") {
                InfoRow(label: "Status", value: license.isUsed ? "wykorzystana" : "wolna")
                InfoRow(label: "Wartość", value: "\(Sales.tokensText(license.tokenValue)) tokenów AI")
                InfoRow(label: "Opis", value: license.description)
                InfoRow(label: "Utworzono", value: Fmt.dateTime(license.createdAt))
                InfoRow(label: "Kod w bazie", value: license.code, monospaced: true, copyable: true)
            }
            if license.isUsed {
                Section("Aktywacja") {
                    InfoRow(label: "Klient", value: license.usedByEmail, copyable: true)
                    if !license.usedByName.isEmpty { InfoRow(label: "Imię", value: license.usedByName) }
                    InfoRow(label: "Użyto", value: Fmt.dateTime(license.usedAt))
                    InfoRow(label: "Tokeny przyznano", value: license.tokensGrantedAt.map { Fmt.dateTime($0) } ?? "—")
                    if license.legacyTime {
                        Text("Aktywowana jeszcze w starym modelu czasowym (bez puli tokenów).").font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Licencja")
        .navigationBarTitleDisplayMode(.inline)
        .toast($toast)
    }
}

/// Wynik generatora: kody do skopiowania / udostępnienia (np. do drukarni).
struct GeneratedLicensesView: View {
    let batch: LicensesView.GeneratedBatch
    @Environment(\.dismiss) private var dismiss
    @State private var toast: ToastMessage?

    private var allText: String { batch.codes.map(Sales.formatLicense).joined(separator: "\n") }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(batch.codes, id: \.self) { code in
                        HStack {
                            Text(Sales.formatLicense(code)).font(.body.monospaced()).textSelection(.enabled)
                            Spacer()
                            Button {
                                UIPasteboard.general.string = Sales.formatLicense(code)
                                toast = ToastMessage(text: "Skopiowano")
                            } label: {
                                Image(systemName: "doc.on.doc")
                            }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Kopiuj kod")
                        }
                    }
                } footer: {
                    Text("Każdy kod: \(Sales.tokensText(batch.tokenValue)) tokenów AI, jednorazowo.")
                }
            }
            .navigationTitle(Fmt.plural(batch.codes.count, "nowy kod", "nowe kody", "nowych kodów"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Gotowe") { dismiss() } }
                ToolbarItemGroup(placement: .bottomBar) {
                    Button("Kopiuj wszystkie", systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = allText
                        toast = ToastMessage(text: "Skopiowano \(batch.codes.count) kodów")
                    }
                    Spacer()
                    ShareLink(item: allText) { Label("Udostępnij", systemImage: "square.and.arrow.up") }
                }
            }
            .toast($toast)
        }
    }
}
