import SwiftUI

/// Sekcje grupy Customers — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
enum CustomersSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        case .users: UsersView()
        case .mailbox: MailboxView()
        case .mailmaster: MailmasterView()
        case .support: SupportChatsView()
        case .assistant: AssistantView()
        default: SectionPlaceholder(section: section)
        }
    }

    /// Ekrany trybu demo (`-demo -demoScreen …`) tej grupy — do kroku zrzutów w CI.
    static let demoScreens = [
        "users", "users-szczegoly", "mailbox", "mailbox-wiadomosc", "mailmaster",
        "support", "support-rozmowa", "assistant", "assistant-rozmowa",
    ]
}
