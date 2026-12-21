import SwiftUI

// MARK: - Kolory marki i tonów

extension Color {
    /// Tło marki KalkMate (#0B0B0B).
    static let brandBackground = Color(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0B / 255)
    /// Akcent marki (#D8FF3D) — limonkowy; w trybie jasnym używamy `accentColor` (ciemniejszy).
    static let brandLime = Color(red: 0xD8 / 255, green: 0xFF / 255, blue: 0x3D / 255)
    /// Tekst/ikona na tle w kolorze akcentu (`borderedProminent` bez własnego `tint`):
    /// w trybie ciemnym akcent to limonka → ciemny tekst marki; w jasnym akcent jest
    /// ciemnooliwkowy → biały. Białe na limonce jest nieczytelne — nigdy go nie używamy.
    static let onAccent = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0B / 255, alpha: 1)
            : .white
    })
}

extension View {
    /// Główny przycisk w kolorze akcentu z czytelnym (ciemnym na limonce) tekstem.
    func accentProminentButton() -> some View {
        buttonStyle(.borderedProminent).foregroundStyle(Color.onAccent)
    }
}

// MARK: - Etykieta przycisku dopasowana do szerokości

/// Ikona + tytuł w jednej linii; gdy się nie mieści (wąski ekran, duży Dynamic Type) —
/// ikona nad krótszym tytułem, a w ostateczności sama ikona (tytuł zostaje dla VoiceOver).
/// Nigdy nie łamie słowa w środku.
struct AdaptiveLabel: View {
    let title: String
    let systemImage: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                Text(title)
            }
            .lineLimit(1)
            .fixedSize()
            VStack(spacing: 2) {
                Image(systemName: systemImage)
                Text(title).font(.subheadline.weight(.semibold))
            }
            .lineLimit(1)
            .fixedSize()
            Image(systemName: systemImage)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
    }
}

// MARK: - Układ zawijany (odznaki, metadane wierszy)

/// Kładzie elementy w wierszach od lewej i przenosi do następnego wiersza to,
/// co się nie mieści — zamiast ucinać odznaki („1 zam…”) albo łamać „11 349,00 zł”.
/// Element szerszy niż cały wiersz dostaje szerokość wiersza (może się wtedy skrócić).
struct FlowLayout: Layout {
    var spacing: CGFloat = 6
    var lineSpacing: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let width = rows.map(\.width).max() ?? 0
        let height = rows.map(\.height).reduce(0, +) + lineSpacing * CGFloat(max(0, rows.count - 1))
        return CGSize(width: proposal.width.map { min($0, width) } ?? width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for item in row.items {
                subviews[item.index].place(at: CGPoint(x: x, y: y + (row.height - item.size.height) / 2),
                                           proposal: ProposedViewSize(item.size))
                x += item.size.width + spacing
            }
            y += row.height + lineSpacing
        }
    }

    private struct Row {
        var items: [(index: Int, size: CGSize)] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(width maxWidth: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var row = Row()
        for (i, sub) in subviews.enumerated() {
            var size = sub.sizeThatFits(.unspecified)
            if size.width > maxWidth {
                size = sub.sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
                size.width = min(size.width, maxWidth)
            }
            let needed = row.items.isEmpty ? size.width : row.width + spacing + size.width
            if !row.items.isEmpty && needed > maxWidth {
                rows.append(row)
                row = Row()
            }
            row.width = row.items.isEmpty ? size.width : row.width + spacing + size.width
            row.height = max(row.height, size.height)
            row.items.append((i, size))
        }
        if !row.items.isEmpty { rows.append(row) }
        return rows
    }
}

// MARK: - Pasek filtrów-kapsułek

struct FilterChip<Value: Hashable>: Identifiable {
    var id: Value { value }
    var value: Value
    var label: String
    var count: Int?
    var symbol: String?
}

/// Pasek filtrów wspólny dla całej aplikacji (Zamówienia, Kupony, Partnerzy, Poczta…).
/// Kapsułki zawijają się do kolejnego wiersza zamiast chować się za krawędzią ekranu —
/// wszystkie opcje są zawsze widoczne (też na wąskim ekranie i przy dużym Dynamic Type),
/// a opcji jest najwyżej kilka, więc to co najwyżej 2 wiersze.
struct FilterChips<Value: Hashable>: View {
    @Binding var selection: Value
    let chips: [FilterChip<Value>]

