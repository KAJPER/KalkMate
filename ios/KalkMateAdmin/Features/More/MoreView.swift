import SwiftUI

/// Zakładka „Więcej” — lista wszystkich sekcji panelu pogrupowana jak w adminie desktop.
struct MoreView: View {
    var body: some View {
        NavigationStack {
            List {
                ForEach(AdminSection.Group.allCases, id: \.self) { group in
                    Section(group.rawValue) {
                        ForEach(AdminSection.allCases.filter { $0.group == group }) { s in
                            NavigationLink(value: s) {
                                Label(s.title, systemImage: s.symbol)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Więcej")
            .navigationDestination(for: AdminSection.self) { s in
                AdminSectionDestination(section: s)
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
