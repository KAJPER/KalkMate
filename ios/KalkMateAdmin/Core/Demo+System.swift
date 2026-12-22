import CoreImage
import Foundation
import UIKit

/// Stuby trybu demo dla grupy „Urządzenia i system” (zakładka „Więcej”) + `/api/admin/me`.
/// Kształty jak w website/src/app/api/admin/{me,devices,fw-update,captures,backups,moderators}.
/// Dane przykładowe — bez prawdziwych klientów.
extension DemoStubs {
    @objc static func stubSystem(_ r: DemoRequest) -> DemoReply? {
        DemoSystem.respond(r)
    }
}

enum DemoSystem {
    private static let h: Double = 3600
    private static let d: Double = 86_400

    static func respond(_ r: DemoRequest) -> DemoReply? {
        let now = r.now
        switch (r.method, r.route) {
        case ("GET", "/api/admin/me"):
            // `-demoModerator` — podgląd listy „Więcej” oczami moderatora.
            if ProcessInfo.processInfo.arguments.contains("-demoModerator") {
                return DemoReply(["ok": true, "owner": false, "username": "ola.support",
                                  "permissions": ["dashboard", "orders", "support", "mailbox", "devices", "captures"]])
            }
            return DemoReply(["ok": true, "owner": true])

        case ("GET", "/api/admin/devices"):
            return DemoReply(deviceList(q: r.query["q"] ?? "", now: now))
        case ("PATCH", "/api/admin/devices"):
            let id = (r.query["deviceId"] ?? "").uppercased()
            let action = r.query["action"] ?? "unpair"
            let done: String
            switch action {
            case "reset_token": done = "token_reset"
            case "unlock_switch": done = "switch_unlocked"
            default: done = action
            }
            return DemoReply(["ok": true, "action": .string(done), "deviceId": .string(id)])
        case ("DELETE", "/api/admin/devices"):
            return DemoReply(["ok": true, "deletedDeviceId": .string((r.query["deviceId"] ?? "").uppercased())])
        case ("GET", "/api/admin/devices/ble-relay"):
            return DemoReply(bleRelay(now))

        case ("GET", "/api/admin/fw-update"):
            return DemoReply(fwOverview(now))
        case ("POST", "/api/admin/fw-update"):
            let action = r.body?["action"].string ?? ""
            var out: [String: JSON] = ["ok": true, "overview": fwOverview(now)]
            if action == "send" {
                out["result"] = ["campaignId": "fw_demo", "eligible": 9, "due": 3,
                                 "sent": ["a@example.com", "b@example.com", "c@example.com"], "failed": [], "skipped": 0]
            }
            return DemoReply(.object(out))

        case ("GET", "/api/admin/captures"):
            return DemoReply(captures(device: (r.query["device"] ?? "").uppercased(), now: now))

        case ("GET", "/api/admin/backups"):
            return DemoReply(backups(now))
        case ("POST", "/api/admin/backups"):
            return DemoReply(["ok": true, "backup": backupJSON(now, ago: 0, size: 18_734_112)])

        case ("GET", "/api/admin/moderators"):
            return DemoReply(["ok": true, "moderators": .array(moderators(now))])
        case ("POST", "/api/admin/moderators"):
            let user = r.body?["username"].string ?? "nowy"
            return DemoReply(["ok": true,
                              "moderator": ["id": "mod_new", "username": .string(user), "permissions": r.body?["permissions"] ?? [],
                                            "createdAt": iso(now, 0), "lastLoginAt": .null],
                              "totp": totp(user)])
        default:
            break
        }

        if r.route.hasPrefix("/api/admin/devices/"), r.route.hasSuffix("/logs") {
            return DemoReply(["ok": true, "logs": .array(logs(now))])
        }
        if r.route.hasPrefix("/api/admin/captures/") {
            let name = String(r.route.dropFirst("/api/admin/captures/".count)).removingPercentEncoding ?? ""
            return DemoReply(status: 200, data: captureJPEG(name))
        }
        if r.route.hasPrefix("/api/admin/moderators/") {
            let id = String(r.route.dropFirst("/api/admin/moderators/".count))
            guard let m = moderators(now).first(where: { $0["id"].string == id }) else {
                return DemoReply(["ok": false, "error": "Nie ma takiego moderatora."], status: 404)
            }
            switch r.method {
            case "PATCH":
                var o = m.object ?? [:]
                o["permissions"] = r.body?["permissions"] ?? []
                return DemoReply(["ok": true, "moderator": .object(o)])
            case "POST":
                return DemoReply(["ok": true, "totp": totp(m["username"].string ?? "")])
            case "DELETE":
                return DemoReply(["ok": true])
            default:
                return nil
            }
        }
        return nil
    }

