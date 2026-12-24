import SwiftUI

// treść musi się zgadzać z polityką prywatności (3.9)
struct AIConsentView: View {
    @Environment(AppModel.self) private var model
    var onClose: (() -> Void)?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text("Zgoda na wysyłanie zadań do AI").font(.kmTitle2)
                        .accessibilityAddTraits(.isHeader)
                    Text("Gdy kalkulator korzysta z internetu tego telefonu, zadanie trafia na serwer KalkMate, a stamtąd do zewnętrznych firm, które udostępniają model AI.")
                        .foregroundStyle(Color.kmMuted)
                    VStack(alignment: .leading, spacing: 16) {
                        row("photo", "Co wysyłamy", "Zdjęcie zadania albo jego treść. Nie dołączamy Twojego imienia, adresu e-mail ani identyfikatora kalkulatora.")
                        row("building.2", "Kto to dostaje", "OpenRouter, Inc. (USA), a za jego pośrednictwem dostawca modelu AI: domyślnie Google (Gemini). Jeśli na koncie KalkMate wybrano inny model, zadanie dostaje jego dostawca.")
                        row("checkmark.seal", "Po co", "Tylko po to, żeby przygotować rozwiązanie. Zdjęcie przechowujemy na naszym serwerze do 180 dni.")
                        row("eye.slash", "Czego nie fotografować", "Rób zdjęcie samego zadania: bez twarzy, nazwisk i dokumentów.")
                    }
                    .kmCard()
                    Text("Bez zgody aplikacja działa dalej, ale kalkulator nie skorzysta z internetu telefonu. Decyzję zmienisz w Ustawieniach → Prywatność. Zgoda nie dotyczy zadań, które kalkulator wysyła przez własne Wi-Fi.")
                        .font(.footnote)
                        .foregroundStyle(Color.kmMuted)
                    Link(destination: Links.privacy) {
                        Label("Polityka prywatności", systemImage: "doc.text")
                    }
                    .font(.callout)
                }
                .fixedSize(horizontal: false, vertical: true)
                .padding(20)
            }
            .kmReadable()
            .background(Color.kmBackground.ignoresSafeArea())
            .safeAreaInset(edge: .bottom, spacing: 0) {
                VStack(spacing: 4) {
                    Button("Zgadzam się") { model.setAIConsent(true) }
                        .buttonStyle(.kmPrimary)
                    Button { model.setAIConsent(false) } label: {
                        Text("Nie zgadzam się").frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .font(.callout.weight(.semibold))
                }
                .modifier(BottomBar())
            }
            .navigationTitle("Zadania i AI")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let onClose {
                    ToolbarItem(placement: .cancellationAction) { Button("Zamknij", action: onClose) }
                }
            }
        }
        .tint(.kmLime)
        .presentationBackground(Color.kmBackground)
        .interactiveDismissDisabled(onClose == nil)
    }

    private func row(_ symbol: String, _ title: LocalizedStringKey, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .top, spacing: 14) {
            IconBadge(symbol: symbol)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.kmMuted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
