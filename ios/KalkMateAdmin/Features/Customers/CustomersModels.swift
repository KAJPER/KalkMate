import Foundation

// Modele sekcji grupy Klienci (Użytkownicy, Poczta, Pocztamaster, Czat klientów, Asystent AI).
// Kształty jak w website/src/app/api/admin/{users,mailbox,support,assistant}/** i admin desktop
// (tools/kalkmate-admin-rs/crates/pages-insights/src/users.rs, pages-mail/src/mailbox.rs,
// pages-extra/src/{mailmaster,support,assistant}.rs).

/// `{ok:false, error}` w odpowiedzi 200 traktujemy jak błąd (jak `check_ok` w Rust).
func checkOK(_ json: JSON) throws -> JSON {
    if json["ok"].bool == false {
        throw APIError.message(json["error"].string ?? "Błąd serwera")
    }
    return json
}

// MARK: - Użytkownicy

/// Wiersz `GET /api/admin/users?limit&offset&q`.
struct AdminUser: Identifiable, Hashable, JSONModel {
    var id: String
    var email: String
    var name: String
    var createdAt: Date?
    /// Status dawnej subskrypcji (`nil` = brak) — wycofane, tylko informacyjnie.
    var subscriptionStatus: String?
    var licensesUsed: Int
    var ordersCount: Int
    var tokenBalance: Int
    var tokensPurchased: Int
    var tokenPurchaseCount: Int

    init(json: JSON) {
        id = json["id"].str
        email = json["email"].str
        name = json["name"].str
        createdAt = json["createdAt"].date
        subscriptionStatus = json["subscription"].isObject ? json["subscription"]["status"].string : nil
        licensesUsed = json["licensesUsed"].int ?? 0
        ordersCount = json["ordersCount"].int ?? 0
        tokenBalance = json["tokenBalance"].int ?? 0
        tokensPurchased = json["tokensPurchased"].int ?? 0
        tokenPurchaseCount = json["tokenPurchaseCount"].int ?? 0
    }

    var displayName: String { name.isEmpty ? "Brak imienia" : name }

    var subscriptionLabel: (String, Tone)? {
        guard let s = subscriptionStatus else { return nil }
        switch s {
        case "active": return ("Aktywna", .success)
        case "trial": return ("Trial", .info)
        case "cancelled": return ("Anulowana", .warning)
        case "expired": return ("Wygasła", .neutral)
        default: return (s, .neutral)
        }
    }
}

struct UserListResponse: JSONModel {
    var users: [AdminUser]
    var total: Int
    var hasMore: Bool

    init(json: JSON) {
        users = json["users"].array.map(AdminUser.init(json:))
        total = json["total"].int ?? users.count
        hasMore = json["hasMore"].bool ?? false
    }
}

/// Liczba tokenów AI: „1,5 mln”, „250 tys.”, „900”.
enum TokenFmt {
    static func short(_ n: Int) -> String {
        let a = abs(n)
        let sign = n < 0 ? "−" : ""
        if a >= 1_000_000 { return sign + Fmt.decimal(Double(a) / 1_000_000, digits: 2) + "\(Fmt.nbsp)mln" }
        if a >= 10_000 { return sign + Fmt.decimal(Double(a) / 1000, digits: 1) + "\(Fmt.nbsp)tys." }
        return sign + Fmt.int(a)
    }
}

/// `GET /api/admin/users/{id}/purchases`.
struct UserPurchases: JSONModel {
    struct OrderItem: Identifiable, Hashable, Sendable {
        var id: String
        var orderNumber: String
        var status: String
        var amount: Int
        var currency: String
        var paymentProvider: String
        var createdAt: Date?
        var fulfillmentStatus: String

        var statusLabel: (String, Tone) {
            switch status {
            case "paid", "succeeded": return ("Opłacone", .success)
            case "pending", "requires_payment_method": return ("Oczekuje", .warning)
            case "cancelled", "canceled": return ("Anulowane", .danger)
            case "refunded": return ("Zwrócone", .neutral)
            default: return (status.isEmpty ? "—" : status, .neutral)
            }
        }
    }

    struct TokenPurchase: Identifiable, Hashable, Sendable {
        var id: String
        var provider: String
        var tokens: Int
        var amount: Int
        var currency: String
        var paidAt: Date?
    }

    struct LicenseUse: Identifiable, Hashable, Sendable {
        var code: String
        var usedAt: Date?
        var description: String
        var id: String { code }
    }

    var orders: [OrderItem]
    var tokenPurchases: [TokenPurchase]
    var licenses: [LicenseUse]

