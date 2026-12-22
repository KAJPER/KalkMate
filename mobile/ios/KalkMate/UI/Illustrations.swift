import SwiftUI

/// Ilustracja kalkulatora KalkMate rysowana kształtami (bez zewnętrznych grafik):
/// obudowa, ekran OLED 256×64 z dowolną treścią i klawiatura.
struct CalculatorIllustration<Screen: View>: View {
    var keys = true
    @ViewBuilder var screen: Screen

    var body: some View {
        VStack(spacing: 14) {
            OLEDScreen { screen }
            if keys {
                Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                    ForEach(0..<3, id: \.self) { row in
                        GridRow {
                            ForEach(0..<5, id: \.self) { col in
                                RoundedRectangle(cornerRadius: 7, style: .continuous)
                                    .fill(keyFill(row: row, col: col))
                                    .frame(height: 22)
                            }
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .fill(LinearGradient(colors: [Color(white: 0.17), Color(white: 0.09)], startPoint: .top, endPoint: .bottom))
        )
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(Color.white.opacity(0.10)))
        .accessibilityHidden(true)
    }

    private func keyFill(row: Int, col: Int) -> Color {
        if row == 2 && col == 4 { return Color.kmSignal }          // OK / „=”
        if col == 4 { return Color.white.opacity(0.22) }
        return Color.white.opacity(0.10)
    }
}

/// Karta-bohater w ciemnym stylu „urządzenia” (w obu trybach), z limonkową poświatą.
struct HeroBackground: View {
    var glow: Double = 0.28

    var body: some View {
        RoundedRectangle(cornerRadius: KMRadius.card + 4, style: .continuous)
            .fill(Color(white: 0.06))
            .overlay {
                RadialGradient(colors: [Color.kmSignal.opacity(glow), .clear], center: .topTrailing,
                               startRadius: 10, endRadius: 320)
                    .clipShape(RoundedRectangle(cornerRadius: KMRadius.card + 4, style: .continuous))
            }
            .overlay(RoundedRectangle(cornerRadius: KMRadius.card + 4, style: .continuous)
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