    // MARK: - Pomocnicze

    private static func ms(_ now: Date, _ ago: Double) -> JSON {
        .number(floor((now.timeIntervalSince1970 - ago) * 1000))
    }

    private static func iso(_ now: Date, _ ago: Double) -> JSON {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return .string(f.string(from: now.addingTimeInterval(-ago)))
    }

    // MARK: - Urządzenia

    private struct Dev {
        var id: String
        var email: String = ""
        var name: String = ""
        var license: String = ""
        var fw: String
        var lastAgo: Double
        var firstAgo: Double
        var requests: Int
        var ip: String
        var rentalDays: Double? = nil
        var locked = false
        var token = true
        var pairLock = false
        var switchLock = false
    }

    private static let devs: [Dev] = [
        Dev(id: "3C84279A1F20", email: "kacper.nowak@example.com", name: "Kacper", license: "KM-7Q2X-91LD", fw: "3.0.2",
            lastAgo: 90, firstAgo: 62 * d, requests: 1284, ip: "83.24.117.40"),
        Dev(id: "3C84279A2B44", email: "zuzia.w@example.com", name: "Zuzanna", license: "KM-P4RT-0X8C", fw: "3.0.2",
            lastAgo: 14 * 60, firstAgo: 41 * d, requests: 873, ip: "31.0.12.201"),
        Dev(id: "3C84279A3C18", email: "julia.z@example.com", name: "Julia", license: "KM-H8NA-55QE", fw: "3.0.1",
            lastAgo: 3 * h, firstAgo: 35 * d, requests: 512, ip: "5.173.40.9"),
        Dev(id: "3C84279A4D02", email: "michal.k@example.com", name: "Michał", license: "KM-ZZ71-KQ0P", fw: "2.1.8",
            lastAgo: 26 * h, firstAgo: 120 * d, requests: 2210, ip: "89.64.3.150", rentalDays: 24),
        Dev(id: "3C84279A5E91", email: "szkola.lo3@example.com", name: "LO nr 3 — wypożyczenie", fw: "2.1.8",
            lastAgo: 4 * d, firstAgo: 80 * d, requests: 341, ip: "212.87.2.66", rentalDays: -3, locked: true),
        Dev(id: "3C84279A6F37", email: "antek.l@example.com", name: "Antoni", license: "KM-AB12-CD34", fw: "3.1.0",
            lastAgo: 40 * 60, firstAgo: 9 * d, requests: 97, ip: "46.205.199.12"),
        Dev(id: "3C84279A7A55", fw: "3.0.2", lastAgo: 2 * d, firstAgo: 2 * d, requests: 0, ip: "193.19.165.4", token: false, switchLock: true),
        Dev(id: "3C84279A8B60", email: "natalia.d@example.com", name: "Natalia", license: "KM-9KD2-PL11", fw: "2.0.4",
            lastAgo: 19 * d, firstAgo: 200 * d, requests: 3105, ip: "78.88.240.3"),
        Dev(id: "3C84279A9C73", fw: "1.7.2", lastAgo: 64 * d, firstAgo: 320 * d, requests: 15, ip: "", token: false, pairLock: true),
    ]

    private static func deviceJSON(_ v: Dev, now: Date) -> JSON {
        let paired = !v.email.isEmpty
        let userId = paired ? "usr_" + v.id.suffix(6).lowercased() : ""
        return [
            "id": .string("dev_" + v.id.lowercased()),
            "deviceId": .string(v.id),
            "userId": paired ? .string(userId) : .null,
            "licenseCode": v.license.isEmpty ? .null : .string(v.license),
            "firstSeen": iso(now, v.firstAgo),
            "lastSeen": iso(now, v.lastAgo),
            "requestCount": .number(Double(v.requests)),
            "firmwareVersion": .string(v.fw),
            "lastIp": v.ip.isEmpty ? .null : .string(v.ip),
            "User": paired ? ["id": .string(userId), "email": .string(v.email), "name": .string(v.name)] : .null,
            "rentalUntil": v.rentalDays.map { iso(now, -$0 * d) } ?? .null,
            "rentalLocked": .bool(v.locked),
            "hasToken": .bool(v.token),
            "pairLockedUntil": v.pairLock ? iso(now, -40 * 60) : .null,
            "switchLockedUntil": v.switchLock ? iso(now, -18 * d) : .null,
        ]
    }

