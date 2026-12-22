import SwiftUI
import UIKit

// MARK: - Kolory marki KalkMate (jak kalkmate.pl: ink #0B0B0B, paper #F2EDE3, signal #D8FF3D)
//
// Każdy kolor ma wariant jasny i ciemny. Zasada kontrastu: limonka (`kmSignal`) jest wyłącznie
// WYPEŁNIENIEM (przyciski, kropki, wykresy) z ciemnym tekstem `kmInk` na wierzchu; tekst i ikony
// w kolorze akcentu używają `kmLime`, który w trybie jasnym jest ciemną oliwką (≥ 4.5:1 na papierze).

extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }

    static func km(light: UIColor, dark: UIColor) -> UIColor {
        UIColor { $0.userInterfaceStyle == .dark ? dark : light }
    }
}

extension Color {
    private static func km(_ light: UIColor, _ dark: UIColor) -> Color { Color(uiColor: .km(light: light, dark: dark)) }

    /// Tło aplikacji: papier marki (jasny) / ink (ciemny).
    static let kmBackground = km(UIColor(hex: 0xF3EFE7), UIColor(hex: 0x0B0B0B))
    /// Powierzchnia kart.
    static let kmCard = km(UIColor(hex: 0xFFFFFF), UIColor(hex: 0x161616))
    /// Wyższa powierzchnia (pola, przyciski drugorzędne, tła ikon).
    static let kmCardHigh = km(UIColor(hex: 0xECE6DA), UIColor(hex: 0x232323))
    static let kmStroke = km(UIColor(hex: 0x0B0B0B, alpha: 0.08), UIColor(hex: 0xF2EDE3, alpha: 0.09))
    /// Tekst główny (zamiast białego — działa w obu trybach).
    static let kmText = km(UIColor(hex: 0x0B0B0B), UIColor(hex: 0xF2EDE3))
    /// Tekst drugorzędny (kontrast ≥ 4.5:1 na tle i kartach).
    static let kmMuted = km(UIColor(hex: 0x5E5A52), UIColor(hex: 0xF2EDE3, alpha: 0.64))
    /// Akcent jako TEKST/IKONA: limonka w ciemnym, oliwka w jasnym.
    static let kmLime = km(UIColor(hex: 0x4A6600), UIColor(hex: 0xD8FF3D))
    /// Limonka marki jako WYPEŁNIENIE (zawsze #D8FF3D) — tekst na niej: `kmInk`.
    static let kmSignal = Color(uiColor: UIColor(hex: 0xD8FF3D))
    /// Ciemny tekst na limonce (kontrast > 15:1).
    static let kmInk = Color(uiColor: UIColor(hex: 0x0B0B0B))
    /// Tło „urządzenia” (karta kalkulatora, ekran OLED) — ciemne w obu trybach.
    static let kmDevice = km(UIColor(hex: 0x121212), UIColor(hex: 0x141414))
    static let kmOk = km(UIColor(hex: 0x1D7A36), UIColor(hex: 0x5AD973))
    static let kmWarn = km(UIColor(hex: 0x9A5600), UIColor(hex: 0xFFB840))
    static let kmDanger = km(UIColor(hex: 0xC4321A), UIColor(hex: 0xFF6A52))

    /// Nazwa zgodna z wcześniejszym kodem: tekst na limonce.
    static let onSignal = kmInk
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

// MARK: - Odstępy i promienie

enum KMSpace {
    static let xs: CGFloat = 4
    static let s: CGFloat = 8
    static let m: CGFloat = 12
    static let l: CGFloat = 16
    static let xl: CGFloat = 24
    static let xxl: CGFloat = 32
}

/// Promienie zgodne z grupowanymi listami iOS (sekcje list i karty na jednym ekranie wyglądają tak samo).
enum KMRadius {
    static let card: CGFloat = 12
    static let hero: CGFloat = 18
    static let control: CGFloat = 12
    static let small: CGFloat = 8
}

// MARK: - Typografia
//
// Jak na stronie: nagłówki szeryfowe (Fraunces → systemowy New York), małe „eyebrow” mono
// wersalikami (JetBrains Mono → SF Mono), reszta SF Pro. Wszystko skaluje się z Dynamic Type.

extension Font {
    /// Duży tytuł ekranu (szeryfowy).
    static let kmDisplay = Font.system(.largeTitle, design: .serif).weight(.semibold)
    static let kmTitle = Font.system(.title, design: .serif).weight(.semibold)
    static let kmTitle2 = Font.system(.title2, design: .serif).weight(.semibold)
    static let kmTitle3 = Font.system(.title3, design: .serif).weight(.semibold)
    /// Liczby-bohaterowie (saldo, procent postępu).
    static let kmNumber = Font.system(.largeTitle, design: .rounded).weight(.bold).monospacedDigit()
    static let kmEyebrow = Font.system(.caption2, design: .monospaced).weight(.semibold)
}

/// Mały nagłówek mono wersalikami (jak `km-mono-eyebrow` na kalkmate.pl).
struct Eyebrow: View {
    let text: String
    var color: Color = .kmLime

