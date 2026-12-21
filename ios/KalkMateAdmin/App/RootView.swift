import SwiftUI

/// Korzeń: logowanie albo zakładki; nakładka blokady i prywatności; push → szczegóły zamówienia.
struct RootView: View {
    @Environment(APIClient.self) private var api
    @Environment(PushManager.self) private var push
    @Environment(AppRouter.self) private var router
    @Environment(AppLock.self) private var lock
    @Environment(\.scenePhase) private var scenePhase
    @State private var supportLink = SupportDeepLink.shared

    var body: some View {
        @Bindable var router = router
        ZStack {
            if api.needsLogin {
                LoginView()
                    .transition(.opacity)
            } else {
                MainTabs()
                    .transition(.opacity)
            }
            if lock.locked || scenePhase != .active {
                LockScreen()
                    .transition(.opacity)
                    .zIndex(1)
            }
        }
        .animation(.default, value: api.needsLogin)
        .animation(.default, value: lock.locked)
        .sheet(item: $router.presentedOrder) { ref in
            NavigationStack {
                OrderDetailView(orderId: ref.id)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Zamknij") { router.presentedOrder = nil }
                        }
                    }
            }
        }
        .task {
            push.attach(api)
            await push.refreshAuthorization()
            await lock.unlock()
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background:
                lock.lockIfNeeded()
            case .active:
                Task {
                    await lock.unlock()
                    await push.refreshAuthorization()
                }
            default:
                break
            }
        }
        .onChange(of: api.needsLogin) { _, needsLogin in
            if !needsLogin {
                Task { await push.syncWithServer() }
                openPending()
            } else {
                router.presentedOrder = nil
            }
        }
        .onChange(of: push.pendingOrderId) { _, _ in openPending() }
        .onChange(of: push.pendingView) { _, _ in openPending() }
        .onChange(of: supportLink.pendingChatId) { _, _ in openPending() }
        .onAppear { openPending() }
    }

    /// Otwiera to, co wskazało kliknięte powiadomienie (po zalogowaniu).
    private func openPending() {
        guard !api.needsLogin else { return }
        if let id = push.pendingOrderId {
            push.pendingOrderId = nil
            router.presentedOrder = OrderRef(id: id)
        }
        if let view = push.pendingView {
            push.pendingView = nil
            router.presentedOrder = nil
            router.tab = view == "to_ship" ? .fulfillment : .orders
        }
        // Rozmowa z czatu: tylko przełączenie zakładki — `pendingChatId` zostaje, bo czytają je
        // `MoreView` (wejście w sekcję `.support`) i `SupportChatsView` (otwarcie rozmowy, `take()`).
        if supportLink.pendingChatId != nil {
            router.presentedOrder = nil
            router.tab = .more
        }
    }
}

struct MainTabs: View {
    @Environment(AppRouter.self) private var router

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.tab) {
            DashboardView()
                .tabItem { Label("Pulpit", systemImage: "chart.bar.xaxis") }
                .tag(AppTab.dashboard)
            FulfillmentView()
                .tabItem { Label("Realizacja", systemImage: "shippingbox") }
                .tag(AppTab.fulfillment)
            OrdersView()
                .tabItem { Label("Zamówienia", systemImage: "list.bullet.rectangle") }
                .tag(AppTab.orders)
            MoreView()
                .tabItem { Label("Więcej", systemImage: "square.grid.2x2") }
                .tag(AppTab.more)
            SettingsView()
                .tabItem { Label("Ustawienia", systemImage: "gearshape") }
                .tag(AppTab.settings)
        }
    }
}

/// Ekran blokady (też zasłona prywatności w przełączniku aplikacji).
struct LockScreen: View {
    @Environment(AppLock.self) private var lock

    var body: some View {
        ZStack {
            Color.brandBackground.ignoresSafeArea()
            VStack(spacing: 18) {
                Image(systemName: "lock.fill")
                    .font(.system(size: 44))
                    .foregroundStyle(Color.brandLime)
                    .accessibilityHidden(true)
                Text("KalkMate Admin")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(.white)
                if lock.locked {
                    if let e = lock.error {
                        Text(e)
                            .font(.callout)
                            .foregroundStyle(.white.opacity(0.7))
                            .multilineTextAlignment(.center)
                    }
                    Button {
                        Task { await lock.unlock() }
                    } label: {
                        Label("Odblokuj (\(lock.biometryName))", systemImage: lock.biometrySymbol)
                            .padding(.horizontal, 8)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color.brandLime)
                    .foregroundStyle(Color.brandBackground) // ciemny tekst na limonce
                    .disabled(lock.authenticating)
                }
            }
            .padding()
        }
        .environment(\.colorScheme, .dark)
    }
}
