import Foundation
import UIKit
import UserNotifications

/// Powiadomienia lokalne o wysyłce zadania przez telefon (z `evt solve`, BEZ treści zadania — 9.10).
@MainActor
enum Notifier {
    static func requestPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    static func solvePhase(_ phase: String) {
        guard UIApplication.shared.applicationState != .active else { return }
        let content = UNMutableNotificationContent()
        switch phase {
        case "connecting":
            content.title = L("KalkMate")
            content.body = L("Kalkulator wysyła zadanie przez telefon")
        case "done":
            content.title = L("KalkMate")
            content.body = L("Rozwiązanie dotarło na kalkulator")
        case "queued", "error":
            content.title = L("KalkMate")
            content.body = L("Nie udało się wysłać zadania — jest w kolejce na kalkulatorze")
        default:
            return
        }
        content.threadIdentifier = "solve"
        // Ten sam identyfikator — kolejne fazy zastępują poprzednie powiadomienie.
        let req = UNNotificationRequest(identifier: "km.solve", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }
}
