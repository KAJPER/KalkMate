import SwiftUI
import UIKit

/// Dodawanie kalkulatora: instrukcja → skan (tylko tryb PAIRING) → dialog iOS z kodem z OLED → gotowe.
struct PairingView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    content
                }
                .padding(20)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .navigationTitle("Dodaj kalkulator")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zamknij") { model.endPairing() }
                }
            }
        }
        .interactiveDismissDisabled(isBusy)
    }

    private var isBusy: Bool {
        switch model.pairing {
        case .connecting?, .enterCode?: return true
        default: return false
        }
    }

    @ViewBuilder
    private var content: some View {
        switch model.pairing ?? .instructions {
        case .instructions:
            instructions
        case .scanning:
            scanning
        case .connecting(let name):
            progress(title: L("Łączenie z %@…", name), text: L("Trzymaj telefon blisko kalkulatora."))
        case .enterCode(let name):
            enterCode(name)
        case .success(let name):
            success(name)
        case .failed(let msg):
            failed(msg)
        }
    }

    private var instructions: some View {
        VStack(alignment: .leading, spacing: 18) {
            Step(n: 1, text: "Na kalkulatorze wpisz kod AI i otwórz **Ustawienia → Telefon → Połącz z telefonem**.")
            Step(n: 2, text: "Kalkulator pokaże swoją nazwę, np. **KalkMate-3B94**, i będzie czekał 2 minuty.")
            Step(n: 3, text: "Wybierz go na liście, a potem wpisz w okienku iOS **6-cyfrowy kod z ekranu kalkulatora**.")
            SecurityNote()
            if model.radio == .poweredOff {
                ErrorBanner(message: L("Włącz Bluetooth w Centrum sterowania."))
            } else if model.radio == .unauthorized {
                ErrorBanner(message: L("Zezwól aplikacji KalkMate na Bluetooth w Ustawieniach iOS."))
            }
            Button("Szukaj kalkulatora") { model.startScan() }
                .buttonStyle(.kmPrimary)
                .disabled(model.radio == .poweredOff || model.radio == .unauthorized)
        }
    }

    private var scanning: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                ProgressView().tint(.kmLime)
                Text("Szukam kalkulatorów w trybie parowania…").foregroundStyle(Color.kmMuted)
            }
            if model.discovered.isEmpty {
                Text("Nic nie widać? Sprawdź, czy kalkulator pokazuje ekran „Parowanie z telefonem”.")
                    .font(.footnote)
                    .foregroundStyle(Color.kmMuted)
            }
            ForEach(model.discovered) { calc in
                Button {
                    model.pick(calc)
                } label: {
                    HStack(spacing: 14) {
                        KalkMateMark(size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: calc.name).font(.headline).foregroundStyle(.white)
                            Text(signal(calc.rssi)).font(.caption).foregroundStyle(Color.kmMuted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(Color.kmMuted)
                    }
                    .kmCard(padding: 14)
                }
                .accessibilityLabel(L("Połącz z %@", calc.name))
            }
        }
    }

    private func signal(_ rssi: Int) -> String {
        rssi > -60 ? L("Bardzo blisko") : rssi > -75 ? L("W pobliżu") : L("Daleko — podejdź bliżej")
    }

    private func enterCode(_ name: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Wpisz kod z kalkulatora").font(.title2.bold())
            Text("iOS pokaże okienko „Prośba o parowanie Bluetooth”. Przepisz do niego 6 cyfr widocznych na ekranie **\(name)**. Masz na to 30 sekund.")
                .foregroundStyle(Color.kmMuted)
            HStack(spacing: 8) {
                ForEach(Array("042 917".enumerated()), id: \.offset) { _, ch in
                    Text(String(ch))
                        .font(.system(.title, design: .monospaced).weight(.bold))
                        .foregroundStyle(ch == " " ? .clear : Color.kmLime)
                        .frame(width: ch == " " ? 8 : 34, height: 48)
                        .background(ch == " " ? Color.clear : Color.kmCardHigh, in: RoundedRectangle(cornerRadius: 8))
                }
            }
            .accessibilityHidden(true)
            Text("Przykład — Twój kod będzie inny.").font(.caption).foregroundStyle(Color.kmMuted)
            SecurityNote()
            HStack(spacing: 10) {
                ProgressView().tint(.kmLime)
                Text("Czekam na zakończenie parowania…").foregroundStyle(Color.kmMuted)
            }
        }
    }

    private func success(_ name: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 56))
                .foregroundStyle(Color.kmLime)
                .accessibilityHidden(true)
            Text(L("Sparowano z %@", name)).font(.title2.bold())
            Text("Kalkulator połączy się sam, gdy będzie w trybie AI i w zasięgu telefonu.")
                .foregroundStyle(Color.kmMuted)
            Button("Gotowe") { model.endPairing() }
                .buttonStyle(.kmPrimary)
            if !model.account.isSignedIn {
                // Konto: zamówienia, saldo tokenów AI i historia z kalkulatora w telefonie.
                Text("Masz konto KalkMate? Zaloguj się, żeby w aplikacji widzieć saldo tokenów AI, zamówienia i historię rozwiązań.")
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
                Button("Zaloguj się do konta") {
                    model.endPairing()
                    let account = model.account
                    Task {
                        try? await Task.sleep(nanoseconds: 600_000_000) // arkusz parowania musi się zamknąć
                        account.showSignIn = true
                    }
                }
                .buttonStyle(.kmSecondary)
            }
        }
    }

    private func failed(_ msg: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            ErrorBanner(message: msg)
            ForgetDeviceHelp()
            Button("Spróbuj ponownie") { model.beginPairing() }
                .buttonStyle(.kmPrimary)
        }
    }

    private func progress(title: String, text: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            ProgressView().tint(.kmLime).controlSize(.large)
            Text(title).font(.title3.bold())
            Text(text).foregroundStyle(Color.kmMuted)
        }
    }
}

private struct Step: View {
    let n: Int
    let text: LocalizedStringKey
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(verbatim: "\(n)")
                .font(.headline)
                .foregroundStyle(.black)
                .frame(width: 28, height: 28)
                .background(Color.kmLime, in: Circle())
                .accessibilityHidden(true)
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Ostrzeżenie przed atakiem „method confusion” (Z2).
struct SecurityNote: View {
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "lock.shield").foregroundStyle(Color.kmLime).accessibilityHidden(true)
            Text("Telefon poprosi o **wpisanie** kodu z ekranu kalkulatora. Jeśli prosi tylko o potwierdzenie liczby — przerwij.")
                .font(.footnote)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.kmLime.opacity(0.08), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Instrukcja „Zapomnij to urządzenie” — iOS nie pozwala aplikacji usunąć bondu (4.3, 15.1).
struct ForgetDeviceHelp: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Jeśli kalkulator był zresetowany lub usunął ten telefon:").font(.subheadline.bold())
            Text("1. Otwórz **Ustawienia → Bluetooth** na iPhonie.")
            Text("2. Stuknij ⓘ przy **KalkMate-XXXX** i wybierz **Zapomnij to urządzenie**.")
            Text("3. Na kalkulatorze ponownie wybierz **Połącz z telefonem**.")
            Button("Otwórz Ustawienia") {
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }
            .buttonStyle(.bordered)
            .tint(.kmLime)
            .padding(.top, 4)
        }
        .font(.footnote)
        .kmCard(padding: 14)
    }
}
