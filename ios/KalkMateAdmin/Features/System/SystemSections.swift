import SwiftUI

/// Sekcje grupy System — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
enum SystemSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        default: SectionPlaceholder(section: section)
        }
    }
}
