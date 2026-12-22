import UIKit
import XCTest
@testable import KalkMateAdmin

/// Dekodowanie odpowiedzi API grupy „Urządzenia i system” — przykłady z kształtów w
/// website/src/app/api/admin/{me,devices,devices/ble-relay,devices/[id]/logs,fw-update,
/// captures,backups,moderators}.
final class SystemDecodingTests: XCTestCase {
    // MARK: - /me i uprawnienia

    func testIdentityOwnerAndModerator() throws {
        let owner = try AdminIdentity.decode(#"{"ok":true,"owner":true}"#)
        XCTAssertTrue(owner.owner)
        XCTAssertTrue(AdminSection.allCases.allSatisfy { $0.visible(to: owner) })

        let mod = try AdminIdentity.decode(#"{"ok":true,"owner":false,"username":"ola","permissions":["devices","fw-update","mailbox","bogus"]}"#)
        XCTAssertFalse(mod.owner)
        XCTAssertEqual(mod.username, "ola")
        XCTAssertTrue(AdminSection.devices.visible(to: mod))
        XCTAssertTrue(AdminSection.fwUpdate.visible(to: mod))
        XCTAssertTrue(AdminSection.mailmaster.visible(to: mod), "Pocztamaster = sekcja mailbox")
        XCTAssertFalse(AdminSection.captures.visible(to: mod))
        XCTAssertFalse(AdminSection.moderators.visible(to: mod))
        XCTAssertTrue(AdminSection.moderators.ownerOnly)
        XCTAssertTrue(AdminSection.shop.ownerOnly)
    }

    func testSectionPermissionsAreKnownKeys() {
        let keys = Set(ModeratorPermission.all.map { $0.key })
        for s in AdminSection.allCases {
            if let p = s.permission { XCTAssertTrue(keys.contains(p), "\(s) → \(p) spoza ADMIN_SECTIONS") }
        }
    }

    // MARK: - Urządzenia

    func testDeviceList() throws {
        let json = """
        {
          "ok": true, "q": "",
          "stats": {"totalDevices": 412, "totalRequests": "186204", "activeNow": 7, "active24h": 96,
                    "pairedCount": 371, "withTokenCount": 398, "rentalCount": 23},
          "devices": [
            {"id": "c1", "deviceId": "3C84279A1F20", "userId": "usr_1", "licenseCode": "KM-AAAA-BBBB",
             "firstSeen": "2026-10-01T10:00:00.000Z", "lastSeen": 1766300000000, "requestCount": 1284,
             "firmwareVersion": "3.0.2", "lastIp": "83.24.117.40",
             "User": {"id": "usr_1", "email": "jan@example.com", "name": "Jan"},
             "rentalUntil": "2027-05-15T21:59:59.000Z", "rentalLocked": false, "hasToken": true,
             "pairLockedUntil": null},
            {"id": "c2", "deviceId": "3C84279A9C73", "userId": null, "licenseCode": null,
             "firstSeen": null, "lastSeen": "2026-12-01T08:00:00.000Z", "requestCount": null,
             "firmwareVersion": null, "lastIp": null, "User": null,
             "rentalUntil": null, "rentalLocked": 1, "hasToken": false,
             "pairLockedUntil": "2099-01-01T00:00:00.000Z",
             "switchLockedUntil": "2099-01-21T13:01:00.000Z"}
          ],
          "total": 412, "limit": 100, "offset": 0, "hasMore": true
        }
        """
        let r = try SysDeviceList.decode(json)
        XCTAssertEqual(r.stats.totalDevices, 412)
        XCTAssertEqual(r.stats.totalRequests, 186_204)
        XCTAssertEqual(r.devices.count, 2)
        XCTAssertTrue(r.hasMore)
        let a = r.devices[0]
        XCTAssertTrue(a.isPaired)
        XCTAssertEqual(a.accountLabel, "jan@example.com")
        XCTAssertEqual(a.requestCount, 1284)
        XCTAssertNotNil(a.lastSeen)
        XCTAssertNotNil(a.rentalUntil)
        XCTAssertTrue(a.hasRental)
        let b = r.devices[1]
        XCTAssertFalse(b.isPaired)
        XCTAssertTrue(b.rentalLocked)
        XCTAssertTrue(b.aiBlocked())
        XCTAssertNotNil(b.pairLockedUntil)
        XCTAssertNil(a.switchLockedUntil) // starsze API: brak pola
        XCTAssertNotNil(b.switchLockedUntil)
        XCTAssertEqual(b.firmwareVersion, "")
        XCTAssertEqual(SysFmt.mac(a.deviceId), "3C:84:27:9A:1F:20")
    }

    func testDeviceLogs() throws {
        let logs = SysDeviceLog.list(try JSON.parse(#"""
        {"ok":true,"deviceId":"3C84279A1F20","logs":[
          {"id":12,"deviceId":"3C84279A1F20","deviceTs":1766300000000,"receivedAt":1766300002000,"tag":"WIFI","message":"connected rssi=-61"},
          {"id":11,"deviceId":"3C84279A1F20","deviceTs":null,"receivedAt":1766290000000,"tag":"BOOT","message":"fw 3.0.2"}
        ]}
        """#))
        XCTAssertEqual(logs.count, 2)
        XCTAssertEqual(logs[0].tag, "WIFI")
        XCTAssertNil(logs[1].deviceTs)
        XCTAssertNotNil(logs[1].receivedAt)
    }

    func testBleRelay() throws {
        let r = try BleRelayStats.decode("""
        {"ok":true,"day":{"total":200,"ble":50},"week":{"total":0,"ble":0},
         "apps":[{"relayApp":"ios/1.0.0","count":"12"},{"relayApp":null,"count":3}],
         "devices":[{"deviceId":"AABBCCDDEEFF","userId":null,"firmwareVersion":"3.0.2",
                     "lastBleRelayAt":1766300000000,"lastRelayApp":"android/1.0.0","lastTransport":"ble"}],
         "relayDevicesWeek":4}
        """)
        XCTAssertEqual(r.day.pct ?? 0, 25, accuracy: 0.001)
        XCTAssertNil(r.week.pct)
        XCTAssertEqual(r.apps.count, 2)
        XCTAssertEqual(r.apps[0].count, 12)
        XCTAssertEqual(r.apps[1].app, "(nieznana)")
        XCTAssertEqual(r.devices.first?.lastTransport, "ble")
        XCTAssertNotNil(r.devices.first?.lastBleRelayAt)
        XCTAssertEqual(r.relayDevicesWeek, 4)
        XCTAssertEqual(BleRelayStats.appLabel("ios/1.0.0"), "iPhone 1.0.0")
        XCTAssertEqual(BleRelayStats.appLabel("android/2.1"), "Android 2.1")
    }

    // MARK: - Firmware

    private let fwJSON = """
    {
      "ok": true,
      "defaults": {"targetVersion": "3.0.2", "durationDays": 14, "intervalDays": 2},
      "totalDevices": 10,
      "versions": [{"version": "3.0.2", "count": 6, "paired": 5, "lastSeen": 1766300000000},
                   {"version": "", "count": 4, "paired": 0, "lastSeen": null}],
      "outdated": [{"deviceId": "AABBCCDDEEFF", "firmwareVersion": "2.1.8", "lastSeen": 1766300000000,
                    "userId": "u1", "email": "a@example.com", "active": true, "noticeCount": 2, "lastNoticeAt": 1766200000000}],
      "campaign": {"id": "c1", "targetVersion": "3.0.2", "deadline": 1767000000000, "intervalDays": 2,
                   "active": true, "createdAt": 1766000000000, "stoppedAt": null, "outdatedDevices": 4},
      "stats": {"noticesSent": 10, "usersNotified": 6, "targetsAtStart": 8, "usersUpdated": 3, "usersOutdatedNow": 5, "usersDueNow": 1},
      "beta": {"version": "3.1.0", "notes": "OCR", "updatedAt": 1766100000000},
      "stableVersion": "3.0.2",
      "availableBuilds": [{"version": "3.1.1", "size": 1874320, "hasSig": true, "mtime": 1766100000000},
                          {"version": "3.1.2", "size": 1874320, "hasSig": false, "mtime": 1766100000000},
                          {"version": "3.0.1", "size": 1874320, "hasSig": true, "mtime": 1766100000000}],
      "betaDevices": {"count": 1, "devices": [{"deviceId": "112233445566", "firmwareVersion": "3.1.0", "lastSeen": "2026-12-20T10:00:00Z"}]}
    }
    """

    func testFwOverview() throws {
        let o = try FwOverview.decode(fwJSON)
        XCTAssertEqual(o.defaultTarget, "3.0.2")
        XCTAssertEqual(o.totalDevices, 10)
        XCTAssertEqual(o.versions.count, 2)
        XCTAssertEqual(o.share(o.versions[0]), 0.6, accuracy: 0.0001)
        XCTAssertEqual(o.outdated.first?.noticeCount, 2)
        XCTAssertEqual(o.activeCampaign?.targetVersion, "3.0.2")
        XCTAssertNotNil(o.campaign?.deadline)
        XCTAssertNil(o.campaign?.stoppedAt)
        XCTAssertEqual(o.stats?.usersUpdated, 3)
        XCTAssertEqual(o.beta?.version, "3.1.0")
        XCTAssertEqual(o.betaCount, 1)
        XCTAssertEqual(o.betaDevices.first?.deviceId, "112233445566")
        XCTAssertEqual(o.betaCandidates.map(\.version), ["3.1.1"], "tylko podpisane i wyższe niż stabilna")
    }

    func testFwActionResponseWithOverviewAndSendResult() throws {
        let raw = try JSON.parse(#"{"ok":true,"result":{"campaignId":"c1","eligible":5,"due":2,"sent":["a@x.pl","b@x.pl"],"failed":[{"email":"c@x.pl","error":"x"}],"skipped":0},"overview":\#(fwJSON)}"#)
        let o = FwOverview(json: raw)
        XCTAssertEqual(o.stableVersion, "3.0.2")
        let s = FwSendResult(json: raw)
        XCTAssertEqual(s.sent, 2)
        XCTAssertEqual(s.failed, 1)
        XCTAssertEqual(s.due, 2)

        let empty = FwOverview(json: try JSON.parse(#"{"ok":true,"campaign":null,"stats":null,"beta":null}"#))
        XCTAssertNil(empty.campaign)
        XCTAssertNil(empty.beta)
        XCTAssertNil(empty.activeCampaign)
    }

    func testFwVersionCompare() {
        XCTAssertEqual(FwVersion.compare("3.0.10", "3.0.9"), 1)
        XCTAssertEqual(FwVersion.compare("v2.1.8", "2.1.8"), 0)
        XCTAssertEqual(FwVersion.compare("", "1.0.0"), -1)
        XCTAssertFalse(FwVersion.isValid("3.0"))
        XCTAssertTrue(FwVersion.isValid("3.0.2"))
    }

    // MARK: - Zdjęcia

    func testCaptures() throws {
        let p = try SysCapturePage.decode("""
        {"ok":true,"items":[{"filename":"AABBCCDDEEFF_1766300000.jpg","deviceId":"AABBCCDDEEFF","timestamp":"2026-12-21T07:33:20.000Z","sizeKB":38}],
         "nextBefore":"1766300000000","hasMore":true,
         "stats":{"total":120,"filtered":1,"totalSizeKB":4210,"uniqueDevices":9,"byDevice":[{"deviceId":"AABBCCDDEEFF","count":"7"}]}}
        """)
        XCTAssertEqual(p.items.count, 1)
        XCTAssertEqual(p.items[0].imagePath, "/api/admin/captures/AABBCCDDEEFF_1766300000.jpg")
        XCTAssertNotNil(p.items[0].timestamp)
        XCTAssertEqual(p.nextBefore, "1766300000000")
        XCTAssertTrue(p.hasMore)
        XCTAssertEqual(p.total, 120)
        XCTAssertEqual(p.byDevice.first?.count, 7)
    }

    // MARK: - Kopie

    func testBackups() throws {
        let s = try SysBackupStatus.decode("""
        {"ok":true,"dir":"/srv/backups","keepDays":30,"offsite":null,"lastAt":"2026-12-21T03:00:00.000Z",
         "backups":[{"name":"kalkmate-20261221-030000.db.gz","size":18734112,"createdAt":"2026-12-21T03:00:00.000Z"}]}
        """)
        XCTAssertEqual(s.backups.count, 1)
        XCTAssertNil(s.offsite)
        XCTAssertEqual(s.keepDays, 30)
        let lastAt = try XCTUnwrap(s.lastAt)
        XCTAssertFalse(s.isStale(now: lastAt.addingTimeInterval(3600)))
        XCTAssertTrue(s.isStale(now: lastAt.addingTimeInterval(30 * 3600)))
        XCTAssertTrue(SysBackupStatus(json: .object([:])).isStale())
    }

    // MARK: - Moderatorzy

    func testModeratorsAndTotp() throws {
        let list = SysModerator.list(try JSON.parse("""
        {"ok":true,"moderators":[{"id":"m1","username":"ola","permissions":["support","mailbox"],
          "createdAt":"2026-12-01 10:00:00","lastLoginAt":null}]}
        """))
        XCTAssertEqual(list.count, 1)
        XCTAssertEqual(list[0].permissions, ["support", "mailbox"])
        XCTAssertNil(list[0].lastLoginAt)
        XCTAssertNotNil(list[0].createdAt)

        // 1×1 PNG.
        let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
        let t = try XCTUnwrap(SysTotpSetup(json: try JSON.parse("""
        {"ok":true,"totp":{"secret":"JBSWY3DPEHPK3PXP","otpauth":"otpauth://totp/KalkMate%20Admin:ola?secret=JBSWY3DPEHPK3PXP","qr":"data:image/png;base64,\(png)"}}
        """), username: "ola"))
        XCTAssertEqual(t.secret, "JBSWY3DPEHPK3PXP")
        XCTAssertNotNil(t.qrPNG)
        XCTAssertNil(SysTotpSetup(json: try JSON.parse(#"{"ok":false}"#), username: "x"))
    }

    func testUsernameRule() {
        XCTAssertEqual(ModeratorPermission.normalizeUsername("  Ola.Support "), "ola.support")
        XCTAssertNil(ModeratorPermission.normalizeUsername("ab"))
        XCTAssertNil(ModeratorPermission.normalizeUsername("ola support"))
        XCTAssertNil(ModeratorPermission.normalizeUsername("żaba"))
    }

    // MARK: - Demo

    func testDemoStubsServeSystemRoutes() throws {
        let (status, data) = DemoBackend.respond(method: "GET", path: "/api/admin/devices?limit=100&offset=0", body: nil)
        XCTAssertEqual(status, 200)
        XCTAssertFalse(try SysDeviceList.decode(data).devices.isEmpty)
        XCTAssertTrue(try SysDeviceList.decode(data).devices.contains { $0.switchLockedUntil != nil })
        let (s1, d1) = DemoBackend.respond(method: "PATCH", path: "/api/admin/devices?deviceId=3C84279A7A55&action=unlock_switch", body: nil)
        XCTAssertEqual(s1, 200)
        XCTAssertEqual(try JSON.parse(String(decoding: d1, as: UTF8.self))["action"].str, "switch_unlocked")
        let (s2, d2) = DemoBackend.respond(method: "GET", path: "/api/admin/fw-update", body: nil)
        XCTAssertEqual(s2, 200)
        XCTAssertEqual(try FwOverview.decode(d2).stableVersion, "3.0.2")
        let (s3, d3) = DemoBackend.respond(method: "GET", path: "/api/admin/captures/AABBCCDDEEFF_1.jpg", body: nil)
        XCTAssertEqual(s3, 200)
        XCTAssertNotNil(UIImage(data: d3))
    }
}
