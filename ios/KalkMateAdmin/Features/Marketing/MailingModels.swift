import Foundation

// Modele sekcji Mailing — automatyczne maile (flow), szkice newslettera z MCP,
// połączenia MCP i dziennik. Jak pages-mail/src/{mailing,mailing_drafts,mailing_mcp}.rs.
// API (tylko właściciel): `/api/admin/mailing`, `/api/admin/mcp/*`.

// MARK: - Flow (`GET/POST /api/admin/mailing`)

/// Kwoty per waluta w groszach/centach (`{"pln": 54900, "eur": 1290}`).
struct CurrencyAmounts: Hashable, Sendable {
    var values: [String: Int]

    init(json: JSON) {
        var v: [String: Int] = [:]
        for (k, x) in json.object ?? [:] { v[k.lowercased()] = x.int ?? 0 }
        values = v
    }

    init(_ values: [String: Int] = [:]) { self.values = values }

    /// „199,00 zł + 50,00 €” (pomija zera; same zera = „—”).
    var text: String {
        let parts = values.filter { $0.value != 0 }.sorted { $0.key > $1.key }.map { Fmt.money($0.value, $0.key) }
        return parts.isEmpty ? "—" : parts.joined(separator: " + ")
    }

    static func + (a: CurrencyAmounts, b: CurrencyAmounts) -> CurrencyAmounts {
        var out = a.values
        for (k, v) in b.values { out[k, default: 0] += v }
        return CurrencyAmounts(out)
    }
}

struct FlowRevenueWindow: Hashable, Sendable {
    var orders: Int
    var amount: CurrencyAmounts

    init(json: JSON) {
        orders = json["orders"].int ?? 0
        amount = CurrencyAmounts(json: json["amount"])
    }
}

struct MailFlow: Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var description: String
    /// `marketing` | `transactional`
    var category: String
    var automatic: Bool
    var enabled: Bool
    var sent7d: Int
    var sent30d: Int
    var sentTotal: Int
    var failed30d: Int
    var lastSentAt: Date?
    /// Kody osobiste: (wydane, użyte) — `nil`, gdy flow nie wydaje kodów.
    var couponsIssued: Int?
    var couponsUsed: Int?
    var revenue30: FlowRevenueWindow?
    var revenue90: FlowRevenueWindow?

    init(json j: JSON) {
        id = j["id"].str
        name = j["name"].string ?? j["id"].str
        description = j["description"].str
        category = j["category"].str
        automatic = j["automatic"].bool ?? true
        enabled = j["enabled"].bool ?? false
        let s = j["stats"]
        sent7d = s["sent7d"].int ?? 0
        sent30d = s["sent30d"].int ?? 0
        sentTotal = s["sentTotal"].int ?? 0
        failed30d = s["failed30d"].int ?? 0
        lastSentAt = s["lastSentAt"].date
        if j["coupons"].isObject {
            couponsIssued = j["coupons"]["issued"].int ?? 0
            couponsUsed = j["coupons"]["used"].int ?? 0
        }
        if j["revenue"].isObject {
            revenue30 = FlowRevenueWindow(json: j["revenue"]["d30"])
            revenue90 = FlowRevenueWindow(json: j["revenue"]["d90"])
        }
    }

    var isMarketing: Bool { category == "marketing" }
}

struct MailFlowsResponse: JSONModel {
    var flows: [MailFlow]

    init(json: JSON) { flows = json["flows"].array.map(MailFlow.init(json:)) }

    var enabledCount: Int { flows.filter(\.enabled).count }
    var sent30: Int { flows.reduce(0) { $0 + $1.sent30d } }
    var failed30: Int { flows.reduce(0) { $0 + $1.failed30d } }
    var orders30: Int { flows.reduce(0) { $0 + ($1.revenue30?.orders ?? 0) } }
    var orders90: Int { flows.reduce(0) { $0 + ($1.revenue90?.orders ?? 0) } }
    var revenue30: CurrencyAmounts { flows.reduce(CurrencyAmounts()) { $0 + ($1.revenue30?.amount ?? CurrencyAmounts()) } }
    var revenue90: CurrencyAmounts { flows.reduce(CurrencyAmounts()) { $0 + ($1.revenue90?.amount ?? CurrencyAmounts()) } }
}