    init(json: JSON) {
        orders = json["orders"].array.map { o in
            OrderItem(id: o["id"].str, orderNumber: o["orderNumber"].str, status: o["status"].str,
                      amount: o["amount"].int ?? 0, currency: o["currency"].string ?? "pln",
                      paymentProvider: o["paymentProvider"].str, createdAt: o["createdAt"].date,
                      fulfillmentStatus: o["fulfillmentStatus"].str)
        }
        tokenPurchases = json["tokenPurchases"].array.enumerated().map { i, t in
            TokenPurchase(id: t["id"].string ?? "tp\(i)", provider: t["provider"].str, tokens: t["tokens"].int ?? 0,
                          amount: t["amount"].int ?? 0, currency: t["currency"].string ?? "pln",
                          paidAt: t["paidAt"].date)
        }
        licenses = json["licenses"].array.map { l in
            LicenseUse(code: l["code"].str, usedAt: l["usedAt"].date, description: l["description"].str)
        }
    }
}

/// Urządzenie z `GET /api/admin/devices?q=` (tylko pola potrzebne w szczegółach konta).
struct UserDevice: Identifiable, Hashable, JSONModel {
    var id: String
    var deviceId: String
    var userId: String
    var firmwareVersion: String
    var lastSeen: Date?
    var firstSeen: Date?
    var requestCount: Int
    var rentalUntil: Date?
    var rentalLocked: Bool
    var pairLockedUntil: Date?
    /// Blokada zmiany konta (raz na 30 dni); nil także ze starszego API bez tego pola.
    var switchLockedUntil: Date?

    init(json: JSON) {
        id = json["id"].string ?? json["deviceId"].str
        deviceId = json["deviceId"].str
        userId = json["userId"].str
        firmwareVersion = json["firmwareVersion"].str
        lastSeen = json["lastSeen"].date
        firstSeen = json["firstSeen"].date
        requestCount = json["requestCount"].int ?? 0
        rentalUntil = json["rentalUntil"].date
        rentalLocked = json["rentalLocked"].bool ?? false
        pairLockedUntil = json["pairLockedUntil"].date
        switchLockedUntil = json["switchLockedUntil"].date
    }

    static func list(_ json: JSON) -> [UserDevice] {
        json["devices"].array.map(UserDevice.init(json:))
    }
}

// MARK: - Poczta (IMAP przez /api/admin/mailbox)

struct MailAddress: Hashable, Sendable {
    var name: String
    var address: String

    init(name: String = "", address: String) {
        self.name = name
        self.address = address
    }

    init?(json: JSON) {
        guard json.isObject else { return nil }
        name = json["name"].str.trimmingCharacters(in: .whitespaces)
        address = json["address"].str
        if name.isEmpty && address.isEmpty { return nil }
    }

    static func list(_ json: JSON) -> [MailAddress] {
        json.array.compactMap(MailAddress.init(json:))
    }

    /// „Imię <adres>” albo sam adres.
    var full: String { name.isEmpty ? address : "\(name) <\(address)>" }
    /// Na liście wystarczy nazwa.
    var short: String { name.isEmpty ? address : name }
}

enum MailFolder: String, CaseIterable, Identifiable, Sendable {
    case inbox = "INBOX", sent = "Sent", junk = "Junk", oldSpam = "INBOX.spam", drafts = "Drafts", trash = "Trash"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .inbox: return "Odebrane"
        case .sent: return "Wysłane"
        case .junk: return "Spam"
        case .oldSpam: return "Spam (stary)"
        case .drafts: return "Robocze"
        case .trash: return "Kosz"
        }
    }

    var symbol: String {
        switch self {
        case .inbox: return "tray"
        case .sent: return "paperplane"
        case .junk, .oldSpam: return "xmark.bin"
        case .drafts: return "doc"
        case .trash: return "trash"
        }
    }
}

struct MailSummary: Identifiable, Hashable, Sendable {
    var uid: Int
    var subject: String
    var from: MailAddress?
    var to: [MailAddress]
    var date: Date?
    var seen: Bool
    var answered: Bool
    var flagged: Bool

    var id: Int { uid }

    init(json: JSON) {
        uid = json["uid"].int ?? 0
        subject = json["subject"].string ?? "(brak tematu)"
        from = MailAddress(json: json["from"])
        to = MailAddress.list(json["to"])
        date = json["date"].date
        seen = json["seen"].bool ?? false
        answered = json["answered"].bool ?? false
        flagged = json["flagged"].bool ?? false
    }
}

struct MailListResponse: JSONModel {
    var total: Int
    var messages: [MailSummary]

    init(json: JSON) {
        messages = json["messages"].array.map(MailSummary.init(json:))
        total = json["total"].int ?? messages.count
    }
}

