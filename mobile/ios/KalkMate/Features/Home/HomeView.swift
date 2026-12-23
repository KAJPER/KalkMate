import KMProto
import SwiftUI

/// Ekran główny: stan kalkulatora, bateria, wersja, Internet przez telefon, kolejka, konto, aktualizacja.
struct HomeView: View {
    @Environment(AppModel.self) private var model
    /// Pierwsze zadanie rozwiązane albo karta zamknięta.
    @AppStorage("firstPhotoDone") private var firstPhotoDone = false
    @State private var showFirstPhoto = false
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                DeviceCard()
                if model.isReady && !model.locked {
                    if !firstPhotoDone {
                        FirstPhotoCard(open: { showFirstPhoto = true }, hide: { firstPhotoDone = true })
                    }
                    QuickActions()
                }
                if let n = model.notice {
                    ErrorBanner(message: n)
                }
                if model.connection == .pairingRemoved {
                    ErrorBanner(message: L("Kalkulator nie rozpoznaje już tego telefonu."))
                    ForgetDeviceHelp()
                }
                if let b = model.status?.bat, model.isReady, !b.charging, (0...15).contains(b.pct) {
                    LowBatteryCard()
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
        .navigationTitle("Kalkulator")
        .defaultScrollAnchor(model.demoScreen == "kalkulator-dol" ? .bottom : nil)
        // Bez „pociągnij, aby odświeżyć”: odpowiedź po Bluetooth przychodzi, zanim palec puści listę, i wtedy
        // pod tytułem zostawało puste miejsce. Stan odświeża się przy wejściu i po powrocie do aplikacji.
        .task(id: scenePhase) { if scenePhase == .active { await model.refreshStatus() } }
        .sheet(isPresented: $showFirstPhoto) { FirstPhotoView() }
        .onChange(of: model.solves.first?.phase) { _, phase in
            if phase == "done" { firstPhotoDone = true }
        }
        .sensoryFeedback(.success, trigger: model.locked) { old, new in old && !new }
        .sensoryFeedback(.impact(weight: .light), trigger: model.connection == .ready) { _, ready in ready }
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
    case "phone": return L("Ustawienia → WiFi i konto → Telefon")
    case "settings": return L("Ustawienia")
    case "solve": return L("Rozwiązuje zadanie")
    case "camera": return L("Kamera")
    case "ota": return L("Aktualizacja")
    case "pairing": return L("Parowanie")
    case "busy": return L("Zajęty")
    default: return s
    }
}