/// Podgląd maila (`{action:"preview"}`) — temat + HTML.
struct MailPreview: JSONModel, Hashable {
    var subject: String
    var html: String
    /// Szkice MCP: czy wersja językowa jest przetłumaczona.
    var translated: Bool
    var lang: String
    var recipientsTotal: Int?
    var recipientsByLang: [(String, Int)]

    init(json j: JSON) {
        subject = j["subject"].str
        html = j["html"].str
        translated = j["translated"].bool ?? false
        lang = j["lang"].string ?? "pl"
        if j["recipients"].isObject {
            recipientsTotal = j["recipients"]["total"].int ?? 0
            recipientsByLang = (j["recipients"]["byLang"].object ?? [:])
                .map { ($0.key, $0.value.int ?? 0) }
                .sorted { $0.1 != $1.1 ? $0.1 > $1.1 : $0.0 < $1.0 }
        } else {
            recipientsTotal = nil
            recipientsByLang = []
        }
    }

    static func == (a: MailPreview, b: MailPreview) -> Bool {
        a.subject == b.subject && a.html == b.html && a.lang == b.lang && a.translated == b.translated
            && a.recipientsTotal == b.recipientsTotal
    }

    func hash(into h: inout Hasher) {
        h.combine(subject)
        h.combine(html)
        h.combine(lang)
    }
}

// MARK: - Szkice newslettera z MCP (`/api/admin/mcp/newsletter-drafts`)

struct DraftAudience: Hashable, Sendable {
    var registered: Bool
    var buyers: Bool
    var verifiedOnly: Bool
    var country: String
    var consentOnly: Bool

    init(json j: JSON) {
        registered = j["registered"].bool ?? false
        buyers = j["buyers"].bool ?? false
        verifiedOnly = j["verifiedOnly"].bool ?? false
        country = j["country"].string ?? "all"
        consentOnly = j["consentOnly"].bool ?? true
    }

    var summary: String {
        var parts: [String] = []
        if registered { parts.append(verifiedOnly ? "zarejestrowani (potw. e-mail)" : "zarejestrowani") }
        if buyers { parts.append("kupujący") }
        switch country {
        case "PL": parts.append("Polska")
        case "foreign": parts.append("zagranica")
        default: break
        }
        parts.append(consentOnly ? "tylko ze zgodą" : "także bez zgody")
        return parts.joined(separator: " · ")
    }
}

struct McpDraft: Identifiable, Hashable, Sendable {
    var id: String
    var subject: String
    /// `draft` | `awaiting_approval` | `approved` | `rejected`
    var status: String
    var audience: DraftAudience
    var languages: [String]
    var createdAt: Date?
    var updatedAt: Date?
    var requestedAt: Date?
    var decidedAt: Date?
    var campaignId: String
    var note: String
    var content: NewsletterContent

    init(json j: JSON) {
        id = j["id"].str
        subject = j["subject"].str
        status = j["status"].str
        audience = DraftAudience(json: j["audience"])
        languages = j["languages"].array.compactMap(\.string)
        createdAt = j["createdAt"].date
        updatedAt = j["updatedAt"].date
        requestedAt = j["requestedAt"].date
        decidedAt = j["decidedAt"].date
        campaignId = j["campaignId"].str
        note = j["note"].str
        content = NewsletterContent(json: j["content"])
    }

    var badge: (String, Tone) {
        switch status {
        case "awaiting_approval": return ("czeka na zgodę", .warning)
        case "approved": return ("zatwierdzony", .success)
        case "rejected": return ("odrzucony", .danger)
        default: return ("szkic", .neutral)
        }
    }

    var canApprove: Bool { status == "awaiting_approval" || status == "draft" }
    var canReject: Bool { status != "rejected" && status != "approved" }
    var canEdit: Bool { status != "approved" }
}

struct McpDraftsResponse: JSONModel {
    var drafts: [McpDraft]
    init(json: JSON) { drafts = json["drafts"].array.map(McpDraft.init(json:)) }
}

enum McpDraftFilter: String, CaseIterable, Identifiable {
    case awaiting = "awaiting_approval", draft, approved, rejected, all

