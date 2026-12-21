import SwiftUI

/// Zakładka „Więcej” — lista wszystkich sekcji panelu pogrupowana jak w adminie desktop.
///
/// Uprawnienia: `GET /api/admin/me` — właściciel widzi wszystko, moderator tylko
/// sekcje ze swoich `permissions` (website/src/lib/admin-permissions.ts). Sekcje
/// tylko dla właściciela są oznaczone kłódką. To wygoda — prawdziwa ochrona jest w API.
struct MoreView: View {
    @Environment(APIClient.self) private var api
    @State private var store = AdminIdentityStore.shared
    @State private var query = ""
    @State private var supportLink = SupportDeepLink.shared
    /// Ostatnio wepchnięta przez deep link sekcja to „Czat klientów” (resetowane przy zmianie stosu).
    @State private var supportOnTop = false
    /// `NavigationPath` (nie `[AdminSection]`) — sekcje wpychają na stos własne typy
    /// (`NavigationLink(value:)` + `navigationDestination(for:)`).
    @State private var path: NavigationPath = {
        var p = NavigationPath()
        if let s = AdminSection.demoSection { p.append(s) }
        return p
    }()

    private var identity: AdminIdentity? { store.identity }

    private var visibleSections: [AdminSection] {
        guard let identity else { return [] }
        let needle = query.trimmingCharacters(in: .whitespaces).folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
        return AdminSection.allCases.filter { s in
            guard s.visible(to: identity) else { return false }
            if needle.isEmpty { return true }
            let hay = "\(s.title) \(s.group.rawValue) \(s.rawValue)"
                .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            return hay.contains(needle)
        }
    }

    var body: some View {
        NavigationStack(path: Binding(get: { path }, set: { path = $0; supportOnTop = false })) {
            List {
                if let identity, !identity.owner {
                    Section {
                        Label {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(identity.username.isEmpty ? "Moderator" : "Moderator: \(identity.username)")
                                    .font(.subheadline.weight(.semibold))
                                Text("Widzisz tylko sekcje przydzielone przez właściciela panelu.")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        } icon: {
                            Image(systemName: "person.badge.shield.checkmark").foregroundStyle(Color.accentColor)
                        }
                    }
                }
                if let err = store.error, identity == nil || api.isModerator {
                    Section {
                        ErrorBanner(message: err) { Task { await store.load(api) } }
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                    }
                }
                let sections = visibleSections
                ForEach(AdminSection.Group.allCases, id: \.self) { group in
                    let items = sections.filter { $0.group == group }
                    if !items.isEmpty {
                        Section(group.rawValue) {
                            ForEach(items) { s in
                                NavigationLink(value: s) {
                                    row(s)
                                }
                            }
                        }
                    }
                }
            }
            .overlay {
                if identity == nil && store.error == nil {
                    ProgressView("Sprawdzam uprawnienia…")
                } else if identity != nil && visibleSections.isEmpty {
                    if query.isEmpty {
                        ContentUnavailableView("Brak sekcji", systemImage: "lock",
                                               description: Text("Twoje konto nie ma dostępu do żadnej sekcji z tej listy."))
                    } else {
                        ContentUnavailableView.search(text: query)
                    }
                }
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Szukaj sekcji")
            .navigationTitle("Więcej")
            .navigationDestination(for: AdminSection.self) { s in
                AdminSectionDestination(section: s)
            }
            .refreshable { await store.load(api) }
            .task { await store.load(api) }
            .onAppear { openSupportDeepLink() }
            .onChange(of: supportLink.pendingChatId) { _, _ in openSupportDeepLink() }
        }
    }

    /// Powiadomienie `support_message` → sekcja „Czat klientów” (rozmowę otwiera sam
    /// `SupportChatsView` z `SupportDeepLink.pendingChatId`). Stos zostaje zastąpiony
    /// samą sekcją, chyba że to już jest jedyny ekran na stosie (wtedy czat obsłuży link sam).
    private func openSupportDeepLink() {
        guard supportLink.pendingChatId != nil else { return }
        // Moderator bez uprawnienia do czatu — link porzucamy (inaczej wisiałby do następnego razu).
        if let identity, !AdminSection.support.visible(to: identity) {
            _ = supportLink.take()
            return
        }
        if path.count == 1 && supportOnTop { return }
        var p = NavigationPath()
        p.append(AdminSection.support)
        path = p
        supportOnTop = true
    }

    private func row(_ s: AdminSection) -> some View {
        HStack {
            Label(s.title, systemImage: s.symbol)
            Spacer()
            if s.ownerOnly {
                Image(systemName: "lock.fill")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("Tylko właściciel")
            }
        }
    }
}

/// Rozdział na pliki grup — każda grupa (Sales/Marketing/Customers/System)
/// implementuje swoją funkcję w swoim katalogu, bez edycji tego pliku.
struct AdminSectionDestination: View {
    let section: AdminSection
    var body: some View {
        switch section.group {
        case .sales: SalesSections.view(for: section)
        case .marketing: MarketingSections.view(for: section)
        case .customers: CustomersSections.view(for: section)
        case .system: SystemSections.view(for: section)
        }
    }
}

/// Tymczasowy ekran sekcji jeszcze bez implementacji.
struct SectionPlaceholder: View {
    let section: AdminSection
    var body: some View {
        ContentUnavailableView(section.title, systemImage: section.symbol,
                               description: Text("Ta sekcja jest w przygotowaniu."))
            .navigationTitle(section.title)
    }
}
