import SwiftUI

/// Wszystkie sekcje panelu dostępne z zakładki „Więcej” — odpowiedniki stron
/// admina desktop (tools/kalkmate-admin-rs). `permission` = klucz sekcji
/// z website/src/lib/admin-permissions.ts (moderator widzi tylko swoje).
enum AdminSection: String, CaseIterable, Identifiable, Hashable {
    // Sprzedaż (Features/Sales)
    case rentals, coupons, affiliates, shop, inventory, licenses
    // Marketing (Features/Marketing)
    case analytics, blog, newsletter, mailing, reviews
    // Klienci (Features/Customers)
    case users, mailbox, mailmaster, support, assistant
    // Urządzenia i system (Features/System)
    case devices, fwUpdate, captures, backups, moderators

    var id: String { rawValue }

    enum Group: String, CaseIterable { case sales = "Sprzedaż", marketing = "Marketing", customers = "Klienci", system = "Urządzenia i system" }

    var group: Group {
        switch self {
        case .rentals, .coupons, .affiliates, .shop, .inventory, .licenses: return .sales
        case .analytics, .blog, .newsletter, .mailing, .reviews: return .marketing
        case .users, .mailbox, .mailmaster, .support, .assistant: return .customers
        case .devices, .fwUpdate, .captures, .backups, .moderators: return .system
        }
    }

    var title: String {
        switch self {
        case .rentals: return "Wypożyczenia"
        case .coupons: return "Kupony"
        case .affiliates: return "Program partnerski"
        case .shop: return "Sklep"
        case .inventory: return "Magazyn"
        case .licenses: return "Licencje"
        case .analytics: return "Analityka i konwersja"
        case .blog: return "Blog"
        case .newsletter: return "Newsletter"
        case .mailing: return "Mailing"
        case .reviews: return "Opinie"
        case .users: return "Użytkownicy"
        case .mailbox: return "Poczta"
        case .mailmaster: return "Pocztamaster"
        case .support: return "Czat klientów"
        case .assistant: return "Asystent AI"
        case .devices: return "Urządzenia"
        case .fwUpdate: return "Aktualizacje firmware"
        case .captures: return "Zdjęcia z kalkulatorów"
        case .backups: return "Kopie zapasowe"
        case .moderators: return "Moderatorzy"
        }
    }

    var symbol: String {
        switch self {
        case .rentals: return "calendar.badge.clock"
        case .coupons: return "ticket"
        case .affiliates: return "person.2.wave.2"
        case .shop: return "storefront"
        case .inventory: return "shippingbox.and.arrow.backward"
        case .licenses: return "key"
        case .analytics: return "chart.line.uptrend.xyaxis"
        case .blog: return "doc.richtext"
        case .newsletter: return "envelope.open"
        case .mailing: return "paperplane"
        case .reviews: return "star.bubble"
        case .users: return "person.2"
        case .mailbox: return "tray.full"
        case .mailmaster: return "rectangle.stack"
        case .support: return "bubble.left.and.bubble.right"
        case .assistant: return "sparkles"
        case .devices: return "candybarphone"
        case .fwUpdate: return "arrow.down.circle"
        case .captures: return "camera"
        case .backups: return "externaldrive"
        case .moderators: return "person.badge.shield.checkmark"
        }
    }

    /// Klucz sekcji uprawnień (admin-permissions.ts) — sprawdza i ewentualnie
    /// poprawia agent grupy System (filtrowanie listy dla moderatorów).
    var permission: String { rawValue }
}