/// Karta-bohater kalkulatora: ciemna „obudowa” w obu trybach, stan połączenia, ekran OLED, bateria.
private struct DeviceCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if typeSize.isAccessibilitySize {
                // Duży tekst: nazwa i stan pod znakiem — bez dzielenia słów w wąskiej kolumnie.
                HStack {
                    CalculatorRender().frame(height: 96)
                    Spacer(minLength: 0)
                    if let b = model.status?.bat { BatteryGauge(battery: b) }
                }
                titleBlock
            } else {
                HStack(alignment: .center, spacing: 14) {
                    CalculatorRender().frame(height: 96)
                    titleBlock
                    Spacer(minLength: 0)
                    if let b = model.status?.bat { BatteryGauge(battery: b) }
                }
            }
            if model.isReady {
                OLEDScreen(aspect: 6) {
                    HStack {
                        Text(verbatim: calcStateLabel(model.calcState))
                            .font(.system(size: 15, weight: .semibold, design: .monospaced))
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                        Spacer(minLength: 6)
                        if model.tunnelActivity.open > 0 {
                            Image(systemName: "arrow.up.arrow.down").font(.system(size: 12, weight: .bold))
                        }
                        Text(verbatim: "AI").font(.system(size: 11, weight: .heavy, design: .monospaced))
                            .padding(.horizontal, 4)
                            .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(Color.kmSignal, lineWidth: 1))
                    }
                }
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(L("Ekran kalkulatora"))
                .accessibilityValue(calcStateLabel(model.calcState))
                VStack(spacing: 9) {
                    InfoRow(label: L("Oprogramowanie"), value: versionText)
                    if let w = model.status?.wifi {
                        InfoRow(label: L("Wi-Fi kalkulatora"),
                                value: w.connected ? (w.ssid ?? L("połączone")) : L("Zapisane sieci: %d", w.saved),
                                tone: w.connected ? .ok : .neutral)
                    }
                    if let id = model.hello?.dev {
                        InfoRow(label: L("Device ID"), value: id)
                    }
                }
            } else if case .failed(let msg) = model.connection {
                Text(msg).font(.callout).foregroundStyle(Color.kmMuted)
                Button("Połącz ponownie") { model.reconnect() }
                    .buttonStyle(.kmPrimary)
            } else if model.connection == .offline || model.connection == .connecting {
                HStack(alignment: .top, spacing: 12) {
                    LinkIllustration(active: model.connection == .connecting)
                    Text("Włącz kalkulator i wpisz kod AI — połączy się automatycznie, gdy będzie w pobliżu.")
                        .font(.callout)
                        .foregroundStyle(Color.kmMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(18)
        .background(HeroBackground(glow: model.connection == .ready ? 0.26 : 0.1))
        .environment(\.colorScheme, .dark)
        .kmAnimation(.smooth, value: model.connection)
    }

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(verbatim: model.current?.name ?? "KalkMate")
                .font(.kmTitle3)
                .foregroundStyle(Color.kmText)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
            HStack(spacing: 7) {
                StatusDot(tone: model.connection.tone, pulsing: model.connection != .ready && model.connection != .offline)
                Text(verbatim: model.connection.label)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(model.connection == .ready ? Color.kmOk : Color.kmMuted)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var versionText: String {
        let v = model.hello?.fw ?? model.status?.fw ?? "—"
        let channel = model.status?.otaChannel == "beta" ? L("beta") : L("stabilna")
        return "v\(v) · \(channel)"
    }
}

/// Bateria jako pierścień z procentem (albo napięciem, gdy brak wskaźnika).
private struct BatteryGauge: View {
    let battery: Battery
    @ScaledMetric(relativeTo: .caption) private var side: CGFloat = 50

    var body: some View {
        let glyph = BatteryGlyph(battery: battery)
        let value = battery.pct >= 0 ? Double(battery.pct) / 100 : 0
        ZStack {
            ProgressRing(value: value, lineWidth: 4,
                         tint: glyph.tone == .neutral ? Color.kmSignal : glyph.tone.color)
            VStack(spacing: 0) {
                Image(systemName: battery.charging ? "bolt.fill" : "battery.75percent")
                    .font(.system(size: side * 0.2, weight: .semibold))
                    .foregroundStyle(battery.charging ? Color.kmOk : Color.kmMuted)
                Text(verbatim: battery.pct >= 0 ? "\(battery.pct)%" : "\(battery.mv)")
                    .font(.system(size: side * 0.24, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(Color.kmText)
                    .minimumScaleFactor(0.6)
            }
        }
        .frame(width: side, height: side)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Bateria: %@", battery.label))
    }
}

/// Szybkie akcje pod kartą kalkulatora.
private struct QuickActions: View {
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let columns = Array(repeating: GridItem(.flexible(), spacing: 10), count: typeSize.isAccessibilitySize ? 2 : 4)
        LazyVGrid(columns: columns, spacing: 10) {
            tile(L("Internet"), "antenna.radiowaves.left.and.right", .relay)
            tile(L("Wi-Fi"), "wifi", .wifi)
            tile(L("Kod AI"), "lock.shield", .security)
            tile(L("Aktualizuj"), "arrow.down.circle", .update)
        }
    }

    private func tile(_ title: String, _ symbol: String, _ route: Route) -> some View {
        NavigationLink(value: route) {
            VStack(spacing: 8) {
                Image(systemName: symbol)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Color.kmLime)
                    .frame(height: 26)
                Text(verbatim: title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.kmText)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
            }
            .frame(maxWidth: .infinity, minHeight: 74)
            .padding(.horizontal, 4)
            .kmCard(padding: 8)
        }
        .buttonStyle(.kmTile)
        .accessibilityLabel(title)
    }
}

private struct LowBatteryCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            CardHeader(title: L("Bateria prawie pusta"), symbol: "battery.25percent")
            Text("Gniazdo USB-C jest pod tylną obudową, na 2 śrubkach.")
                .font(.callout)
                .foregroundStyle(Color.kmMuted)
                .fixedSize(horizontal: false, vertical: true)
            HowToLink(item: .charge, label: "Zobacz, jak naładować")
        }
        .kmCard()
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
                if busy { ProgressView().tint(Color.kmInk) } else { Text("Wyślij przez telefon") }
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
                IconBadge(symbol: "arrow.down.circle", filled: hasUpdate)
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

    private var hasUpdate: Bool {
        switch model.updater.phase {
        case .available, .ready, .uploading, .interrupted: return true
        default: return false
        }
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
