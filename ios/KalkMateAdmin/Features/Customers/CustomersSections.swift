import SwiftUI

/// Sekcje grupy Customers — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
enum CustomersSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        default: SectionPlaceholder(section: section)
        }
    }
}