    var body: some View {
        Text(verbatim: text)
            .font(.kmEyebrow)
            .tracking(1.4)
            .textCase(.uppercase)
            .foregroundStyle(color)
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Listy i karty

/// Wspólny wygląd list i formularzy: tło marki zamiast systemowego szarego.
struct KMListStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background(Color.kmBackground.ignoresSafeArea())
            .listRowBackground(Color.kmCard)
            .listSectionSpacing(.compact)
            // Odstęp dużego tytułu od pierwszej sekcji (także przy dużym tekście).
            .contentMargins(.top, 14, for: .scrollContent)
            .labelStyle(KMBadgeLabelStyle())
    }
}

/// Etykiety w listach: ikona w zaokrąglonym kafelku (jak w Ustawieniach iOS), kolor ikony dziedziczony
/// (akcent w wierszach nawigacji, czerwony w akcjach usuwania).
struct KMBadgeLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        BadgeLabel(configuration: configuration)
    }
}

private struct BadgeLabel: View {
    let configuration: LabelStyleConfiguration
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 30

    var body: some View {
        HStack(spacing: 12) {
            configuration.icon
                .font(.system(size: side * 0.5, weight: .semibold))
                .symbolRenderingMode(.hierarchical)
                .frame(width: side, height: side)
                .background(Color.kmCardHigh, in: RoundedRectangle(cornerRadius: side * 0.3, style: .continuous))
            configuration.title
        }
    }
}

/// Karta: zaokrąglona powierzchnia z cienką krawędzią; w trybie jasnym delikatny cień.
struct KMCardStyle: ViewModifier {
    var padding: CGFloat
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.kmCard, in: RoundedRectangle(cornerRadius: KMRadius.card, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: KMRadius.card, style: .continuous).strokeBorder(Color.kmStroke))
            .shadow(color: .black.opacity(scheme == .light ? 0.06 : 0), radius: 14, y: 6)
    }
}

extension View {
    func kmList() -> some View { modifier(KMListStyle()) }

    /// Wiersz listy na tle karty.
    func kmRow() -> some View { listRowBackground(Color.kmCard) }

    func kmCard(padding: CGFloat = 16) -> some View { modifier(KMCardStyle(padding: padding)) }

    /// Animacja tylko, gdy użytkownik nie wyłączył ruchu (Ograniczanie ruchu).
    func kmAnimation<V: Equatable>(_ animation: Animation = .snappy, value: V) -> some View {
        modifier(KMMotion(animation: animation, value: value))
    }
}

private struct KMMotion<V: Equatable>: ViewModifier {
    let animation: Animation
    let value: V
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.animation(reduceMotion ? nil : animation, value: value)
    }
}

// MARK: - Przyciski

/// Główny przycisk: limonka marki z ciemnym tekstem (kontrast > 15:1) w obu trybach.
/// Wyłączony: neutralna powierzchnia z tekstem drugorzędnym (czytelny w obu trybach).
struct KMPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(.titleAndIcon)
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(enabled ? Color.kmInk : Color.kmMuted)
            .frame(maxWidth: .infinity, minHeight: 52)
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            .background(
                RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous)
                    .fill(enabled ? Color.kmSignal : Color.kmCardHigh)
            )
            .overlay(RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous)
                .strokeBorder(enabled ? Color.kmInk.opacity(0.08) : Color.kmStroke))
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .brightness(configuration.isPressed ? -0.06 : 0)
            .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: configuration.isPressed)
    }
}

