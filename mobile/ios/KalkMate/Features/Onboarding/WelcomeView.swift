import SwiftUI

struct WelcomeView: View {
    @Environment(AppModel.self) private var model
    let switchDemo: (Bool) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                KalkMateMark(size: 88)
                    .padding(.top, 40)
                VStack(alignment: .leading, spacing: 10) {
                    Text("Twój KalkMate w telefonie")
                        .font(.largeTitle.bold())
                    Text("Połącz kalkulator z iPhone'em przez Bluetooth.")
                        .font(.title3)
                        .foregroundStyle(Color.kmMuted)
                }
                VStack(alignment: .leading, spacing: 18) {
                    Feature(symbol: "antenna.radiowaves.left.and.right", title: "Internet przez telefon",
                            text: "Brak Wi-Fi? Kalkulator wyśle zadanie przez internet telefonu — zaszyfrowane od kalkulatora aż do serwera.")
                    Feature(symbol: "slider.horizontal.3", title: "Ustawienia z telefonu",
                            text: "Jasność, język, uśpienie, sieci Wi-Fi i kod AI bez wpisywania na klawiaturze.")
                    Feature(symbol: "book.closed", title: "Historia i notatki",
                            text: "Przeglądaj rozwiązania ze wzorami i edytuj notatki na dużym ekranie.")
                    Feature(symbol: "arrow.down.circle", title: "Aktualizacja przez telefon",
                            text: "Nowe oprogramowanie także bez Wi-Fi — z kontrolą podpisu w kalkulatorze.")
                }
                VStack(spacing: 12) {
                    Button("Dodaj kalkulator") { model.beginPairing() }
                        .buttonStyle(.kmPrimary)
                    if !model.demo {
                        Button("Wypróbuj bez kalkulatora") { switchDemo(true) }
                            .buttonStyle(.kmSecondary)
                    }
                    Button {
                        if model.account.isSignedIn { model.account.showAccount = true } else { model.account.showSignIn = true }
                    } label: {
                        Label(model.account.isSignedIn ? L("Moje konto KalkMate") : L("Zaloguj się do konta KalkMate"),
                              systemImage: "person.crop.circle")
                    }
                    .font(.callout.weight(.semibold))
                    .tint(.kmLime)
                    .padding(.top, 4)
                }
                .padding(.top, 8)
                Text("Kalkulator musi mieć oprogramowanie 3.0.0 lub nowsze.")
                    .font(.footnote)
                    .foregroundStyle(Color.kmMuted)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .background(Color.kmBackground.ignoresSafeArea())
    }
}

private struct Feature: View {
    let symbol: String
    let title: LocalizedStringKey
    let text: LocalizedStringKey

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: symbol)
                .font(.title3)
                .foregroundStyle(Color.kmLime)
                .frame(width: 32)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.kmMuted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
