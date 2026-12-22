import SwiftUI

/// Ekrany konta w stosie nawigacji.
enum AccountRoute: Hashable {
    case profile
    case orders
    case order(AccountOrder)
    case devices
    case tokens
    case solves
    case solve(AccountSolve)
    case notes
    case note(AccountNote)
    case referral
    case affiliate
    case notifications
    /// Powiadomienia push (kategorie, zgoda iOS).
    case push
    /// Zamówienie z powiadomienia (po identyfikatorze).
    case orderId(String)
}

extension View {
    /// Cele nawigacji ekranów konta (zakładka „Konto” i arkusz konta z ekranu powitalnego).
    func accountDestinations() -> some View {
        navigationDestination(for: AccountRoute.self) { r in
            switch r {
            case .profile: ProfileView()
            case .orders: OrdersView()
            case .order(let o): OrderDetailView(order: o)
            case .devices: AccountDevicesView()
            case .tokens: TokensView()
            case .solves: SolvesView()
            case .solve(let s): SolveDetailView(solve: s)
            case .notes: AccountNotesView()
            case .note(let n): AccountNoteDetailView(note: n)
            case .referral: ReferralView()
            case .affiliate: AffiliateView()
            case .notifications: NotificationsView()
            case .push: PushSettingsView()
            case .orderId(let id): OrderByIdView(orderId: id)
            }
        }
    }
}

/// Zakładka „Konto”: logowanie albo przegląd konta KalkMate.
struct AccountView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            if model.account.isSignedIn {
                AccountHome()
            } else {
                SignInView()
            }
        }
        .navigationTitle("Konto")
        .navigationBarTitleDisplayMode(model.account.isSignedIn ? .large : .inline)
    }
}

private struct AccountHome: View {
    @Environment(AppModel.self) private var model
    @State private var error: String?

    var body: some View {
        let account = model.account
        List {
            if let u = account.user {
                Section {
                    NavigationLink(value: AccountRoute.profile) {
                        HStack(spacing: 14) {
                            Avatar(name: u.name ?? u.email)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(verbatim: u.name ?? u.email).font(.kmTitle3).lineLimit(1)
                                Text(verbatim: u.email).font(.subheadline).foregroundStyle(Color.kmMuted)
                                    .lineLimit(1).truncationMode(.middle)
                            }
                        }
                        .padding(.vertical, 6)
                    }
                }
                .kmRow()
                Section {
                    // Ukryty NavigationLink — karta bez systemowej strzałki listy.
                    TokenBalanceCard(balance: u.tokenBalance)
                        .overlay(alignment: .bottomTrailing) {
                            Image(systemName: "chevron.right.circle.fill")
                                .font(.title2)
                                .foregroundStyle(Color.kmSignal)
                                .padding(16)
                                .accessibilityHidden(true)
                        }
                        .background(NavigationLink(value: AccountRoute.tokens) { EmptyView() }.opacity(0))
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .accessibilityHint(L("Szczegóły salda i zużycia"))
                }
            }
            if let error {
                Section { ErrorBanner(message: error) { Task { await reload() } } }
                    .listRowBackground(Color.clear)
            }
            Section {
                NavigationLink(value: AccountRoute.orders) { Label("Zamówienia", systemImage: "shippingbox") }
                NavigationLink(value: AccountRoute.devices) { Label("Kalkulatory na koncie", systemImage: "candybarphone") }
            } header: { KMHeader { Text("Zakupy i kalkulatory") } }
            .kmRow()
            Section {
                NavigationLink(value: AccountRoute.solves) { Label("Historia rozwiązań", systemImage: "clock.arrow.circlepath") }
                NavigationLink(value: AccountRoute.notes) { Label("Notatki i sprawdziany", systemImage: "note.text") }
            } header: { KMHeader { Text("Nauka") } }
            .kmRow()
            Section {
                NavigationLink(value: AccountRoute.referral) { Label("Poleć znajomemu", systemImage: "gift") }
                if account.user?.isAffiliate == true {
                    NavigationLink(value: AccountRoute.affiliate) { Label("Program partnerski", systemImage: "person.2.wave.2") }
                }
            } header: { KMHeader { Text("Polecenia") } }
            .kmRow()
            Section {
                NavigationLink(value: AccountRoute.push) { Label("Powiadomienia push", systemImage: "bell.badge") }
                NavigationLink(value: AccountRoute.notifications) { Label("Powiadomienia e-mail", systemImage: "envelope") }
                NavigationLink(value: AccountRoute.profile) { Label("Profil i logowanie", systemImage: "person.text.rectangle") }
            } header: { KMHeader { Text("Ustawienia konta") } }
            .kmRow()
        }
        .kmList()
        .refreshable { await reload() }
        .task { await reload() }
    }

    private func reload() async {
        do {
            try await model.account.reloadProfile()
            await model.account.loadDevices()
            error = nil
        } catch AccountError.unauthorized {
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Inicjały na limonkowym kółku.
private struct Avatar: View {
    let name: String
    @ScaledMetric(relativeTo: .title) private var side: CGFloat = 52

    var body: some View {
        let parts = name.split(whereSeparator: { $0 == " " || $0 == "@" || $0 == "." })
        let initials = parts.prefix(2).compactMap(\.first).map { String($0).uppercased() }.joined()
        Text(verbatim: initials.isEmpty ? "K" : String(initials.prefix(parts.count > 1 && name.contains(" ") ? 2 : 1)))
            .font(.system(size: side * 0.4, weight: .bold, design: .serif))
            .foregroundStyle(Color.kmInk)
            .frame(width: side, height: side)
            .background(Color.kmSignal, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Arkusz konta (z ekranu powitalnego, gdy nie ma jeszcze kalkulatora).
struct AccountSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var model
    @State private var path: [AccountRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            AccountView()
                .accountDestinations()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Zamknij") { dismiss() } }
                }
        }
        .presentationBackground(Color.kmBackground)
        .onAppear { openPushLink(PushCenter.shared.pendingLink) }
        .onChange(of: PushCenter.shared.pendingLink) { _, link in openPushLink(link) }
    }

    /// Kliknięte powiadomienie, gdy nie ma jeszcze kalkulatora (ekran powitalny → arkusz konta).
    private func openPushLink(_ link: PushLink?) {
        guard let link else { return }
        PushCenter.shared.pendingLink = nil
        guard model.account.isSignedIn else { return }
        path = pushAccountRoutes(for: link) ?? []
    }
}

/// Stos ekranów konta dla powiadomienia (nil = nie dotyczy konta, np. aktualizacja kalkulatora).
func pushAccountRoutes(for link: PushLink) -> [AccountRoute]? {
    switch link {
    case .order(let id): return [.orders, .orderId(id)]
    case .orders: return [.orders]
    case .tokens: return [.tokens]
    case .firmware: return nil
    }
}

// MARK: - Wspólne elementy ekranów konta

/// Wczytywanie danych z obsługą błędu i „Ponów”.
struct AccountLoadState<T> {
    var value: T?
    var error: String?
    var loading = true
}

extension AccountError {
    static func describe(_ error: Error) -> String {
        (error as? AccountError)?.localizedDescription ?? error.localizedDescription
    }
}
