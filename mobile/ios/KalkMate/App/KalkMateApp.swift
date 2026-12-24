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

// tryb demo jest też dla recenzentów App Store, którzy nie mają kalkulatora
struct AppContainer: View {
    @State private var model: AppModel

    init() {
        var demo = UserDefaults.standard.bool(forKey: "km.demoMode")
        var screen: String?
        #if DEBUG
        // zrzuty ekranu w CI
        let args = ProcessInfo.processInfo.arguments
        screen = args.firstIndex(of: "-demoScreen").flatMap { args.indices.contains($0 + 1) ? args[$0 + 1] : nil }
        demo = demo || args.contains("-demo")
        #endif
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
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
                     completionHandler: @escaping () -> Void) {
        // pobieranie firmware skończyło się, gdy aplikacja była zawieszona
        if identifier == FirmwareDownloader.identifier {
            FirmwareDownloader.shared.handleBackgroundEvents(completionHandler)
        } else {
            completionHandler()
        }
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in PushCenter.shared.didRegister(token: deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        let message = error.localizedDescription
        Task { @MainActor in PushCenter.shared.didFailToRegister(message) }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
    }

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
