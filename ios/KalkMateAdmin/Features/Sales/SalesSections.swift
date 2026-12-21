import SwiftUI

/// Sekcje grupy Sales — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
enum SalesSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        default: SectionPlaceholder(section: section)
        }
    }
}
