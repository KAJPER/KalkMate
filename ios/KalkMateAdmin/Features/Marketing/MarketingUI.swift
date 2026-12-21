import SwiftUI
import UIKit
import WebKit

// Wspólne elementy ekranów grupy Marketing (tylko ten katalog).

// MARK: - Okres raportu

/// Okres 7 / 30 / 90 dni (jak zakładki w desktopie).
struct MkPeriodPicker: View {
    @Binding var days: Int

    var body: some View {
        Picker("Okres", selection: $days) {
            Text("7 dni").tag(7)
            Text("30 dni").tag(30)
            Text("90 dni").tag(90)
        }
        .pickerStyle(.segmented)
    }
}

// MARK: - Ranking z paskami

struct MkRankRow: Identifiable, Hashable {
    var label: String
    var count: Int
    var pct: Double?
    var tone: Tone? = nil
    var detail: String? = nil
    var id: String { label }
}

/// Lista „etykieta — pasek — liczba — %” (jak `ranked` w Rust).
struct MkRankBars: View {
    let rows: [MkRankRow]
    var tone: Tone = .accent
    var limit = 8

    var body: some View {
        if rows.isEmpty || rows.allSatisfy({ $0.count == 0 }) {
            Text("Brak danych w tym okresie").font(.callout).foregroundStyle(.secondary)
        } else {
            let maxCount = max(1, rows.map(\.count).max() ?? 1)
            VStack(alignment: .leading, spacing: 10) {
                ForEach(rows.prefix(limit)) { r in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(r.label).font(.subheadline).lineLimit(2)
                            Spacer(minLength: 8)
                            Text(Fmt.int(r.count)).font(.subheadline.monospacedDigit())
                            Text(Fmt.pct(r.pct))
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                                .frame(minWidth: 48, alignment: .trailing)
                        }
                        MkBar(fraction: Double(r.count) / Double(maxCount), color: (r.tone ?? tone).color)
                        if let detail = r.detail {
                            Text(detail).font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(r.label): \(Fmt.int(r.count)), \(Fmt.pct(r.pct))")
                }
                if rows.count > limit {
                    Text("+ \(rows.count - limit) kolejnych pozycji").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

/// Poziomy pasek proporcji.
struct MkBar: View {
    let fraction: Double
    var color: Color = .accentColor
    var height: CGFloat = 6

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color(.tertiarySystemFill))
                if fraction > 0 {
                    Capsule().fill(color)
                        .frame(width: max(height, geo.size.width * min(1, max(0, fraction))))
                }
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

// MARK: - Karta w ScrollView

struct MkCard<Content: View>: View {
    var title: String?
    var subtitle: String?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.headline).accessibilityAddTraits(.isHeader)
                    if let subtitle {
                        Text(subtitle).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

// MARK: - Zmiana wskaźnika

enum MkDelta {
    /// Różnica w punktach procentowych (wyższy = lepiej): tekst + ton.
    static func pp(_ cur: Double?, _ prev: Double?) -> (String, Tone) {
        guard let c = cur, let p = prev else { return ("—", .neutral) }
        return signed(c - p, unit: " pp")
    }

    static func pct(_ v: Double?) -> (String, Tone) {
        guard let v else { return ("—", .neutral) }
        return signed(v, unit: "%")
    }

    static func signed(_ v: Double, unit: String) -> (String, Tone) {
        if abs(v) < 0.05 { return ("= 0\(unit)", .neutral) }
        return v > 0 ? ("▲ +\(Fmt.decimal(v))\(unit)", .success) : ("▼ \(Fmt.decimal(v))\(unit)", .danger)
    }
}

// MARK: - Podgląd HTML maila

/// Podgląd HTML (bez JavaScriptu, linki otwierane w Safari).
struct MkHTMLView: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        guard context.coordinator.loaded != html else { return }
        context.coordinator.loaded = html
        view.loadHTMLString(html, baseURL: nil)
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var loaded: String?

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            if action.navigationType == .linkActivated, let url = action.request.url,
               ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") {
                await UIApplication.shared.open(url)
                return .cancel
            }
            return action.navigationType == .other ? .allow : .cancel
        }
    }
}

// MARK: - Edytor tekstu z formatowaniem (zaznaczenie → **…**, „## ”, „- ”)

/// Sterowanie edytorem: wstawianie znaczników wokół zaznaczenia (jak przyciski w desktopie).
@MainActor
final class MkTextController {
    fileprivate weak var textView: UITextView?
    fileprivate var onChange: ((String) -> Void)?

    /// Otacza zaznaczenie (albo wstawia `placeholder`) znacznikami i zaznacza tekst w środku.
    func wrap(_ before: String, _ after: String, placeholder: String) {
        guard let tv = textView else { return }
        let ns = tv.text as NSString
        let r = tv.selectedRange
        let sel = r.length > 0 ? ns.substring(with: r) : placeholder
        let next = ns.replacingCharacters(in: r, with: before + sel + after)
        apply(next, select: NSRange(location: r.location + (before as NSString).length, length: (sel as NSString).length))
    }

    /// Prefiks na początku zaznaczonych linii (`## `, `- `, `> `); zastępuje istniejący.
    func linePrefix(_ prefix: String) {
        guard let tv = textView else { return }
        let ns = tv.text as NSString
        let lines = ns.lineRange(for: tv.selectedRange)
        var chunk = ns.substring(with: lines)
        let trailingNewline = chunk.hasSuffix("\n")
        if trailingNewline { chunk.removeLast() }
        let known = ["### ", "## ", "# ", "- ", "> ", "1. "]
        let replaced = (chunk.isEmpty ? "" : chunk).components(separatedBy: "\n").map { line -> String in
            var l = line
            for k in known where l.hasPrefix(k) {
                l.removeFirst(k.count)
                break
            }
            return prefix + l
        }.joined(separator: "\n") + (trailingNewline ? "\n" : "")
        let next = ns.replacingCharacters(in: lines, with: replaced)
        apply(next, select: NSRange(location: lines.location, length: (replaced as NSString).length - (trailingNewline ? 1 : 0)))
    }

    /// Wstawia tekst w miejscu kursora.
    func insert(_ text: String) {
        guard let tv = textView else { return }
        let ns = tv.text as NSString
        let r = tv.selectedRange
        apply(ns.replacingCharacters(in: r, with: text), select: NSRange(location: r.location + (text as NSString).length, length: 0))
    }

    private func apply(_ text: String, select: NSRange) {
        guard let tv = textView else { return }
        tv.text = text
        tv.selectedRange = select
        onChange?(text)
        tv.becomeFirstResponder()
    }
}

/// `UITextView` z dostępem do zaznaczenia (TextEditor w iOS 17 go nie daje).
struct MkTextEditor: UIViewRepresentable {
    @Binding var text: String
    let controller: MkTextController
    var monospaced = false

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> UITextView {
        let tv = UITextView()
        tv.font = monospaced
            ? UIFont.monospacedSystemFont(ofSize: UIFont.preferredFont(forTextStyle: .body).pointSize * 0.9, weight: .regular)
            : UIFont.preferredFont(forTextStyle: .body)
        tv.adjustsFontForContentSizeCategory = true
        tv.backgroundColor = .clear
        tv.autocapitalizationType = .sentences
        tv.smartDashesType = .no
        tv.smartQuotesType = .no
        tv.delegate = context.coordinator
        tv.text = text
        tv.textContainerInset = UIEdgeInsets(top: 8, left: 4, bottom: 8, right: 4)
        controller.textView = tv
        let coord = context.coordinator
        controller.onChange = { [weak coord] new in coord?.parent.text = new }
        return tv
    }

    func updateUIView(_ tv: UITextView, context: Context) {
        context.coordinator.parent = self
        controller.textView = tv
        let coord = context.coordinator
        controller.onChange = { [weak coord] new in coord?.parent.text = new }
        if tv.text != text { tv.text = text }
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: MkTextEditor
        init(_ parent: MkTextEditor) { self.parent = parent }

        func textViewDidChange(_ tv: UITextView) {
            parent.text = tv.text
        }
    }
}

// MARK: - Podgląd Markdown (blog, treść newslettera)

/// Uproszczony render Markdown: nagłówki, listy, cytaty, tabele (jako tekst), akapity
/// z formatowaniem w linii (pogrubienie, kursywa, linki). `{{imie}}` → „Jan”.
struct MkMarkdownView: View {
    let text: String
    var personalize = false

    private enum Block: Hashable {
        case heading(Int, String)
        case bullet([String])
        case numbered([String])
        case quote(String)
        case image(String, String)
        case code(String)
        case paragraph(String)
    }

    private var blocks: [Block] {
        var src = text.replacingOccurrences(of: "\r\n", with: "\n")
        if personalize {
            for token in ["{{imie}}", "{{imię}}", "{{name}}", "{{ imie }}"] {
                src = src.replacingOccurrences(of: token, with: "Jan")
            }
        }
        var out: [Block] = []
        for raw in src.components(separatedBy: "\n\n") {
            let chunk = raw.trimmingCharacters(in: .newlines)
            if chunk.trimmingCharacters(in: .whitespaces).isEmpty { continue }
            var lines = chunk.components(separatedBy: "\n")
            // Nagłówek w pierwszej linii, reszta jako osobny blok.
            if let first = lines.first, let level = Self.headingLevel(first) {
                out.append(.heading(level, String(first.drop { $0 == "#" }).trimmingCharacters(in: .whitespaces)))
                lines.removeFirst()
                if lines.isEmpty { continue }
            }
            let trimmed = lines.map { $0.trimmingCharacters(in: .whitespaces) }
            if trimmed.allSatisfy({ $0.hasPrefix("- ") || $0.hasPrefix("• ") || $0.hasPrefix("* ") }) {
                out.append(.bullet(trimmed.map { String($0.dropFirst(2)) }))
            } else if trimmed.allSatisfy({ $0.range(of: #"^\d+[.)] "#, options: .regularExpression) != nil }) {
                out.append(.numbered(trimmed.map { $0.replacingOccurrences(of: #"^\d+[.)] "#, with: "", options: .regularExpression) }))
            } else if trimmed.allSatisfy({ $0.hasPrefix(">") }) {
                out.append(.quote(trimmed.map { String($0.dropFirst()).trimmingCharacters(in: .whitespaces) }.joined(separator: "\n")))
            } else if trimmed.count == 1, let img = Self.image(trimmed[0]) {
                out.append(.image(img.0, img.1))
            } else if trimmed.first?.hasPrefix("|") == true || trimmed.first?.hasPrefix("```") == true {
                out.append(.code(lines.filter { !$0.hasPrefix("```") }.joined(separator: "\n")))
            } else {
                out.append(.paragraph(lines.joined(separator: "\n")))
            }
        }
        return out
    }

    private static func headingLevel(_ line: String) -> Int? {
        let t = line.trimmingCharacters(in: .whitespaces)
        for level in [3, 2, 1] where t.hasPrefix(String(repeating: "#", count: level) + " ") { return level }
        return nil
    }

    private static func image(_ line: String) -> (String, String)? {
        guard line.hasPrefix("!["), let close = line.firstIndex(of: "]"),
              line[close...].hasPrefix("]("), line.hasSuffix(")") else { return nil }
        let alt = String(line[line.index(line.startIndex, offsetBy: 2)..<close])
        let url = String(line[line.index(close, offsetBy: 2)..<line.index(before: line.endIndex)])
        return (alt, url)
    }

    private func inline(_ s: String) -> Text {
        let opts = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        if let a = try? AttributedString(markdown: s, options: opts) { return Text(a) }
        return Text(s)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                switch block {
                case .heading(let level, let t):
                    inline(t).font(level == 1 ? .title2.bold() : level == 2 ? .title3.bold() : .headline)
                        .padding(.top, level <= 2 ? 6 : 2)
                case .bullet(let items):
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text("•")
                                inline(item)
                            }
                        }
                    }
                case .numbered(let items):
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(items.enumerated()), id: \.offset) { i, item in
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text("\(i + 1).").monospacedDigit()
                                inline(item)
                            }
                        }
                    }
                case .quote(let t):
                    HStack(spacing: 10) {
                        Rectangle().fill(Color.accentColor).frame(width: 3)
                        inline(t).italic().foregroundStyle(.secondary)
                    }
                case .image(let alt, let url):
                    Label(alt.isEmpty ? "Obraz bez opisu alt" : alt, systemImage: "photo")
                        .font(.callout)
                        .foregroundStyle(alt.isEmpty ? Color.red : Color.secondary)
                        .help(url)
                case .code(let t):
                    Text(t).font(.caption.monospaced())
                        .padding(8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8))
                case .paragraph(let t):
                    inline(t)
                }
            }
        }
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Pomocnicze

extension View {
    /// Pasek narzędzi formatowania nad klawiaturą — wspólne przyciski.
    func mkFormattingToolbar(_ controller: MkTextController, extra: [(String, String)] = []) -> some View {
        toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 14) {
                        Button { controller.wrap("**", "**", placeholder: "pogrubienie") } label: { Image(systemName: "bold") }
                            .accessibilityLabel("Pogrubienie")
                        Button { controller.wrap("*", "*", placeholder: "kursywa") } label: { Image(systemName: "italic") }
                            .accessibilityLabel("Kursywa")
                        Button { controller.wrap("[", "](https://kalkmate.pl)", placeholder: "tekst linku") } label: { Image(systemName: "link") }
                            .accessibilityLabel("Link")
                        Button { controller.linePrefix("## ") } label: { Image(systemName: "textformat.size") }
                            .accessibilityLabel("Śródtytuł")
                        Button { controller.linePrefix("- ") } label: { Image(systemName: "list.bullet") }
                            .accessibilityLabel("Lista")
                        ForEach(extra, id: \.0) { item in
                            Button(item.0) { controller.insert(item.1) }.font(.callout)
                        }
                    }
                }
            }
        }
    }
}

/// Toast z błędem/sukcesem po akcji API.
@MainActor
func mkRun(_ toast: Binding<ToastMessage?>, success: String?, _ work: () async throws -> Void) async -> Bool {
    do {
        try await work()
        if let success { toast.wrappedValue = ToastMessage(text: success) }
        return true
    } catch is CancellationError {
        return false
    } catch {
        toast.wrappedValue = ToastMessage(text: APIError.describe(error), isError: true)
        return false
    }
}