struct MailAttachment: Identifiable, Hashable, Sendable {
    var index: Int
    var filename: String
    var size: Int
    var contentType: String
    var id: Int { index }

    var symbol: String {
        let ct = contentType.lowercased()
        if ct.hasPrefix("image/") { return "photo" }
        if ct.contains("pdf") { return "doc.richtext" }
        return "paperclip"
    }
}

struct MailMessage: Hashable, JSONModel {
    static let ourAddress = "kontakt@kalkmate.pl"

    var uid: Int
    var subject: String
    var from: MailAddress?
    var replyTo: MailAddress?
    var to: [MailAddress]
    var cc: [MailAddress]
    var date: Date?
    var html: String?
    var text: String?
    var attachments: [MailAttachment]

    /// Przyjmuje `{message:{…}}` albo sam obiekt wiadomości.
    init(json: JSON) {
        let m = json["message"].isObject ? json["message"] : json
        uid = m["uid"].int ?? 0
        subject = m["subject"].string ?? "(brak tematu)"
        from = MailAddress(json: m["from"])
        replyTo = MailAddress(json: m["replyTo"])
        to = MailAddress.list(m["to"])
        cc = MailAddress.list(m["cc"])
        date = m["date"].date
        html = m["html"].string
        text = m["text"].string
        attachments = m["attachments"].array.map { a in
            MailAttachment(index: a["index"].int ?? 0, filename: a["filename"].string ?? "zalacznik",
                           size: a["size"].int ?? 0, contentType: a["contentType"].str)
        }
    }

    private static func isOurs(_ a: MailAddress) -> Bool {
        a.address.caseInsensitiveCompare(ourAddress) == .orderedSame
    }

    /// Klient tej wiadomości: Reply-To / nadawca, a w „Wysłanych” — pierwszy odbiorca.
    var customer: MailAddress? {
        if let r = replyTo, !r.address.isEmpty, !Self.isOurs(r) { return r }
        if let f = from, !f.address.isEmpty, !Self.isOurs(f) { return f }
        return to.first { !$0.address.isEmpty && !Self.isOurs($0) }
    }

