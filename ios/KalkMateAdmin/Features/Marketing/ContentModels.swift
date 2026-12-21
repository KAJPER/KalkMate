import Foundation

// Modele sekcji Blog, Newsletter i Opinie — kształty z website/src/lib/{blog,newsletter,reviews}.ts
// i tools/kalkmate-admin-rs/crates/{pages-blog,pages-mail,pages-extra}.

// MARK: - Blog (`/api/admin/blog`)

/// Wpis bloga — na liście bez `content` (zamiast tego `wordCount`).
struct BlogPost: Identifiable, Hashable, Sendable, JSONModel {
    var id: String
    var slug: String
    var title: String
    var description: String
    var content: String
    var coverImage: String
    var coverAlt: String
    var tags: [String]
    var status: String
    var publishedAt: Date?
    var createdAt: Date?
    var updatedAt: Date?
    var author: String
    var locale: String
    var canonical: String
    var readingMinutes: Int
    var wordCount: Int

    static let defaultAuthor = "Zespół KalkMate"

    init(json j: JSON) {
        id = j["id"].str
        slug = j["slug"].str
        title = j["title"].str
        description = j["description"].str
        content = j["content"].str
        coverImage = j["coverImage"].str
        coverAlt = j["coverAlt"].str
        tags = j["tags"].array.compactMap(\.string)
        status = j["status"].str == "published" ? "published" : "draft"
        publishedAt = j["publishedAt"].date
        createdAt = j["createdAt"].date
        updatedAt = j["updatedAt"].date
        author = j["author"].string ?? Self.defaultAuthor
        locale = j["locale"].string ?? "pl"
        canonical = j["canonical"].str
        readingMinutes = j["readingMinutes"].int ?? 0
        wordCount = j["wordCount"].int ?? BlogText.wordCount(content)
    }

    /// Nowy (pusty) szkic.
    init() {
        self.init(json: ["status": "draft", "author": .string(Self.defaultAuthor), "locale": "pl"])
    }

    var isPublished: Bool { status == "published" }

    /// Opublikowany z datą w przyszłości.
    func isScheduled(now: Date = Date()) -> Bool {
        isPublished && (publishedAt.map { $0 > now } ?? false)
    }

    var statusBadge: (String, Tone) {
        if isScheduled() { return ("zaplanowany", .info) }
        return isPublished ? ("opublikowany", .success) : ("szkic", .neutral)
    }

    /// Treść żądania POST/PUT (jak `Draft::to_body` w Rust). `slug` pomijamy dla nowego
    /// wpisu bez ręcznego adresu — serwer sam dopisze -2, -3 przy kolizji.
    func body(status: String, includeSlug: Bool) -> JSON {
        var o: [String: JSON] = [
            "title": .string(title.trimmingCharacters(in: .whitespacesAndNewlines)),
            "description": .string(description.trimmingCharacters(in: .whitespacesAndNewlines)),
            "content": .string(content),
            "coverImage": .string(coverImage.trimmingCharacters(in: .whitespaces)),
            "coverAlt": .string(coverAlt.trimmingCharacters(in: .whitespaces)),
            "tags": .array(tags.map { .string($0) }),
            "status": .string(status),
            "author": .string(author.trimmingCharacters(in: .whitespaces)),
            "canonical": .string(canonical.trimmingCharacters(in: .whitespaces)),
        ]
        if includeSlug { o["slug"] = .string(slug) }
        return .object(o)
    }

    /// Tagi z pola tekstowego „a, b, c”.
    static func parseTags(_ text: String) -> [String] {
        text.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }
}

struct BlogListResponse: JSONModel {
    var posts: [BlogPost]
    init(json: JSON) { posts = json["posts"].array.map(BlogPost.init(json:)) }
}

/// Analiza tekstu wpisu (jak `pages-blog/src/text.rs`).
enum BlogText {
    static func wordCount(_ s: String) -> Int {
        s.split { $0.isWhitespace }.filter { w in w.contains { $0.isLetter || $0.isNumber } }.count
    }