    var id: String { rawValue }

    var label: String {
        switch self {
        case .awaiting: return "Czekają"
        case .draft: return "Szkice"
        case .approved: return "Zatwierdzone"
        case .rejected: return "Odrzucone"
        case .all: return "Wszystkie"
        }
    }

    var query: String { self == .all ? "" : "?status=\(rawValue)" }
}

// MARK: - Połączenia MCP

struct McpTool: Identifiable, Hashable, Sendable {
    var name: String
    var title: String
    var scope: String
    var readOnly: Bool
    var id: String { name }
}

struct McpStatus: JSONModel, Hashable {
    var connectorURL: String
    var issuer: String
    var scopes: [(String, String)]
    var tools: [McpTool]
    var allowedRedirects: [String]
    var testEmail: String

    init(json j: JSON) {
        connectorURL = j["connectorUrl"].str
        issuer = j["issuer"].str
        scopes = (j["scopes"].object ?? [:]).map { ($0.key, $0.value.str) }.sorted { $0.0 < $1.0 }
        tools = j["tools"].array.map {
            McpTool(name: $0["name"].str, title: $0["title"].str, scope: $0["scope"].str, readOnly: $0["readOnly"].bool ?? false)
        }
        allowedRedirects = j["allowedRedirects"].array.compactMap(\.string)
        testEmail = j["testEmail"].str
    }

    static func == (a: McpStatus, b: McpStatus) -> Bool {
        a.connectorURL == b.connectorURL && a.tools == b.tools && a.testEmail == b.testEmail
    }

    func hash(into h: inout Hasher) { h.combine(connectorURL) }
}

struct McpGrant: Identifiable, Hashable, Sendable {
    var familyId: String
    var scope: String
    var createdAt: Date?
    var lastUsedAt: Date?
    var refreshExpiresAt: Date?
    var active: Bool
    var id: String { familyId }

    init(json j: JSON) {
        familyId = j["familyId"].str
        scope = j["scope"].str
        createdAt = j["createdAt"].date
        lastUsedAt = j["lastUsedAt"].date
        refreshExpiresAt = j["refreshExpiresAt"].date
        active = j["active"].bool ?? false
    }
}

struct McpClient: Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var redirectUris: [String]
    var createdAt: Date?
    var lastUsedAt: Date?
    var revokedAt: Date?
    var grants: [McpGrant]

    init(json j: JSON) {
        id = j["id"].str
        name = j["name"].string ?? "Bez nazwy"
        redirectUris = j["redirectUris"].array.compactMap(\.string)
        createdAt = j["createdAt"].date
        lastUsedAt = j["lastUsedAt"].date
        revokedAt = j["revokedAt"].date
        grants = j["grants"].array.map(McpGrant.init(json:))
    }

    var isRevoked: Bool { revokedAt != nil }
    var activeGrants: Int { grants.filter(\.active).count }
}

struct McpClientsResponse: JSONModel {
    var clients: [McpClient]
    init(json: JSON) { clients = json["clients"].array.map(McpClient.init(json:)) }
}

struct McpAuditEntry: Identifiable, Hashable, Sendable {
    var id: Int
    var at: Date?
    var clientName: String
    var tool: String
    var args: String
    /// `ok` | `error` | `denied` | `info`
    var status: String
    var message: String
    var durationMs: Double?

    init(json j: JSON) {
        id = j["id"].int ?? 0
        at = j["at"].date
        clientName = j["clientName"].str
        tool = j["tool"].str
        args = j["args"].isObject || !j["args"].array.isEmpty
            ? String(decoding: (try? JSONEncoder().encode(j["args"])) ?? Data(), as: UTF8.self)
            : j["args"].str
        status = j["status"].str
        message = j["message"].str
        durationMs = j["durationMs"].double
    }

    var tone: Tone {
        switch status {
        case "ok": return .success
        case "error": return .danger
        case "denied": return .warning
        default: return .info
        }
    }
}

struct McpAuditResponse: JSONModel {
    var entries: [McpAuditEntry]
    var nextBefore: Int?

    init(json: JSON) {
        entries = json["entries"].array.map(McpAuditEntry.init(json:))
        nextBefore = json["nextBefore"].int
    }
}
