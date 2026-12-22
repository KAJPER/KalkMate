import SwiftUI
import UIKit
import UserNotifications

@main
struct KalkMateApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    init() {
        KMAppearance.apply()
    }

    var body: some Scene {
        WindowGroup {
            AppContainer()
                .tint(.kmLime)
        }
    }
}

/// Przełącza między trybem normalnym a demo (argument `-demo` albo przycisk „Wypróbuj bez kalkulatora”
/// — dla recenzji App Store, bo aplikacja wymaga sprzętu).
struct AppContainer: View {
    @State private var model: AppModel

    init() {
        let args = ProcessInfo.processInfo.arguments
        let screen = args.firstIndex(of: "-demoScreen").flatMap { args.indices.contains($0 + 1) ? args[$0 + 1] : nil }
        let demo = args.contains("-demo") || UserDefaults.standard.bool(forKey: "km.demoMode")
        _model = State(initialValue: AppModel(demo: demo, demoScreen: screen))
    }

    var body: some View {
        RootView(switchDemo: { on in
            UserDefaults.standard.set(on, forKey: "km.demoMode")
            model = AppModel(demo: on, demoScreen: nil)
            model.start()
        })
        .environment(model)
        .id(ObjectIdentifier(model))
        .task { model.start() }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Kliknięcia w powiadomienia (push z serwera i lokalne z „Internet przez telefon”).
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
                     completionHandler: @escaping () -> Void) {
        // Pobieranie firmware w tle zakończyło się, gdy aplikacja była zawieszona (11.2).
        if identifier == FirmwareDownloader.identifier {
            FirmwareDownloader.shared.backgroundCompletion = completionHandler
        } else {
            completionHandler()
        }
    }

    // MARK: Powiadomienia push (APNs) — `PushCenter`

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in PushCenter.shared.didRegister(token: deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        let message = error.localizedDescription
        Task { @MainActor in PushCenter.shared.didFailToRegister(message) }
    }

    /// Powiadomienie przy otwartej aplikacji — pokaż baner.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
    }

    /// Kliknięcie → zamówienie / tokeny / aktualizacja kalkulatora (`screen`, `orderId` w payloadzie).
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let link = PushLink.from(response.notification.request.content.userInfo)
        if let link {
            Task { @MainActor in PushCenter.shared.pendingLink = link }
        }
        completionHandler()
    }
}
