import Foundation

// Modele grupy „Urządzenia i system” — kształty z website/src/app/api/admin/
// {devices, devices/ble-relay, devices/[id]/logs, fw-update, captures, backups, moderators}.

// MARK: - Urządzenia (`GET /api/admin/devices[?q=&limit=&offset=]`)

struct SysDeviceUser: Sendable, Equatable, Hashable {
    var id: String
    var email: String
    var name: String

    init?(json: JSON) {
        guard json.isObject else { return nil }
        id = json["id"].str
        email = json["email"].str
        name = json["name"].str
    }
}

struct SysDevice: JSONModel, Identifiable, Equatable, Hashable {
    var id: String { deviceId }
    var rowId: String
    var deviceId: String
    var userId: String
    var licenseCode: String
    var firstSeen: Date?
    var lastSeen: Date?
    var requestCount: Int
    var firmwareVersion: String
    var lastIp: String
    var user: SysDeviceUser?
    var rentalUntil: Date?
    var rentalLocked: Bool
    var hasToken: Bool
    var pairLockedUntil: Date?
    /// Blokada zmiany konta (raz na 30 dni); nil także ze starszego API bez tego pola.
    var switchLockedUntil: Date?

    init(json: JSON) {
        rowId = json["id"].str
        deviceId = json["deviceId"].str
        userId = json["userId"].str
        licenseCode = json["licenseCode"].str
        firstSeen = json["firstSeen"].date
        lastSeen = json["lastSeen"].date
        requestCount = json["requestCount"].int ?? 0
        firmwareVersion = json["firmwareVersion"].str
        lastIp = json["lastIp"].str
        user = SysDeviceUser(json: json["User"])
        rentalUntil = json["rentalUntil"].date
        rentalLocked = json["rentalLocked"].bool ?? false
        hasToken = json["hasToken"].bool ?? false
        pairLockedUntil = json["pairLockedUntil"].date
        switchLockedUntil = json["switchLockedUntil"].date
    }

    var isPaired: Bool { !userId.isEmpty }

    /// Zapytanie w ostatnich 5 min (jak zielona kropka w desktopie).
    func isActive(now: Date = Date()) -> Bool {
        guard let lastSeen else { return false }
        return now.timeIntervalSince(lastSeen) < 5 * 60
    }

    func rentalExpired(now: Date = Date()) -> Bool {
        guard let rentalUntil else { return false }
        return rentalUntil < now
    }

    var hasRental: Bool { rentalUntil != nil || rentalLocked }

    /// Blokada dostępu do AI: ręczna albo koniec najmu.
    func aiBlocked(now: Date = Date()) -> Bool { rentalLocked || rentalExpired(now: now) }

    var accountLabel: String {
        if let u = user {
            if !u.email.isEmpty { return u.email }
            if !u.name.isEmpty { return u.name }
        }
        return userId
    }
}

struct SysDeviceStats: Sendable, Equatable {
    var totalDevices = 0
    var totalRequests = 0
    var activeNow = 0
    var active24h = 0
    var pairedCount = 0
    var withTokenCount = 0
    var rentalCount = 0

    init() {}

    init(json: JSON) {
        totalDevices = json["totalDevices"].int ?? 0
        totalRequests = json["totalRequests"].int ?? 0
        activeNow = json["activeNow"].int ?? 0
        active24h = json["active24h"].int ?? 0
        pairedCount = json["pairedCount"].int ?? 0
        withTokenCount = json["withTokenCount"].int ?? 0
        rentalCount = json["rentalCount"].int ?? 0
    }
}

struct SysDeviceList: JSONModel {
    var stats: SysDeviceStats
    var devices: [SysDevice]
    var total: Int
    var hasMore: Bool

    init(json: JSON) {
        stats = SysDeviceStats(json: json["stats"])
        devices = json["devices"].array.map(SysDevice.init(json:)).filter { !$0.deviceId.isEmpty }
        total = json["total"].int ?? devices.count
        hasMore = json["hasMore"].bool ?? false
    }
}

/// `GET /api/admin/devices/{id}/logs` — dziennik zdarzeń kalkulatora (event_log.h).
struct SysDeviceLog: Identifiable, Sendable, Equatable {
    var id: Int
    var deviceTs: Date?
    var receivedAt: Date?
    var tag: String
    var message: String

