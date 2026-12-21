import SwiftUI

// MARK: - Kolory marki i tonów

extension Color {
    /// Tło marki KalkMate (#0B0B0B).
    static let brandBackground = Color(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0B / 255)
    /// Akcent marki (#D8FF3D) — limonkowy; w trybie jasnym używamy `accentColor` (ciemniejszy).
    static let brandLime = Color(red: 0xD8 / 255, green: 0xFF / 255, blue: 0x3D / 255)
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
        .accessibilityLabel(text)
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
                Text(title).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
            Text(value)
                .font(.title3.weight(.semibold).monospacedDigit())
                .foregroundStyle(tone == .neutral ? Color.primary : tone.color)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
            if !subtitle.isEmpty {
                Text(subtitle).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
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