    /// Nagłówki danego poziomu (`## …`).
    static func headings(_ s: String, level: Int) -> [String] {
        let prefix = String(repeating: "#", count: level) + " "
        return s.components(separatedBy: "\n").compactMap { line in
            let t = line.trimmingCharacters(in: .whitespaces)
            return t.hasPrefix(prefix) ? String(t.dropFirst(prefix.count)).trimmingCharacters(in: .whitespaces) : nil
        }
    }

    /// Pierwszy akapit treści (bez nagłówków).
    static func firstParagraph(_ s: String) -> String {
        for block in s.components(separatedBy: "\n\n") {
            let t = block.trimmingCharacters(in: .whitespacesAndNewlines)
            if !t.isEmpty && !t.hasPrefix("#") { return t }
        }
        return ""
    }

    /// Linki `[tekst](adres)` i obrazy `![alt](adres)` w treści → (tekst/alt, adres).
    static func linksAndImages(_ s: String) -> (links: [(String, String)], images: [(String, String)]) {
        var links: [(String, String)] = []
        var images: [(String, String)] = []
        let chars = Array(s)
        var i = 0
        while i < chars.count {
            let isImage = chars[i] == "!" && i + 1 < chars.count && chars[i + 1] == "["
            if chars[i] == "[" || isImage {
                let open = isImage ? i + 1 : i
                if let close = chars[(open + 1)...].firstIndex(of: "]"), close + 1 < chars.count, chars[close + 1] == "(",
                   let end = chars[(close + 2)...].firstIndex(of: ")") {
                    let text = String(chars[(open + 1)..<close])
                    let url = String(chars[(close + 2)..<end]).trimmingCharacters(in: .whitespaces)
                    if isImage { images.append((text, url)) } else { links.append((text, url)) }
                    i = end + 1
                    continue
                }
            }
            i += 1
        }
        return (links, images)
    }

    /// Adres z tytułu: małe litery, bez polskich znaków, myślniki (jak `slugify` na serwerze).
    static func slugify(_ title: String) -> String {
        String(UTMLink.slug(title).prefix(90))
    }
}

/// Lista kontrolna SEO (jak `pages-blog/src/seo.rs`).
enum BlogSEO {
    enum Level: Int, Sendable { case ok, warn, bad }

    struct Check: Identifiable, Hashable, Sendable {
        var level: Level
        var label: String
        var hint: String
        var id: String { label }
    }

    static let titleRange = 50...60
    static let descRange = 120...160
    static let minWords = 800

    static func length(_ s: String) -> Int { s.trimmingCharacters(in: .whitespacesAndNewlines).count }

    /// Rdzenie słów frazy (ucina końcówkę fleksyjną): „maturę” pasuje do „matura”.
    static func stems(_ phrase: String) -> [String] {
        phrase.lowercased()
            .split { !($0.isLetter || $0.isNumber) }
            .map { w in
                let n = w.count
                let keep = n > 5 ? n - 2 : (n > 3 ? n - 1 : n)
                return String(w.prefix(keep))
            }
    }

    static func containsPhrase(_ haystack: String, _ phrase: String) -> Bool {
        let st = stems(phrase)
        guard !st.isEmpty else { return false }
        let h = haystack.lowercased()
        return st.allSatisfy { h.contains($0) }
    }

    static func isProductURL(_ u: String) -> Bool {
        let u = u.trimmingCharacters(in: .whitespaces)
        if u == "/" || u.hasPrefix("/#") || u.hasPrefix("/?") { return true }
        var rest = u
        for p in ["https://", "http://", "www."] where rest.hasPrefix(p) { rest.removeFirst(p.count) }
        return (rest.hasPrefix("kalkmate.pl") || rest.hasPrefix("kalkmate.eu")) && !rest.contains("/blog")
    }

    static func isPostURL(_ u: String) -> Bool {
        let t = u.trimmingCharacters(in: .whitespaces)
        return t.hasPrefix("/blog/") || (t.contains("kalkmate.") && t.contains("/blog/"))
    }