    init(json: JSON) {
        id = json["id"].int ?? 0
        deviceTs = json["deviceTs"].date
        receivedAt = json["receivedAt"].date
        tag = json["tag"].str
        message = json["message"].str
    }

    static func list(_ json: JSON) -> [SysDeviceLog] {
        json["logs"].array.map(SysDeviceLog.init(json:))
    }
}

// MARK: - „Internet przez telefon” (`GET /api/admin/devices/ble-relay`)

struct SysTransportShare: Sendable, Equatable {
    var total: Int
    var ble: Int

    init(json: JSON) {
        total = json["total"].int ?? 0
        ble = json["ble"].int ?? 0
    }

    var pct: Double? { total > 0 ? Double(ble) * 100 / Double(total) : nil }
}

struct BleRelayDevice: Identifiable, Sendable, Equatable {
    var id: String { deviceId }
    var deviceId: String
    var userId: String
    var firmwareVersion: String
    var lastBleRelayAt: Date?
    var lastRelayApp: String
    var lastTransport: String

    init(json: JSON) {
        deviceId = json["deviceId"].str
        userId = json["userId"].str
        firmwareVersion = json["firmwareVersion"].str
        lastBleRelayAt = json["lastBleRelayAt"].date
        lastRelayApp = json["lastRelayApp"].str
        lastTransport = json["lastTransport"].str
    }
}

struct RelayAppCount: Sendable, Equatable, Hashable {
    var app: String
    var count: Int
}

struct BleRelayStats: JSONModel {
    var day: SysTransportShare
    var week: SysTransportShare
    var apps: [RelayAppCount]
    var devices: [BleRelayDevice]
    var relayDevicesWeek: Int

    init(json: JSON) {
        day = SysTransportShare(json: json["day"])
        week = SysTransportShare(json: json["week"])
        apps = json["apps"].array.map { RelayAppCount(app: $0["relayApp"].string ?? "(nieznana)", count: $0["count"].int ?? 0) }
        devices = json["devices"].array.map(BleRelayDevice.init(json:)).filter { !$0.deviceId.isEmpty }
        relayDevicesWeek = json["relayDevicesWeek"].int ?? 0
    }

    /// „ios/1.2.0” → „iPhone 1.2.0”.
    static func appLabel(_ raw: String) -> String {
        let parts = raw.split(separator: "/", maxSplits: 1).map(String.init)
        guard let platform = parts.first?.lowercased() else { return raw }
        let name: String
        switch platform {
        case "ios": name = "iPhone"
        case "android": name = "Android"
        default: return raw
        }
        return parts.count > 1 ? "\(name) \(parts[1])" : name
    }
}

// MARK: - Aktualizacje firmware (`GET /api/admin/fw-update`)

struct FwVersionBucket: Identifiable, Sendable, Equatable {
    var id: String { version }
    var version: String
    var count: Int
    var paired: Int
    var lastSeen: Date?

    init(json: JSON) {
        version = json["version"].str
        count = json["count"].int ?? 0
        paired = json["paired"].int ?? 0
        lastSeen = json["lastSeen"].date
    }
}

struct FwOutdatedDevice: Identifiable, Sendable, Equatable {
    var id: String { deviceId }
    var deviceId: String
    var firmwareVersion: String
    var lastSeen: Date?
    var userId: String
    var email: String
    var active: Bool
    var noticeCount: Int
    var lastNoticeAt: Date?

    init(json: JSON) {
        deviceId = json["deviceId"].str
        firmwareVersion = json["firmwareVersion"].str
        lastSeen = json["lastSeen"].date
        userId = json["userId"].str
        email = json["email"].str
        active = json["active"].bool ?? false
        noticeCount = json["noticeCount"].int ?? 0
        lastNoticeAt = json["lastNoticeAt"].date
    }
}

struct FwCampaign: Sendable, Equatable {
    var id: String
    var targetVersion: String
    var deadline: Date?
    var intervalDays: Int
    var active: Bool
    var createdAt: Date?
    var stoppedAt: Date?
    var outdatedDevices: Int

    init?(json: JSON) {
        guard json.isObject else { return nil }
        id = json["id"].str
        targetVersion = json["targetVersion"].str
        deadline = json["deadline"].date
        intervalDays = json["intervalDays"].int ?? 0
        active = json["active"].bool ?? false
        createdAt = json["createdAt"].date
        stoppedAt = json["stoppedAt"].date
        outdatedDevices = json["outdatedDevices"].int ?? 0
    }
}

