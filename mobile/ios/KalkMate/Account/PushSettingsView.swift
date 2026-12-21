import SwiftUI
import UIKit
import UserNotifications

/// „Powiadomienia push”: zgoda iOS, kategorie (zapisywane na serwerze, `/api/mobile/push/prefs`), test.
struct PushSettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase
    @State private var testResult: String?
    @State private var testing = false
    @State private var loaded = false

    private var push: PushCenter { PushCenter.shared }

    var body: some View {
        List {
            if let e = push.lastError {
                Section { ErrorBanner(message: e) { Task { await reload() } } }.listRowBackground(Color.clear)
            }
            Section { statusRow }.kmRow()

            Section {
                ForEach(PushCategory.all) { c in
                    Toggle(isOn: Binding(get: { push.isEnabled(c.key) },
                                         set: { v in Task { await push.setEnabled(c.key, v) } })) {
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: c.symbol)
                                .foregroundStyle(Color.kmLime)
                                .frame(width: 24)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(L(c.title))
                                Text(L(c.text)).font(.footnote).foregroundStyle(Color.kmMuted)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                    .tint(.kmLime)
                    .disabled(!push.isAuthorized)
                }
            } header: {
                Text("Co chcesz dostawać")
            } footer: {
                if push.serverConfigured == false {
                    Text("Serwer KalkMate jeszcze nie wysyła powiadomień push — ustawienia zapiszą się na później.")
                }
            }
            .kmRow()

            if push.isAuthorized {
                Section {
                    Button {
                        Task {
                            testing = true
                            testResult = await push.sendTest()
                            testing = false
                        }
                    } label: {
                        HStack {
                            Label("Wyślij powiadomienie testowe", systemImage: "paperplane")
                            if testing { Spacer(); ProgressView().tint(.kmLime) }
                        }
                    }
                    .disabled(testing)
                } footer: {
                    if let testResult { Text(testResult) }
                }
                .kmRow()
            }

            Section {
                Label("Powiadomienia nie zawierają treści Twoich zadań ani rozwiązań. E-maile o zamówieniach wysyłamy niezależnie od tych ustawień.",
                      systemImage: "info.circle")
                    .font(.footnote)
                    .foregroundStyle(Color.kmMuted)
            }
            .kmRow()
        }
        .kmList()
        .navigationTitle("Powiadomienia push")
        .refreshable { await reload() }
        .task {
            guard !loaded else { return }
            loaded = true
            await reload()
        }
        .onChange(of: scenePhase) { _, phase in
            // Powrót z Ustawień iOS — zgoda mogła się zmienić.
            if phase == .active { Task { await push.refreshAuthorization() } }
        }
    }

    @ViewBuilder
    private var statusRow: some View {
        switch push.authorization {
        case .notDetermined:
            VStack(alignment: .leading, spacing: 12) {
                Text("Damy znać, gdy opłacisz i wyślemy zamówienie, paczka będzie czekać w Paczkomacie, doładujesz tokeny AI albo pojawi się nowa wersja oprogramowania kalkulatora.")
                    .font(.callout)
                Button("Włącz powiadomienia") { Task { await push.requestAuthorization() } }
                    .buttonStyle(.kmPrimary)
            }
            .padding(.vertical, 6)
        case .denied:
            VStack(alignment: .leading, spacing: 12) {
                Label("Powiadomienia dla KalkMate są wyłączone w Ustawieniach iOS.", systemImage: "bell.slash")
                    .foregroundStyle(Color.kmWarn)
                Button("Otwórz Ustawienia") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                }
                .buttonStyle(.kmSecondary)
            }
            .padding(.vertical, 6)
        default:
            Label("Powiadomienia są włączone na tym telefonie.", systemImage: "bell.badge.fill")
                .foregroundStyle(Color.kmOk)
        }
    }

    private func reload() async {
        await push.refreshAuthorization()
        if push.isAuthorized, !push.registeredOnServer { await push.syncWithServer() }
        await push.loadPrefs()
    }
}

/// Zamówienie otwierane z powiadomienia (po identyfikatorze — lista z `/api/mobile/orders`).
struct OrderByIdView: View {
    @Environment(AppModel.self) private var model
    let orderId: String
    @State private var state = AccountLoadState<AccountOrder?>()

    var body: some View {
        Group {
            if let order = state.value ?? nil {
                OrderDetailView(order: order)
            } else if let error = state.error {
                List {
                    Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
                }
                .kmList()
            } else if state.loading {
                List { Section { LoadingRow() }.kmRow() }.kmList()
            } else {
                ContentUnavailableView("Nie znaleziono zamówienia", systemImage: "shippingbox")
                    .background(Color.kmBackground.ignoresSafeArea())
            }
        }
        .task { await load() }
    }

    private func load() async {
        state.loading = true
        defer { state.loading = false }
        do {
            let orders = try await model.account.orders()
            state.value = .some(orders.first { $0.id == orderId })
            state.error = nil
        } catch {
            state.error = AccountError.describe(error)
        }
    }
}
