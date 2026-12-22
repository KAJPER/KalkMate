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
                .kmAnimation(.smooth, value: stepIndex)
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
        .sensoryFeedback(trigger: model.pairing) { _, new in
            switch new {
            case .success?: return .success
            case .failed?: return .error
            case .enterCode?: return .impact(weight: .medium)
            default: return nil
            }
        }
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

    /// Etap 1–3 (instrukcja → wybór → kod) do paska postępu.
    private var stepIndex: Int {
        switch model.pairing ?? .instructions {
        case .instructions, .failed: return 0
        case .scanning, .connecting: return 1
        case .enterCode: return 2
        case .success: return 3
        }
    }

    private var instructions: some View {
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            CalculatorIllustration(keys: false) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Ustawienia › WiFi i konto › Telefon").font(.system(size: 12, weight: .regular, design: .monospaced)).opacity(0.7)
                    Text("▸ Połącz z telefonem").font(.system(size: 16, weight: .semibold, design: .monospaced))
                }
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxWidth: 360)
            .frame(maxWidth: .infinity)
            VStack(alignment: .leading, spacing: 0) {
                Step(n: 1, symbol: "keyboard", text: "Na kalkulatorze wpisz kod AI. Gdy zapyta **„Połączyć z telefonem?”**, naciśnij **OK**. Nie pyta? Otwórz Ustawienia → WiFi i konto → Telefon → Połącz z telefonem.")
                Divider().overlay(Color.kmStroke).padding(.leading, 56)
                Step(n: 2, symbol: "dot.radiowaves.left.and.right", text: "Kalkulator pokaże swoją nazwę, np. **KalkMate-3B94**, i będzie czekał 2 minuty.")
                Divider().overlay(Color.kmStroke).padding(.leading, 56)
                Step(n: 3, symbol: "number", text: "Wybierz go na liście, a potem wpisz w okienku iOS **6-cyfrowy kod z ekranu kalkulatora**.")
            }
            .kmCard(padding: 4)
            SecurityNote()
            if model.radio == .poweredOff {
                ErrorBanner(message: L("Włącz Bluetooth w Centrum sterowania."))
            } else if model.radio == .unauthorized {
                ErrorBanner(message: L("Zezwól aplikacji KalkMate na Bluetooth w Ustawieniach iOS."))
            }
            Button {
                model.startScan()
            } label: {
                Label("Szukaj kalkulatora", systemImage: "magnifyingglass")
            }
            .buttonStyle(.kmPrimary)
            .disabled(model.radio == .poweredOff || model.radio == .unauthorized)
        }
    }

    private var scanning: some View {
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            VStack(spacing: 14) {
                RadarPulse()
                Text("Szukam kalkulatorów w trybie parowania…")
                    .font(.headline)
                    .multilineTextAlignment(.center)
                if model.discovered.isEmpty {
                    Text("Nic nie widać? Sprawdź, czy kalkulator pokazuje ekran „Parowanie z telefonem”.")
                        .font(.footnote)
                        .foregroundStyle(Color.kmMuted)
                        .multilineTextAlignment(.center)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            if !model.discovered.isEmpty {
                Eyebrow(text: L("Znalezione kalkulatory"), color: .kmMuted)
            }
            ForEach(model.discovered) { calc in
                Button {
                    model.pick(calc)
                } label: {
                    HStack(spacing: 14) {
                        KalkMateMark(size: 44)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: calc.name).font(.headline).foregroundStyle(Color.kmText)
                            HStack(spacing: 6) {
                                BLESignalBars(rssi: calc.rssi)
                                Text(signal(calc.rssi)).font(.caption).foregroundStyle(Color.kmMuted)
                            }
                        }
                        Spacer(minLength: 8)
                        Text("Połącz")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.kmInk)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(Color.kmSignal, in: Capsule())
                    }
                    .kmCard(padding: 14)
                }
                .buttonStyle(.kmTile)
                .accessibilityLabel(L("Połącz z %@", calc.name))
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .kmAnimation(value: model.discovered.count)
    }

    private func signal(_ rssi: Int) -> String {
        rssi > -60 ? L("Bardzo blisko") : rssi > -75 ? L("W pobliżu") : L("Daleko — podejdź bliżej")
    }

    private func enterCode(_ name: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            VStack(alignment: .leading, spacing: 8) {
                Text("Wpisz kod z kalkulatora").font(.kmTitle2)
                Text("iOS pokaże okienko „Prośba o parowanie Bluetooth”. Przepisz do niego 6 cyfr widocznych na ekranie **\(name)**. Masz na to 30 sekund.")
                    .foregroundStyle(Color.kmMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Kod pokazuje wyłącznie OLED kalkulatora — tu tylko przykład, jak wygląda.
            VStack(spacing: 10) {
                CalculatorIllustration(keys: false) {
                    VStack(spacing: 2) {
                        Text("Kod parowania").font(.system(size: 11, design: .monospaced)).opacity(0.7)
                        Text(verbatim: "042 917")
                            .font(.system(size: 34, weight: .bold, design: .monospaced))
                            .tracking(4)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .frame(maxWidth: .infinity)
                }
                Image(systemName: "arrow.down")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Color.kmLime)
                SystemDialogMock(name: name)
            }
            .frame(maxWidth: 360)
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(L("Przykład — Twój kod będzie inny."))
            Text("Przykład — Twój kod będzie inny.").font(.caption).foregroundStyle(Color.kmMuted)
                .frame(maxWidth: .infinity)
                .accessibilityHidden(true)
            SecurityNote()
            HStack(spacing: 10) {
                ProgressView().tint(.kmLime)
                Text("Czekam na zakończenie parowania…").foregroundStyle(Color.kmMuted)
            }
        }
    }

    private func success(_ name: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            SuccessBadge()
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
            Text(L("Sparowano z %@", name)).font(.kmTitle2)
                .frame(maxWidth: .infinity)
                .multilineTextAlignment(.center)
            Text("Kalkulator połączy się sam, gdy będzie w trybie AI i w zasięgu telefonu.")
                .foregroundStyle(Color.kmMuted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
            Button("Gotowe") { model.endPairing() }
                .buttonStyle(.kmPrimary)
            if !model.account.isSignedIn {
                // Konto: zamówienia, saldo tokenów AI i historia z kalkulatora w telefonie.
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .top, spacing: 12) {
                        IconBadge(symbol: "person.crop.circle")
                        Text("Masz konto KalkMate? Zaloguj się, żeby w aplikacji widzieć saldo tokenów AI, zamówienia i historię rozwiązań.")
                            .font(.callout)
                            .foregroundStyle(Color.kmMuted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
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
                .kmCard()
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
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            VStack(spacing: 14) {
                LinkIllustration()
                ProgressView().tint(.kmLime).controlSize(.large)
                Text(title).font(.kmTitle3).multilineTextAlignment(.center)
                Text(text).foregroundStyle(Color.kmMuted).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .kmCard(padding: 24)
        }
    }
}

/// Pasek kroków parowania: Przygotuj → Wybierz → Wpisz kod.
private struct PairingProgress: View {
    let step: Int

    var body: some View {
        let titles = [L("Przygotuj"), L("Wybierz"), L("Wpisz kod")]
        HStack(spacing: 6) {
            ForEach(0..<3, id: \.self) { i in
                VStack(alignment: .leading, spacing: 6) {
                    Capsule()
                        .fill(i <= step ? Color.kmLime : Color.kmCardHigh)
                        .frame(height: 5)
                    Text(verbatim: titles[i])
                        .font(.caption.weight(i == min(step, 2) ? .semibold : .regular))
                        .foregroundStyle(i <= step ? Color.kmText : Color.kmMuted)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .kmAnimation(value: step)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Krok %d z 3: %@", min(step, 2) + 1, titles[min(step, 2)]))
    }
}

/// Siła sygnału jako 3 kreski.
private struct BLESignalBars: View {
    let rssi: Int
    var body: some View {
        let level = rssi > -60 ? 3 : rssi > -75 ? 2 : 1
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(1...3, id: \.self) { i in
                RoundedRectangle(cornerRadius: 1)
                    .fill(i <= level ? Color.kmLime : Color.kmStroke)
                    .frame(width: 3, height: CGFloat(3 + i * 3))
            }
        }
        .accessibilityHidden(true)
    }
}

/// Rozchodzące się fale wokół znaku (wyszukiwanie). Bez animacji przy „Ogranicz ruch”.
private struct RadarPulse: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var go = false

    var body: some View {
        ZStack {
            ForEach(0..<3, id: \.self) { i in
                Circle()
                    .strokeBorder(Color.kmLime.opacity(0.5), lineWidth: 1.5)
                    .scaleEffect(reduceMotion ? 0.55 + 0.22 * Double(i) : (go ? 1 : 0.35))
                    .opacity(reduceMotion ? 0.6 - 0.18 * Double(i) : (go ? 0 : 0.9))
                    .animation(reduceMotion ? nil : .easeOut(duration: 2.2).repeatForever(autoreverses: false)
                        .delay(Double(i) * 0.7), value: go)
            }
            KalkMateMark(size: 52)
        }
        .frame(width: 150, height: 150)
        .onAppear { go = true }
        .accessibilityHidden(true)
    }
}

/// Uproszczony obraz systemowego okienka iOS z polem na kod (instrukcja, nie prawdziwy dialog).
private struct SystemDialogMock: View {
    let name: String

    var body: some View {
        VStack(spacing: 8) {
            Text("Prośba o parowanie Bluetooth").font(.subheadline.weight(.semibold))
                .multilineTextAlignment(.center)
            Text(verbatim: name).font(.caption).foregroundStyle(Color.kmMuted)
            HStack(spacing: 6) {
                ForEach(Array("042917".enumerated()), id: \.offset) { _, ch in
                    Text(String(ch))
                        .font(.system(.title3, design: .monospaced).weight(.semibold))
                        .frame(width: 30, height: 38)
                        .background(Color.kmCardHigh, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Color.kmMuted.opacity(0.45)))
                }
            }
            .padding(.top, 2)
        }
        .padding(16)
        .frame(maxWidth: .infinity)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.kmStroke))
    }
}

/// Animowany znacznik sukcesu (odbicie symbolu; statyczny przy „Ogranicz ruch”).
private struct SuccessBadge: View {
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Image(systemName: "checkmark")
            .font(.system(size: 44, weight: .bold))
            .foregroundStyle(Color.kmInk)
            .frame(width: 96, height: 96)
            .background(Color.kmSignal, in: Circle())
            .background(Circle().fill(Color.kmSignal.opacity(0.25)).padding(-14))
            .scaleEffect(shown || reduceMotion ? 1 : 0.6)
            .opacity(shown || reduceMotion ? 1 : 0)
            .onAppear { withAnimation(.spring(response: 0.45, dampingFraction: 0.6)) { shown = true } }
            .accessibilityHidden(true)
    }
}

private struct Step: View {
    let n: Int
    let symbol: String
    let text: LocalizedStringKey

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Text(verbatim: "\(n)")
                .font(.headline)
                .foregroundStyle(Color.kmInk)
                .frame(width: 30, height: 30)
                .background(Color.kmSignal, in: Circle())
                .accessibilityHidden(true)
            Text(text)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: symbol)
                .foregroundStyle(Color.kmMuted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 14)
        .accessibilityElement(children: .combine)
    }
}

/// Ostrzeżenie przed atakiem „method confusion” (Z2).
struct SecurityNote: View {
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "lock.shield.fill").font(.title3).foregroundStyle(Color.kmLime).accessibilityHidden(true)
            Text("Telefon poprosi o **wpisanie** kodu z ekranu kalkulatora. Jeśli prosi tylko o potwierdzenie liczby — przerwij.")
                .font(.footnote)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.kmLime.opacity(0.10), in: RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous).strokeBorder(Color.kmLime.opacity(0.22)))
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
