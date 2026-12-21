import SwiftUI

/// Sekcje grupy Marketing — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
///
/// Tryb demo: `-demoScreen <sekcja>[-<podekran>]`, np. `analytics`, `analytics-ruch`,
/// `blog`, `blog-nowy`, `newsletter`, `newsletter-nowa`, `mailing`, `mailing-szkice`,
/// `mailing-mcp`, `reviews` (stuby: Core/Demo+Marketing.swift).
enum MarketingSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        case .analytics: AnalyticsView()
        case .blog: BlogListView()
        case .newsletter: NewsletterView()
        case .mailing: MailingView()
        case .reviews: ReviewsView()
        default: SectionPlaceholder(section: section)
        }
    }
}
