import Foundation

// Modele odpowiedzi komend (rozdz. 9). Odbiorca ignoruje nieznane pola (8.2),
// a pola, których kalkulator może nie wysłać, są opcjonalne.

public struct InfoValue: Codable, Equatable, Sendable {
    public var p: Int
    public var pm: Int
    public var fw: String?
    public init(p: Int, pm: Int, fw: String? = nil) { self.p = p; self.pm = pm; self.fw = fw }
}

public struct NetState: Codable, Equatable, Sendable {
    public var online: Bool
    /// `wifi` / `cell` / `other` / `none`
    public var kind: String
    public init(online: Bool, kind: String) { self.online = online; self.kind = kind }
}

public struct HelloRequest: Codable, Equatable, Sendable {
    public var cmd = "hello"
    public var p: Int
    public var pm: Int
    public var app: String
    public var phone: String
    public var os: String
    public var mtu: Int
    public var time: UInt32
    public var net: NetState
    public var caps: [String]
}

public struct HelloResponse: Codable, Equatable, Sendable {
    public var p: Int
    public var pm: Int
    public var fw: String
    public var dev: String
    public var name: String
    public var hw: String?
    public var caps: [String]
    public var maxMsg: Int?
    public var block: Int?
    public var rxWindow: Int?
    public var locked: Bool
    public var state: String
    public var bondId: String?
}

public struct Battery: Codable, Equatable, Sendable {
    public var mv: Int
    /// 0–100 albo −1 (nieznany).
    public var pct: Int
    public var charging: Bool
    public var usb: Bool
    public var src: String?

    public init(mv: Int, pct: Int, charging: Bool, usb: Bool, src: String? = nil) {
        self.mv = mv
        self.pct = pct
        self.charging = charging
        self.usb = usb
        self.src = src
    }
}

public struct QueueInfo: Codable, Equatable, Sendable {
    public var count: Int
    public var max: Int
}

public struct WifiStatus: Codable, Equatable, Sendable {
    public var saved: Int
    public var connected: Bool
    public var ssid: String?
    public var rssi: Int?
}

public struct AccountState: Codable, Equatable, Sendable {
    public var paired: Bool?
    public var email: String?
    public var licenseStatus: String?
    public var daysLeft: Int?
    public var aiModel: String?
    public var at: Int?

    public init(paired: Bool? = nil, email: String? = nil, licenseStatus: String? = nil, daysLeft: Int? = nil, aiModel: String? = nil, at: Int? = nil) {
        self.paired = paired
        self.email = email
        self.licenseStatus = licenseStatus
        self.daysLeft = daysLeft
        self.aiModel = aiModel
        self.at = at
    }
}

public struct StatusResponse: Codable, Equatable, Sendable {
    public var fw: String
    public var otaChannel: String?
    public var state: String
    public var upS: Int?
    public var bat: Battery?
    public var queue: QueueInfo?
    public var wifi: WifiStatus?
    public var account: AccountState?
}

public struct FwInfo: Codable, Equatable, Sendable {
    public var version: String
    public var otaChannel: String?
    public var partition: String?
    public var pendingValidation: Bool?
    public var idf: String?
}

/// Pola `settings.*` (rozdz. 9.3). Wszystkie opcjonalne — `settings.set` wysyła tylko zmienione.
public struct SettingsValues: Codable, Equatable, Sendable {
    public var brightness: Int?
    public var language: Int?
    public var solveMode: Int?
    public var autoSleep: Bool?
    public var sleepMinutes: Int?
    public var rotate180: Bool?
    public var camWbMode: Int?
    public var camBrightness: Int?
    public var camModel: Int?
    public var wifiKeep: Int?
    public var aiEffort: Int?
    public var otaBeta: Int?

    public init() {}

    /// Indeks `sleepMinutes` → czas w sekundach (30 s, 1, 2, 3, 4, 5, 10, 15, 20, 25, 30 min).
    public static let sleepSeconds = [30, 60, 120, 180, 240, 300, 600, 900, 1200, 1500, 1800]

