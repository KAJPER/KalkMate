import SwiftUI

/// Wypożyczenia — odpowiednik `pages-extra/src/rentals.rs` i `/admin/rentals` w WWW.
/// Kolejność pracy: opłacone → przypisz kalkulator → (nadaj paczkę w zamówieniu) →
/// „Przyjmij zwrot” → reset fabryczny → „Kaucja zwrócona”.
/// API: `GET /api/admin/rentals`, `PATCH /api/admin/rentals/{id} { action, … }`.
@MainActor
@Observable
final class RentalsStore {
    var rentals: [Sales.Rental] = []
    var deposit = 0
    var plans: [Sales.RentalPlan] = []
    var loading = false
    var loadedOnce = false
    var error: String?
    /// Trwa akcja na wypożyczeniu o tym id.
    var busyId: String?

    func load(_ api: APIClient) async {
        loading = true
        defer { loading = false }
        do {
            let r = try await api.sales("/api/admin/rentals", as: Sales.RentalsResponse.self)
            rentals = r.rentals
            deposit = r.deposit
            plans = r.plans
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }

    func rental(_ id: String) -> Sales.Rental? {
        rentals.first { $0.id == id }
    }

    /// `PATCH` akcji; zwraca odpowiedź (albo rzuca błąd z komunikatem serwera) i odświeża listę.
    @discardableResult
    func act(_ api: APIClient, id: String, _ body: JSON) async throws -> JSON {
        busyId = id
        defer { busyId = nil }
        do {
            let r = try await api.sales("PATCH", "/api/admin/rentals/\(enc(id))", body)
            await load(api)
            return r
        } catch {
            await load(api)
            throw error
        }
    }
}

enum RentalFilter: String, CaseIterable, Hashable {
    case todo, active, overdue, all

    var label: String {
        switch self {
        case .todo: return "Do zrobienia"
        case .active: return "U klientów"
        case .overdue: return "Po terminie"
        case .all: return "Wszystkie"
        }
    }

    func matches(_ r: Sales.Rental, now: Date) -> Bool {
        switch self {
        case .todo: return r.needsWork(now: now)
        case .active: return r.status == "active"
        case .overdue: return r.isOverdue(now: now)
        case .all: return true
        }
    }
}

struct RentalsView: View {
    @Environment(APIClient.self) private var api
    @State private var store = RentalsStore()
    @State private var filter: RentalFilter = .todo
    @State private var query = ""
    @AppStorage("sales.rentals.hintHidden") private var hintHidden = false

    private var shown: [Sales.Rental] {
        let now = Date()
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return store.rentals.filter { r in
            guard filter.matches(r, now: now) else { return false }
            if q.isEmpty { return true }
            let hay = "\(r.rentalNumber) \(r.customerName) \(r.customerEmail) \(r.deviceId ?? "") \(r.pendingDeviceId ?? "") \(r.pickupPoint)"
            return hay.lowercased().contains(q)
        }
    }

    var body: some View {
        let now = Date()
        List {
            SalesChips(selection: $filter, chips: RentalFilter.allCases.map { f in
                SalesChip(value: f, label: f.label, count: store.rentals.filter { f.matches($0, now: now) }.count)
            })
            if !hintHidden {
                Section {
                    SalesHint(text: "Opłacone → przypisz kalkulator (najem liczy się od odbioru paczki) → nadaj paczkę w zamówieniu → po zwrocie „Przyjmij zwrot” (kalkulator zostaje zablokowany) → reset fabryczny → zwróć kaucję.")
                        .swipeActions { Button("Ukryj") { hintHidden = true } }
                }
            }
            if let error = store.error {
                Section {
                    ErrorBanner(message: error) { Task { await store.load(api) } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if !store.loadedOnce {
                    SalesLoadingRow(text: "Ładowanie wypożyczeń…")
                } else if shown.isEmpty && store.error == nil {
                    ContentUnavailableView(query.isEmpty ? "Nic do pokazania" : "Nic nie znaleziono",
                                           systemImage: query.isEmpty ? "checkmark.circle" : "magnifyingglass",
                                           description: Text(query.isEmpty ? "W tym widoku nie ma wypożyczeń." : "Spróbuj numeru, nazwiska, e-maila lub Device ID."))
                }
                ForEach(shown) { r in
                    NavigationLink {
                        RentalDetailView(store: store, rentalId: r.id)
                    } label: {
                        RentalRow(rental: r, now: now)
                    }
                }
            } footer: {
                if store.loadedOnce {
                    Text("\(Fmt.plural(store.rentals.count, "wypożyczenie", "wypożyczenia", "wypożyczeń")) · nieopłacone tylko z ostatnich 7 dni")
                }
            }
        }
        .navigationTitle("Wypożyczenia")
        .searchable(text: $query, prompt: "Numer, klient, e-mail, Device ID")
        .refreshable { await store.load(api) }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Link(destination: URL(string: api.baseURL + "/wypozyczenie") ?? URL(string: "https://kalkmate.pl")!) {
                    Image(systemName: "safari")
                }
                .accessibilityLabel("Strona dla klientów")
            }
        }
        .task {
            // Auto-odświeżanie co 30 s, póki ekran jest widoczny (jak w desktopie).
            while !Task.isCancelled {
                await store.load(api)
                try? await Task.sleep(for: .seconds(30))
            }
        }
    }
}

struct RentalRow: View {
    let rental: Sales.Rental
    var now = Date()

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(rental.rentalNumber).font(.subheadline.monospaced().weight(.semibold))
                Spacer()
                StatusBadge(Sales.Rental.statusBadge(rental.status))
            }
            Text(rental.customerName.isEmpty ? rental.customerEmail : rental.customerName)
                .font(.body)
                .lineLimit(1)
            HStack(spacing: 8) {
                if rental.isOverdue(now: now), let left = rental.daysLeft(now: now) {
                    Label("po terminie \(abs(left)) d", systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                } else if rental.status == "active", let left = rental.daysLeft(now: now) {
                    Label("zostało \(left) d · do \(Fmt.date(rental.endAt))", systemImage: "calendar")
                        .foregroundStyle(.secondary)
                } else if rental.status == "paid" {
                    Label(rental.deviceId == nil ? "przypisz kalkulator" : "wyślij paczkę", systemImage: "shippingbox")
                        .foregroundStyle(.orange)
                } else if rental.depositDue {
                    Label("zwróć kaucję \(Fmt.money(rental.deposit, "pln"))", systemImage: "banknote")
                        .foregroundStyle(.orange)
                } else {
                    Text("\(rental.days) dni · \(Fmt.date(rental.createdAt))").foregroundStyle(.secondary)
                }
                if !rental.openCharges.isEmpty {
                    Label(Fmt.money(rental.openChargesTotal, "pln"), systemImage: "receipt")
                        .foregroundStyle(.orange)
                }
            }
            .font(.caption)
            .labelStyle(.titleAndIcon)
        }
        .padding(.vertical, 2)
    }
}
