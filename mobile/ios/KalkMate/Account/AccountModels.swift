import Foundation

// Modele odpowiedzi API konta KalkMate (`/api/mobile/**`, website/docs/mobile-api.md).
// Daty z serwera: ISO 8601 (Prisma) albo milisekundy (program partnerski) — `FlexDate`.

/// Data z serwera: tekst ISO 8601 (z ułamkiem sekund albo bez) lub liczba milisekund.
struct FlexDate: Codable, Hashable, Sendable {
    let date: Date?

    init(_ date: Date?) { self.date = date }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { date = nil; return }
        if let ms = try? c.decode(Double.self) { date = Date(timeIntervalSince1970: ms / 1000); return }
        let s = try c.decode(String.self)
        date = FlexDate.parse(s)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        if let date { try c.encode(FlexDate.iso.string(from: date)) } else { try c.encodeNil() }
    }

    nonisolated(unsafe) private static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    nonisolated(unsafe) private static let isoPlain = ISO8601DateFormatter()
    nonisolated(unsafe) private static let day: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func parse(_ s: String) -> Date? {
        iso.date(from: s) ?? isoPlain.date(from: s) ?? day.date(from: s)
    }
}

struct AccountUser: Codable, Equatable, Sendable {
    var id: String
    var email: String
    var name: String?
    var emailVerified: Bool
    var createdAt: FlexDate?
    var hasPassword: Bool
    var providers: [String]
    var privateRelayEmail: Bool?
    var tokenBalance: Int
    var isAffiliate: Bool
    var deviceCount: Int?
}

struct AuthTokens: Codable, Equatable, Sendable {
    var accessToken: String
    var refreshToken: String
    var expiresIn: Int
    /// Kiedy wygasa token dostępu (liczone po stronie telefonu, z zapasem).
    var accessExpiry: Date?
    /// Ostatnio pobrany profil — żeby bez internetu aplikacja nadal wiedziała, kto jest zalogowany.
    var cachedUser: AccountUser?
}

struct AuthResponse: Decodable, Sendable {
    var accessToken: String
    var refreshToken: String
    var expiresIn: Int
    var user: AccountUser?
    var created: Bool?
}

// MARK: - Zamówienia

struct OrderStep: Codable, Hashable, Sendable {
    var key: String
    var done: Bool
    var at: FlexDate?
}

struct OrderDelivery: Codable, Hashable, Sendable {
    var name: String?
    var pickupPoint: String?
    var pickupPointAddress: String?
    var street: String?
    var postcode: String?
    var city: String?
    var country: String?
}

struct OrderTracking: Codable, Hashable, Sendable {
    var number: String
    var carrier: String?
    var url: String?
}

struct AccountOrder: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var orderNumber: String
    var status: String
    var fulfillmentStatus: String?
    var amount: Int
    var currency: String
    var quantity: Int
    var personalizedNames: [String]?
    var createdAt: FlexDate?
    var paidAt: FlexDate?
    var shippedAt: FlexDate?
    var deliveredAt: FlexDate?
    var invoiceSent: Bool?
    var delivery: OrderDelivery?
    var tracking: OrderTracking?
    var stage: String
    var steps: [OrderStep]
}

// MARK: - Kalkulatory

struct AccountDevice: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var deviceId: String
    var firstSeen: FlexDate?
    var lastSeen: FlexDate?
    var requestCount: Int?
    var firmwareVersion: String?
}

struct AccountLicense: Codable, Hashable, Sendable {
    var code: String
    var activatedAt: FlexDate?
    var status: String?
}

struct DevicesResponse: Codable, Sendable {
    var devices: [AccountDevice]
    var license: AccountLicense?
}

/// Device ID z kalkulatora (`hello.dev`) i z konta mogą różnić się zapisem (dwukropki, wielkość liter).
func normalizedDeviceID(_ s: String) -> String {
    s.uppercased().filter { $0.isLetter || $0.isNumber }
}

// MARK: - Tokeny AI

struct TokenCredit: Codable, Hashable, Sendable {
    var kind: String
    var tokens: Int
    var at: FlexDate?
}

struct UsageDay: Codable, Hashable, Sendable {
    var day: String
    var solves: Int
}

struct TokensInfo: Codable, Equatable, Sendable {
    var balance: Int
    var minForAi: Int?
    var estimatedTasks: Int?
    var credits: [TokenCredit]
    var referralTokens: Int?
    var usage: [UsageDay]
    var usageDays: Int?
    var solvesInPeriod: Int?
}

// MARK: - Historia rozwiązań, notatki, sprawdziany