    var body: some View {
        FlowLayout(spacing: 8, lineSpacing: 8) {
            ForEach(chips) { chip in
                chipButton(chip)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
    }

    private func chipButton(_ chip: FilterChip<Value>) -> some View {
        let selected = chip.value == selection
        return Button {
            selection = chip.value
        } label: {
            HStack(spacing: 4) {
                if let symbol = chip.symbol { Image(systemName: symbol).imageScale(.small) }
                Text(chip.label)
                if let n = chip.count {
                    Text(Fmt.int(n)).foregroundStyle(selected ? Color.primary.opacity(0.7) : Color.secondary)
                }
            }
            .lineLimit(1)
            .fixedSize()
            .font(.subheadline.weight(selected ? .semibold : .regular))
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .background(selected ? Color.accentColor.opacity(0.22) : Color(.secondarySystemGroupedBackground),
                        in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(chip.count.map { "\(chip.label), \($0)" } ?? chip.label)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

extension Tone {
    var color: Color {
        switch self {
        case .neutral: return .secondary
        case .info: return .blue
        case .success: return .green
        case .warning: return .orange
        case .danger: return .red
        case .accent: return .accentColor
        }
    }
}

// MARK: - Odznaka statusu

struct StatusBadge: View {
    let text: String
    let tone: Tone
    var symbol: String?
    /// Pełna treść dla VoiceOver, gdy `text` jest skrócony (np. „2× doład.”).
    var spoken: String?

    var body: some View {
        HStack(spacing: 4) {
            if let symbol { Image(systemName: symbol).imageScale(.small) }
            Text(text).lineLimit(1)
        }
        .font(.caption.weight(.semibold))
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .foregroundStyle(tone == .neutral ? Color.secondary : tone.color)
        .background((tone == .neutral ? Color.secondary : tone.color).opacity(0.14), in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken ?? text)
    }
}

extension StatusBadge {
    static func payment(_ status: String) -> StatusBadge {
        let (t, tone) = PaymentStatus.badge(status)
        return StatusBadge(text: t, tone: tone)
    }

    static func fulfillment(_ status: String) -> StatusBadge {
        StatusBadge(text: FulfillmentStatus.label(status), tone: FulfillmentStatus.tone(status),
                    symbol: FulfillmentStatus.symbol(status))
    }
}

// MARK: - Kafelek statystyki

struct StatTile: View {
    let title: String
    let value: String
    var subtitle: String = ""
    var tone: Tone = .neutral
    var symbol: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                if let symbol {
                    Image(systemName: symbol).foregroundStyle(tone == .neutral ? Color.secondary : tone.color)
                }
                // `fixedSize` pionowo: tytuł zawija się do 2 linii zamiast ucinać się w pierwszej
                // („Zamówienia z maili (…”), gdy kafelki w rzędzie mają różne wysokości.
                Text(title).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text(value)
                .font(.title3.weight(.semibold).monospacedDigit())
                .foregroundStyle(tone == .neutral ? Color.primary : tone.color)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
            if !subtitle.isEmpty {
                Text(subtitle).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(12)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(title): \(value)\(subtitle.isEmpty ? "" : ", \(subtitle)")")
    }
}

/// Siatka kafelków (2 kolumny; przy dużym Dynamic Type — 1 kolumna).
struct TileGrid<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @ViewBuilder var content: Content

    var body: some View {
        let columns = typeSize.isAccessibilitySize
            ? [GridItem(.flexible())]
            : [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]
        LazyVGrid(columns: columns, spacing: 10) { content }
    }
}

// MARK: - Błąd z ponowieniem

struct ErrorBanner: View {
    let message: String
    var retry: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
            Text(message).font(.callout).frame(maxWidth: .infinity, alignment: .leading)
            if let retry {
                Button("Ponów", action: retry).buttonStyle(.bordered).controlSize(.small)
            }
        }
        .padding(12)
        .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Nagłówek sekcji w ScrollView

struct SectionHeader: View {
    let title: String
    var trailing: String?

    var body: some View {
        HStack {
            Text(title).font(.headline)
            Spacer()
            if let trailing { Text(trailing).font(.caption).foregroundStyle(.secondary) }
        }
        .padding(.top, 6)
        .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Toast (krótki komunikat na dole ekranu)

struct ToastMessage: Equatable {
    var text: String
    var isError: Bool = false
}

private struct ToastModifier: ViewModifier {
    @Binding var message: ToastMessage?

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let message {
                HStack(spacing: 8) {
                    Image(systemName: message.isError ? "xmark.octagon.fill" : "checkmark.circle.fill")
                        .foregroundStyle(message.isError ? Color.red : Color.green)
                    Text(message.text).font(.callout)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(.regularMaterial, in: Capsule())
                .shadow(radius: 6, y: 2)
                .padding(.bottom, 12)
                .padding(.horizontal)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .onTapGesture { self.message = nil }
                .task(id: message) {
                    try? await Task.sleep(for: .seconds(message.isError ? 5 : 3))
                    withAnimation { self.message = nil }
                }
                .accessibilityAddTraits(.isStaticText)
            }
        }
        .animation(.snappy, value: message)
    }
}

extension View {
    func toast(_ message: Binding<ToastMessage?>) -> some View {
        modifier(ToastModifier(message: message))
    }
}

// MARK: - Wiersz etykieta / wartość z kopiowaniem

struct InfoRow: View {
    let label: String
    let value: String
    var monospaced = false
    var copyable = false

    var body: some View {
        LabeledContent(label) {
            Text(value.isEmpty ? "—" : value)
                .font(monospaced ? .body.monospaced() : .body)
                .multilineTextAlignment(.trailing)
                .textSelection(.enabled)
        }
        .contextMenu {
            if copyable && !value.isEmpty {
                Button("Kopiuj", systemImage: "doc.on.doc") { UIPasteboard.general.string = value }
            }
        }
    }
}
