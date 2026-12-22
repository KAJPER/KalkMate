import KMProto
import SwiftUI

/// Aktualizacja oprogramowania przez telefon (rozdz. 11): bilet → pobranie → instalacja z postępem.
struct UpdateView: View {
    @Environment(AppModel.self) private var model

    private var updater: FirmwareUpdater { model.updater }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                currentCard
                phaseCard
                infoCard
            }
            .padding(16)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle("Aktualizacja")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(trigger: updater.phase) { _, new in
            switch new {
            case .done: return .success
            case .failed: return .error
            case .ready, .available: return .impact(weight: .light)
            default: return nil
            }
        }
        .task {
            if model.demoScreen == "aktualizacja", case .idle = updater.phase, let s = model.session {
                await updater.check(s)
            }
        }
    }

    private var currentCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHeader(title: L("Kalkulator"), symbol: "cpu")
            InfoRow(label: L("Zainstalowana wersja"), value: model.hello.map { "v\($0.fw)" } ?? "—")
            InfoRow(label: L("Kanał"), value: model.status?.otaChannel == "beta" ? L("beta") : L("stabilny"),
                    tone: model.status?.otaChannel == "beta" ? .warn : .neutral)
            if let b = model.status?.bat {
                InfoRow(label: L("Bateria"), value: b.label,
                        tone: (b.mv >= 3700 || b.charging || b.usb) ? .ok : .danger)
            }
        }
        .kmCard()
    }

    @ViewBuilder
    private var phaseCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            switch updater.phase {
            case .idle, .failed, .upToDate:
                if case .failed(let m) = updater.phase { ErrorBanner(message: m) }
                if case .upToDate(let v) = updater.phase {
                    Label(L("Masz najnowszą wersję (%@).", v), systemImage: "checkmark.seal.fill").foregroundStyle(Color.kmOk)
                }
                Button("Sprawdź aktualizacje") { check() }
                    .buttonStyle(.kmPrimary)
                    .disabled(!canTalk)
                if model.locked && model.isReady {
                    Text("Najpierw odblokuj kalkulator kodem AI.").font(.footnote).foregroundStyle(Color.kmMuted)
                }
            case .checking:
                LoadingRow(text: L("Kalkulator pyta serwer o nową wersję…"))
            case .available(let t):
                UpdateStages(stage: 0)
                ticketInfo(t)
                Button(L("Pobierz (%@)", size(t.size))) { updater.download() }
                    .buttonStyle(.kmPrimary)
            case .downloading(let p):
                UpdateStages(stage: 0)
                RingProgress(value: p, title: L("Pobieranie do telefonu…"))
                Text("Możesz wyjść z aplikacji — pobieranie trwa w tle.").font(.footnote).foregroundStyle(Color.kmMuted)
            case .downloadPaused(let m):
                ErrorBanner(message: m)
                Button("Wznów pobieranie") { updater.download() }.buttonStyle(.kmPrimary)
            case .ready(let t):
                UpdateStages(stage: 1)
                ticketInfo(t)
                Label("Pobrano i sprawdzono plik", systemImage: "checkmark.circle.fill").foregroundStyle(Color.kmOk)
                Button("Zainstaluj na kalkulatorze") { install() }
                    .buttonStyle(.kmPrimary)
                    .disabled(!canTalk)
                Text("Kalkulator poprosi o potwierdzenie klawiszem OK. Instalacja działa bez internetu.")
                    .font(.footnote).foregroundStyle(Color.kmMuted)
            case .confirming:
                WaitingInline(text: L("Potwierdź instalację na kalkulatorze klawiszem OK."))
            case .uploading(let p):
                UpdateStages(stage: 1)
                RingProgress(value: p, title: L("Przesyłanie do kalkulatora…"))
                Label(L("%d%% · nie oddalaj telefonu od kalkulatora", Int(p * 100)), systemImage: "iphone.radiowaves.left.and.right")
                    .font(.footnote).foregroundStyle(Color.kmMuted)
                Button("Anuluj", role: .destructive) { Task { await updater.cancel(model.session) } }
                    .buttonStyle(.kmSecondary)
            case .interrupted:
                ErrorBanner(message: L("Połączenie przerwane. Instalacja wznowi się sama po ponownym połączeniu (kalkulator czeka 5 minut)."))
            case .verifying:
                UpdateStages(stage: 2)
                WaitingInline(text: L("Kalkulator sprawdza podpis cyfrowy…"))
            case .rebooting(let v):
                UpdateStages(stage: 2)
                WaitingInline(text: L("Kalkulator uruchamia się ponownie z wersją %@…", v))
            case .done(let v):
                UpdateStages(stage: 3)
                Label(L("Zaktualizowano do wersji %@", v), systemImage: "checkmark.seal.fill")
                    .font(.headline).foregroundStyle(Color.kmOk)
                    .symbolEffect(.bounce, value: v)
            }
        }
        .kmCard()
    }

    private var canTalk: Bool { model.isReady && !model.locked }

    private func ticketInfo(_ t: FirmwareTicket) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Eyebrow(text: L("Nowa wersja"))
            HStack {
                Text(L("Wersja %@", t.version)).font(.kmTitle2)
                if t.channel == "beta" { Pill(text: L("beta"), tone: .warn) }
                if t.downgrade { Pill(text: L("powrót do stabilnej"), tone: .accent) }
            }
            if let n = t.notes, !n.isEmpty { Text(verbatim: n).font(.callout).foregroundStyle(Color.kmMuted) }
            if t.downgrade {
                Text("To starsza wersja stabilna — kalkulator wyświetli dodatkowe ostrzeżenie „STARSZA WERSJA”.")
                    .font(.footnote).foregroundStyle(Color.kmWarn)
            }
        }
    }

    private var infoCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Kalkulator sam sprawdza podpis cyfrowy KalkMate — telefon tylko przenosi plik.", systemImage: "checkmark.shield")
            Label("Wymagana bateria co najmniej 3,70 V albo podłączona ładowarka.", systemImage: "battery.75percent")
            Label("Pobrany plik jest usuwany po instalacji (najpóźniej po 7 dniach).", systemImage: "trash")
        }
        .font(.footnote)
        .foregroundStyle(Color.kmMuted)
        .labelStyle(MutedIconLabelStyle())
        .kmCard()
    }

    private func size(_ n: Int) -> String { ByteCountFormatter.string(fromByteCount: Int64(n), countStyle: .file) }

    private func check() {
        guard model.requireUnlocked(), let s = model.session else { return }
        Task { await updater.check(s) }
    }

    private func install() {
        guard model.requireUnlocked(), let s = model.session else { return }
        Task { await updater.install(s) }
    }
}

