import KMProto
import SwiftUI

/// Ekran główny: stan kalkulatora, bateria, wersja, Internet przez telefon, kolejka, konto, aktualizacja.
struct HomeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                DeviceCard()
                if let n = model.notice {
                    ErrorBanner(message: n)
                }
                if model.connection == .pairingRemoved {
                    ErrorBanner(message: L("Kalkulator nie rozpoznaje już tego telefonu."))
                    ForgetDeviceHelp()
                }
                if model.isReady {
                    if model.locked {
                        LockedCard()
                    }
                    RelayCard()
                    if let q = model.status?.queue, q.count > 0 { QueueCard(queue: q) }
                    if !model.locked { AccountCard() }
                    UpdateCard()
                }
            }
            .padding(16)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle(model.current?.name ?? "KalkMate")
        .refreshable { await model.refreshStatus() }
    }
}

extension AppModel.Connection {
    var label: String {
        switch self {
        case .offline: return L("Niepołączony")
        case .connecting: return L("Szukam kalkulatora…")
        case .securing: return L("Zabezpieczanie połączenia…")
        case .subscribing, .handshaking: return L("Łączenie…")
        case .ready: return L("Połączony")
        case .failed: return L("Błąd połączenia")
        case .pairingRemoved: return L("Wymaga ponownego parowania")
        }
    }

    var tone: Tone {
        switch self {
        case .ready: return .ok
        case .failed, .pairingRemoved: return .danger
        case .offline: return .neutral
        default: return .warn
        }
    }
}

/// Stan kalkulatora (7.2) po polsku.
func calcStateLabel(_ s: String) -> String {
    switch s {
    case "calc": return L("Tryb kalkulatora")
    case "menu": return L("Menu AI")
    case "phone": return L("Ustawienia → Telefon")
    case "settings": return L("Ustawienia")
    case "solve": return L("Rozwiązuje zadanie")
    case "camera": return L("Kamera")
    case "ota": return L("Aktualizacja")
    case "pairing": return L("Parowanie")
    case "busy": return L("Zajęty")
    default: return s
    }
}

private struct DeviceCard: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .center, spacing: 14) {
                KalkMateMark(size: 52)
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: model.current?.name ?? "KalkMate").font(.title3.bold())
                    Pill(text: model.connection.label, tone: model.connection.tone,
                         symbol: model.connection == .ready ? "checkmark.circle.fill" : "dot.radiowaves.left.and.right")
                }
                Spacer(minLength: 0)
                if let b = model.status?.bat {
                    VStack(spacing: 2) {
                        BatteryGlyph(battery: b).font(.title2)
                        Text(b.label).font(.caption.monospacedDigit()).foregroundStyle(Color.kmMuted)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(L("Bateria: %@", b.label))
                }
            }
            if model.isReady {
                Divider().overlay(Color.kmStroke)
                InfoRow(label: L("Oprogramowanie"), value: versionText)
                InfoRow(label: L("Ekran kalkulatora"), value: calcStateLabel(model.calcState))
                if let w = model.status?.wifi {
                    InfoRow(label: L("Wi-Fi kalkulatora"),
                            value: w.connected ? (w.ssid ?? L("połączone")) : L("Zapisane sieci: %d", w.saved),
                            tone: w.connected ? .ok : .neutral)
                }
                if let id = model.hello?.dev {
                    InfoRow(label: L("Device ID"), value: id)
                }
            } else if case .failed(let msg) = model.connection {
                Text(msg).font(.callout).foregroundStyle(Color.kmMuted)
                Button("Połącz ponownie") { model.reconnect() }
                    .buttonStyle(.kmSecondary)
            } else if model.connection == .offline || model.connection == .connecting {
                Text("Włącz kalkulator i wpisz kod AI — połączy się automatycznie, gdy będzie w pobliżu.")
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
            }
        }
        .kmCard()
    }

    private var versionText: String {
        let v = model.hello?.fw ?? model.status?.fw ?? "—"
        let channel = model.status?.otaChannel == "beta" ? L("beta") : L("stabilna")
        return "v\(v) · \(channel)"
    }
}

private struct LockedCard: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHeader(title: L("Kalkulator zablokowany"), symbol: "lock.fill")
            Text("Ustawienia, historia i notatki wymagają kodu AI — tego samego, który wpisujesz na klawiaturze.")
                .font(.callout)
                .foregroundStyle(Color.kmMuted)
            Button("Odblokuj") { model.showUnlock = true }
                .buttonStyle(.kmPrimary)
        }
        .kmCard()
    }
}

private struct RelayCard: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        NavigationLink(value: Route.relay) {
            VStack(alignment: .leading, spacing: 12) {
                CardHeader(title: L("Internet przez telefon"), symbol: "antenna.radiowaves.left.and.right",
                           trailing: AnyView(Image(systemName: "chevron.right").foregroundStyle(Color.kmMuted)))
                HStack(spacing: 8) {
                    Pill(text: model.net.online ? L("Telefon online") : L("Telefon offline"),
                         tone: model.net.online ? .ok : .warn, symbol: model.net.kind == "wifi" ? "wifi" : "cellularbars")
                    if model.tunnelActivity.open > 0 {
                        Pill(text: L("Wysyła zadanie"), tone: .accent, symbol: "arrow.up.arrow.down")
                    }
                }
                if let last = model.solves.first {
                    InfoRow(label: L("Ostatnie zadanie"), value: solvePhaseLabel(last.phase),
                            tone: last.phase == "done" ? .ok : (last.phase == "error" || last.phase == "queued") ? .warn : .accent)
                } else {
                    Text("Gdy kalkulator nie ma Wi-Fi, zapyta, czy wysłać zadanie przez ten telefon.")
                        .font(.callout)
                        .foregroundStyle(Color.kmMuted)
                        .multilineTextAlignment(.leading)
                }
            }
            .kmCard()
        }
        .buttonStyle(.plain)
    }
}