    static func run(keyword: String, post p: BlogPost) -> [Check] {
        var out: [Check] = []
        let kw = keyword.trimmingCharacters(in: .whitespaces)
        let (links, images) = BlogText.linksAndImages(p.content)
        let words = BlogText.wordCount(p.content)
        let h2 = BlogText.headings(p.content, level: 2)

        if kw.isEmpty {
            out.append(Check(level: .warn, label: "Fraza kluczowa", hint: "Wpisz frazę główną — sprawdzimy jej obecność (nie jest zapisywana)."))
        } else {
            let t = containsPhrase(p.title, kw)
            out.append(Check(level: t ? .ok : .bad, label: "Fraza w tytule", hint: t ? "" : "Dodaj frazę główną, najlepiej na początku tytułu."))
            let f = containsPhrase(BlogText.firstParagraph(p.content), kw)
            out.append(Check(level: f ? .ok : .bad, label: "Fraza w pierwszym akapicie", hint: f ? "" : "Odpowiedz na pytanie od razu i użyj frazy w 1–2 zdaniach."))
            let h = h2.contains { containsPhrase($0, kw) }
            out.append(Check(level: h ? .ok : .warn, label: "Fraza w co najmniej jednym H2", hint: h ? "" : "Użyj frazy (lub jej wariantu) w jednym z nagłówków ##."))
        }

        let tl = length(p.title)
        out.append(Check(
            level: titleRange.contains(tl) ? .ok : (tl == 0 ? .bad : .warn),
            label: "Tytuł: \(tl) zn. (cel \(titleRange.lowerBound)–\(titleRange.upperBound))",
            hint: tl < titleRange.lowerBound ? "Za krótki — dodaj korzyść lub rok." : (tl > titleRange.upperBound ? "Google może go obciąć w wynikach." : "")))

        let dl = length(p.description)
        out.append(Check(
            level: descRange.contains(dl) ? .ok : (dl == 0 ? .bad : .warn),
            label: dl == 0 ? "Brak opisu meta" : "Opis meta: \(dl) zn. (cel \(descRange.lowerBound)–\(descRange.upperBound))",
            hint: dl == 0 ? "Bez opisu nie da się opublikować wpisu."
                : dl < descRange.lowerBound ? "Za krótki — dopisz konkret i zachętę do kliknięcia."
                : dl > descRange.upperBound ? "Zostanie obcięty w wynikach wyszukiwania." : ""))

        out.append(Check(
            level: words >= minWords ? .ok : (words >= minWords / 2 ? .warn : .bad),
            label: "Długość: \(words) słów (min. \(minWords))",
            hint: words < minWords ? "Poradnik zwykle potrzebuje 1200+ słów; rozbiór zadania może być krótszy." : ""))

        out.append(Check(
            level: h2.count >= 3 ? .ok : (h2.isEmpty ? .bad : .warn),
            label: "Nagłówki H2: \(h2.count)",
            hint: h2.count < 3 ? "Podziel treść na min. 3 sekcje (## …)." : ""))

        let faq = (h2 + BlogText.headings(p.content, level: 3)).contains { h in
            let l = h.lowercased()
            return l.contains("faq") || l.contains("pytania") || l.contains("najczęstsze")
        }
        out.append(Check(level: faq ? .ok : .warn, label: "Sekcja FAQ", hint: faq ? "" : "Dodaj „## Najczęstsze pytania” z pytaniami z Google."))

        let product = links.contains { isProductURL($0.1) }
        out.append(Check(level: product ? .ok : .bad, label: "Link do produktu", hint: product ? "" : "Dodaj link do / lub /#kup-teraz w naturalnym miejscu tekstu."))
        let posts = links.filter { isPostURL($0.1) }.count
        out.append(Check(level: posts >= 1 ? .ok : .warn, label: "Linki do innych wpisów: \(posts)", hint: posts == 0 ? "Dodaj 2–3 linki do powiązanych wpisów (/blog/…)." : ""))

        let coverOK = !p.coverImage.trimmingCharacters(in: .whitespaces).isEmpty
        let altOK = !p.coverAlt.trimmingCharacters(in: .whitespaces).isEmpty
        out.append(Check(
            level: coverOK && altOK ? .ok : (coverOK ? .bad : .warn),
            label: coverOK ? "Okładka z opisem alt" : "Brak okładki",
            hint: coverOK && !altOK ? "Uzupełnij opis alternatywny okładki." : (!coverOK ? "Dodaj okładkę 1200×630 — poprawia wygląd linku w mediach." : "")))
        if !images.isEmpty {
            let noAlt = images.filter { $0.0.trimmingCharacters(in: .whitespaces).isEmpty }.count
            out.append(Check(level: noAlt == 0 ? .ok : .bad, label: "Obrazy w treści: \(images.count) (bez alt: \(noAlt))",
                             hint: noAlt > 0 ? "Każdy obraz: ![opis](adres)." : ""))
        }
        return out
    }
}