    private static func deviceList(q: String, now: Date) -> JSON {
        let needle = q.lowercased().filter { $0 != ":" && $0 != "-" && $0 != " " }
        let rows = devs.filter { v in
            needle.isEmpty || "\(v.id) \(v.email) \(v.license)".lowercased().replacingOccurrences(of: "-", with: "").contains(needle)
        }
        return [
            "ok": true,
            "q": .string(q),
            "stats": ["totalDevices": 412, "totalRequests": 186_204, "activeNow": 7, "active24h": 96,
                      "pairedCount": 371, "withTokenCount": 398, "rentalCount": 23],
            "devices": .array(rows.map { deviceJSON($0, now: now) }),
            "total": .number(Double(needle.isEmpty ? 412 : rows.count)),
            "limit": 100,
            "offset": 0,
            "hasMore": false,
        ]
    }

    private static func logs(_ now: Date) -> [JSON] {
        let entries: [(Double, String, String)] = [
            (95, "AI", "solve ok 4.2s img=38KB transport=wifi"),
            (100, "CAM", "capture 1600x1200 q=12 38KB"),
            (130, "WIFI", "connected rssi=-61 ch=6"),
            (2 * h, "BLE", "relay ok app=ios/1.0.0 mtu=247"),
            (2 * h + 30, "BLE", "bonded phone (code 482193)"),
            (5 * h, "OTA", "check: up to date 3.0.2 (stable)"),
            (5 * h + 5, "BOOT", "fw 3.0.2 reset=poweron psram=8MB bat=87%"),
            (26 * h, "PWR", "deep sleep (bat 9%)"),
        ]
        return entries.enumerated().map { i, e in
            ["id": .number(Double(1000 - i)), "deviceId": "3C84279A1F20",
             "deviceTs": ms(now, e.0 + 2), "receivedAt": ms(now, e.0), "tag": .string(e.1), "message": .string(e.2)]
        }
    }

    private static func bleRelay(_ now: Date) -> JSON {
        [
            "ok": true,
            "day": ["total": 1840, "ble": 212],
            "week": ["total": 11_906, "ble": 1_377],
            "apps": [["relayApp": "ios/1.0.0", "count": 801], ["relayApp": "android/1.0.0", "count": 512],
                     ["relayApp": "ios/0.9.2", "count": 64]],
            "devices": [
                ["deviceId": "3C84279A1F20", "userId": "usr_9a1f20", "firmwareVersion": "3.0.2",
                 "lastBleRelayAt": ms(now, 2 * h), "lastRelayApp": "ios/1.0.0", "lastTransport": "wifi"],
                ["deviceId": "3C84279A6F37", "userId": "usr_9a6f37", "firmwareVersion": "3.1.0",
                 "lastBleRelayAt": ms(now, 40 * 60), "lastRelayApp": "android/1.0.0", "lastTransport": "ble"],
                ["deviceId": "3C84279A2B44", "userId": "usr_9a2b44", "firmwareVersion": "3.0.2",
                 "lastBleRelayAt": ms(now, 20 * h), "lastRelayApp": "ios/1.0.0", "lastTransport": "ble"],
            ],
            "relayDevicesWeek": 58,
        ]
    }

    // MARK: - Firmware