    /// Walidacja zakresów jak w kalkulatorze (całość przed zapisem). Zwraca nazwę złego pola.
    public func invalidField() -> String? {
        func bad(_ v: Int?, _ r: ClosedRange<Int>) -> Bool { v.map { !r.contains($0) } ?? false }
        if bad(brightness, 0...15) { return "brightness" }
        if bad(language, 0...11) { return "language" }
        if bad(solveMode, 0...2) { return "solveMode" }
        if bad(sleepMinutes, 0...10) { return "sleepMinutes" }
        if bad(camWbMode, 0...4) { return "camWbMode" }
        if bad(camBrightness, -2...2) { return "camBrightness" }
        if bad(camModel, 0...2) { return "camModel" }
        if bad(wifiKeep, 0...3) { return "wifiKeep" }
        if bad(aiEffort, 0...4) { return "aiEffort" }
        if bad(otaBeta, 0...1) { return "otaBeta" }
        return nil
    }

    /// Różnica względem `old` — tylko pola, które się zmieniły.
    public func changes(from old: SettingsValues) -> SettingsValues {
        var d = SettingsValues()
        if brightness != old.brightness { d.brightness = brightness }
        if language != old.language { d.language = language }
        if solveMode != old.solveMode { d.solveMode = solveMode }
        if autoSleep != old.autoSleep { d.autoSleep = autoSleep }
        if sleepMinutes != old.sleepMinutes { d.sleepMinutes = sleepMinutes }
        if rotate180 != old.rotate180 { d.rotate180 = rotate180 }
        if camWbMode != old.camWbMode { d.camWbMode = camWbMode }
        if camBrightness != old.camBrightness { d.camBrightness = camBrightness }
        if camModel != old.camModel { d.camModel = camModel }
        if wifiKeep != old.wifiKeep { d.wifiKeep = wifiKeep }
        if aiEffort != old.aiEffort { d.aiEffort = aiEffort }
        if otaBeta != old.otaBeta { d.otaBeta = otaBeta }
        return d
    }

    public var isEmpty: Bool { self == SettingsValues() }
}

public struct LanguageOption: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var i: Int
    public var code: String
    public var name: String
    public var id: Int { i }
}

public struct SettingsResponse: Codable, Equatable, Sendable {
    public var values: SettingsValues
    public var langs: [LanguageOption]?
}

public struct BleConfig: Codable, Equatable, Sendable {
    /// `off` / `ai` / `always`
    public var mode: String?
    /// `ask` / `auto` / `wifi` / `phone`
    public var netPref: String?
    public init(mode: String? = nil, netPref: String? = nil) { self.mode = mode; self.netPref = netPref }
}

public struct WifiNetwork: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var idx: Int
    public var ssid: String
    public var id: Int { idx }

    public init(idx: Int, ssid: String) {
        self.idx = idx
        self.ssid = ssid
    }
}

public struct WifiListResponse: Codable, Equatable, Sendable {
    public var nets: [WifiNetwork]
    public var max: Int?
}

public struct WifiAddResponse: Codable, Equatable, Sendable {
    public var idx: Int?
    public var count: Int?
    public var connected: Bool?
    public var reason: Int?
}

public struct AccessPoint: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var ssid: String
    public var rssi: Int
    public var auth: String
    public var ch: Int?
    public var saved: Bool?
    public var id: String { ssid }

    public init(ssid: String, rssi: Int, auth: String, ch: Int? = nil, saved: Bool? = nil) {
        self.ssid = ssid
        self.rssi = rssi
        self.auth = auth
        self.ch = ch
        self.saved = saved
    }
}

public struct WifiScanResponse: Codable, Equatable, Sendable {
    public var aps: [AccessPoint]
}

public struct BondInfo: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var id: String
    public var name: String
    public var isSelf: Bool
    public var lastSeen: Int?

    enum CodingKeys: String, CodingKey {
        case id, name, lastSeen
        case isSelf = "self"
    }

    public init(id: String, name: String, isSelf: Bool, lastSeen: Int? = nil) {
        self.id = id
        self.name = name
        self.isSelf = isSelf
        self.lastSeen = lastSeen
    }
}

public struct BondsResponse: Codable, Equatable, Sendable {
    public var bonds: [BondInfo]
    public var max: Int?
}

public struct HistoryItem: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var idx: Int
    public var q: String
    public var qLen: Int?
    public var aLen: Int?
    public var upS: Int?
    public var id: Int { idx }

    public init(idx: Int, q: String, qLen: Int? = nil, aLen: Int? = nil, upS: Int? = nil) {
        self.idx = idx
        self.q = q
        self.qLen = qLen
        self.aLen = aLen
        self.upS = upS
    }
}