func solvePhaseLabel(_ p: String) -> String {
    switch p {
    case "connecting": return L("Łączenie z serwerem")
    case "sending": return L("Wysyłanie")
    case "waiting": return L("AI rozwiązuje")
    case "done": return L("Rozwiązanie na kalkulatorze")
    case "queued": return L("W kolejce offline")
    case "error": return L("Błąd")
    default: return p
    }
}

private struct QueueCard: View {
    @Environment(AppModel.self) private var model
    let queue: QueueInfo
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHeader(title: L("Zadania w kolejce"), symbol: "tray.full")
            // Odmiana „zadanie/zadania/zadań” w Localizable.stringsdict (jedna zmienna na wpis).
            Text(L("Kalkulator ma %d zaległe zadania", queue.count) + " "
                 + L("(max %d). Możesz wysłać je teraz przez internet telefonu.", queue.max))
                .font(.callout)
                .foregroundStyle(Color.kmMuted)
            if let error { ErrorBanner(message: error) }
            Button {
                Task {
                    busy = true
                    defer { busy = false }
                    do { _ = try await model.run { try await $0.call("queue.flush") } } catch { self.error = ErrorText.describe(error) }
                }
            } label: {
                if busy { ProgressView().tint(.black) } else { Text("Wyślij przez telefon") }
            }
            .buttonStyle(.kmPrimary)
            .disabled(busy || !model.net.online || model.locked)
        }
        .kmCard()
    }
}

private struct AccountCard: View {
    @Environment(AppModel.self) private var model
    @State private var refreshing = false
    @State private var assigning = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHeader(title: L("Konto KalkMate"), symbol: "person.crop.circle",
                       trailing: AnyView(Button {
                           Task {
                               refreshing = true
                               defer { refreshing = false }
                               if let r = try? await model.run({ try await $0.call("account.refresh") }),
                                  let a = r["account"].flatMap({ try? $0.decode(AccountState.self) }) {
                                   model.status?.account = a
                               }
                           }
                       } label: {
                           if refreshing { ProgressView().tint(.kmLime) } else { Image(systemName: "arrow.clockwise") }
                       }
                       .accessibilityLabel(L("Odśwież konto"))))
            if let a = model.status?.account, a.paired == true {
                if let e = a.email { InfoRow(label: L("E-mail"), value: e) }
                if let s = a.licenseStatus { InfoRow(label: L("Licencja"), value: licenseLabel(s), tone: s == "active" ? .ok : .warn) }
                if let d = a.daysLeft { InfoRow(label: L("Pozostało dni"), value: "\(d)") }
            } else {
                Text("Kalkulator nie jest połączony z kontem. Zeskanuj kod QR z Ustawień kalkulatora na kalkmate.pl.")
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
            }
            AppAccountLink(assign: { assigning = true })
        }
        .kmCard()
        .sheet(isPresented: $assigning) { AssignDeviceSheet() }
    }

    private func licenseLabel(_ s: String) -> String {
        switch s {
        case "active": return L("aktywna")
        case "expired": return L("wygasła")
        case "trial": return L("próbna")
        default: return s
        }
    }
}

/// Konto zalogowane w aplikacji a ten kalkulator: przypisany? zaproponuj logowanie / przypisanie.
private struct AppAccountLink: View {
    @Environment(AppModel.self) private var model
    let assign: () -> Void

    var body: some View {
        let account = model.account
        Divider().overlay(Color.kmStroke)
        if !account.isSignedIn {
            Text("Zaloguj się w aplikacji, aby widzieć zamówienia, saldo tokenów AI i historię rozwiązań.")
                .font(.callout)
                .foregroundStyle(Color.kmMuted)
            Button("Zaloguj się do konta") { account.showSignIn = true }
                .buttonStyle(.kmSecondary)
        } else if let owns = account.owns(deviceId: model.hello?.dev) {
            if owns {
                InfoRow(label: L("Konto w aplikacji"), value: L("ten kalkulator jest na Twoim koncie"), tone: .ok)
            } else {
                Text(L("Ten kalkulator nie jest przypisany do konta %@.", account.user?.email ?? ""))
                    .font(.callout)
                    .foregroundStyle(Color.kmMuted)
                Button("Przypisz do mojego konta", action: assign)
                    .buttonStyle(.kmSecondary)
            }
        } else {
            InfoRow(label: L("Konto w aplikacji"), value: account.user?.email ?? "")
        }
    }
}

private struct UpdateCard: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        NavigationLink(value: Route.update) {
            HStack(spacing: 12) {
                Image(systemName: "arrow.down.circle").font(.title2).foregroundStyle(Color.kmLime)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Aktualizacja oprogramowania").font(.headline)
                    Text(subtitle).font(.subheadline).foregroundStyle(Color.kmMuted)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(Color.kmMuted)
            }
            .kmCard()
        }
        .buttonStyle(.plain)
    }

    private var subtitle: String {
        switch model.updater.phase {
        case .available(let t): return L("Dostępna wersja %@", t.version)
        case .ready(let t): return L("Pobrano %@ — gotowa do instalacji", t.version)
        case .uploading(let p): return L("Instalacja: %d%%", Int(p * 100))
        case .interrupted: return L("Przerwana — wznowię po połączeniu")
        default: return L("Sprawdź, czy jest nowa wersja")
        }
    }
}
