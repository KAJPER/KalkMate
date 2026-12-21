import SwiftUI

// Wspólne drobiazgi ekranów grupy „Sprzedaż” (tylko dla tego katalogu).

// MARK: - Filtry-kapsułki (jak w Zamówieniach)

struct SalesChip<Value: Hashable>: Identifiable {
    var id: Value { value }
    var value: Value
    var label: String
    var count: Int?
}

struct SalesChips<Value: Hashable>: View {
    @Binding var selection: Value
    let chips: [SalesChip<Value>]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chips) { chip in
                    let selected = chip.value == selection
                    Button {
                        selection = chip.value
                    } label: {
                        HStack(spacing: 4) {
                            Text(chip.label)
                            if let n = chip.count {
                                Text(Fmt.int(n)).foregroundStyle(selected ? Color.primary.opacity(0.7) : Color.secondary)
                            }
                        }
                        .font(.subheadline.weight(selected ? .semibold : .regular))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(selected ? Color.accentColor.opacity(0.22) : Color(.secondarySystemGroupedBackground),
                                    in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.vertical, 6)
        }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
    }
}

// MARK: - Okno z jednym polem tekstowym (przedłużenie, powód, notatka…)

struct SalesPrompt: Identifiable {
    let id = UUID()
    var title: String
    var message: String
    var placeholder: String = ""
    var text: String = ""
    var confirm: String
    var destructive = false
    var numeric = false
    var action: @MainActor (String) -> Void
}

private struct SalesPromptModifier: ViewModifier {
    @Binding var prompt: SalesPrompt?
    @State private var text = ""

    func body(content: Content) -> some View {
        content
            .alert(prompt?.title ?? "", isPresented: Binding(get: { prompt != nil }, set: { if !$0 { prompt = nil } }),
                   presenting: prompt) { p in
                TextField(p.placeholder, text: $text)
                    .keyboardType(p.numeric ? .numberPad : .default)
                Button(p.confirm, role: p.destructive ? .destructive : nil) { p.action(text) }
                Button("Anuluj", role: .cancel) {}
            } message: { p in
                Text(p.message)
            }
            .onChange(of: prompt?.id) { _, _ in text = prompt?.text ?? "" }
    }
}

// MARK: - Potwierdzenie akcji

struct SalesConfirm: Identifiable {
    let id = UUID()
    var title: String
    var message: String
    var confirm: String
    var destructive = false
    var action: @MainActor () -> Void
}

private struct SalesConfirmModifier: ViewModifier {
    @Binding var confirm: SalesConfirm?

    func body(content: Content) -> some View {
        content.confirmationDialog(confirm?.title ?? "",
                                   isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }),
                                   titleVisibility: .visible, presenting: confirm) { c in
            Button(c.confirm, role: c.destructive ? .destructive : nil) { c.action() }
            Button("Anuluj", role: .cancel) {}
        } message: { c in
            Text(c.message)
        }
    }
}

extension View {
    func salesPrompt(_ prompt: Binding<SalesPrompt?>) -> some View {
        modifier(SalesPromptModifier(prompt: prompt))
    }

    func salesConfirm(_ confirm: Binding<SalesConfirm?>) -> some View {
        modifier(SalesConfirmModifier(confirm: confirm))
    }
}

// MARK: - Odznaka z krotki (tekst, ton)

extension StatusBadge {
    init(_ pair: (String, Tone), symbol: String? = nil) {
        self.init(text: pair.0, tone: pair.1, symbol: symbol)
    }
}

// MARK: - Kolor z „#RRGGBB” (podgląd banerów)

extension Color {
    init(salesHex hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        let v = UInt32(s, radix: 16) ?? 0xD8FF3D
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

// MARK: - Wiersz ładowania / pustej listy

struct SalesLoadingRow: View {
    var text = "Ładowanie…"
    var body: some View {
        HStack(spacing: 10) {
            Spacer()
            ProgressView()
            Text(text).foregroundStyle(.secondary)
            Spacer()
        }
        .padding(.vertical, 12)
    }
}

/// Wiersz z ikoną i opisem (wskazówka u góry ekranu).
struct SalesHint: View {
    let text: String
    var symbol = "info.circle"
    var tone: Tone = .info

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbol).foregroundStyle(tone.color)
            Text(text).font(.footnote).foregroundStyle(.secondary)
        }
        .padding(.vertical, 2)
    }
}