// MARK: - Newsletter (`/api/admin/newsletter/*`)

/// Teksty jednej wersji językowej (`NewsletterTexts`).
struct NewsletterTexts: Hashable, Sendable {
    var subject = ""
    var preheader = ""
    var eyebrow = ""
    var title = ""
    var body = ""
    var ctaText = ""

    init() {}

    init(json j: JSON) {
        subject = j["subject"].str
        preheader = j["preheader"].str
        eyebrow = j["eyebrow"].str
        title = j["title"].str
        body = j["body"].str
        ctaText = j["ctaText"].str
    }

    var json: JSON {
        ["subject": .string(subject), "preheader": .string(preheader), "eyebrow": .string(eyebrow),
         "title": .string(title), "body": .string(body), "ctaText": .string(ctaText)]
    }
}

/// Treść kampanii (`CampaignContent`): PL + tłumaczenia + opcjonalne zdjęcie.
struct NewsletterContent: Hashable, Sendable {
    var subject = ""
    var preheader = ""
    var eyebrow = ""
    var title = ""
    var body = "Cześć {{imie}},\n\n"
    var ctaText = ""
    var ctaUrl = "https://kalkmate.pl"
    /// Tłumaczenia z podglądu (po ręcznej poprawce): kod języka → teksty.
    var translations: [String: NewsletterTexts] = [:]
    /// Zdjęcie (base64) — `nil` = bez zdjęcia.
    var image: NewsletterImage?

    init() {}

    init(json j: JSON) {
        subject = j["subject"].str
        preheader = j["preheader"].str
        eyebrow = j["eyebrow"].str
        title = j["title"].str
        body = j["body"].str
        ctaText = j["ctaText"].str
        ctaUrl = j["ctaUrl"].str
        var tr: [String: NewsletterTexts] = [:]
        for (k, v) in j["translations"].object ?? [:] where v.isObject {
            tr[k] = NewsletterTexts(json: v)
        }
        translations = tr
        image = j["image"].isObject ? NewsletterImage(json: j["image"]) : nil
    }

    var plTexts: NewsletterTexts {
        var t = NewsletterTexts()
        t.subject = subject
        t.preheader = preheader
        t.eyebrow = eyebrow
        t.title = title
        t.body = body
        t.ctaText = ctaText
        return t
    }

    /// Klucz treści PL — gdy się zmieni, tłumaczenia są nieaktualne.
    var sourceKey: String { [subject, preheader, eyebrow, title, body, ctaText].joined(separator: "\u{1F}") }

    /// Walidacja jak `parseContent` na serwerze (komunikat albo `nil`).
    var validationError: String? {
        if subject.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Podaj temat." }
        let b = body.replacingOccurrences(of: "Cześć {{imie}},", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
        if b.isEmpty { return "Wpisz treść." }
        let url = ctaUrl.trimmingCharacters(in: .whitespaces)
        if !url.isEmpty && !(url.hasPrefix("https://") || url.hasPrefix("http://")) {
            return "Link przycisku musi zaczynać się od https://"
        }
        return nil
    }

    func json(withTranslations: Bool = true) -> JSON {
        var tr: [String: JSON] = [:]
        if withTranslations {
            for (k, v) in translations { tr[k] = v.json }
        }
        return [
            "subject": .string(subject.trimmingCharacters(in: .whitespacesAndNewlines)),
            "preheader": .string(preheader), "eyebrow": .string(eyebrow), "title": .string(title),
            "body": .string(body), "ctaText": .string(ctaText), "ctaUrl": .string(ctaUrl.trimmingCharacters(in: .whitespaces)),
            "lang": "pl",
            "translations": .object(tr),
            "image": image?.json ?? .null,
        ]
    }
}

struct NewsletterImage: Hashable, Sendable {
    var filename: String
    var contentType: String
    var data: String

