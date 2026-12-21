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

    /// Klucz sekcji uprawnień moderatora (website/src/lib/admin-permissions.ts,
    /// `ADMIN_SECTIONS`); `nil` = sekcja tylko dla właściciela (jej API nie ma
    /// wpisu w `API_RULES`, więc moderator i tak dostałby 403).
    var permission: String? {
        switch self {
        case .rentals, .coupons, .affiliates, .inventory, .licenses,
             .analytics, .newsletter, .reviews,
             .users, .mailbox, .support, .assistant,
             .devices, .captures, .backups:
            return rawValue
        case .mailmaster: return "mailbox" // PAGE_ALIASES: /admin/pocztamaster → mailbox
        case .fwUpdate: return "fw-update"
        case .shop, .blog, .mailing, .moderators: return nil
        }
    }

    /// Tylko właściciel panelu (oznaczane na liście „Więcej”).
    var ownerOnly: Bool { permission == nil }

    /// Czy zalogowana osoba widzi sekcję.
    func visible(to identity: AdminIdentity) -> Bool {
        if identity.owner { return true }
        guard let p = permission else { return false }
        return identity.permissions.contains(p)
    }

    /// Tryb demo: `-demoScreen <rawValue>` albo `<rawValue>-<podekran>` (np. `devices-szczegoly`)
    /// otwiera zakładkę „Więcej” z tą sekcją. Podekran obsługuje sama sekcja (`DemoMode.screen`).
    static var demoSection: AdminSection? {
        guard DemoMode.isOn else { return nil }
        let screen = DemoMode.screen
        if let exact = allCases.first(where: { $0.rawValue.lowercased() == screen }) { return exact }
        return allCases
            .filter { screen.hasPrefix($0.rawValue.lowercased() + "-") }
            .max { $0.rawValue.count < $1.rawValue.count }
    }

    /// Podekran z `-demoScreen <rawValue>-<podekran>` (np. `szczegoly`), gdy otwarto tę sekcję.
    var demoSubscreen: String? {
        guard AdminSection.demoSection == self else { return nil }
        let screen = DemoMode.screen
        let prefix = rawValue.lowercased() + "-"
        return screen.hasPrefix(prefix) ? String(screen.dropFirst(prefix.count)) : nil
    }
}

/// Kto jest zalogowany — `GET /api/admin/me`: właściciel `{owner: true}`,
/// moderator `{owner: false, username, permissions: [...]}`.
struct AdminIdentity: JSONModel, Equatable {
    var owner: Bool
    var username: String
    var permissions: [String]

    static let ownerDefault = AdminIdentity(owner: true, username: "", permissions: [])

    init(owner: Bool, username: String, permissions: [String]) {
        self.owner = owner
        self.username = username
        self.permissions = permissions
    }

    init(json: JSON) {
        owner = json["owner"].bool ?? false
        username = json["username"].string ?? ""
        permissions = json["permissions"].array.compactMap(\.string)
    }
}

/// Wspólny stan tożsamości (MoreView ładuje; sekcje mogą czytać np. `owner`
/// do ukrycia akcji tylko dla właściciela).
@MainActor
@Observable
final class AdminIdentityStore {
    static let shared = AdminIdentityStore()

    /// `nil` = jeszcze nie wczytano.
    var identity: AdminIdentity?
    var error: String?

    var isOwner: Bool { identity?.owner ?? false }

    func load(_ api: APIClient) async {
        do {
            identity = AdminIdentity(json: try await api.get("/api/admin/me"))
            error = nil
        } catch is CancellationError {
        } catch {
            // Starszy serwer bez /me: zgadnij z rodzaju logowania (API i tak pilnuje dostępu).
            if identity == nil {
                identity = api.isModerator
                    ? AdminIdentity(owner: false, username: "", permissions: AdminSection.allCases.compactMap(\.permission))
                    : .ownerDefault
            }
            self.error = APIError.describe(error)
        }
    }
}
