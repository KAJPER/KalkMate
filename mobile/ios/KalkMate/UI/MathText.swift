import SwiftUI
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
        for seg in LatexLite.segments(source) {
            switch seg {
            case .text(let t):
                para += AttributedString(t)
            case .inlineMath(let m):
                var a = AttributedString(m)
                a.font = .system(.body, design: .serif).italic()
                a.foregroundColor = Color.kmLime
                para += a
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
                    Text(m)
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

extension String {
    /// Wersja „jednoliniowa” do podglądu w listach: wzory zamienione na Unicode, bez `$`.
    var mathPreview: String {
        LatexLite.segments(self).map {
            switch $0 {
            case .text(let t): return t
            case .inlineMath(let m), .displayMath(let m): return m
            }
        }.joined().replacingOccurrences(of: "\n", with: " ")
    }
}
