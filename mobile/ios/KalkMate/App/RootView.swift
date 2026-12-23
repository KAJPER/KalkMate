import KMProto
import SwiftUI

/// Ekrany w stosie nawigacji.
enum Route: Hashable {
    case wifi
    case security
    case bonds
    case bluetooth
    case update
    case devices
    case privacy
    case history(Int)
    case note(Int?)
    case test(Int)
    case relay
    case howTo
}

enum MainTab: Hashable { case home, notebook, account, settings }

struct RootView: View {
    @Environment(AppModel.self) private var model
    let switchDemo: (Bool) -> Void

    var body: some View {
        @Bindable var model = model
        @Bindable var account = model.account
        Group {
            if model.devices.isEmpty {
                WelcomeView(switchDemo: switchDemo)
            } else {
                MainTabs(switchDemo: switchDemo)
            }
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .sheet(isPresented: Binding(get: { model.pairing != nil }, set: { if !$0 { model.endPairing() } })) {
            PairingView()
        }
        .sheet(isPresented: $model.showUnlock) {
            UnlockView()
        }
        .sheet(isPresented: $account.showSignIn) {
            SignInSheet()
        }
        .sheet(isPresented: $account.showAccount) {
            AccountSheet()
        }
        .onChange(of: PushCenter.shared.pendingLink) { _, link in
            // Bez kalkulatora (ekran powitalny): powiadomienie o zamówieniu/tokenach otwiera arkusz konta
            // (on konsumuje `pendingLink`); aktualizacja kalkulatora nie ma tu ekranu.
            guard model.devices.isEmpty, let link else { return }
            if pushAccountRoutes(for: link) != nil { model.account.showAccount = true } else { PushCenter.shared.pendingLink = nil }
        }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model
    let switchDemo: (Bool) -> Void
    @State private var tab: MainTab = .home
    @State private var homePath: [Route] = []
    @State private var notebookPath: [Route] = []
    @State private var settingsPath: [Route] = []
    @State private var accountPath: [AccountRoute] = []

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack(path: $homePath) {
                HomeView().navigationDestination(for: Route.self, destination: destination)
            }
            .tabItem { Label("Kalkulator", systemImage: "candybarphone") }
            .tag(MainTab.home)

            NavigationStack(path: $notebookPath) {
                NotebookView().navigationDestination(for: Route.self, destination: destination)
            }
            .tabItem { Label("Zeszyt", systemImage: "book.closed") }
            .tag(MainTab.notebook)

            NavigationStack(path: $accountPath) {
                AccountView().accountDestinations()
            }
            .tabItem { Label("Konto", systemImage: "person.crop.circle") }
            .tag(MainTab.account)

            NavigationStack(path: $settingsPath) {
                SettingsView(switchDemo: switchDemo).navigationDestination(for: Route.self, destination: destination)
            }
            .tabItem { Label("Ustawienia", systemImage: "gearshape") }
            .tag(MainTab.settings)
        }
        .onAppear {
            applyDemoScreen()
            openPushLink(PushCenter.shared.pendingLink)
        }
        .onChange(of: PushCenter.shared.pendingLink) { _, link in openPushLink(link) }
    }

    /// Kliknięte powiadomienie push → zamówienie / tokeny (Konto) albo aktualizacja (Kalkulator).
    private func openPushLink(_ link: PushLink?) {
        guard let link else { return }
        PushCenter.shared.pendingLink = nil
        if let path = pushAccountRoutes(for: link) {
            tab = .account
            accountPath = model.account.isSignedIn ? path : []
        } else {
            tab = .home
            homePath = [.update]
        }
    }

    @ViewBuilder
    private func destination(_ r: Route) -> some View {
        switch r {
        case .wifi: WifiView()
        case .security: SecurityView()
        case .bonds: BondsView()
        case .bluetooth: BluetoothView()
        case .update: UpdateView()
        case .devices: DevicesView()
        case .privacy: PrivacyView()
        case .history(let i): HistoryDetailView(idx: i)
        case .note(let i): NoteEditorView(idx: i)
        case .test(let i): TestDetailView(idx: i)
        case .relay: RelayView()
        case .howTo: HowToListView()
        }
    }

    /// `-demoScreen <nazwa>` — ekran startowy do zrzutów (CI).
    private func applyDemoScreen() {
        switch model.demoScreen {
        case "internet": homePath = [.relay]
        case "aktualizacja", "aktualizacja-postep": homePath = [.update]
        case "zeszyt", "notatki", "sprawdziany": tab = .notebook
        case "wpis": tab = .notebook; notebookPath = [.history(0)]
        case "notatka": tab = .notebook; notebookPath = [.note(1)]
        case "ustawienia", "ustawienia-dol": tab = .settings
        case "wifi": tab = .settings; settingsPath = [.wifi]
        case "bezpieczenstwo": tab = .settings; settingsPath = [.security]
        case "filmy": tab = .settings; settingsPath = [.howTo]
        case "telefony": tab = .settings; settingsPath = [.bonds]
        case "bluetooth": tab = .settings; settingsPath = [.bluetooth]
        case "odblokuj": model.showUnlock = true
        // Konto KalkMate (dane przykładowe z DemoAccountTransport).
        case "konto", "konto-logowanie", "konto-logowanie-wypelnione", "konto-rejestracja": tab = .account
        case "profil-usun": tab = .account; accountPath = [.profile]
        case "zamowienia": tab = .account; accountPath = [.orders]
        case "zamowienie": tab = .account; accountPath = [.orders, .order(DemoAccountTransport.orders[0])]
        case "kalkulatory-konta": tab = .account; accountPath = [.devices]
        case "tokeny": tab = .account; accountPath = [.tokens]
        case "historia-konta": tab = .account; accountPath = [.solves]
        case "rozwiazanie": tab = .account; accountPath = [.solves, .solve(DemoAccountTransport.solves[1])]
        case "notatki-konta": tab = .account; accountPath = [.notes]
        case "polec": tab = .account; accountPath = [.referral]
        case "partner": tab = .account; accountPath = [.affiliate]
        case "powiadomienia": tab = .account; accountPath = [.notifications]
        case "powiadomienia-push": tab = .account; accountPath = [.push]
        case "profil": tab = .account; accountPath = [.profile]
        default: break
        }
    }
}
