import SwiftUI

struct WelcomeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false
    let switchDemo: (Bool) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                hero
                    .padding(.top, 8)
                VStack(alignment: .leading, spacing: 12) {
                    Eyebrow(text: L("Kalkulator AI do matury"))
                    (Text("Twój KalkMate") + Text(verbatim: " ")
                        + Text("w telefonie").italic().foregroundColor(.kmLime))
                        .font(.system(.largeTitle, design: .serif).weight(.semibold))
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    Text("Połącz kalkulator z iPhone'em przez Bluetooth.")
                        .font(.title3)
                        .foregroundStyle(Color.kmMuted)
                }
                .opacity(appeared ? 1 : 0)
                .offset(y: appeared || reduceMotion ? 0 : 12)

                VStack(spacing: 0) {
                    Feature(symbol: "antenna.radiowaves.left.and.right", title: "Internet przez telefon",
                            text: "Brak Wi-Fi? Kalkulator wyśle zadanie przez internet telefonu — zaszyfrowane od kalkulatora aż do serwera.")
                    Divider().overlay(Color.kmStroke).padding(.leading, 58)
                    Feature(symbol: "slider.horizontal.3", title: "Ustawienia z telefonu",
                            text: "Jasność, język, uśpienie, sieci Wi-Fi i kod AI bez wpisywania na klawiaturze.")
                    Divider().overlay(Color.kmStroke).padding(.leading, 58)
                    Feature(symbol: "book.closed", title: "Historia i notatki",
                            text: "Przeglądaj rozwiązania ze wzorami i edytuj notatki na dużym ekranie.")
                    Divider().overlay(Color.kmStroke).padding(.leading, 58)
                    Feature(symbol: "arrow.down.circle", title: "Aktualizacja przez telefon",
                            text: "Nowe oprogramowanie także bez Wi-Fi — z kontrolą podpisu w kalkulatorze.")
                }
                .kmCard(padding: 4)
                .opacity(appeared ? 1 : 0)
                .offset(y: appeared || reduceMotion ? 0 : 18)

                if !model.demo {
                    Button("Wypróbuj bez kalkulatora") { switchDemo(true) }
                        .buttonStyle(.kmSecondary)
                }
                Label("Kalkulator musi mieć oprogramowanie 3.0.0 lub nowsze.", systemImage: "info.circle")
                    .font(.footnote)
                    .foregroundStyle(Color.kmMuted)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        // Główne akcje zawsze widoczne (mały iPhone, duży tekst) — przypięte na dole.
        .safeAreaInset(edge: .bottom, spacing: 0) { actionBar }
        .onAppear {
            if reduceMotion { appeared = true } else { withAnimation(.smooth(duration: 0.6).delay(0.1)) { appeared = true } }
        }
    }

    private var actionBar: some View {
        VStack(spacing: 6) {
            Button {
                model.beginPairing()
            } label: {
                Label("Dodaj kalkulator", systemImage: "plus.circle.fill")
            }
            .buttonStyle(.kmPrimary)
            Button {
                if model.account.isSignedIn { model.account.showAccount = true } else { model.account.showSignIn = true }
            } label: {
                Label(model.account.isSignedIn ? L("Moje konto KalkMate") : L("Zaloguj się do konta KalkMate"),
                      systemImage: "person.crop.circle")
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .font(.callout.weight(.semibold))
            .tint(.kmLime)
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
        .padding(.bottom, 4)
        .background {
            Color.kmBackground
                .overlay(alignment: .top) { Rectangle().fill(Color.kmStroke).frame(height: 1) }
                .ignoresSafeArea(edges: .bottom)
        }
    }

    /// Kalkulator z zadaniem na OLED i znak marki — „okładka” jak na kalkmate.pl.
    private var hero: some View {
        ZStack(alignment: .topLeading) {
            HeroBackground(glow: 0.32)
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    KalkMateMark(size: 30)
                    Text(verbatim: "KalkMate")
                        .font(.system(.title3, design: .serif).weight(.semibold))
                        .foregroundStyle(Color.white)
                        .lineLimit(1)
                        .fixedSize()
                    Spacer(minLength: 0)
                    HStack(spacing: 6) {
                        Image(systemName: "iphone")
                        Image(systemName: "arrow.left.and.right")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(Color.kmSignal)
                        Image(systemName: "candybarphone")
                    }
                    .font(.callout)
                    .foregroundStyle(Color.white.opacity(0.75))
                }
                CalculatorIllustration {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: "x² − 5x + 6 = 0")
                            .font(.system(size: 15, weight: .medium, design: .monospaced))
                        Text(verbatim: "Δ = 1   ⇒   x = 2 ∨ x = 3")
                            .font(.system(size: 13, weight: .regular, design: .monospaced))
                            .opacity(0.8)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxWidth: 300)
                .frame(maxWidth: .infinity)
            }
            .padding(14)
        }
        // Ilustracja (ukryta dla VoiceOver) — nie rośnie z Dynamic Type ponad rozmiar, w którym się mieści.
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .scaleEffect(appeared || reduceMotion ? 1 : 0.97)
        .opacity(appeared ? 1 : 0)
        .accessibilityHidden(true)
    }
}

private struct Feature: View {
    let symbol: String
    let title: LocalizedStringKey
    let text: LocalizedStringKey

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            IconBadge(symbol: symbol)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.kmMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 14)
        .accessibilityElement(children: .combine)
    }
}