struct FwCampaignStats: Sendable, Equatable {
    var noticesSent: Int
    var usersNotified: Int
    var targetsAtStart: Int
    var usersUpdated: Int
    var usersOutdatedNow: Int
    var usersDueNow: Int

    init?(json: JSON) {
        guard json.isObject else { return nil }
        noticesSent = json["noticesSent"].int ?? 0
        usersNotified = json["usersNotified"].int ?? 0
        targetsAtStart = json["targetsAtStart"].int ?? 0
        usersUpdated = json["usersUpdated"].int ?? 0
        usersOutdatedNow = json["usersOutdatedNow"].int ?? 0
        usersDueNow = json["usersDueNow"].int ?? 0
    }
}

struct FwBetaRelease: Sendable, Equatable {
    var version: String
    var notes: String
    var updatedAt: Date?

    init?(json: JSON) {
        guard json.isObject, let v = json["version"].string else { return nil }
        version = v
        notes = json["notes"].str
        updatedAt = json["updatedAt"].date
    }
}

struct FwBuild: Identifiable, Sendable, Equatable {
    var id: String { version }
    var version: String
    var size: Int
    var hasSig: Bool
    var mtime: Date?

    init(json: JSON) {
        version = json["version"].str
        size = json["size"].int ?? 0
        hasSig = json["hasSig"].bool ?? false
        mtime = json["mtime"].date
    }
}

struct FwBetaDevice: Identifiable, Sendable, Equatable {
    var id: String { deviceId }
    var deviceId: String
    var firmwareVersion: String
    var lastSeen: Date?

    init(json: JSON) {
        deviceId = json["deviceId"].str
        firmwareVersion = json["firmwareVersion"].str
        lastSeen = json["lastSeen"].date
    }
}

struct FwOverview: JSONModel {
    var defaultTarget: String
    var defaultDurationDays: Int
    var defaultIntervalDays: Int
    var totalDevices: Int
    var versions: [FwVersionBucket]
    var outdated: [FwOutdatedDevice]
    var campaign: FwCampaign?
    var stats: FwCampaignStats?
    var beta: FwBetaRelease?
    var stableVersion: String
    var availableBuilds: [FwBuild]
    var betaCount: Int
    var betaDevices: [FwBetaDevice]

    /// Akcje POST zwracają `{ok, overview: {...}}` — bierzemy wnętrze, jeśli jest.
    init(json raw: JSON) {
        let json = raw["overview"].isObject ? raw["overview"] : raw
        let d = json["defaults"]
        defaultTarget = d["targetVersion"].str
        defaultDurationDays = d["durationDays"].int ?? 14
        defaultIntervalDays = d["intervalDays"].int ?? 2
        totalDevices = json["totalDevices"].int ?? 0
        versions = json["versions"].array.map(FwVersionBucket.init(json:))
        outdated = json["outdated"].array.map(FwOutdatedDevice.init(json:))
        campaign = FwCampaign(json: json["campaign"])
        stats = FwCampaignStats(json: json["stats"])
        beta = FwBetaRelease(json: json["beta"])
        stableVersion = json["stableVersion"].str
        availableBuilds = json["availableBuilds"].array.map(FwBuild.init(json:)).filter { !$0.version.isEmpty }
        let bd = json["betaDevices"]
        betaCount = bd["count"].int ?? 0
        betaDevices = bd["devices"].array.map(FwBetaDevice.init(json:))
    }

    /// Kampania trwa.
    var activeCampaign: FwCampaign? { campaign?.active == true ? campaign : nil }

    /// Udział urządzeń z daną wersją (0…1).
    func share(_ bucket: FwVersionBucket) -> Double {
        totalDevices > 0 ? Double(bucket.count) / Double(totalDevices) : 0
    }

    /// Wersje z buildów, które mogą zostać betą (wyższe niż stabilna, z podpisem).
    var betaCandidates: [FwBuild] {
        availableBuilds.filter { $0.hasSig && FwVersion.compare($0.version, stableVersion) > 0 }
    }
}

/// Wynik ręcznej wysyłki przypomnień (`action: "send"` → `result`).
struct FwSendResult: Sendable, Equatable {
    var eligible: Int
    var due: Int
    var sent: Int
    var failed: Int

