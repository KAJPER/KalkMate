import SwiftUI

/// Ilustracja kalkulatora KalkMate rysowana kształtami (bez zewnętrznych grafik):
/// obudowa, ekran OLED 256×64 z dowolną treścią i klawiatura.
struct CalculatorIllustration<Screen: View>: View {
    var keys = true
    @ViewBuilder var screen: Screen

    /// Fragment klawiatury kalkulatora (jak na urządzeniu); „=” podświetlony jak klawisz OK.
    static var keyRows: [[String]] {
        [["7", "8", "9", "÷", "C"], ["4", "5", "6", "×", "AI"], ["1", "2", "3", "−", "="]]
    }

    var body: some View {
        VStack(spacing: 12) {
            OLEDScreen { screen }
            if keys {
                Grid(horizontalSpacing: 7, verticalSpacing: 7) {
                    ForEach(Array(Self.keyRows.enumerated()), id: \.offset) { _, row in
                        GridRow {
                            ForEach(row, id: \.self) { key in
                                Text(verbatim: key)
                                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                                    .foregroundStyle(key == "=" ? Color.kmInk : Color.white.opacity(key.count > 1 ? 0.6 : 0.85))
                                    .frame(maxWidth: .infinity, minHeight: 24)
                                    .background(keyFill(key), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                            }
                        }
                    }
                }
            }
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: KMRadius.hero, style: .continuous)
                .fill(LinearGradient(colors: [Color(white: 0.17), Color(white: 0.09)], startPoint: .top, endPoint: .bottom))
        )
        .overlay(RoundedRectangle(cornerRadius: KMRadius.hero, style: .continuous).strokeBorder(Color.white.opacity(0.10)))
        .accessibilityHidden(true)
    }

    private func keyFill(_ key: String) -> Color {
        if key == "=" { return Color.kmSignal }
        if Int(key) == nil { return Color.white.opacity(0.16) }
        return Color.white.opacity(0.08)
    }
}

/// Karta-bohater w ciemnym stylu „urządzenia” (w obu trybach), z limonkową poświatą.
struct HeroBackground: View {
    var glow: Double = 0.28

    var body: some View {
        RoundedRectangle(cornerRadius: KMRadius.card, style: .continuous)
            .fill(Color(white: 0.06))
            .overlay {
                RadialGradient(colors: [Color.kmSignal.opacity(glow), .clear], center: .topTrailing,
                               startRadius: 10, endRadius: 320)
                    .clipShape(RoundedRectangle(cornerRadius: KMRadius.card, style: .continuous))
            }
            .overlay(RoundedRectangle(cornerRadius: KMRadius.card, style: .continuous)
                .strokeBorder(Color.white.opacity(0.09)))
    }
}

/// Telefon ↔ kalkulator (parowanie, internet przez telefon).
struct LinkIllustration: View {
    var active = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "iphone")
                .font(.system(size: 34, weight: .light))
                .foregroundStyle(Color.kmText)
            HStack(spacing: 5) {
                ForEach(0..<5, id: \.self) { i in
                    Circle()
                        .fill(Color.kmLime)
                        .frame(width: 5, height: 5)
                        .opacity(active ? (pulse ? (i % 2 == 0 ? 1 : 0.3) : (i % 2 == 0 ? 0.3 : 1)) : 0.25)
                }
            }
            KalkMateMark(size: 40)
        }
        .onAppear {
            guard active && !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.7).repeatForever()) { pulse = true }
        }
        .accessibilityHidden(true)
    }
}