/// Drugorzędny: wyższa powierzchnia, tekst w kolorze akcentu.
struct KMSecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(.titleAndIcon)
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(enabled ? Color.kmLime : Color.kmMuted)
            .frame(maxWidth: .infinity, minHeight: 52)
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            .background(Color.kmCardHigh, in: RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous))
            .opacity(configuration.isPressed ? 0.7 : 1)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: configuration.isPressed)
    }
}

/// Kafelek szybkiej akcji (ekran główny): ikona w kółku + podpis.
struct KMTileButtonStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.7 : 1)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.95 : 1)
            .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == KMPrimaryButtonStyle {
    static var kmPrimary: KMPrimaryButtonStyle { KMPrimaryButtonStyle() }
}

extension ButtonStyle where Self == KMSecondaryButtonStyle {
    static var kmSecondary: KMSecondaryButtonStyle { KMSecondaryButtonStyle() }
}

extension ButtonStyle where Self == KMTileButtonStyle {
    static var kmTile: KMTileButtonStyle { KMTileButtonStyle() }
}

// MARK: - Wygląd systemowych pasków (UIKit)

enum KMAppearance {
    /// Szeryfowe duże tytuły (jak nagłówki kalkmate.pl), segmenty w barwach marki.
    @MainActor static func apply() {
        let text = UIColor.km(light: UIColor(hex: 0x0B0B0B), dark: UIColor(hex: 0xF2EDE3))
        func serif(_ style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
            let base = UIFont.preferredFont(forTextStyle: style)
            let sized = UIFont.systemFont(ofSize: base.pointSize, weight: weight)
            let desc = sized.fontDescriptor.withDesign(.serif) ?? sized.fontDescriptor
            return UIFontMetrics(forTextStyle: style).scaledFont(for: UIFont(descriptor: desc, size: base.pointSize))
        }
        let large: [NSAttributedString.Key: Any] = [.font: serif(.largeTitle, weight: .semibold), .foregroundColor: text]
        let inline: [NSAttributedString.Key: Any] = [
            .font: UIFont.preferredFont(forTextStyle: .headline), .foregroundColor: text,
        ]
        let bg = UIColor.km(light: UIColor(hex: 0xF3EFE7), dark: UIColor(hex: 0x0B0B0B))

        let hairline = UIColor.km(light: UIColor(hex: 0x0B0B0B, alpha: 0.10), dark: UIColor(hex: 0xF2EDE3, alpha: 0.10))
        let standard = UINavigationBarAppearance()
        // Nieprzezroczyste paski: limonkowe przyciski przewijane pod spodem nie „brudzą” koloru paska.
        standard.configureWithOpaqueBackground()
        standard.backgroundColor = bg
        standard.shadowColor = hairline
        standard.largeTitleTextAttributes = large
        standard.titleTextAttributes = inline
        let edge = UINavigationBarAppearance()
        edge.configureWithTransparentBackground()
        edge.backgroundColor = bg
        edge.largeTitleTextAttributes = large
        edge.titleTextAttributes = inline
        let nav = UINavigationBar.appearance()
        nav.standardAppearance = standard
        nav.compactAppearance = standard
        nav.scrollEdgeAppearance = edge

        let tab = UITabBarAppearance()
        tab.configureWithOpaqueBackground()
        tab.backgroundColor = UIColor.km(light: UIColor(hex: 0xFBF9F4), dark: UIColor(hex: 0x111111))
        tab.shadowColor = hairline
        UITabBar.appearance().standardAppearance = tab
        UITabBar.appearance().scrollEdgeAppearance = tab

        let seg = UISegmentedControl.appearance()
        seg.selectedSegmentTintColor = UIColor(hex: 0xD8FF3D)
        seg.setTitleTextAttributes([.foregroundColor: UIColor(hex: 0x0B0B0B),
                                    .font: UIFont.preferredFont(forTextStyle: .subheadline).bold()], for: .selected)
        seg.setTitleTextAttributes([.foregroundColor: text,
                                    .font: UIFont.preferredFont(forTextStyle: .subheadline)], for: .normal)
    }
}

private extension UIFont {
    func bold() -> UIFont {
        UIFont(descriptor: fontDescriptor.withSymbolicTraits(.traitBold) ?? fontDescriptor, size: 0)
    }
}