    init(json: JSON) {
        let r = json["result"]
        eligible = r["eligible"].int ?? 0
        due = r["due"].int ?? 0
        sent = r["sent"].array.count
        failed = r["failed"].array.count
    }
}

enum FwVersion {
    /// Porównanie X.Y.Z (brak / zły format = najniżej), jak compareSemver w lib/fwUpdateNotice.ts.
    static func compare(_ a: String, _ b: String) -> Int {
        let pa = parse(a), pb = parse(b)
        switch (pa, pb) {
        case (nil, nil): return 0
        case (nil, _): return -1
        case (_, nil): return 1
        case let (x?, y?):
            for i in 0..<3 where x[i] != y[i] { return x[i] < y[i] ? -1 : 1 }
            return 0
        }
    }

    static func parse(_ v: String) -> [Int]? {
        let t = v.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "v", with: "", options: .anchored)
        let parts = t.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        let nums = parts.compactMap { Int($0) }
        return nums.count == 3 ? nums : nil
    }

    static func isValid(_ v: String) -> Bool { parse(v) != nil }
}

// MARK: - Zdjęcia z kalkulatorów (`GET /api/admin/captures[?device=&limit=&before=]`)

struct SysCapture: Identifiable, Sendable, Equatable, Hashable {
    var id: String { filename }
    var filename: String
    var deviceId: String
    var timestamp: Date?
    var sizeKB: Int

    init(json: JSON) {
        filename = json["filename"].str
        deviceId = json["deviceId"].str
        timestamp = json["timestamp"].date
        sizeKB = json["sizeKB"].int ?? 0
    }

    var imagePath: String { "/api/admin/captures/\(enc(filename))" }
}

struct SysCaptureDeviceCount: Sendable, Equatable, Hashable {
    var deviceId: String
    var count: Int
}

struct SysCapturePage: JSONModel {
    var items: [SysCapture]
    var nextBefore: String?
    var hasMore: Bool
    var total: Int
    var filtered: Int
    var totalSizeKB: Int
    var uniqueDevices: Int
    var byDevice: [SysCaptureDeviceCount]

    init(json: JSON) {
        items = json["items"].array.map(SysCapture.init(json:)).filter { !$0.filename.isEmpty }
        nextBefore = json["nextBefore"].string
        hasMore = json["hasMore"].bool ?? (nextBefore != nil)
        let s = json["stats"]
        total = s["total"].int ?? items.count
        filtered = s["filtered"].int ?? total
        totalSizeKB = s["totalSizeKB"].int ?? 0
        uniqueDevices = s["uniqueDevices"].int ?? 0
        byDevice = s["byDevice"].array.map { SysCaptureDeviceCount(deviceId: $0["deviceId"].str, count: $0["count"].int ?? 0) }
    }
}

// MARK: - Kopie bazy (`GET /api/admin/backups`)

struct SysBackup: Identifiable, Sendable, Equatable {
    var id: String { name }
    var name: String
    var size: Int
    var createdAt: Date?

    init(json: JSON) {
        name = json["name"].str
        size = json["size"].int ?? 0
        createdAt = json["createdAt"].date
    }
}

struct SysBackupStatus: JSONModel {
    var dir: String
    var keepDays: Int
    var offsite: String?
    var lastAt: Date?
    var backups: [SysBackup]

    init(json: JSON) {
        dir = json["dir"].str
        keepDays = json["keepDays"].int ?? 30
        offsite = json["offsite"].string
        lastAt = json["lastAt"].date
        backups = json["backups"].array.map(SysBackup.init(json:)).filter { !$0.name.isEmpty }
    }

    /// Ostatnia kopia starsza niż 26 h = coś nie działa (kopia jest codziennie).
    func isStale(now: Date = Date()) -> Bool {
        guard let lastAt else { return true }
        return now.timeIntervalSince(lastAt) > 26 * 3600
    }
}

// MARK: - Moderatorzy (`/api/admin/moderators`, tylko właściciel)

struct SysModerator: Identifiable, Sendable, Equatable, Hashable {
    var id: String
    var username: String
    var permissions: [String]
    var createdAt: Date?
    var lastLoginAt: Date?

    init(json: JSON) {
        id = json["id"].str
        username = json["username"].str
        permissions = json["permissions"].array.compactMap(\.string)
        createdAt = json["createdAt"].date
        lastLoginAt = json["lastLoginAt"].date
    }

