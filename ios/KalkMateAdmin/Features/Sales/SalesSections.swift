import SwiftUI

/// Sekcje grupy Sales — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
/// Tryb demo: wszystkie trasy tych ekranów obsługuje `DemoSales` (Core/Demo+Sales.swift).
enum SalesSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        case .rentals: RentalsView()
        case .coupons: CouponsView()
        case .affiliates: AffiliatesView()
        case .shop: ShopView()
        case .inventory: InventoryView()
        case .licenses: LicensesView()
        default: SectionPlaceholder(section: section)
        }
    }

    /// Sekcja do otwarcia z `-demoScreen <rawValue>` (np. `-demoScreen coupons`) —
    /// do użycia przez router/MoreView przy zrzutach ekranu w CI.
    static func demoSection(_ screen: String) -> AdminSection? {
        guard let s = AdminSection(rawValue: screen), s.group == .sales else { return nil }
        return s
    }
}
