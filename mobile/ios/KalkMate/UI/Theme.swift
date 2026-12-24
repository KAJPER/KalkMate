import SwiftUI
import UIKit

// MARK: - Kolory
// kmSignal tylko jako wypełnienie z kmInk na wierzchu, tekst i ikony w akcencie to kmLime
// (limonka na jasnym tle jest nieczytelna)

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

    static let kmBackground = km(UIColor(hex: 0xF3EFE7), UIColor(hex: 0x0B0B0B))
    static let kmCard = km(UIColor(hex: 0xFFFFFF), UIColor(hex: 0x161616))
    static let kmCardHigh = km(UIColor(hex: 0xECE6DA), UIColor(hex: 0x232323))
    static let kmStroke = km(UIColor(hex: 0x0B0B0B, alpha: 0.08), UIColor(hex: 0xF2EDE3, alpha: 0.09))
    static let kmText = km(UIColor(hex: 0x0B0B0B), UIColor(hex: 0xF2EDE3))
    static let kmMuted = km(UIColor(hex: 0x5E5A52), UIColor(hex: 0xF2EDE3, alpha: 0.64))
    static let kmLime = km(UIColor(hex: 0x4A6600), UIColor(hex: 0xD8FF3D))
    static let kmSignal = Color(uiColor: UIColor(hex: 0xD8FF3D))
    static let kmInk = Color(uiColor: UIColor(hex: 0x0B0B0B))
    static let kmDevice = km(UIColor(hex: 0x121212), UIColor(hex: 0x141414))
    static let kmOk = km(UIColor(hex: 0x1D7A36), UIColor(hex: 0x5AD973))
    static let kmWarn = km(UIColor(hex: 0x9A5600), UIColor(hex: 0xFFB840))
    static let kmDanger = km(UIColor(hex: 0xC4321A), UIColor(hex: 0xFF6A52))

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

// jak w listach iOS, żeby karty i sekcje wyglądały tak samo
enum KMRadius {
    static let card: CGFloat = 12
    static let hero: CGFloat = 18
    static let control: CGFloat = 12
    static let small: CGFloat = 8
}

// MARK: - Typografia

extension Font {
    static let kmDisplay = Font.system(.largeTitle, design: .serif).weight(.semibold)
    static let kmTitle = Font.system(.title, design: .serif).weight(.semibold)
    static let kmTitle2 = Font.system(.title2, design: .serif).weight(.semibold)
    static let kmTitle3 = Font.system(.title3, design: .serif).weight(.semibold)
    static let kmNumber = Font.system(.largeTitle, design: .rounded).weight(.bold).monospacedDigit()
    static let kmEyebrow = Font.system(.caption2, design: .monospaced).weight(.semibold)
}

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

struct KMListStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background(Color.kmBackground.ignoresSafeArea())
            .listRowBackground(Color.kmCard)
            .listSectionSpacing(.compact)
            .contentMargins(.top, 14, for: .scrollContent)
            .modifier(KMReadableWidth(maxWidth: 640, list: true))
            .labelStyle(KMBadgeLabelStyle())
    }
}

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

// na rozłożonym iPhonie Duo treść nie rozciąga się na całą szerokość
private struct KMReadableWidth: ViewModifier {
    let maxWidth: CGFloat
    var list = false
    @State private var width: CGFloat = 0

    private var margin: CGFloat? { width > maxWidth ? (width - maxWidth) / 2 : nil }

    func body(content: Content) -> some View {
        content
            .contentMargins(.horizontal, list ? nil : margin, for: .scrollContent)
            // List liczy contentMargins od krawędzi ekranu, a nie od paska zakładek po prawej
            .safeAreaPadding(.horizontal, list ? max(0, (margin ?? 0) - 16) : 0)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }
}

extension View {
    func kmReadable(_ maxWidth: CGFloat = 640) -> some View { modifier(KMReadableWidth(maxWidth: maxWidth)) }

    func kmList() -> some View { modifier(KMListStyle()) }

    func kmRow() -> some View { listRowBackground(Color.kmCard) }

    func kmCard(padding: CGFloat = 16) -> some View { modifier(KMCardStyle(padding: padding)) }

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

// MARK: - Paski systemowe

enum KMAppearance {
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
        // nieprzezroczyste, bo limonkowe przyciski pod spodem brudziły pasek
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