    static func list(_ json: JSON) -> [SysModerator] {
        json["moderators"].array.map(SysModerator.init(json:)).filter { !$0.id.isEmpty }
    }
}

/// Konfiguracja Authenticatora dla moderatora — pokazywana JEDEN raz.
struct SysTotpSetup: Sendable, Equatable, Identifiable {
    var id: String { secret }
    var username: String
    var secret: String
    var otpauth: String
    /// PNG z `data:image/png;base64,...`.
    var qrPNG: Data?

    init?(json: JSON, username: String) {
        let t = json["totp"]
        guard let secret = t["secret"].string else { return nil }
        self.username = username
        self.secret = secret
        otpauth = t["otpauth"].str
        qrPNG = SysTotpSetup.dataURL(t["qr"].str)
    }

    static func dataURL(_ s: String) -> Data? {
        guard s.hasPrefix("data:"), let comma = s.firstIndex(of: ",") else { return nil }
        return Data(base64Encoded: String(s[s.index(after: comma)...]))
    }
}

/// Sekcje uprawnień moderatora — ADMIN_SECTIONS z website/src/lib/admin-permissions.ts.
struct ModeratorPermissionItem: Sendable, Hashable {
    var key: String
    var label: String
}

enum ModeratorPermission {
    static let all: [ModeratorPermissionItem] = [
        .init(key: "dashboard", label: "Dashboard"),
        .init(key: "licenses", label: "Generator licencji"),
        .init(key: "coupons", label: "Kupony"),
        .init(key: "affiliates", label: "Program partnerski"),
        .init(key: "reviews", label: "Opinie klientów"),
        .init(key: "mailbox", label: "Poczta"),
        .init(key: "assistant", label: "Asystent AI"),
        .init(key: "support", label: "Czat klientów"),
        .init(key: "newsletter", label: "Newsletter"),
        .init(key: "ai", label: "OpenRouter AI"),
        .init(key: "devices", label: "Urządzenia"),
        .init(key: "rentals", label: "Wypożyczenia"),
        .init(key: "fw-update", label: "Aktualizacje firmware"),
        .init(key: "captures", label: "Galeria zdjęć"),
        .init(key: "users", label: "Użytkownicy"),
        .init(key: "orders", label: "Zamówienia"),
        .init(key: "fiscal", label: "Fiskalizacja"),
        .init(key: "inventory", label: "Magazyn"),
        .init(key: "labels", label: "Krajalnica etykiet"),
        .init(key: "remote", label: "Zdalna pomoc"),
        .init(key: "backups", label: "Kopie bazy"),
        .init(key: "analytics", label: "Analityka"),
    ]

    static func label(_ key: String) -> String {
        all.first { $0.key == key }?.label ?? key
    }

    /// Login: 3–32 znaki, małe litery, cyfry, `.`, `-`, `_` (normalizeUsername).
    static func normalizeUsername(_ raw: String) -> String? {
        let u = raw.trimmingCharacters(in: .whitespaces).lowercased()
        guard (3...32).contains(u.count) else { return nil }
        let ok = u.unicodeScalars.allSatisfy { s in
            ("a"..."z").contains(s) || ("0"..."9").contains(s) || s == "." || s == "-" || s == "_"
        }
        return ok ? u : nil
    }
}

// MARK: - Wspólne

enum SysFmt {
    /// „1,4 MB”, „820 KB”.
    static func bytes(_ n: Int) -> String {
        let b = Double(n)
        if b >= 1_048_576 { return "\(Fmt.decimal(b / 1_048_576, digits: 1))\(Fmt.nbsp)MB" }
        if b >= 1024 { return "\(Int((b / 1024).rounded()))\(Fmt.nbsp)KB" }
        return "\(n)\(Fmt.nbsp)B"
    }

    static func kb(_ kb: Int) -> String { bytes(kb * 1024) }

    /// MAC bez separatorów → „AA:BB:CC:DD:EE:FF”.
    static func mac(_ id: String) -> String {
        let hex = id.filter(\.isHexDigit)
        guard hex.count == 12 else { return id }
        var out: [String] = []
        var i = hex.startIndex
        while i < hex.endIndex {
            let j = hex.index(i, offsetBy: 2)
            out.append(String(hex[i..<j]))
            i = j
        }
        return out.joined(separator: ":").uppercased()
    }
}