    private static func fwOverview(_ now: Date) -> JSON {
        let outdated: [JSON] = devs.filter { FwVersion.compare($0.fw, "3.0.2") < 0 }.map { v in
            [
                "deviceId": .string(v.id), "firmwareVersion": .string(v.fw), "lastSeen": ms(now, v.lastAgo),
                "userId": v.email.isEmpty ? .null : .string("usr_" + v.id.suffix(6).lowercased()),
                "email": v.email.isEmpty ? .null : .string(v.email),
                "active": .bool(v.lastAgo < 180 * d),
                "noticeCount": .number(v.email.isEmpty ? 0 : 2), "lastNoticeAt": v.email.isEmpty ? .null : ms(now, 3 * d),
            ]
        }
        return [
            "ok": true,
            "defaults": ["targetVersion": "3.0.2", "durationDays": 14, "intervalDays": 2],
            "totalDevices": 412,
            "versions": [
                ["version": "3.1.0", "count": 2, "paired": 2, "lastSeen": ms(now, 40 * 60)],
                ["version": "3.0.2", "count": 255, "paired": 236, "lastSeen": ms(now, 90)],
                ["version": "3.0.1", "count": 64, "paired": 60, "lastSeen": ms(now, 3 * h)],
                ["version": "2.1.8", "count": 58, "paired": 49, "lastSeen": ms(now, 26 * h)],
                ["version": "2.0.4", "count": 22, "paired": 17, "lastSeen": ms(now, 19 * d)],
                ["version": "1.7.2", "count": 9, "paired": 5, "lastSeen": ms(now, 64 * d)],
                ["version": "", "count": 2, "paired": 0, "lastSeen": .null],
            ],
            "outdated": .array(outdated),
            "campaign": ["id": "fw_demo", "targetVersion": "3.0.2", "deadline": ms(now, -9 * d), "intervalDays": 2,
                         "active": true, "createdAt": ms(now, 5 * d), "stoppedAt": .null, "outdatedDevices": 171],
            "stats": ["noticesSent": 214, "usersNotified": 131, "targetsAtStart": 140, "usersUpdated": 52,
                      "usersOutdatedNow": 88, "usersDueNow": 9],
            "beta": ["version": "3.1.0", "notes": "Nowy silnik OCR wzorów, szybsze parowanie z telefonem.", "updatedAt": ms(now, 6 * d)],
            "stableVersion": "3.0.2",
            "availableBuilds": [
                ["version": "3.1.1", "size": 1_874_320, "hasSig": true, "mtime": ms(now, 1 * d)],
                ["version": "3.1.0", "size": 1_869_104, "hasSig": true, "mtime": ms(now, 6 * d)],
                ["version": "3.0.2", "size": 1_851_776, "hasSig": true, "mtime": ms(now, 30 * d)],
            ],
            "betaDevices": [
                "count": 3,
                "devices": [
                    ["deviceId": "3C84279A6F37", "firmwareVersion": "3.1.0", "lastSeen": ms(now, 40 * 60)],
                    ["deviceId": "3C84279B0A11", "firmwareVersion": "3.1.0", "lastSeen": ms(now, 5 * h)],
                    ["deviceId": "3C84279B0B22", "firmwareVersion": "3.0.2", "lastSeen": ms(now, 2 * d)],
                ],
            ],
        ]
    }

    // MARK: - Zdjęcia

    private static let captureSpecs: [(device: String, ago: Double, kb: Int)] = [
        ("3C84279A1F20", 95, 38), ("3C84279A6F37", 41 * 60, 41), ("3C84279A2B44", 15 * 60, 36),
        ("3C84279A1F20", 2 * h, 39), ("3C84279A3C18", 3 * h, 44), ("3C84279A1F20", 6 * h, 35),
        ("3C84279A4D02", 26 * h, 47), ("3C84279A2B44", 30 * h, 33), ("3C84279A1F20", 2 * d, 40),
        ("3C84279A3C18", 3 * d, 42), ("3C84279A6F37", 4 * d, 37), ("3C84279A2B44", 5 * d, 39),
    ]

    private static func captures(device: String, now: Date) -> JSON {
        let rows = captureSpecs.enumerated().filter { device.isEmpty || $0.element.device == device }
        let items: [JSON] = rows.map { i, c in
            ["filename": .string("\(c.device)_\(Int(now.timeIntervalSince1970 - c.ago))_\(i).jpg"),
             "deviceId": .string(c.device), "timestamp": iso(now, c.ago), "sizeKB": .number(Double(c.kb))]
        }
        var byDevice: [String: Int] = [:]
        for c in captureSpecs { byDevice[c.device, default: 0] += 1 }
        return [
            "ok": true,
            "items": .array(items),
            "nextBefore": .null,
            "hasMore": false,
            "stats": [
                "total": .number(Double(captureSpecs.count)),
                "filtered": .number(Double(rows.count)),
                "totalSizeKB": .number(Double(rows.reduce(0) { $0 + $1.element.kb })),
                "uniqueDevices": .number(Double(byDevice.count)),
                "byDevice": .array(byDevice.sorted { $0.value > $1.value }.map { ["deviceId": .string($0.key), "count": .number(Double($0.value))] }),
            ],
        ]
    }

