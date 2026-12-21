import UIKit
import UserNotifications

/// Delegat aplikacji — token APNs i obsługa kliknięć w powiadomienia.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in PushManager.shared.didRegister(token: deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        let message = error.localizedDescription
        Task { @MainActor in PushManager.shared.didFailToRegister(APIError.message(message)) }
    }

    // MARK: - UNUserNotificationCenterDelegate

    /// Powiadomienie przy otwartej aplikacji — pokaż baner i ustaw licznik z payloadu.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        if let badge = PushManager.badge(from: notification.request.content.userInfo) {
            center.setBadgeCount(badge) { _ in }
        }
        completionHandler([.banner, .list, .sound, .badge])
    }

    /// Kliknięcie w powiadomienie → otwórz zamówienie (`orderId` w payloadzie) albo rozmowę
    /// z „Czatu klientów” (`type: "support_message"`, `chatId`).
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        let chatId = PushManager.supportChatId(from: info)
        let orderId = PushManager.orderId(from: info)
        let view = PushManager.view(from: info)
        Task { @MainActor in
            // Czat klienta: `RootView` przełącza na „Więcej”, `MoreView` wchodzi w sekcję
            // „Czat klientów”, a `SupportChatsView` otwiera rozmowę (patrz `PushRouting+Support.swift`).
            if let chatId {
                SupportDeepLink.shared.open(chatId: chatId)
            // Konkretne zamówienie ma pierwszeństwo; `view: "to_ship"` → Realizacja.
            } else if let orderId {
                PushManager.shared.pendingOrderId = orderId
            } else if let view {
                PushManager.shared.pendingView = view
            }
        }
        completionHandler()
    }
}
