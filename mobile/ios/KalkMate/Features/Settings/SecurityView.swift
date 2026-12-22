import KMProto
import SwiftUI

/// Zmiana kodu AI i klawisza panic (9.4). Obecny kod jest wymagany zawsze; nowy kod trzeba
/// dodatkowo wpisać na klawiaturze kalkulatora (gwarancja, że da się go wpisać — „martwy klawisz”).
struct SecurityView: View {
    @Environment(AppModel.self) private var model
    @State private var current = ""
    @State private var newCode = ""
    @State private var confirm = ""
    @State private var panicCurrent = ""
    @State private var panicKey: PanicKey = .MU
    @State private var waiting: String?
    @State private var error: String?
    @State private var success: String?

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            if let success {
                Section { Label(success, systemImage: "checkmark.circle.fill").foregroundStyle(Color.kmOk) }.kmRow()
            }
            Section {
                codeField("Obecny kod AI", $current)
                codeField("Nowy kod AI (1–11 cyfr)", $newCode)
                codeField("Powtórz nowy kod", $confirm)
                Button("Zmień kod AI") { Task { await changeCode() } }
                    .buttonStyle(.kmPrimary)
                    .listRowInsets(EdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12))
                    .disabled(!Validation.isValidAiCode(current) || !Validation.isValidAiCode(newCode) || newCode != confirm || waiting != nil)
            } header: { KMHeader {
                Text("Kod AI")
            }} footer: { KMFooter {
                Text("Po wysłaniu kalkulator poprosi o wpisanie NOWEGO kodu na klawiaturze i naciśnięcie „=”. Dzięki temu nowy kod nie zawiera niedziałającego klawisza.")
            }}
            .kmRow()

            Section {
                Picker("Klawisz panic", selection: $panicKey) {
                    ForEach(PanicKey.allCases) { k in Text(verbatim: k.label).tag(k) }
                }
                codeField("Obecny kod AI", $panicCurrent)
                Button("Zmień klawisz panic") { Task { await changePanic() } }
                    .buttonStyle(.kmPrimary)
                    .listRowInsets(EdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12))
                    .disabled(!Validation.isValidAiCode(panicCurrent) || waiting != nil)
            } header: { KMHeader {
                Text("Klawisz panic")
            }} footer: { KMFooter {
                Text("Klawisz panic natychmiast przełącza na zwykły kalkulator i rozłącza telefon. Po wysłaniu naciśnij wybrany klawisz na kalkulatorze.")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Kod AI i panic")
        .navigationBarTitleDisplayMode(.inline)
        .overlay {
            if let waiting { WaitingOverlay(text: waiting) }
        }
        .onAppear { _ = model.requireUnlocked() }
    }

    private func codeField(_ title: LocalizedStringKey, _ text: Binding<String>) -> some View {
        SecureField(title, text: text)
            .keyboardType(.numberPad)
            .onChange(of: text.wrappedValue) { _, v in text.wrappedValue = String(v.filter(\.isNumber).prefix(11)) }
    }

    private func changeCode() async {
        error = nil; success = nil
        waiting = L("Na kalkulatorze wpisz NOWY kod AI i naciśnij „=”.\nC/CE anuluje.")
        defer { waiting = nil }
        do {
            _ = try await model.run {
                try await $0.call("sec.setAiCode", ["current": .string(current), "new": .string(newCode)])
            }
            if model.hasSavedCode { model.forgetSavedCode() }
            success = L("Kod AI został zmieniony.")
            current = ""; newCode = ""; confirm = ""
        } catch { self.error = ErrorText.describe(error) }
    }

    private func changePanic() async {
        error = nil; success = nil
        waiting = L("Naciśnij na kalkulatorze klawisz %@.\nC/CE anuluje.", panicKey.label)
        defer { waiting = nil }
        do {
            _ = try await model.run {
                try await $0.call("sec.setPanicKey", ["current": .string(panicCurrent), "key": .string(panicKey.rawValue)])
            }
            success = L("Klawisz panic: %@", panicKey.label)
            panicCurrent = ""
        } catch { self.error = ErrorText.describe(error) }
    }
}

/// Nakładka „potwierdź na kalkulatorze” (dialog na OLED).
struct WaitingOverlay: View {
    let text: String
    var body: some View {
        ZStack {
            Color.black.opacity(0.6).ignoresSafeArea()
            VStack(spacing: 16) {
                Image(systemName: "candybarphone")
                    .font(.system(size: 40))
                    .foregroundStyle(Color.kmLime)
                    .accessibilityHidden(true)
                Text(text).multilineTextAlignment(.center).font(.headline)
                ProgressView().tint(.kmLime)
            }
            .padding(24)
            .background(Color.kmCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .padding(32)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.updatesFrequently)
    }
}
