import SwiftUI

/// „Zrób pierwsze zdjęcie”: film z trzema wciśnięciami 5 i postęp zadania na żywo z kalkulatora.
struct FirstPhotoView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var openedAt = Date()

    /// Zadanie wysłane po otwarciu tego ekranu.
    private var solve: SolveLog? { model.solves.first { $0.date > openedAt } }
    private var done: Bool { solve?.phase == "done" }
    private var failed: Bool { solve?.phase == "error" || solve?.phase == "queued" }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    FilmLoop(name: "film_zdjecie")
                        .frame(maxWidth: 380)
                        .frame(maxWidth: .infinity)
                    if let solve { progress(solve) }
                    if !done {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Naciśnij 5, 5, wyceluj i jeszcze raz 5").font(.kmTitle2)
                                .fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                            Text("Trzymaj kalkulator nad zadaniem, aż będzie widać je na ekranie. Po zdjęciu nie ruszaj nim, dopóki ekran nie błyśnie.")
                                .foregroundStyle(Color.kmMuted)
                                .fixedSize(horizontal: false, vertical: true)
                            HowToLink(item: .goodPhoto, label: "Zdjęcie nie wychodzi?")
                        }
                    }
                }
                .padding(20)
                .kmAnimation(.smooth, value: solve?.phase)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .navigationTitle("Pierwsze zdjęcie")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zamknij") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if done {
                    Button("Gotowe") { dismiss() }
                        .buttonStyle(.kmPrimary)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 12)
                        .background(Color.kmBackground.ignoresSafeArea(edges: .bottom))
                }
            }
        }
        .sensoryFeedback(.success, trigger: done) { _, now in now }
    }

    private func progress(_ solve: SolveLog) -> some View {
        HStack(alignment: .top, spacing: 12) {
            if done {
                Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(Color.kmOk)
            } else if failed {
                Image(systemName: "exclamationmark.triangle.fill").font(.title2).foregroundStyle(Color.kmWarn)
            } else {
                ProgressView().tint(.kmLime)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: solvePhaseLabel(solve.phase)).font(.headline)
                if done {
                    Text("Działa! Przewijaj rozwiązanie klawiszami 8 i 2.")
                        .font(.callout).foregroundStyle(Color.kmMuted)
                } else if failed {
                    Text("Sprawdź komunikat na kalkulatorze i spróbuj jeszcze raz.")
                        .font(.callout).foregroundStyle(Color.kmMuted)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .kmCard()
        .accessibilityElement(children: .combine)
    }
}

/// Karta na ekranie głównym — do pierwszego rozwiązanego zadania albo zamknięcia.
struct FirstPhotoCard: View {
    let open: () -> Void
    let hide: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHeader(title: L("Zrób pierwsze zdjęcie"), symbol: "camera.fill")
            CalculatorRender(kind: .camera)
                .frame(height: 150)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(HeroBackground(glow: 0.12))
            Text("Krótki film pokaże, jak sfotografować zadanie i dostać rozwiązanie.")
                .font(.callout)
                .foregroundStyle(Color.kmMuted)
                .fixedSize(horizontal: false, vertical: true)
            Button("Pokaż, jak to zrobić", action: open)
                .buttonStyle(.kmPrimary)
            Button(action: hide) {
                Text("Już umiem").frame(maxWidth: .infinity, minHeight: 44)
            }
            .font(.callout.weight(.semibold))
            .tint(.kmLime)
        }
        .kmCard()
    }
}