    /// Syntetyczne „zdjęcie zadania” — kartka z treścią zadania (JPEG).
    static func captureJPEG(_ name: String) -> Data {
        let tasks = [
            ("Zadanie 7. (0–2)", "Rozwiąż nierówność", "x² − 5x + 6 < 0"),
            ("Zadanie 12. (0–3)", "Oblicz granicę", "lim (2n² + 3)/(n² − 1)"),
            ("Zadanie 4. (0–1)", "Prędkość ciała po t = 3 s", "v = v₀ + a·t, a = 2 m/s²"),
            ("Zadanie 9. (0–2)", "Uzgodnij równanie reakcji", "Fe + O₂ → Fe₂O₃"),
            ("Zadanie 15. (0–4)", "Wyznacz ekstrema funkcji", "f(x) = x³ − 3x² + 2"),
        ]
        let idx = name.utf8.reduce(0) { ($0 &* 31 &+ Int($1)) & 0xFFFF } % tasks.count
        let t = tasks[idx]
        let size = CGSize(width: 640, height: 480)
        let fmt = UIGraphicsImageRendererFormat()
        fmt.scale = 1
        let img = UIGraphicsImageRenderer(size: size, format: fmt).image { ctx in
            UIColor(red: 0.93, green: 0.91, blue: 0.86, alpha: 1).setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
            UIColor(red: 0.75, green: 0.82, blue: 0.92, alpha: 1).setStroke()
            for y in stride(from: 60.0, to: 480.0, by: 32.0) {
                let p = UIBezierPath()
                p.move(to: CGPoint(x: 0, y: y))
                p.addLine(to: CGPoint(x: 640, y: y))
                p.lineWidth = 1
                p.stroke()
            }
            let ink = UIColor(red: 0.12, green: 0.14, blue: 0.22, alpha: 1)
            (t.0 as NSString).draw(at: CGPoint(x: 40, y: 70), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 30), .foregroundColor: ink])
            (t.1 as NSString).draw(at: CGPoint(x: 40, y: 150), withAttributes: [.font: UIFont.systemFont(ofSize: 28), .foregroundColor: ink])
            (t.2 as NSString).draw(at: CGPoint(x: 60, y: 230), withAttributes: [.font: UIFont.italicSystemFont(ofSize: 38), .foregroundColor: ink])
            UIColor.black.withAlphaComponent(0.12).setFill()
            ctx.fill(CGRect(x: 0, y: 420, width: 640, height: 60))
        }
        return img.jpegData(compressionQuality: 0.7) ?? Data()
    }

    // MARK: - Kopie

    private static func backupJSON(_ now: Date, ago: Double, size: Int) -> JSON {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyyMMdd-HHmmss"
        let date = now.addingTimeInterval(-ago)
        return ["name": .string("kalkmate-\(f.string(from: date)).db.gz"), "size": .number(Double(size)), "createdAt": iso(now, ago)]
    }

    private static func backups(_ now: Date) -> JSON {
        let list: [JSON] = (0..<8).map { i in
            backupJSON(now, ago: 5 * h + Double(i) * d, size: 18_700_000 - i * 61_000)
        }
        return [
            "ok": true,
            "dir": "/var/www/kalkmate/backups",
            "keepDays": 30,
            "offsite": "b2:kalkmate-backups",
            "lastAt": list.first?["createdAt"] ?? .null,
            "backups": .array(list),
        ]
    }

    // MARK: - Moderatorzy

    private static func moderators(_ now: Date) -> [JSON] {
        [
            ["id": "mod_1", "username": "ola.support", "permissions": ["support", "mailbox", "orders", "dashboard"],
             "createdAt": iso(now, 90 * d), "lastLoginAt": iso(now, 2 * h)],
            ["id": "mod_2", "username": "bartek.magazyn", "permissions": ["orders", "inventory", "labels", "devices"],
             "createdAt": iso(now, 40 * d), "lastLoginAt": iso(now, 3 * d)],
            ["id": "mod_3", "username": "marketing.ewa", "permissions": ["coupons", "newsletter", "reviews", "analytics", "affiliates"],
             "createdAt": iso(now, 12 * d), "lastLoginAt": .null],
        ]
    }

    private static func totp(_ user: String) -> JSON {
        let secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
        let uri = "otpauth://totp/KalkMate%20Admin:\(user)?secret=\(secret)&issuer=KalkMate%20Admin"
        return ["secret": .string(secret), "otpauth": .string(uri), "qr": .string(qrDataURL(uri))]
    }

    private static func qrDataURL(_ text: String) -> String {
        guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return "" }
        filter.setValue(Data(text.utf8), forKey: "inputMessage")
        filter.setValue("M", forKey: "inputCorrectionLevel")
        guard let out = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)),
              let cg = CIContext().createCGImage(out, from: out.extent),
              let png = UIImage(cgImage: cg).pngData()
        else { return "" }
        return "data:image/png;base64," + png.base64EncodedString()
    }
}