    /// Treść do wyświetlenia jako tekst (HTML zamieniony na tekst).
    var bodyText: String {
        if let t = text, !t.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return t }
        if let h = html { return MailText.htmlToText(h) }
        return ""
    }

    var hasHTML: Bool {
        !(html ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Temat odpowiedzi („Re: …”, bez dublowania).
    var replySubject: String {
        let s = subject.trimmingCharacters(in: .whitespaces)
        return s.lowercased().hasPrefix("re:") ? s : "Re: \(s)"
    }
}

struct ThreadMessage: Identifiable, Hashable, Sendable {
    var id: Int
    /// "in" (od klienta) | "out" (nasza odpowiedź).
    var direction: String
    var from: MailAddress?
    var to: [MailAddress]
    var date: Date?
    var text: String

    var isOutgoing: Bool { direction == "out" || direction == "outgoing" || direction == "sent" }

    static func list(_ json: JSON) -> [ThreadMessage] {
        json["messages"].array.enumerated().map { i, m in
            ThreadMessage(id: m["uid"].int ?? i, direction: m["direction"].str, from: MailAddress(json: m["from"]),
                          to: MailAddress.list(m["to"]), date: m["date"].date, text: m["text"].str)
        }
    }
}

/// Wynik szkicu AI (`draft-reply` / `draft-new`).
struct MailDraft: JSONModel {
    var draft: String
    var ordersFound: Int

    init(json: JSON) {
        draft = json["draft"].str
        ordersFound = json["ordersFound"].int ?? 0
    }
}

enum MailText {
    /// Prosta zamiana HTML → tekst (bez WebKitu): bloki na nowe linie, encje, bez tagów.
    static func htmlToText(_ html: String) -> String {
        var s = html
        let patterns: [(String, String)] = [
            ("(?is)<(script|style|head)[^>]*>.*?</\\1>", ""),
            ("(?i)<br\\s*/?>", "\n"),
            ("(?i)</(p|div|tr|li|h[1-6]|blockquote)>", "\n"),
            ("(?i)<li[^>]*>", "• "),
            ("(?s)<[^>]+>", ""),
        ]
        for (p, r) in patterns {
            s = s.replacingOccurrences(of: p, with: r, options: .regularExpression)
        }
        let entities = ["&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&apos;": "'"]
        for (k, v) in entities { s = s.replacingOccurrences(of: k, with: v) }
        s = s.replacingOccurrences(of: "[ \\t]+\\n", with: "\n", options: .regularExpression)
        s = s.replacingOccurrences(of: "\\n{3,}", with: "\n\n", options: .regularExpression)
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Escapowanie do HTML (treść odpowiedzi idzie jako HTML jak w desktop).
    static func escape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    /// Tekst → HTML odpowiedzi (`to_html` w editor.rs).
    static func toHTML(_ text: String) -> String {
        "<div style=\"font-family:sans-serif;font-size:14px;white-space:pre-wrap;\">\(escape(text))</div>"
    }

    /// Opakowanie HTML maila do podglądu: CSP bez zasobów z sieci i bez skryptów (`wrap_email_html`).
    static func wrapForPreview(_ html: String) -> String {
        let cleaned = html.replacingOccurrences(of: "(?i)<meta[^>]+http-equiv[^>]*>", with: "", options: .regularExpression)
        return """
        <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">\
        <style>html{-webkit-text-size-adjust:100%}body{margin:0;padding:12px;font-family:-apple-system,Helvetica,Arial,sans-serif;\
        font-size:15px;line-height:1.5;color:#222;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}\
        pre{white-space:pre-wrap}blockquote{margin-left:0;padding-left:12px;border-left:3px solid #ccc}</style></head>\
        <body>\(cleaned)</body></html>
        """
    }

    static func bytes(_ n: Int) -> String {
        if n >= 1_048_576 { return Fmt.decimal(Double(n) / 1_048_576, digits: 1) + "\(Fmt.nbsp)MB" }
        if n >= 1024 { return "\(n / 1024)\(Fmt.nbsp)kB" }
        return "\(n)\(Fmt.nbsp)B"
    }
}

// MARK: - Pocztamaster

struct MailmasterItem: Identifiable, Hashable, Sendable {
    var uid: Int
    var key: String
    var subject: String
    var from: MailAddress?
    var date: Date?
    var hasCard: Bool
    var id: String { key }

    init(json: JSON) {
        uid = json["uid"].int ?? 0
        key = json["key"].str
        subject = json["subject"].string ?? "(brak tematu)"
        from = MailAddress(json: json["from"])
        date = json["date"].date
        hasCard = json["hasCard"].bool ?? false
    }
}

struct MailmasterQueue: JSONModel {
    var items: [MailmasterItem]
    var skipped: Int
    var provider: String

    init(json: JSON) {
        items = json["items"].array.map(MailmasterItem.init(json:)).filter { !$0.key.isEmpty }
        skipped = json["skipped"].int ?? 0
        provider = json["provider"].str
    }
}

struct MailmasterCard: Hashable, JSONModel {
    struct OrderContext: Hashable, Sendable {
        var orderNumber: String
        var status: String
        var fulfillmentStatus: String
        var trackingNumber: String
        var createdAt: Date?
    }

    var subject: String
    var from: MailAddress?
    var replyTo: MailAddress?
    var date: Date?
    var bodyText: String
    var orders: [OrderContext]
    var language: String
    var languageName: String
    var translationPL: String
    var summaryPL: String
    var needsReply: Bool
    var noReplyReason: String
    var replyDraft: String
    var replyDraftPL: String

    /// Przyjmuje `{ok, card:{…}}` albo samą kartę.
    init(json: JSON) {
        let c = json["card"].isObject ? json["card"] : json
        subject = c["subject"].string ?? "(brak tematu)"
        from = MailAddress(json: c["from"])
        replyTo = MailAddress(json: c["replyTo"])
        date = c["date"].date
        let body = c["bodyText"].str
        bodyText = body.contains("<") && body.contains(">") && body.range(of: "(?i)<(html|body|div|p|br|table)", options: .regularExpression) != nil
            ? MailText.htmlToText(body) : body
        orders = c["orders"].array.map { o in
            OrderContext(orderNumber: o["orderNumber"].str, status: o["status"].str,
                         fulfillmentStatus: o["fulfillmentStatus"].str, trackingNumber: o["trackingNumber"].str,
                         createdAt: o["createdAt"].date)
        }
        let ai = c["ai"]
        language = ai["language"].str
        languageName = ai["languageName"].str
        translationPL = ai["translationPl"].str
        summaryPL = ai["summaryPl"].str
        needsReply = ai["needsReply"].bool ?? true
        noReplyReason = ai["noReplyReason"].str
        replyDraft = ai["replyDraft"].str
        replyDraftPL = ai["replyDraftPl"].str
    }

    /// Do kogo pójdzie odpowiedź (Reply-To albo From).
    var recipient: String {
        if let r = replyTo, !r.address.isEmpty { return r.address }
        return from?.address ?? ""
    }

    var languageLabel: String { languageName.isEmpty ? language : languageName }

    private var isPLorEN: Bool {
        let l = language.lowercased().prefix(2)
        return l == "pl" || l == "en"
    }

    /// Mail w obcym języku (poza PL/EN) z tłumaczeniem.
    var isTranslated: Bool {
        !isPLorEN && !translationPL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Polska wersja szkicu, gdy odpowiedź idzie w obcym języku.
    var showsDraftPL: Bool {
        !isPLorEN && !replyDraftPL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

// MARK: - Czat klientów

struct SupportChat: Identifiable, Hashable, Sendable {
    var id: String
    var email: String
    var lang: String
    var createdAt: Date?
    var lastMessageAt: Date?
    var firstPage: String
    var trackingConsent: Bool
    var userMessages: Int
    var adminReadAt: Date?
    var lastMessage: String

    init(json: JSON) {
        id = json["id"].str
        email = json["email"].str
        lang = json["lang"].str
        createdAt = json["createdAt"].date
        lastMessageAt = json["lastMessageAt"].date
        firstPage = json["firstPage"].str
        trackingConsent = json["trackingConsent"].bool ?? false
        userMessages = json["userMessages"].int ?? 0
        adminReadAt = json["adminReadAt"].date
        lastMessage = json["lastMessage"].str
    }

    var isUnread: Bool { adminReadAt == nil }
    var title: String { email.isEmpty ? "Anonimowy klient" : email }
}

struct SupportChatList: JSONModel {
    var chats: [SupportChat]

    init(json: JSON) {
        chats = json["chats"].array.map(SupportChat.init(json:)).filter { !$0.id.isEmpty }
    }

    var unreadCount: Int { chats.filter(\.isUnread).count }
}

struct SupportMessage: Identifiable, Hashable, Sendable {
    var id: Int
    var role: String
    var content: String
    var page: String
    var createdAt: Date?
    var isCustomer: Bool { role == "user" }
}

struct SupportJourneyEntry: Hashable, Sendable {
    var time: Date?
    var kind: String
    var path: String
    var section: String
}

struct SupportChatDetail: JSONModel {
    var chat: SupportChat
    var userAgent: String
    var journey: [SupportJourneyEntry]
    var messages: [SupportMessage]

    init(json: JSON) {
        chat = SupportChat(json: json["chat"])
        userAgent = json["chat"]["userAgent"].str
        journey = json["chat"]["journey"].array.map { e in
            SupportJourneyEntry(time: e["t"].date, kind: e["kind"].str, path: e["path"].str, section: e["section"].str)
        }
        messages = json["messages"].array.enumerated().map { i, m in
            SupportMessage(id: m["id"].int ?? i, role: m["role"].str, content: m["content"].str,
                           page: m["page"].str, createdAt: m["createdAt"].date)
        }
    }

    /// Zapis rozmowy jako tekst (kontekst dla AI przy odpowiedzi mailem).
    var transcript: String {
        messages.map { "\($0.isCustomer ? "Klient" : "Asystent"): \($0.content)" }.joined(separator: "\n")
    }
}

// MARK: - Asystent AI

struct AssistantLookup: Hashable, Codable, Sendable {
    /// "order" | "account" | "device" | "missing"
    var kind: String
    var label: String

    var text: String {
        switch kind {
        case "order": return "Zamówienie \(label)"
        case "account": return "Konto \(label)"
        case "device": return "Kalkulator \(label)"
        default: return "Brak w bazie: \(label)"
        }
    }

    var tone: Tone {
        switch kind {
        case "order": return .success
        case "account": return .info
        case "device": return .accent
        default: return .warning
        }
    }
}

struct AssistantReply: JSONModel {
    var reply: String
    var lookups: [AssistantLookup]

    init(json: JSON) {
        reply = json["reply"].str
        lookups = json["lookups"].array.map { AssistantLookup(kind: $0["kind"].str, label: $0["label"].str) }
    }

    /// Szkic maila model zwraca między liniami `---` → (przed, szkic, po).
    static func splitDraft(_ text: String) -> (before: String, draft: String?, after: String) {
        let lines = text.components(separatedBy: "\n")
        let isSep: (String) -> Bool = { $0.trimmingCharacters(in: .whitespaces) == "---" }
        if let a = lines.firstIndex(where: isSep),
           let b = lines[(a + 1)...].firstIndex(where: isSep) {
            let draft = lines[(a + 1)..<b].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
            if !draft.isEmpty {
                return (lines[..<a].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines), draft,
                        lines[(b + 1)...].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines))
            }
        }
        return (text, nil, "")
    }
}
