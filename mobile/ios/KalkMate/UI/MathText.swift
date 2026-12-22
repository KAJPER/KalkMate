import SwiftUI
import UIKit
import KMProto

/// Tekst odpowiedzi z prostym renderowaniem wzorów (`LatexLite`): `$…$` w linii,
/// `$$…$$` jako osobny, wyśrodkowany blok. Zaznaczanie tekstu włączone (kopiowanie).
struct MathText: View {
    let source: String
    var font: Font = .body

    private enum Block: Identifiable {
        case paragraph(AttributedString, Int)
        case display(String, Int)
        var id: Int {
            switch self {
            case .paragraph(_, let i), .display(_, let i): return i
            }
        }
    }

    private var blocks: [Block] {
        var out: [Block] = []
        var para = AttributedString()
        var n = 0
        func flush() {
            let trimmed = String(para.characters).trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { out.append(.paragraph(para, n)); n += 1 }
            para = AttributedString()
        }
        // Bez `$` (zadanie wpisane na kalkulatorze) — tylko bezpieczne upiększenie (x^2 → x², minus).
        let plain = !source.contains("$")
        let bodySize = UIFont.preferredFont(forTextStyle: .body).pointSize
        for seg in LatexLite.segments(source) {
            switch seg {
            case .text(let t):
                para += AttributedString(plain ? t.plainMathPretty : t)
            case .inlineMath(let m):
                para += MathText.styled(m, size: bodySize, color: .kmLime)
            case .displayMath(let m):
                flush()
                out.append(.display(m, n)); n += 1
            }
        }
        flush()
        return out
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(blocks) { b in
                switch b {
                case .paragraph(let a, _):
                    Text(a).font(font).fixedSize(horizontal: false, vertical: true)
                case .display(let m, _):
                    Text(MathText.styled(m, size: UIFont.preferredFont(forTextStyle: .title3).pointSize, color: .kmLime))
                        .font(.system(.title3, design: .serif).italic())
                        .foregroundStyle(Color.kmLime)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .padding(.horizontal, 8)
                        .background(Color.kmLime.opacity(0.07), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
        }
        .textSelection(.enabled)
    }
}

extension MathText {
    /// Wzór w kroju szeryfowym; indeksy dolne (₀, ₁ …) jako zwykłe znaki w mniejszym rozmiarze, lekko
    /// obniżone — znaki Unicode z indeksami są w tym kroju za nisko i „odklejone” od litery.
    static func styled(_ m: String, size: CGFloat, color: Color) -> AttributedString {
        var out = AttributedString()
        var run = ""
        func flush() {
            guard !run.isEmpty else { return }
            var a = AttributedString(run)
            a.font = .system(size: size, design: .serif).italic()
            out += a
            run = ""
        }
        for ch in m {
            if let base = subscriptBase[ch] {
                flush()
                var a = AttributedString(String(base))
                a.font = .system(size: size * 0.7, design: .serif).italic()
                a.baselineOffset = -size * 0.12
                out += a
            } else {
                run.append(ch)
            }
        }
        flush()
        out.foregroundColor = color
        return out
    }

    private static let subscriptBase: [Character: Character] = {
        let sub = Array("₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓᵢₙₖₘₚₛₜᵣ")
        let base = Array("0123456789+−=()aeoxinkmpstr")
        return Dictionary(uniqueKeysWithValues: zip(sub, base))
    }()
}

extension String {
    /// Tekst bez `$` (np. zadanie wpisane na klawiaturze kalkulatora): `x^2` → `x²`, `x^-1` → `x⁻¹`,
    /// a „ - ” między wyrazami wzoru → znak minus. Zmiany są czysto typograficzne — sens się nie zmienia.
    var plainMathPretty: String {
        let sup: [Character: Character] = ["0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵",
                                            "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻"]
        var out = self
        if let re = try? NSRegularExpression(pattern: "\\^(-?[0-9]+)") {
            let ns = out as NSString
            var result = ""
            var last = 0
            for m in re.matches(in: out, range: NSRange(location: 0, length: ns.length)) {
                result += ns.substring(with: NSRange(location: last, length: m.range.location - last))
                result += String(ns.substring(with: m.range(at: 1)).compactMap { sup[$0] })
                last = m.range.location + m.range.length
            }
            result += ns.substring(from: last)
            out = result
        }
        if out.contains("=") || self.contains("^") {
            out = out.replacingOccurrences(of: "(?<=[\\w)²³¹⁰⁴⁵⁶⁷⁸⁹]) - (?=[\\w(√])", with: " − ", options: .regularExpression)
        }
        return out
    }

    /// Wersja „jednoliniowa” do podglądu w listach: wzory zamienione na Unicode, bez `$`.
    var mathPreview: String {
        let plain = !contains("$")
        return LatexLite.segments(self).map {
            switch $0 {
            case .text(let t): return plain ? t.plainMathPretty : t
            case .inlineMath(let m), .displayMath(let m): return m
            }
        }.joined().replacingOccurrences(of: "\n", with: " ")
    }
}
