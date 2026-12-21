import SwiftUI

/// Sekcje grupy Sales — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
/// Tryb demo: trasy tych ekranów obsługuje `DemoSales` (Core/Demo+Sales.swift);
/// `-demoScreen <rawValue>` (np. `coupons`) otwiera sekcję przez `AdminSection.demoSection`.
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
}
