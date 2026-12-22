import SwiftUI
import KMProto

/// Tłumaczenie klucza z argumentami (`Localizable.strings` + odmiana liczebników w
/// `Localizable.stringsdict`). Klucze to polskie zdania z `%@`/`%d`.
func L(_ key: String, _ args: CVarArg...) -> String {
    let format = Bundle.main.localizedString(forKey: key, value: key, table: nil)
    return args.isEmpty ? format : String(format: format, locale: uiLocale, arguments: args)
}

/// Język faktycznie użytego tłumaczenia (pl/en) — reguły odmiany (one/few/many) muszą pasować
/// do tekstów, nie do regionu urządzenia (np. telefon po niemiecku → teksty PL → reguły PL).
let uiLocale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "pl")

// MARK: - Odznaka

struct Pill: View {
    let text: String
    var tone: Tone = .neutral
    var symbol: String?

    var body: some View {
        HStack(spacing: 5) {
            if let symbol { Image(systemName: symbol).imageScale(.small) }
            Text(text).lineLimit(1)
        }
        .font(.caption.weight(.semibold))
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .foregroundStyle(tone.color)
        .background(tone.color.opacity(0.14), in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }
}

// MARK: - Nagłówek karty

struct CardHeader: View {
    let title: String
    let symbol: String
    var trailing: AnyView?

    var body: some View {
        HStack(spacing: 10) {
            IconBadge(symbol: symbol)
            Text(title).font(.headline)
            Spacer(minLength: 8)
            if let trailing { trailing }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Para „etykieta — wartość” w kartach (przy dużym Dynamic Type układa się pionowo).
struct InfoRow: View {
    let label: String
    let value: String
    var tone: Tone = .neutral
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                                  : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
        layout {
            Text(label).foregroundStyle(Color.kmMuted)
            if !typeSize.isAccessibilitySize { Spacer(minLength: 12) }
            Text(value)
                .foregroundStyle(tone == .neutral ? Color.kmText : tone.color)
                .multilineTextAlignment(typeSize.isAccessibilitySize ? .leading : .trailing)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Bateria

struct BatteryGlyph: View {
    let battery: Battery?

    var symbol: String {
        guard let b = battery else { return "battery.0percent" }
        if b.charging { return "battery.100percent.bolt" }
        switch b.pct {
        case ..<0: return "battery.0percent"
        case 0..<13: return "battery.0percent"
        case 13..<38: return "battery.25percent"
        case 38..<63: return "battery.50percent"
        case 63..<88: return "battery.75percent"
        default: return "battery.100percent"
        }
    }

    var tone: Tone {
        guard let b = battery else { return .neutral }
        if b.charging { return .ok }
        if b.pct >= 0 && b.pct < 15 { return .danger }
        if b.pct >= 0 && b.pct < 30 { return .warn }
        return .neutral
    }

    var body: some View {
        Image(systemName: symbol)
            .symbolRenderingMode(.hierarchical)
            .foregroundStyle(tone == .neutral ? Color.kmText : tone.color)
            .accessibilityHidden(true)
    }
}

extension Battery {
    var label: String {
        if pct >= 0 { return charging ? L("%d%% · ładowanie", pct) : L("%d%%", pct) }
        return L("%d mV", mv)
    }
}

// MARK: - Komunikat błędu

struct ErrorBanner: View {
    let message: String
    var retry: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(Color.kmWarn)
                .accessibilityHidden(true)
            Text(message).font(.callout).frame(maxWidth: .infinity, alignment: .leading)
            if let retry {
                Button("Ponów", action: retry).buttonStyle(.bordered).tint(.kmLime).controlSize(.small)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.kmWarn.opacity(0.12), in: RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous).strokeBorder(Color.kmWarn.opacity(0.25)))
        .accessibilityElement(children: .combine)
    }
}

/// Pasek postępu w barwach marki.
struct KMProgress: View {
    let value: Double
    var body: some View {
        let v = min(max(value, 0), 1)
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.kmCardHigh)
                Capsule().fill(Color.kmSignal)
                    .frame(width: max(8, g.size.width * v))
                    .kmAnimation(.smooth, value: v)
            }
        }
        .frame(height: 8)
        .accessibilityElement()
        .accessibilityLabel(L("Postęp"))
        .accessibilityValue(Text(L("%d%%", Int((value * 100).rounded()))))
    }
}

/// Stan „ładowanie / brak danych” w listach.
struct LoadingRow: View {
    var text: String = L("Wczytywanie…")
    var body: some View {
        HStack(spacing: 10) {
            ProgressView().tint(.kmLime)
            Text(text).foregroundStyle(Color.kmMuted)
        }
        .frame(maxWidth: .infinity, alignment: .center)
        .padding(.vertical, 8)
    }
}

/// Znak marki (logo z kalkmate.pl) na limonkowym kafelku — ten sam motyw co AppIcon.
struct KalkMateMark: View {
    var size: CGFloat = 96

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.26, style: .continuous)
            .fill(Color.kmSignal)
            .overlay {
                Image("Logo")
                    .renderingMode(.template)
                    .resizable()
                    .scaledToFit()
                    .foregroundStyle(Color.kmInk)
                    .padding(size * 0.17)
            }
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

// MARK: - Ikona w kafelku (wiersze list, karty)

struct IconBadge: View {
    let symbol: String
    var tint: Color = .kmLime
    var filled = false
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 30

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: side * 0.5, weight: .semibold))
            .symbolRenderingMode(.hierarchical)
            .foregroundStyle(filled ? Color.kmInk : tint)
            .frame(width: side, height: side)
            .background(filled ? Color.kmSignal : tint.opacity(0.14),
                        in: RoundedRectangle(cornerRadius: side * 0.3, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Wiersz listy: ikona w kafelku + tytuł (zamiast gołego `Label`).
struct KMRowLabel: View {
    let title: LocalizedStringKey
    let symbol: String
    var tint: Color = .kmLime
    var subtitle: String?

    var body: some View {
        HStack(spacing: 12) {
            IconBadge(symbol: symbol, tint: tint)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).foregroundStyle(Color.kmText)
                if let subtitle { Text(verbatim: subtitle).font(.caption).foregroundStyle(Color.kmMuted) }
            }
        }
        .padding(.vertical, 2)
    }
}