    init(filename: String, contentType: String, data: String) {
        self.filename = filename
        self.contentType = contentType
        self.data = data
    }

    init(json j: JSON) {
        filename = j["filename"].string ?? "image.jpg"
        contentType = j["contentType"].string ?? "image/jpeg"
        data = j["data"].str
    }

    var json: JSON { ["filename": .string(filename), "contentType": .string(contentType), "data": .string(data)] }
}

/// Filtr odbiorców (`AudienceFilter`).
struct NewsletterFilter: Hashable, Sendable {
    var registered = true
    var verifiedOnly = false
    var buyers = true
    /// `all` | `PL` | `foreign`
    var country = "all"
    var consentOnly = true

    /// Wysyłka bez zgody marketingowej tylko jako komunikat serwisowy.
    var serviceNotice: Bool { !consentOnly }

    var query: String {
        func b(_ v: Bool) -> String { v ? "1" : "0" }
        return "registered=\(b(registered))&verifiedOnly=\(b(verifiedOnly))&buyers=\(b(buyers))&country=\(enc(country))"
            + "&consentOnly=\(b(consentOnly))&serviceNotice=\(b(serviceNotice))"
    }

    var json: JSON {
        ["registered": .bool(registered), "verifiedOnly": .bool(verifiedOnly), "buyers": .bool(buyers),
         "country": .string(country), "consentOnly": .bool(consentOnly), "serviceNotice": .bool(serviceNotice)]
    }
}

struct NewsletterRecipient: Identifiable, Hashable, Sendable {
    var email: String
    var name: String
    var registered: Bool
    var buyer: Bool
    var country: String
    var unsubscribed: Bool
    var consent: Bool
    var lang: String

    var id: String { email }

    init(json j: JSON) {
        email = j["email"].str
        name = j["name"].str
        registered = j["registered"].bool ?? false
        buyer = j["buyer"].bool ?? false
        country = j["country"].str
        unsubscribed = j["unsubscribed"].bool ?? false
        consent = j["consent"].bool ?? false
        lang = j["lang"].string ?? "pl"
    }
}

struct NewsletterRecipientsResponse: JSONModel {
    var recipients: [NewsletterRecipient]

    init(json: JSON) { recipients = json["recipients"].array.map(NewsletterRecipient.init(json:)) }

    var active: [NewsletterRecipient] { recipients.filter { !$0.unsubscribed } }
    var unsubscribedCount: Int { recipients.count - active.count }

    /// Liczba aktywnych odbiorców per język (posortowane malejąco).
    var byLang: [(String, Int)] {
        var m: [String: Int] = [:]
        for r in active { m[r.lang, default: 0] += 1 }
        return m.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }
    }
}

struct NewsletterCampaign: Identifiable, Hashable, Sendable {
    var id: String
    var subject: String
    var status: String
    var total: Int
    var sent: Int
    var failed: Int
    var createdAt: Date?
    var finishedAt: Date?
    var pauseReason: String
    var running: Bool

    init(json j: JSON) {
        id = j["id"].str
        subject = j["subject"].str
        status = j["status"].str
        total = j["total"].int ?? 0
        sent = j["sent"].int ?? 0
        failed = j["failed"].int ?? 0
        createdAt = j["createdAt"].date
        finishedAt = j["finishedAt"].date
        pauseReason = j["pauseReason"].str
        running = j["running"].bool ?? false
    }

    var progress: Double { total > 0 ? min(1, Double(sent + failed) / Double(total)) : 0 }

    /// Kampania „wysyłam”, ale bez działającej pętli (restart serwera).
    var stalled: Bool { status == "sending" && !running }

