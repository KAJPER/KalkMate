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
                            Image(systemName: "person.crop.circle.fill")
                                .font(.system(size: 44))
                                .foregroundStyle(Color.kmLime)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: u.name ?? u.email).font(.title3.bold()).lineLimit(1)
                                Text(verbatim: u.email).font(.subheadline).foregroundStyle(Color.kmMuted).lineLimit(1)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    NavigationLink(value: AccountRoute.tokens) {
                        HStack {
                            Label("Tokeny AI", systemImage: "sparkles")
                            Spacer()
                            Text(verbatim: AccountFormat.tokens(u.tokenBalance))
                                .font(.body.monospacedDigit().weight(.semibold))
                                .foregroundStyle(Color.kmLime)
                        }
                    }
                }
                .kmRow()
            }
            if let error {
                Section { ErrorBanner(message: error) { Task { await reload() } } }
                    .listRowBackground(Color.clear)
            }
            Section("Zakupy i kalkulatory") {
                NavigationLink(value: AccountRoute.orders) { Label("Zamówienia", systemImage: "shippingbox") }
                NavigationLink(value: AccountRoute.devices) { Label("Kalkulatory na koncie", systemImage: "candybarphone") }
            }
            .kmRow()
            Section("Nauka") {
                NavigationLink(value: AccountRoute.solves) { Label("Historia rozwiązań", systemImage: "clock.arrow.circlepath") }
                NavigationLink(value: AccountRoute.notes) { Label("Notatki i sprawdziany", systemImage: "note.text") }
            }
            .kmRow()
            Section("Polecenia") {
                NavigationLink(value: AccountRoute.referral) { Label("Poleć znajomemu", systemImage: "gift") }
                if account.user?.isAffiliate == true {
                    NavigationLink(value: AccountRoute.affiliate) { Label("Program partnerski", systemImage: "person.2.wave.2") }
                }
            }
            .kmRow()
            Section("Ustawienia konta") {
                NavigationLink(value: AccountRoute.notifications) { Label("Powiadomienia e-mail", systemImage: "envelope") }
                NavigationLink(value: AccountRoute.profile) { Label("Profil i logowanie", systemImage: "person.text.rectangle") }
            }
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

/// Arkusz konta (z ekranu powitalnego, gdy nie ma jeszcze kalkulatora).
struct AccountSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            AccountView()
                .accountDestinations()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Zamknij") { dismiss() } }
                }
        }
        .presentationBackground(Color.kmBackground)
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
