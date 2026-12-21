import SwiftUI

/// Sekcje grupy Marketing — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
enum MarketingSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        default: SectionPlaceholder(section: section)
        }
    }
}