    var canStop: Bool { running }
    var canResume: Bool { !running && status != "done" }

    var badge: (String, Tone) {
        switch status {
        case "done": return ("wysłano", .success)
        case "stopped": return ("zatrzymano", .warning)
        case "paused": return ("wstrzymano", .warning)
        default: return stalled ? ("przerwana (restart serwera)", .warning) : ("wysyłam…", .info)
        }
    }
}

struct NewsletterCampaignsResponse: JSONModel {
    var campaigns: [NewsletterCampaign]
    init(json: JSON) { campaigns = json["campaigns"].array.map(NewsletterCampaign.init(json:)) }
}

struct NewsletterFailure: Identifiable, Hashable, Sendable {
    var email: String
    var error: String
    var id: String { email }
}

/// `GET /api/admin/newsletter/campaigns/{id}` — treść (do „Użyj ponownie”) + nieudane adresy.
struct NewsletterCampaignDetail: JSONModel {
    var content: NewsletterContent
    var failures: [NewsletterFailure]

    init(json: JSON) {
        content = NewsletterContent(json: json["content"])
        failures = json["failures"].array.map { NewsletterFailure(email: $0["email"].str, error: $0["error"].string ?? "nieznany błąd") }
    }
}

/// Języki maili (EmailLocale na serwerze).
enum MailLocales {
    static let all: [(code: String, name: String)] = [
        ("pl", "Polski"), ("en", "English"), ("de", "Deutsch"), ("cs", "Čeština"), ("sk", "Slovenčina"),
        ("lt", "Lietuvių"), ("be", "Беларуская"), ("es", "Español"), ("pt", "Português"), ("fr", "Français"), ("it", "Italiano"),
    ]

    static func name(_ code: String) -> String {
        all.first { $0.code == code }?.name ?? code.uppercased()
    }
}

// MARK: - Opinie (`/api/admin/reviews`)

struct CustomerReview: Identifiable, Hashable, Sendable {
    var id: String
    var orderId: String
    var orderNumber: String
    var email: String
    var name: String
    var rating: Int?
    var text: String
    var lang: String
    var status: String
    var requestedAt: Date?
    var submittedAt: Date?
    var moderatedAt: Date?
    var resendCount: Int
    var resentAt: Date?

    init(json j: JSON) {
        id = j["id"].str
        orderId = j["orderId"].str
        orderNumber = j["orderNumber"].str
        email = j["email"].str
        name = j["name"].str
        rating = j["rating"].int
        text = j["text"].str.trimmingCharacters(in: .whitespacesAndNewlines)
        lang = j["lang"].string ?? "pl"
        status = j["status"].str
        requestedAt = j["requestedAt"].date
        submittedAt = j["submittedAt"].date
        moderatedAt = j["moderatedAt"].date
        resendCount = j["resendCount"].int ?? 0
        resentAt = j["resentAt"].date
    }

    var orderLabel: String { orderNumber.isEmpty ? orderId : orderNumber }
    var displayName: String { name.isEmpty ? "—" : name }
}

struct ReviewStats: Hashable, Sendable {
    var requested: Int
    var responded: Int
    var responseRate: Double
    var avgRating: Double?
    var approved: Int
    var avgApprovedRating: Double?

    init(json j: JSON) {
        requested = j["requested"].int ?? 0
        responded = j["responded"].int ?? 0
        responseRate = j["responseRate"].double ?? 0
        avgRating = j["avgRating"].double
        approved = j["approved"].int ?? 0
        avgApprovedRating = j["avgApprovedRating"].double
    }
}

struct ReviewsResponse: JSONModel {
    var pending: [CustomerReview]
    var history: [CustomerReview]
    /// Ponowione prośby czekające na odpowiedź (starszy serwer: brak pola = pusto).
    var resent: [CustomerReview]
    var stats: ReviewStats

    init(json j: JSON) {
        pending = j["pending"].array.map(CustomerReview.init(json:))
        history = j["history"].array.map(CustomerReview.init(json:))
        resent = j["resent"].array.map(CustomerReview.init(json:))
        stats = ReviewStats(json: j["stats"])
    }
}