struct AccountSolve: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var deviceId: String?
    var mode: String?
    var question: String
    var answer: String
    var createdAt: FlexDate?
    /// Plik zdjęcia zadania (`/api/mobile/captures/<photo>`); `nil` — zadanie z tekstu albo zdjęcie już usunięte.
    var photo: String?

    /// Serwer zapisuje „[zdjecie kamery]”, kalkulator „[Zdjecie]”.
    var isPhoto: Bool { mode == "image" || mode == "photo" || question.lowercased().hasPrefix("[zdjecie") }
}

struct SolvesPage: Codable, Sendable {
    var items: [AccountSolve]
    var nextBefore: String?
}

struct AccountNote: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var title: String
    var content: String
    var position: Int?
    var updatedAt: FlexDate?
}

// MARK: - Poleć znajomemu

struct ReferralStats: Codable, Equatable, Sendable {
    var friends: Int
    var pending: Int
    var granted: Int
    var tokensEarned: Int
    var tokensPending: Int
    var nextRewardAt: FlexDate?
}

struct ReferralConfig: Codable, Equatable, Sendable {
    var discountPct: Int
    var holdDays: Int
    var rewardTokens: Int
}

struct ReferralInfo: Codable, Equatable, Sendable {
    var code: String?
    var eligible: Bool
    var shareUrl: String?
    var stats: ReferralStats
    var config: ReferralConfig
}

// MARK: - Program partnerski

struct AffiliateTier: Codable, Hashable, Sendable {
    var key: String
    var minUnits: Int
    var pct: Double
}

struct AffiliateBalance: Codable, Equatable, Sendable {
    var pendingCents: Int
    var availableCents: Int
    var earnedTotalCents: Int
    var paidOutCents: Int
    var units: Int
}

struct AffiliateCommission: Codable, Hashable, Sendable {
    var orderNumber: String?
    var units: Int
    var pct: Double
    var amountCents: Int
    var status: String
    var createdAt: FlexDate?
    var availableAt: FlexDate?
}

struct AffiliatePayout: Codable, Hashable, Sendable {
    var kind: String
    var amountCents: Int
    var tokens: Int?
    var status: String
    var createdAt: FlexDate?
    var processedAt: FlexDate?
    var iban: String?
}

struct AffiliateConfig: Codable, Equatable, Sendable {
    var buyerDiscountPct: Double
    var holdDays: Int
    var minCashCents: Int
    var minTokenCents: Int
    var tokensPerGrosz: Double
    var productCents: Int?
}

struct AffiliateInfo: Codable, Equatable, Sendable {
    var code: String?
    var active: Bool
    var tiers: [AffiliateTier]
    var tier: AffiliateTier
    var next: AffiliateTier?
    var units: Int
    var balance: AffiliateBalance
    var commissions: [AffiliateCommission]
    var payouts: [AffiliatePayout]
    var config: AffiliateConfig
    var shareUrl: String?
}

// MARK: - Powiadomienia e-mail

struct NotificationPrefs: Codable, Equatable, Sendable {
    var marketing: Bool
    var marketingConsentedAt: FlexDate?
    /// `nil` — konto nie jest partnerem.
    var affiliateSummaries: Bool?
}

// MARK: - Formatowanie

enum AccountFormat {
    static func money(_ cents: Int, currency: String = "pln") -> String {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.currencyCode = currency.uppercased()
        f.locale = uiLocaleForFormatting
        let text = f.string(from: NSNumber(value: Double(cents) / 100)) ?? "\(Double(cents) / 100) \(currency.uppercased())"
        return text.nonBreaking
    }

    static func tokens(_ n: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = uiLocaleForFormatting
        return (f.string(from: NSNumber(value: n)) ?? "\(n)").nonBreaking
    }

    /// Termin „od kiedy” zaokrąglony W GÓRĘ do pełnej minuty (żeby nie pokazać chwili, gdy jeszcze nie wolno).
    static func availableFrom(_ d: Date) -> String {
        let up = Date(timeIntervalSince1970: (d.timeIntervalSince1970 / 60).rounded(.up) * 60)
        return date(FlexDate(up), time: true)
    }

    static func date(_ d: FlexDate?, time: Bool = false) -> String {
        guard let date = d?.date else { return "—" }
        return date.formatted(time ? .dateTime.day().month(.abbreviated).year().hour().minute()
                                   : .dateTime.day().month(.abbreviated).year())
    }
}

extension String {
    /// Spacje (także wąskie) → twarde, żeby kwota „699,00 zł” i „1 684 200” nie łamały się w środku.
    var nonBreaking: String {
        replacingOccurrences(of: " ", with: "\u{00A0}").replacingOccurrences(of: "\u{202F}", with: "\u{00A0}")
    }
}

/// Język faktycznie użytego tłumaczenia (format liczb/kwot zgodny z tekstami).
let uiLocaleForFormatting = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "pl")
