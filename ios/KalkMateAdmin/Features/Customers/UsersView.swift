import SwiftUI

/// Użytkownicy — lista kont z wyszukiwaniem po stronie serwera (e-mail / imię), stronicowanie,
/// usuwanie z potwierdzeniem. Odpowiednik `pages-insights/src/users.rs`.
/// API: `GET /api/admin/users?limit&offset&q`, `DELETE /api/admin/users/{id}`.
struct UsersView: View {
    @Environment(APIClient.self) private var api

    private static let pageSize = 50

    @State private var query = ""
    @State private var users: [AdminUser] = []
    @State private var total = 0
    @State private var hasMore = false
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var generation = 0
    @State private var toDelete: AdminUser?
    @State private var toast: ToastMessage?
    /// Tryb demo `-demoScreen users-szczegoly`: od razu szczegóły pierwszego konta.
    @State private var demoUser: AdminUser?

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load(offset: 0) } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if users.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView(
                            query.isEmpty ? "Brak użytkowników" : "Nic nie znaleziono",
                            systemImage: query.isEmpty ? "person.2" : "magnifyingglass",
                            description: Text(query.isEmpty ? "Nikt jeszcze nie założył konta." : "Zmień frazę wyszukiwania.")
                        )
                    }
                }
                ForEach(users) { user in
                    NavigationLink {
                        UserDetailView(user: user) { updated in
                            if let i = users.firstIndex(where: { $0.id == updated.id }) { users[i] = updated }
                        } onDeleted: { id in
                            users.removeAll { $0.id == id }
                            total = max(0, total - 1)
                        }
                    } label: {
                        UserRow(user: user)
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button("Usuń", systemImage: "trash", role: .destructive) { toDelete = user }
                    }
                    .onAppear {
                        if user.id == users.last?.id && hasMore && !loading {
                            Task { await load(offset: users.count) }
                        }
                    }
                }
                if hasMore {
                    HStack {
                        Spacer()
                        if loading { ProgressView() } else {
                            Button("Załaduj więcej") { Task { await load(offset: users.count) } }
                        }
                        Spacer()
                    }
                }
            } header: {
                if loadedOnce {
                    Text(query.isEmpty ? "\(Fmt.int(total)) kont łącznie"
                                       : Fmt.plural(total, "wynik", "wyniki", "wyników") + " dla „\(query)”")
                }
            }
        }
        .navigationTitle("Użytkownicy")
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "E-mail lub imię")
        .refreshable { await load(offset: 0) }
        .task(id: query) {
            if loadedOnce {
                try? await Task.sleep(for: .milliseconds(350))
                if Task.isCancelled { return }
            }
            await load(offset: 0)
        }
        .confirmationDialog("Usunąć użytkownika?", isPresented: Binding(get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }),
                            titleVisibility: .visible, presenting: toDelete) { user in
            Button("Usuń konto", role: .destructive) { Task { await delete(user) } }
            Button("Anuluj", role: .cancel) {}
        } message: { user in
            Text("Konto \(user.email) zostanie trwale usunięte razem z powiązanymi danymi (zamówienia zostają w księgowości). Tej operacji nie można cofnąć.")
        }
        .navigationDestination(item: $demoUser) { user in
            UserDetailView(user: user)
        }
        .toast($toast)
    }

    private func load(offset: Int) async {
        if offset > 0 && loading { return }
        generation += 1
        let gen = generation
        loading = true
        defer { if gen == generation { loading = false } }
        var path = "/api/admin/users?limit=\(Self.pageSize)&offset=\(offset)"
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { path += "&q=\(enc(q))" }
        do {
            let r = try await api.get(path, as: UserListResponse.self)
            guard gen == generation else { return }
            if offset == 0 {
                users = r.users
            } else {
                let known = Set(users.map(\.id))
                users.append(contentsOf: r.users.filter { !known.contains($0.id) })
            }
            total = r.total
            hasMore = r.hasMore || users.count < r.total && !r.users.isEmpty
            error = nil
        } catch is CancellationError {
        } catch {
            guard gen == generation else { return }
            self.error = APIError.describe(error)
        }
        if !loadedOnce, AdminSection.users.demoSubscreen == "szczegoly" {
            demoUser = users.first { $0.id == "demo_user_03" } ?? users.first
        }
        loadedOnce = true
    }

    private func delete(_ user: AdminUser) async {
        do {
            _ = try await api.delete("/api/admin/users/\(enc(user.id))")
            users.removeAll { $0.id == user.id }
            total = max(0, total - 1)
            toast = ToastMessage(text: "Użytkownik usunięty")
        } catch {
            toast = ToastMessage(text: "Nie udało się usunąć: \(APIError.describe(error))", isError: true)
        }
    }
}

struct UserRow: View {
    let user: AdminUser

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(user.displayName)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(user.name.isEmpty ? .secondary : .primary)
                    .lineLimit(1)
                Spacer()
                Text(TokenFmt.short(user.tokenBalance))
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(user.tokenBalance > 0 ? Color.green : Color.secondary)
            }
            Text(user.email).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            // Krótkie etykiety + zawijanie: odznaki nigdy się nie ucinają, data zostaje po prawej.
            HStack(alignment: .center, spacing: 6) {
                FlowLayout(spacing: 6) {
                    if user.ordersCount > 0 {
                        StatusBadge(text: "\(user.ordersCount)\(Fmt.nbsp)zam.", tone: .info, symbol: "shippingbox",
                                    spoken: Fmt.plural(user.ordersCount, "zamówienie", "zamówienia", "zamówień"))
                    }
                    if user.tokenPurchaseCount > 0 {
                        StatusBadge(text: "\(user.tokenPurchaseCount)×\(Fmt.nbsp)doład.", tone: .success, symbol: "sparkles",
                                    spoken: Fmt.plural(user.tokenPurchaseCount, "doładowanie", "doładowania", "doładowań"))
                    }
                    if user.licensesUsed > 0 {
                        StatusBadge(text: "\(user.licensesUsed)\(Fmt.nbsp)lic.", tone: .accent, symbol: "key",
                                    spoken: Fmt.plural(user.licensesUsed, "licencja", "licencje", "licencji"))
                    }
                }
                Spacer(minLength: 4)
                Text(Fmt.date(user.createdAt)).font(.caption).foregroundStyle(.secondary).fixedSize()
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}