private struct WaitingInline: View {
    let text: String
    var body: some View {
        HStack(spacing: 12) {
            ProgressView().tint(.kmLime)
            Text(text).font(.headline)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Duży pierścień postępu z procentem w środku.
private struct RingProgress: View {
    let value: Double
    let title: String
    @ScaledMetric(relativeTo: .largeTitle) private var side: CGFloat = 150

    var body: some View {
        VStack(spacing: 14) {
            ZStack {
                ProgressRing(value: value, lineWidth: 14)
                VStack(spacing: 2) {
                    Text(verbatim: "\(Int((value * 100).rounded()))%")
                        .font(.kmNumber)
                        .contentTransition(.numericText(value: value))
                    Image(systemName: "candybarphone").foregroundStyle(Color.kmMuted)
                }
            }
            .frame(width: side, height: side)
            Text(verbatim: title).font(.headline).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 6)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(L("%d%%", Int((value * 100).rounded())))
    }
}

/// Etapy aktualizacji: Pobranie → Instalacja → Sprawdzenie → Gotowe.
private struct UpdateStages: View {
    let stage: Int

    var body: some View {
        let titles = [L("Pobranie"), L("Instalacja"), L("Podpis"), L("Gotowe")]
        HStack(spacing: 6) {
            ForEach(0..<titles.count, id: \.self) { i in
                VStack(alignment: .leading, spacing: 6) {
                    Capsule().fill(i <= stage ? Color.kmSignal : Color.kmCardHigh).frame(height: 5)
                    Text(verbatim: titles[i])
                        .font(.caption2.weight(i == stage ? .semibold : .regular))
                        .foregroundStyle(i <= stage ? Color.kmText : Color.kmMuted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Etap %d z %d: %@", stage + 1, titles.count, titles[min(stage, titles.count - 1)]))
    }
}

/// Etykieta z ikoną w kolorze akcentu i tekstem drugorzędnym (karta informacji).
private struct MutedIconLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .top, spacing: 10) {
            configuration.icon.foregroundStyle(Color.kmLime).frame(width: 20)
            configuration.title.fixedSize(horizontal: false, vertical: true)
        }
    }
}
