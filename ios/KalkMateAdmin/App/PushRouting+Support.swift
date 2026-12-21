import Foundation
import Observation

/// Deep link z powiadomienia `support_message` (serwer: `notifySupportMessage` w
/// website/src/lib/adminPush.ts — payload `{type: "support_message", chatId}`) do rozmowy
/// w „Czacie klientów”.
///
/// Ekran `SupportChatsView` sam otwiera rozmowę z `pendingChatId`, gdy jest widoczny albo gdy
/// zostanie otwarty. Do pełnego działania z zamkniętej sekcji trzeba jeszcze (poza plikami grupy
/// Klienci) w `AppDelegate.userNotificationCenter(_:didReceive:)` ustawić
/// `SupportDeepLink.shared.open(chatId:)` dla `PushManager.supportChatId(from:)`, a w `RootView`
/// po zmianie `SupportDeepLink.shared.pendingChatId` przełączyć na zakładkę „Więcej”
/// i wejść w sekcję `.support`.
@MainActor
@Observable
final class SupportDeepLink {
    static let shared = SupportDeepLink()

    /// Rozmowa do otwarcia (czyszczona przez ekran czatu po otwarciu).
    var pendingChatId: String?

    func open(chatId: String) {
        pendingChatId = chatId
    }

    /// Pobiera i czyści oczekujący link.
    func take() -> String? {
        defer { pendingChatId = nil }
        return pendingChatId
    }
}

extension PushManager {
    /// `chatId` z powiadomienia `support_message` (także zagnieżdżone `data.chatId`).
    nonisolated static func supportChatId(from userInfo: [AnyHashable: Any]) -> String? {
        let type = userInfo["type"] as? String
        if let type, type != "support_message" { return nil }
        for key in ["chatId", "chat_id"] {
            if let v = userInfo[key] as? String, !v.isEmpty { return v }
        }
        if let data = userInfo["data"] as? [String: Any] {
            for key in ["chatId", "chat_id"] {
                if let v = data[key] as? String, !v.isEmpty { return v }
            }
        }
        return nil
    }
}
