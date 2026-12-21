import KMProto
import SwiftUI

/// Odblokowanie sesji kodem AI (`auth.unlock`, 7.3). Kod można zapamiętać wyłącznie w Keychain z biometrią.
struct UnlockView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var remember = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Image(systemName: "lock.circle.fill")
                        .font(.system(size: 52))
                        .foregroundStyle(Color.kmLime)
                        .accessibilityHidden(true)
                    Text("Wpisz kod AI").font(.title2.bold())
                    Text("To ten sam kod, którym na kalkulatorze wchodzisz do trybu AI. Odblokowanie trwa do rozłączenia.")
                        .foregroundStyle(Color.kmMuted)
                    SecureField("Kod AI", text: $code)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                        .font(.title2.monospacedDigit())
                        .padding(14)
                        .background(Color.kmCardHigh, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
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
                        if busy { ProgressView().tint(.black) } else { Text("Odblokuj") }
                    }
                    .buttonStyle(.kmPrimary)
                    .disabled(!Validation.isValidAiCode(code) || busy || !model.isReady)
                    if model.hasSavedCode {
                        Button {
                            Task {
                                do { try await model.unlockWithBiometrics() } catch { self.error = ErrorText.describe(error) }
                            }
                        } label: {
                            Label("Użyj zapisanego kodu", systemImage: "faceid")
                        }
                        .buttonStyle(.kmSecondary)
                    }
                    Text("Po 5 błędnych próbach kalkulator blokuje odblokowanie na minutę (i dłużej przy kolejnych).")
                        .font(.footnote)
                        .foregroundStyle(Color.kmMuted)
                }
                .padding(20)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
            }
            .onAppear { if model.demoScreen != "odblokuj" { focused = true } }
        }
        .presentationDetents([.large])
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
