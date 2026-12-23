import KMProto
import SwiftUI

/// Odblokowanie sesji kodem AI (`auth.unlock`, 7.3). Kod można zapamiętać wyłącznie w Keychain z biometrią.
struct UnlockView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    /// Ostatni wybór użytkownika — żeby nie włączać go przy każdym odblokowaniu.
    @AppStorage("rememberAICode") private var remember = false
    @State private var hasSaved = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 28, weight: .semibold))
                        .foregroundStyle(Color.kmInk)
                        .frame(width: 64, height: 64)
                        .background(Color.kmSignal, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .symbolEffect(.bounce, value: error)
                        .accessibilityHidden(true)
                    Text("Wpisz kod AI").font(.kmTitle)
                    Text("To ten sam kod, którym na kalkulatorze wchodzisz do trybu AI. Odblokowanie trwa do rozłączenia.")
                        .foregroundStyle(Color.kmMuted)
                    // Nad polem: przycisk pod nim zasłaniała klawiatura.
                    if hasSaved {
                        Button {
                            Task { await useSaved() }
                        } label: {
                            Label("Odblokuj przez Face ID / Touch ID", systemImage: "faceid")
                        }
                        .buttonStyle(.kmSecondary)
                        .disabled(busy || !model.isReady)
                    }
                    SecureField("Kod AI", text: $code)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                        .font(.system(.title2, design: .monospaced).weight(.semibold))
                        .padding(.horizontal, 16)
                        .frame(minHeight: 58)
                        .background(Color.kmCard, in: RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: KMRadius.control, style: .continuous)
                            .strokeBorder(focused ? Color.kmLime.opacity(0.6) : Color.kmStroke, lineWidth: focused ? 1.5 : 1))
                        .focused($focused)
                        .onChange(of: code) { _, v in code = String(v.filter(\.isNumber).prefix(11)) }
                        .accessibilityLabel(L("Kod AI"))
                    if AICodeVault.biometryAvailable && !model.demo {
                        Toggle("Zapamiętaj z Face ID / Touch ID", isOn: $remember)
                            .tint(.kmLime)
                    }
                    if let error { ErrorBanner(message: error) }
                    Button {
                        Task { await submit() }
                    } label: {
                        if busy { ProgressView().tint(Color.kmInk) } else { Text("Odblokuj") }
                    }
                    .buttonStyle(.kmPrimary)
                    .disabled(!Validation.isValidAiCode(code) || busy || !model.isReady)
                    Text("Po 5 błędnych próbach kalkulator blokuje odblokowanie na minutę (i dłużej przy kolejnych).")
                        .font(.footnote)
                        .foregroundStyle(Color.kmMuted)
                    HowToLink(item: .reset, label: "Nie pamiętasz kodu?")
                }
                .padding(20)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
            }
            .task {
                hasSaved = model.hasSavedCode
                if hasSaved, model.isReady { await useSaved() } else if model.demoScreen != "odblokuj" { focused = true }
            }
        }
        .presentationDetents([.large])
        .sensoryFeedback(.error, trigger: error) { _, new in new != nil }
    }

    /// Zapisany kod po Face ID / Touch ID — od razu po otwarciu arkusza albo przyciskiem.
    private func useSaved() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        error = nil
        focused = false
        do {
            try await model.unlockWithBiometrics()
        } catch {
            if case AICodeVault.VaultError.cancelled = error {} else { self.error = ErrorText.describe(error) }
            hasSaved = model.hasSavedCode
            focused = true
        }
    }

    private func submit() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            try await model.unlock(code: code, remember: remember)
            code = ""
        } catch {
            self.error = ErrorText.describe(error)
            code = ""
        }
    }
}
