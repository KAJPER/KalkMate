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
        HStack(spacing: 8) {
            Image(systemName: symbol)
                .foregroundStyle(Color.kmLime)
                .accessibilityHidden(true)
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
                .foregroundStyle(tone == .neutral ? Color.white : tone.color)
                .multilineTextAlignment(typeSize.isAccessibilitySize ? .leading : .trailing)
        }
        .font(.subheadline)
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
            .foregroundStyle(tone == .neutral ? Color.white : tone.color)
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
        .padding(12)
        .background(Color.kmWarn.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Pasek postępu w barwach marki.
struct KMProgress: View {
    let value: Double
    var body: some View {
        ProgressView(value: min(max(value, 0), 1))
            .tint(.kmLime)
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

/// Ikona aplikacji narysowana wektorowo (ekran powitalny) — ten sam motyw co AppIcon.
struct KalkMateMark: View {
    var size: CGFloat = 96
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
                .fill(Color.kmLime)
            VStack(spacing: size * 0.06) {
                RoundedRectangle(cornerRadius: size * 0.05, style: .continuous)
                    .fill(Color.kmBackground)
                    .frame(width: size * 0.62, height: size * 0.2)
                    .overlay(alignment: .trailing) {
                        Text("AI").font(.system(size: size * 0.11, weight: .heavy, design: .rounded))
                            .foregroundStyle(Color.kmLime).padding(.trailing, size * 0.05)
                    }
                Grid(horizontalSpacing: size * 0.05, verticalSpacing: size * 0.05) {
                    ForEach(0..<2, id: \.self) { _ in
                        GridRow {
                            ForEach(0..<3, id: \.self) { _ in
                                RoundedRectangle(cornerRadius: size * 0.03, style: .continuous)
                                    .fill(Color.kmBackground)
                                    .frame(width: size * 0.17, height: size * 0.12)
                            }
                        }
                    }
                }
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
