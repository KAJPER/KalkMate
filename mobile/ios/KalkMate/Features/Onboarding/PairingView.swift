import SwiftUI
import UIKit

/// Dodawanie kalkulatora: instrukcja → skan (tylko tryb PAIRING) → dialog iOS z kodem z OLED → gotowe.
struct PairingView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// Przygotowanie kalkulatora: `false` = film „Włącz”, `true` = film „Wpisz kod AI”.
    @State private var poweredOn = false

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
            // Główna akcja zawsze widoczna (mały iPhone, duży tekst).
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if (model.pairing ?? .instructions) == .instructions { instructionsBar }
            }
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
            FilmLoop(name: poweredOn ? "film_kod_ai" : "film_wlaczanie")
                .id(poweredOn)
                .frame(maxWidth: 380)
                .frame(maxWidth: .infinity)
            if poweredOn {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Wpisz kod AI na kalkulatorze").font(.kmTitle2)
                        .accessibilityAddTraits(.isHeader)
                    Text("To kod podany w zamówieniu albo fabryczny **1111**. Gdy kalkulator zapyta o telefon, naciśnij **5** (OK).")
                        .foregroundStyle(Color.kmMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Help(title: "Kalkulator nie pyta o telefon?",
                     text: "Otwórz na nim Ustawienia → WiFi i konto → Telefon → Połącz z telefonem. Nie ma takiej pozycji? Kalkulator potrzebuje oprogramowania 3.0.0 lub nowszego.")
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Włącz kalkulator").font(.kmTitle2)
                        .accessibilityAddTraits(.isHeader)
                    Text("Przesuń w prawo suwak **F 5/4 CUT** nad klawiszem MC. Na ekranie pojawi się **0**.")
                        .foregroundStyle(Color.kmMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Help(title: "Nic się nie świeci?",
                     text: "Bateria może być rozładowana. Podłącz ładowarkę USB-C i spróbuj ponownie po kilku minutach. Gniazdo jest pod tylną obudową.",
                     film: .charge, filmLabel: "Zobacz, jak naładować")
            }
            if model.radio == .poweredOff {
                ErrorBanner(message: L("Włącz Bluetooth w Centrum sterowania."))
            } else if model.radio == .unauthorized {
                ErrorBanner(message: L("Zezwól aplikacji KalkMate na Bluetooth w Ustawieniach iOS."))
            }
        }
        .kmAnimation(.smooth, value: poweredOn)
    }

    private var instructionsBar: some View {
        VStack(spacing: 4) {
            if poweredOn {
                Button {
                    model.startScan()
                } label: {
                    Label("Szukaj kalkulatora", systemImage: "magnifyingglass")
                }
                .buttonStyle(.kmPrimary)
                .disabled(model.radio == .poweredOff || model.radio == .unauthorized)
                Button { poweredOn = false } label: {
                    Text("Wstecz").frame(maxWidth: .infinity, minHeight: 44)
                }
                .font(.callout.weight(.semibold))
                .tint(.kmLime)
            } else {
                Button("Dalej") { poweredOn = true }
                    .buttonStyle(.kmPrimary)
            }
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

    private var scanning: some View {
        VStack(alignment: .leading, spacing: 18) {
            PairingProgress(step: stepIndex)
            VStack(spacing: 14) {
                ProgressView().tint(.kmLime).controlSize(.large)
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
            if model.discovered.isEmpty {
                // Okienko iOS zasłoni później ekran z kodem — pokaż zawczasu, co się wydarzy.
                Eyebrow(text: L("Co będzie dalej"), color: .kmMuted)
                FilmLoop(name: "film_parowanie")
                    .frame(maxWidth: 380)
                    .frame(maxWidth: .infinity)
                Text("Wybierzesz kalkulator, a potem przepiszesz do telefonu 6 cyfr z jego ekranu.")
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
                    .fixedSize(horizontal: false, vertical: true)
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
            // Kod pokazuje wyłącznie OLED kalkulatora — w filmie jest tylko przykład.
            FilmLoop(name: "film_parowanie")
                .frame(maxWidth: 380)
                .frame(maxWidth: .infinity)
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

/// Rozwijana podpowiedź pod filmem.
private struct Help: View {
    let title: LocalizedStringKey
    let text: LocalizedStringKey
    var film: HowTo?
    var filmLabel: LocalizedStringKey = ""

    var body: some View {
        DisclosureGroup {
            VStack(alignment: .leading, spacing: 6) {
                Text(text)
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
                    .fixedSize(horizontal: false, vertical: true)
                if let film { HowToLink(item: film, label: filmLabel) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 8)
        } label: {
            Text(title).font(.callout.weight(.semibold)).foregroundStyle(Color.kmText)
                .multilineTextAlignment(.leading)
        }
        .tint(.kmLime)
        .kmCard(padding: 14)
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