public struct HistoryListResponse: Codable, Equatable, Sendable {
    public var items: [HistoryItem]
    public var max: Int?
}

public struct HistoryEntry: Codable, Equatable, Sendable {
    public var q: String
    public var a: String
    public var upS: Int?

    public init(q: String, a: String, upS: Int? = nil) {
        self.q = q
        self.a = a
        self.upS = upS
    }
}

public struct NoteItem: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var idx: Int
    /// Id notatki na serwerze albo `nil` (notatka lokalna).
    public var i: String?
    public var t: String
    public var cLen: Int?
    public var id: Int { idx }

    public init(idx: Int, i: String? = nil, t: String, cLen: Int? = nil) {
        self.idx = idx
        self.i = i
        self.t = t
        self.cLen = cLen
    }
}

public struct NotesListResponse: Codable, Equatable, Sendable {
    public var notes: [NoteItem]
    public var bytes: Int?
    public var maxBytes: Int?
    public var max: Int?
    public var claimed: Bool?
}

public struct NoteContent: Codable, Equatable, Sendable {
    public var idx: Int?
    public var i: String?
    public var t: String
    public var c: String

    public init(idx: Int? = nil, i: String? = nil, t: String, c: String) {
        self.idx = idx
        self.i = i
        self.t = t
        self.c = c
    }
}

public struct NotePutResponse: Codable, Equatable, Sendable {
    public var i: String?
    public var mode: String?
}

public struct TestItem: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var idx: Int
    public var t: String
    public var cLen: Int?
    public var id: Int { idx }

    public init(idx: Int, t: String, cLen: Int? = nil) {
        self.idx = idx
        self.t = t
        self.cLen = cLen
    }
}

public struct TestsListResponse: Codable, Equatable, Sendable {
    public var tests: [TestItem]
}

public struct TestEntry: Codable, Equatable, Sendable {
    public var t: String
    public var c: String

    public init(t: String, c: String) {
        self.t = t
        self.c = c
    }
}

public struct QueueItem: Codable, Equatable, Sendable, Identifiable, Hashable {
    public var idx: Int
    public var type: String
    public var attempts: Int?
    public var size: Int?
    public var id: Int { idx }

    public init(idx: Int, type: String, attempts: Int? = nil, size: Int? = nil) {
        self.idx = idx
        self.type = type
        self.attempts = attempts
        self.size = size
    }
}

public struct QueueListResponse: Codable, Equatable, Sendable {
    public var count: Int
    public var max: Int?
    public var items: [QueueItem]?
}

public struct FirmwareTicket: Codable, Equatable, Sendable {
    public var version: String
    public var channel: String
    public var downgrade: Bool
    public var notes: String?
    public var size: Int
    public var sha256: String
    public var sig: String
    public var url: String
    public var expiresAt: Int
    public var newer: Bool?
}

public struct OtaPrepareResponse: Codable, Equatable, Sendable {
    public var chan: Int
    public var gen: Int
    public var offset: Int
    public var block: Int?
    public var window: Int?
}

public struct OtaStatus: Codable, Equatable, Sendable {
    /// `idle` / `receiving` / `waiting` / `verifying` / `done`
    public var state: String
    public var written: Int?
    public var size: Int?
    public var version: String?
}

public struct BlobInfo: Codable, Equatable, Sendable {
    public var chan: Int
    public var size: Int
    public var crc32: UInt32
    public var ctype: String?
}

public struct SolveEvent: Codable, Equatable, Sendable {
    /// `connecting` / `sending` / `waiting` / `done` / `queued` / `error`
    public var phase: String
    public var transport: String?
    public var rid: String?
    public var http: Int?
    public var bytes: Int?
}

/// Klawisze dozwolone jako panic (8.2, `kalkPanicKeyAllowed`).
public enum PanicKey: String, CaseIterable, Sendable, Identifiable {
    case MUL, DIV, MPLUS, MMINUS, MR, MC, SQRT, PERCENT, MU
    public var id: String { rawValue }

    /// Napis jak na klawiszu kalkulatora.
    public var label: String {
        switch self {
        case .MUL: return "×"
        case .DIV: return "÷"
        case .MPLUS: return "M+"
        case .MMINUS: return "M−"
        case .MR: return "MR"
        case .MC: return "MC"
        case .SQRT: return "√"
        case .PERCENT: return "%"
        case .MU: return "MU"
        }
    }
}