// MARK: - Kropka stanu (pulsuje, gdy coś trwa — poza „Ogranicz ruch”)

struct StatusDot: View {
    var tone: Tone
    var pulsing = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase = false

    var body: some View {
        Circle()
            .fill(tone.color)
            .frame(width: 8, height: 8)
            .background {
                if pulsing && !reduceMotion {
                    Circle().fill(tone.color.opacity(0.45))
                        .scaleEffect(phase ? 2.6 : 1)
                        .opacity(phase ? 0 : 1)
                }
            }
            .onAppear {
                guard pulsing && !reduceMotion else { return }
                withAnimation(.easeOut(duration: 1.4).repeatForever(autoreverses: false)) { phase = true }
            }
            .accessibilityHidden(true)
    }
}

// MARK: - Pusty stan / ładowanie / błąd

struct KMEmptyState: View {
    let symbol: String
    let title: String
    var text: String?
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(Color.kmLime)
                .frame(width: 68, height: 68)
                .background(Color.kmLime.opacity(0.12), in: Circle())
                .accessibilityHidden(true)
            Text(verbatim: title).font(.kmTitle3).multilineTextAlignment(.center)
            if let text {
                Text(verbatim: text).font(.callout).foregroundStyle(Color.kmMuted).multilineTextAlignment(.center)
            }
            if let actionTitle, let action {
                Button(actionTitle, action: action).buttonStyle(.kmPrimary).padding(.top, 4).frame(maxWidth: 280)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 20)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Ekran OLED kalkulatora (ilustracje: parowanie, karta urządzenia)

/// Stylizowany wyświetlacz 256×64 (proporcje 4:1): ciemne szkło, limonkowe piksele, delikatna poświata.
struct OLEDScreen<Content: View>: View {
    var aspect: CGFloat = 4
    @ViewBuilder var content: Content

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(Color.black)
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(LinearGradient(colors: [Color.white.opacity(0.07), .clear], startPoint: .top, endPoint: .center))
            content
                .foregroundStyle(Color.kmSignal)
                .shadow(color: Color.kmSignal.opacity(0.55), radius: 6)
                .padding(.horizontal, 10)
        }
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Color.white.opacity(0.12)))
        .aspectRatio(aspect, contentMode: .fit)
    }
}

// MARK: - Pierścień postępu

struct ProgressRing: View {
    let value: Double
    var lineWidth: CGFloat = 12
    var tint: Color = .kmSignal

    var body: some View {
        ZStack {
            Circle().stroke(Color.kmCardHigh, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(max(value, 0), 1))
                .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .kmAnimation(.smooth, value: value)
        }
        .accessibilityElement()
        .accessibilityValue(Text(L("%d%%", Int((value * 100).rounded()))))
    }
}

/// Stopka sekcji listy w kolorze `kmMuted` (systemowa szarość w trybie jasnym ma < 4,5:1 na papierze).
struct KMFooter<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content.foregroundStyle(Color.kmMuted)
    }
}

/// Nagłówek sekcji listy w kolorze `kmMuted` (kontrast ≥ 4,5:1 także w trybie jasnym).
struct KMHeader<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content.foregroundStyle(Color.kmMuted)
    }
}
