import SwiftUI

// MARK: - Kolory marki KalkMate

extension Color {
    /// Tło marki (#0B0B0B).
    static let kmBackground = Color(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0B / 255)
    /// Akcent marki (#D8FF3D) — limonkowy.
    static let kmLime = Color(red: 0xD8 / 255, green: 0xFF / 255, blue: 0x3D / 255)
    /// Powierzchnia kart.
    static let kmCard = Color(red: 0x17 / 255, green: 0x17 / 255, blue: 0x17 / 255)
    static let kmCardHigh = Color(red: 0x22 / 255, green: 0x22 / 255, blue: 0x22 / 255)
    static let kmStroke = Color.white.opacity(0.08)
    static let kmMuted = Color.white.opacity(0.62)
    static let kmOk = Color(red: 0.35, green: 0.85, blue: 0.45)
    static let kmWarn = Color(red: 1.0, green: 0.72, blue: 0.25)
    static let kmDanger = Color(red: 1.0, green: 0.38, blue: 0.36)
}

enum Tone {
    case neutral, ok, warn, danger, accent

    var color: Color {
        switch self {
        case .neutral: return .kmMuted
        case .ok: return .kmOk
        case .warn: return .kmWarn
        case .danger: return .kmDanger
        case .accent: return .kmLime
        }
    }
}

/// Wspólny wygląd list i formularzy: ciemne tło marki zamiast systemowego szarego.
struct KMListStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background(Color.kmBackground.ignoresSafeArea())
            .listRowBackground(Color.kmCard)
    }
}

extension View {
    func kmList() -> some View { modifier(KMListStyle()) }

    /// Wiersz listy na tle karty.
    func kmRow() -> some View { listRowBackground(Color.kmCard) }

    func kmCard(padding: CGFloat = 16) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.kmCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color.kmStroke))
    }
}

/// Główny przycisk: limonkowy z czarnym tekstem (kontrast > 15:1).
struct KMPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(Color.black)
            .frame(maxWidth: .infinity, minHeight: 50)
            .padding(.horizontal, 16)
            .background(Color.kmLime.opacity(enabled ? (configuration.isPressed ? 0.75 : 1) : 0.35),
                        in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct KMSecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(Color.kmLime)
            .frame(maxWidth: .infinity, minHeight: 50)
            .padding(.horizontal, 16)
            .background(Color.kmCardHigh.opacity(configuration.isPressed ? 0.6 : 1),
                        in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

extension ButtonStyle where Self == KMPrimaryButtonStyle {
    static var kmPrimary: KMPrimaryButtonStyle { KMPrimaryButtonStyle() }
}

extension ButtonStyle where Self == KMSecondaryButtonStyle {
    static var kmSecondary: KMSecondaryButtonStyle { KMSecondaryButtonStyle() }
}
