import Foundation

/// Stuby trybu demo dla grupy „Urządzenia i system” (zakładka „Więcej”) + `/api/admin/me`.
/// Kształty jak w website/src/app/api/admin/{me,devices,fw-update,captures,backups,moderators}.
extension DemoStubs {
    @objc static func stubSystem(_ r: DemoRequest) -> DemoReply? {
        DemoSystem.respond(r)
    }
}

enum DemoSystem {
    static func respond(_ r: DemoRequest) -> DemoReply? {
        switch (r.method, r.route) {
        case ("GET", "/api/admin/me"):
            // `-demoModerator` — podgląd listy „Więcej” oczami moderatora.
            if ProcessInfo.processInfo.arguments.contains("-demoModerator") {
                return DemoReply(["ok": true, "owner": false, "username": "ola.support",
                                  "permissions": ["dashboard", "orders", "support", "mailbox", "devices", "captures"]])
            }
            return DemoReply(["ok": true, "owner": true])
        default:
            return nil
        }
    }
}
