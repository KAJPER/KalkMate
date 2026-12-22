import Foundation
import KMProto

/// Emulowany kalkulator KalkMate (strona peryferium GATT) mówiący pełnym protokołem
/// z `docs/ble-protocol.md`: ramki, CRC, reasemblacja, strumienie, RPC, OTA, tunel.
/// Używany w trybie demo aplikacji (`-demo`, zrzuty ekranu, recenzja App Store)
/// oraz w testach jednostkowych. Dialogi „na OLED” są potwierdzane automatycznie.
@MainActor
public final class DemoCalculator {
    // MARK: Stan (jak `sim.yaml` z rozdz. 19.2)
    public var deviceId = "68FE71E43B94"
    public var fw = "3.0.0"
    public var aiCode = "1234"
    public var panicKey = "MU"
    public var state = "menu"
    public var settings: SettingsValues = {
        var s = SettingsValues()
        s.brightness = 10; s.language = 0; s.solveMode = 0; s.autoSleep = true; s.sleepMinutes = 6
        s.rotate180 = false; s.camWbMode = 0; s.camBrightness = 0; s.camModel = 0; s.wifiKeep = 1
        s.aiEffort = 0; s.otaBeta = 0
        return s
    }()
    public var bleMode = "ai"
    public var netPref = "ask"
    public var wifiSaved: [String] = ["Dom_5G", "Szkoła-Uczniowie"]
    public var wifiConnected = false
    public var scanList: [AccessPoint] = [
        AccessPoint(ssid: "Dom_5G", rssi: -48, auth: "wpa2", ch: 6, saved: true),
        AccessPoint(ssid: "UPC2417735", rssi: -63, auth: "wpa2", ch: 1, saved: false),
        AccessPoint(ssid: "Szkoła-Uczniowie", rssi: -71, auth: "wpa2", ch: 11, saved: true),
        AccessPoint(ssid: "Orange_Swiatlowod_A1F0", rssi: -77, auth: "wpa3", ch: 36, saved: false),
        AccessPoint(ssid: "Biblioteka-Free", rssi: -84, auth: "open", ch: 6, saved: false),
    ]
    public var batteryMv = 3980
    public var batteryPct = 76
    public var charging = false
    public var usb = false
    public var bonds: [BondInfo] = [
        // Daty względem „teraz”, żeby zrzuty ekranu nie pokazywały starych dat.
        BondInfo(id: "a1b2c3d4", name: "iPhone", isSelf: true, lastSeen: Int(Date().timeIntervalSince1970) - 600),
        BondInfo(id: "9f00e1c2", name: "iPad Kasi", isSelf: false, lastSeen: Int(Date().timeIntervalSince1970) - 3 * 86_400),
    ]
    public var account = AccountState(paired: true, email: "kasia@example.com", licenseStatus: "active",
                                      daysLeft: nil, aiModel: "standard", at: 120)
    public var history: [HistoryEntry] = DemoData.history
    public var notes: [NoteContent] = DemoData.notes
    public var tests: [TestEntry] = DemoData.tests
    public var queue: [QueueItem] = [QueueItem(idx: 0, type: "photo", attempts: 1, size: 214_532)]
    /// Najnowsze wydanie na serwerze (do `fw.ticket`).
    public var latestStable = "3.0.2"
    public var latestBeta = "3.1.0"
    /// Opóźnienie odpowiedzi „użytkownika” w dialogach OLED (s).
    public var dialogDelay: TimeInterval = 1.2
    /// Opóźnienie „radia” (s) — przy zrzutach i testach małe.
    public var linkDelay: TimeInterval = 0.002
    /// Co którą ramkę DATA psuć CRC (0 = nigdy) — test ścieżek NAK.
    public var corruptEveryNthDataFrame = 0
    /// Przerwij łącze po tylu bajtach OTA (0 = nie) — test wznawiania.
    public var dropLinkAtOtaBytes = 0

    /// Tekst „OLED” (dla UI demo i testów): co kalkulator właśnie pokazuje.
    public private(set) var oled: [String] = ["KalkMate", "Menu"]
    public var onOledChange: (([String]) -> Void)?
    /// Kalkulator wysyła ramkę do telefonu (notyfikacja).
    public var notify: ((Data, KMCharacteristic) -> Void)?
    /// Kalkulator rozłącza łącze (`bye`, restart po OTA, zerwanie testowe).
    public var onDisconnect: ((_ reason: String) -> Void)?

    // MARK: Sesja
    public var mtu = 185
    private var unlocked = false
    private var badAttempts = 0
    private var lockoutUntil: TimeInterval = 0
    private var lockoutMs = 60_000
    private var helloDone = false
    private var reassembler = CtrlReassembler()
    private var seq = SeqCounter.calculator()
    private var nextChan: UInt16 = 2
    private var blobSenders: [UInt16: StreamSender] = [:]
    private var dataFrameCounter = 0
    private var ticker: Task<Void, Never>?
    private var phoneRequests: [UInt16: CheckedContinuation<JSONValue, Never>] = [:]
    public private(set) var phoneNet = NetState(online: false, kind: "none")
    public private(set) var phoneName = ""

    // OTA
    private struct Ota {
        var version: String
        var size: Int
        var sha256: String
        var chan: UInt16
        var gen: UInt16
        var receiver: StreamReceiver
        var hasher = SHA256Digest()
        var written = 0
        var state = "receiving"
    }
    private var ota: Ota?

    // Tunel (relay zadania)
    private final class Tun {
        var sender: StreamSender
        var receiver: StreamReceiver
        var response = Data()
        var done: CheckedContinuation<Data?, Never>?
        init(chan: UInt16, window: UInt32) {
            sender = StreamSender(chan: chan, gen: 1, window: window)
            receiver = StreamReceiver(chan: chan, gen: 1, window: 16384)
        }
    }
    private var tuns: [UInt16: Tun] = [:]

    public init() {}

    private var maxPayload: Int { Frame.maxPayload(forWriteLength: mtu - 3) }
    private var clock: TimeInterval { ProcessInfo.processInfo.systemUptime }

    /// Nowe połączenie (po `connect`): sesja zablokowana, czeka na `hello`.
    public func connected() {
        unlocked = false
        helloDone = false
        reassembler = CtrlReassembler()
        blobSenders = [:]
        tuns = [:]
        if ota != nil { ota?.state = "waiting" }
        ticker?.cancel()
        ticker = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 200_000_000)
                self?.tick()
            }
        }
    }

    public func disconnected() {
        ticker?.cancel()
        ticker = nil
        for (_, c) in phoneRequests { c.resume(returning: ["ok": false, "err": "E_NET", "detail": "reset"]) }
        phoneRequests = [:]
        for (_, t) in tuns { t.done?.resume(returning: nil); t.done = nil }
        tuns = [:]
        if var o = ota, o.state == "receiving" { o.state = "waiting"; ota = o }
    }

    private func setOled(_ lines: [String]) {
        oled = lines
        onOledChange?(lines)
    }

    // MARK: Wejście

    /// Zapis telefonu na `CTRL_RX` / `DATA_RX`.
    public func receive(_ data: Data, on ch: KMCharacteristic) {
        guard let f = try? Frame.decode(data) else { return }
        switch ch {
        case .ctrlRx:
            guard f.type.isCtrl, f.type != .err else { return }
            switch reassembler.accept(f, now: clock) {
            case .message(let type, let s, let payload)?:
                guard let json = try? JSONValue.decode(payload) else { return }
                handleCtrl(type, s, json)
            case .error(let s, let code)?:
                send(.err, seq: s, ["err": .string(code)])
            case nil: break
            }
        case .dataRx:
            handleData(f)
        default: break
        }
    }

    private func handleCtrl(_ type: FrameType, _ s: UInt16, _ json: JSONValue) {
        switch type {
        case .req:
            guard let cmd = json["cmd"]?.stringValue else { return }
            Task { @MainActor in
                let r = await self.handle(cmd, json)
                self.send(.resp, seq: s, r)
                if cmd == "bye" || (cmd == "bonds.remove" && r["self"]?.boolValue == true) {
                    try? await Task.sleep(nanoseconds: 200_000_000)
                    if cmd == "bonds.remove" { self.event("bye", ["reason": "bond_removed"]) }
                    self.onDisconnect?(cmd == "bye" ? "user" : "bond_removed")
                }
            }
        case .resp:
            phoneRequests.removeValue(forKey: s)?.resume(returning: json)
        case .evt:
            if json["evt"]?.stringValue == "net" {
                phoneNet = NetState(online: json["online"]?.boolValue ?? false, kind: json["kind"]?.stringValue ?? "none")
            }
        default: break
        }
    }

    private func send(_ type: FrameType, seq s: UInt16, _ obj: JSONValue) {
        for f in CtrlFragmenter.frames(type: type, seq: s, message: obj.encoded(), maxPayload: maxPayload) {
            notify?(f.encoded(), .ctrlTx)
        }
    }

    private func sendData(_ f: Frame) {
        var f = f
        if f.type == .data, corruptEveryNthDataFrame > 0, f.flags.contains(.crc) {
            dataFrameCounter += 1
            if dataFrameCounter % corruptEveryNthDataFrame == 0 { f.crc = (f.crc ?? 0) ^ 0xDEAD }
        }
        notify?(f.encoded(), .dataTx)
    }

    public func event(_ name: String, _ fields: [String: JSONValue] = [:]) {
        var o = fields
        o["evt"] = .string(name)
        send(.evt, seq: seq.take(), .object(o))
    }

    /// Zmiana stanu kalkulatora (np. z UI demo) + `evt state`.
    public func setState(_ s: String) {
        state = s
        if s == "calc" { unlocked = false }
        event("state", ["state": .string(s)])
    }

    // MARK: Komendy

    private func ok(_ o: [String: JSONValue] = [:]) -> JSONValue {
        var o = o
        o["ok"] = true
        return .object(o)
    }

    private func err(_ code: String, _ extra: [String: JSONValue] = [:]) -> JSONValue {
        var o = extra
        o["ok"] = false
        o["err"] = .string(code)
        return .object(o)
    }

    private func sleep(_ s: TimeInterval) async {
        try? await Task.sleep(nanoseconds: UInt64(max(0, s) * 1_000_000_000))
    }

    private var batteryJSON: JSONValue {
        ["mv": .num(batteryMv), "pct": .num(batteryPct), "charging": .bool(charging), "usb": .bool(usb), "src": "max17048"]
    }

    private var accountJSON: JSONValue { (try? JSONValue.from(account)) ?? .null }

    // swiftlint:disable:next cyclomatic_complexity function_body_length
    private func handle(_ cmd: String, _ r: JSONValue) async -> JSONValue {
        let open: Set<String> = ["hello", "ping", "auth.unlock", "auth.lock", "status.get", "bye"]
        if !helloDone && cmd != "hello" { return err("E_PROTO", ["detail": "hello"]) }
        // Errata 6: w stanie kamery komendy strumieniowe → E_BUSY.
        if state == "camera" && ["hist.get", "tests.get", "diag.evlog"].contains(cmd) { return err("E_BUSY", ["state": "camera"]) }
        if !open.contains(cmd) && !unlocked { return err("E_LOCKED") }
        if state == "ota" && ota == nil && !["ota.status", "ping", "status.get"].contains(cmd) { return err("E_BUSY", ["state": "ota"]) }

        switch cmd {
        case "hello":
            let p = r["p"]?.intValue ?? 0, pm = r["pm"]?.intValue ?? 0
            guard case .ok = ProtocolVersion.negotiate(phoneP: p, phonePm: pm, calcP: 1, calcPm: 1) else {
                return err("E_PROTO", ["detail": "version", "p": 1, "pm": 1])
            }
            if let m = r["mtu"]?.intValue, m < Frame.minimumMTU { return err("E_PROTO", ["detail": "mtu"]) }
            helloDone = true
            phoneName = r["phone"]?.stringValue ?? ""
            if let n = r["net"]?.objectValue {
                phoneNet = NetState(online: n["online"]?.boolValue ?? false, kind: n["kind"]?.stringValue ?? "none")
            }
            if let i = bonds.firstIndex(where: { $0.isSelf }), !phoneName.isEmpty { bonds[i].name = phoneName }
            return ok(["p": 1, "pm": 1, "fw": .string(fw), "dev": .string(deviceId), "name": .string(name), "hw": "s3",
                       "caps": ["tun", "ota", "notes.w", "hist", "tests", "wifi", "queue", "diag"],
                       "maxMsg": 32768, "block": 4096, "rxWindow": 16384, "locked": .bool(!unlocked),
                       "state": .string(ota?.state == "waiting" ? "ota" : state), "bondId": "a1b2c3d4"])
        case "ping":
            return ok(["time": .num(Int(Date().timeIntervalSince1970)), "upS": .num(Int(clock))])
        case "auth.unlock":
            guard let code = r["code"]?.stringValue, Validation.isValidAiCode(code) else { return err("E_BAD_REQ", ["field": "code"]) }
            if clock < lockoutUntil { return err("E_AUTH_LOCKOUT", ["retryAfterMs": .num(Int((lockoutUntil - clock) * 1000))]) }
            if code == aiCode {
                badAttempts = 0
                lockoutMs = 60_000
                unlocked = true
                return ok(["locked": false])
            }
            badAttempts += 1
            if badAttempts >= 5 {
                lockoutUntil = clock + TimeInterval(lockoutMs) / 1000
                let ms = lockoutMs
                lockoutMs = min(lockoutMs * 2, 3_600_000)
                return err("E_AUTH_LOCKOUT", ["retryAfterMs": .num(ms)])
            }
            return err("E_AUTH", ["left": .num(5 - badAttempts)])
        case "auth.lock":
            unlocked = false
            return ok(["locked": true])
        case "bye":
            return ok()
        case "status.get":
            var o: [String: JSONValue] = ["fw": .string(fw), "otaChannel": settings.otaBeta == 1 ? "beta" : "stable",
                                          "state": .string(state), "upS": .num(Int(clock)), "bat": batteryJSON,
                                          "queue": ["count": .num(queue.count), "max": 3]]
            if unlocked {
                o["wifi"] = ["saved": .num(wifiSaved.count), "connected": .bool(wifiConnected)]
                o["account"] = accountJSON
            }
            return ok(o)
        case "account.refresh":
            await sleep(0.6)
            account.at = Int(clock)
            return ok(["account": accountJSON])
        case "fw.info":
            return ok(["version": .string(fw), "otaChannel": settings.otaBeta == 1 ? "beta" : "stable",
                       "partition": "app0", "pendingValidation": false, "idf": "5.5.0"])
        case "settings.get":
            return ok(["values": (try? JSONValue.from(settings)) ?? .null, "langs": DemoData.langs])
        case "settings.set":
            guard let v = r["values"], let nv = try? v.decode(SettingsValues.self) else { return err("E_BAD_REQ", ["field": "values"]) }
            if let f = nv.invalidField() { return err("E_BAD_REQ", ["field": .string(f)]) }
            if ["settings", "camera", "solve"].contains(state) { return err("E_BUSY", ["state": .string(state)]) }
            merge(nv)
            return ok(["values": (try? JSONValue.from(settings)) ?? .null])
        case "ble.get":
            return ok(["mode": .string(bleMode), "netPref": .string(netPref)])
        case "ble.set":
            if let m = r["mode"]?.stringValue {
                guard ["off", "ai", "always"].contains(m) else { return err("E_BAD_REQ", ["field": "mode"]) }
                bleMode = m
            }
            if let n = r["netPref"]?.stringValue {
                guard ["ask", "auto", "wifi", "phone"].contains(n) else { return err("E_BAD_REQ", ["field": "netPref"]) }
                netPref = n
            }
            return ok(["mode": .string(bleMode), "netPref": .string(netPref)])
        case "sec.setAiCode", "sec.setPanicKey":
            guard ["menu", "phone"].contains(state) else { return err("E_BUSY", ["state": .string(state)]) }
            guard r["current"]?.stringValue == aiCode else {
                badAttempts += 1
                return err("E_AUTH", ["left": .num(max(0, 5 - badAttempts))])
            }
            if cmd == "sec.setAiCode" {
                guard let n = r["new"]?.stringValue, Validation.isValidAiCode(n) else { return err("E_BAD_REQ", ["field": "new"]) }
                setOled(["Telefon zmienia kod AI", "Wpisz NOWY kod i naciśnij ="])
                await sleep(dialogDelay)
                aiCode = n
            } else {
                guard let k = r["key"]?.stringValue, PanicKey(rawValue: k) != nil else { return err("E_BAD_REQ", ["field": "key"]) }
                setOled(["Naciśnij nowy klawisz panic: [\(PanicKey(rawValue: k)!.label)]"])
                await sleep(dialogDelay)
                panicKey = k
            }
            setOled(["KalkMate", "Menu"])
            return ok()
        case "wifi.list":
            return ok(["nets": .array(wifiSaved.enumerated().map { ["idx": .num($0.offset), "ssid": .string($0.element)] }), "max": 8])
        case "wifi.add":
            guard let ssid = r["ssid"]?.stringValue, Validation.isValidSSID(ssid) else { return err("E_BAD_REQ", ["field": "ssid"]) }
            let pass = r["pass"]?.stringValue ?? ""
            guard Validation.isValidWifiPassword(pass) else { return err("E_BAD_REQ", ["field": "pass"]) }
            wifiSaved.removeAll { $0 == ssid }
            wifiSaved.insert(ssid, at: 0)
            if wifiSaved.count > 8 { wifiSaved.removeLast() }
            if let i = scanList.firstIndex(where: { $0.ssid == ssid }) { scanList[i].saved = true }
            var o: [String: JSONValue] = ["idx": 0, "count": .num(wifiSaved.count)]
            if r["test"]?.boolValue == true {
                await sleep(1.5)
                let reachable = scanList.contains { $0.ssid == ssid }
                o["connected"] = .bool(reachable)
                if !reachable { o["reason"] = 201 }
            }
            return ok(o)
        case "wifi.forget":
            guard let i = r["idx"]?.intValue, wifiSaved.indices.contains(i) else { return err("E_NOT_FOUND") }
            let ssid = wifiSaved.remove(at: i)
            if let j = scanList.firstIndex(where: { $0.ssid == ssid }) { scanList[j].saved = false }
            return ok(["count": .num(wifiSaved.count)])
        case "wifi.scan":
            await sleep(1.0)
            let maxN = min(20, r["max"]?.intValue ?? 20)
            let aps = scanList.sorted { $0.rssi > $1.rssi }.prefix(maxN)
            return ok(["aps": (try? JSONValue.from(Array(aps))) ?? .array([])])
        case "bonds.list":
            return ok(["bonds": (try? JSONValue.from(bonds)) ?? .array([]), "max": 3])
        case "bonds.remove":
            guard let id = r["id"]?.stringValue, let i = bonds.firstIndex(where: { $0.id == id }) else { return err("E_NOT_FOUND") }
            let wasSelf = bonds[i].isSelf
            bonds.remove(at: i)
            return ok(["self": .bool(wasSelf)])
        case "hist.list":
            let items: [JSONValue] = history.enumerated().map { i, h in
                ["idx": .num(i), "q": .string(Validation.truncateUTF8(h.q, maxBytes: 80)), "qLen": .num(h.q.utf8.count),
                 "aLen": .num(h.a.utf8.count), "upS": .num(h.upS ?? 0)]
            }
            return ok(["items": .array(items), "max": 5])
        case "hist.get":
            guard let i = r["idx"]?.intValue, history.indices.contains(i) else { return err("E_NOT_FOUND") }
            return startBlob((try? JSONValue.from(history[i]).encoded()) ?? Data(), ctype: "application/json")
        case "notes.list":
            let items: [JSONValue] = notes.enumerated().map { i, n in
                ["idx": .num(i), "i": n.i.map { .string($0) } ?? .null, "t": .string(n.t), "cLen": .num(n.c.utf16.count)]
            }
            let bytes = (try? JSONEncoder().encode(notes.map { ["t": $0.t, "c": $0.c] }).count) ?? 0
            return ok(["notes": .array(items), "bytes": .num(bytes), "maxBytes": 61440, "max": 50,
                       "claimed": .bool(account.paired ?? false)])
        case "notes.get":
            guard let i = r["idx"]?.intValue, notes.indices.contains(i) else { return err("E_NOT_FOUND") }
            let n = notes[i]
            return ok(["idx": .num(i), "i": n.i.map { .string($0) } ?? .null, "t": .string(n.t), "c": .string(n.c)])
        case "notes.put":
            guard let t = r["t"]?.stringValue, t.utf16.count <= 60, !t.isEmpty else { return err("E_BAD_REQ", ["field": "t"]) }
            guard let c = r["c"]?.stringValue, c.utf16.count <= 4000 else { return err("E_BAD_REQ", ["field": "c"]) }
            await sleep(0.4)
            if let id = r["i"]?.stringValue {
                guard let k = notes.firstIndex(where: { $0.i == id }) else { return err("E_NOT_FOUND") }
                notes[k].t = t
                notes[k].c = c
                return ok(["i": .string(id), "mode": "server"])
            }
            // Errata 5: notatka lokalna (bez `i`) wskazana przez `idx`.
            if let k = r["idx"]?.intValue {
                guard notes.indices.contains(k) else { return err("E_NOT_FOUND") }
                notes[k].t = t
                notes[k].c = c
                return ok(["i": notes[k].i.map { .string($0) } ?? .null, "mode": "local"])
            }
            guard notes.count < 50 else { return err("E_LIMIT", ["max": 50]) }
            let id = "clx" + String(UInt32.random(in: 0...UInt32.max), radix: 36)
            notes.append(NoteContent(idx: notes.count, i: id, t: t, c: c))
            return ok(["i": .string(id), "mode": "server"])
        case "notes.delete":
            await sleep(0.3)
            if let id = r["i"]?.stringValue, let k = notes.firstIndex(where: { $0.i == id }) {
                notes.remove(at: k)
                return ok(["mode": "server"])
            }
            if let k = r["idx"]?.intValue, notes.indices.contains(k) {
                notes.remove(at: k)
                return ok(["mode": "local"])
            }
            return err("E_NOT_FOUND")
        case "notes.sync":
            await sleep(0.8)
            return ok(["count": .num(notes.count), "claimed": .bool(account.paired ?? false)])
        case "tests.list":
            return ok(["tests": .array(tests.enumerated().map { ["idx": .num($0.offset), "t": .string($0.element.t),
                                                                 "cLen": .num($0.element.c.utf16.count)] })])
        case "tests.get":
            guard let i = r["idx"]?.intValue, tests.indices.contains(i) else { return err("E_NOT_FOUND") }
            return startBlob((try? JSONValue.from(tests[i]).encoded()) ?? Data(), ctype: "application/json")
        case "tests.sync":
            await sleep(0.8)
            return ok(["count": .num(tests.count)])
        case "queue.list":
            return ok(["count": .num(queue.count), "max": 3, "items": (try? JSONValue.from(queue)) ?? .array([])])
        case "queue.flush":
            guard ["menu", "phone"].contains(state) else { return err("E_BUSY", ["state": .string(state)]) }
            guard phoneNet.online else { return err("E_NET", ["detail": "offline"]) }
            Task { @MainActor in
                await self.sleep(self.dialogDelay)
                while !self.queue.isEmpty {
                    _ = await self.relaySolve(text: "Zadanie z kolejki")
                    self.queue.removeFirst()
                }
            }
            return ok(["started": true])
        case "diag.evlog":
            let log = "[upS 12] boot fw \(fw)\n[upS 30] wifi: brak sieci\n[upS 95] ble: hello ios\n"
            return startBlob(Data(log.utf8), ctype: "text/plain")
        case "fw.ticket":
            await sleep(0.5)
            let beta = settings.otaBeta == 1
            let target = beta ? latestBeta : latestStable
            let downgrade = !beta && (SemVer(target) ?? SemVer("0.0.0")!) < (SemVer(fw) ?? SemVer("0.0.0")!)
            let img = DemoFirmware.image(version: target)
            let newer = target != fw && ((SemVer(target)! > SemVer(fw)!) || downgrade)
            return ok(["version": .string(target), "channel": beta ? "beta" : "stable", "downgrade": .bool(downgrade),
                       "notes": .string(beta ? "Beta: szybsze rozwiązywanie przez telefon, poprawki Wi-Fi."
                                             : "Poprawki stabilności połączenia z telefonem."),
                       "size": .num(img.count), "sha256": .string(SHA256Digest.hex(img)),
                       "sig": "MEUCIQDdemo0signature0only0for0demo0mode0AAAAAAAAAAAAAIgdemoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                       "url": .string("https://api.kalkmate.pl/api/app/firmware/v\(target).bin?t=demo"),
                       "expiresAt": .num(Int(Date().timeIntervalSince1970) + 86400), "newer": .bool(newer)])
        case "ota.prepare":
            return await otaPrepare(r)
        case "ota.status":
            guard let o = ota else { return ok(["state": "idle", "written": 0, "size": 0]) }
            return ok(["state": .string(o.state), "written": .num(o.written), "size": .num(o.size), "version": .string(o.version)])
        case "ota.commit":
            guard var o = ota else { return err("E_BUSY", ["state": .string(state)]) }
            guard o.written == o.size else { ota = nil; state = "menu"; return err("E_IMAGE", ["detail": "size"]) }
            o.state = "verifying"
            ota = o
            setOled(["Weryfikacja podpisu…"])
            await sleep(0.5)
            let digest = o.hasher.finalize().map { String(format: "%02x", $0) }.joined()
            guard digest == o.sha256.lowercased() else { ota = nil; state = "menu"; return err("E_HASH") }
            fw = o.version
            ota = nil
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 100_000_000)
                self.event("bye", ["reason": "reboot"])
                self.state = "menu"
                self.setOled(["KalkMate", "v\(self.fw)"])
                self.onDisconnect?("reboot")
            }
            return ok(["rebootInMs": 1500])
        case "ota.abort":
            ota = nil
            state = "menu"
            setOled(["KalkMate", "Menu"])
            return ok()
        default:
            return err("E_UNKNOWN_CMD")
        }
    }

    public var name: String { "KalkMate-" + String(deviceId.suffix(4)) }

    private func merge(_ v: SettingsValues) {
        if let x = v.brightness { settings.brightness = x }
        if let x = v.language { settings.language = x }
        if let x = v.solveMode { settings.solveMode = x }
        if let x = v.autoSleep { settings.autoSleep = x }
        if let x = v.sleepMinutes { settings.sleepMinutes = x }
        if let x = v.rotate180 { settings.rotate180 = x }
        if let x = v.camWbMode { settings.camWbMode = x }
        if let x = v.camBrightness { settings.camBrightness = x }
        if let x = v.camModel { settings.camModel = x }
        if let x = v.wifiKeep { settings.wifiKeep = x }
        if let x = v.aiEffort { settings.aiEffort = x }
        if let x = v.otaBeta { settings.otaBeta = x }
    }

    // MARK: Blob

    private func startBlob(_ data: Data, ctype: String) -> JSONValue {
        let chan = allocChan()
        var s = StreamSender(chan: chan, gen: 1, window: 65536, block: 4096)
        s.append(data)
        s.finish()
        blobSenders[chan] = s
        // Pierwsze ramki dopiero po wysłaniu RESP (kolejność ATT).
        Task { @MainActor in self.pumpBlobs() }
        return ok(["blob": ["chan": .num(chan), "size": .num(data.count), "crc32": .num(CRC32.checksum(data)),
                            "ctype": .string(ctype)]])
    }

    private func allocChan() -> UInt16 {
        nextChan = nextChan >= 0xFFF0 ? 2 : nextChan + 1
        return nextChan
    }

    private func pumpBlobs() {
        for (chan, var s) in blobSenders {
            for f in s.nextFrames(maxPayload: maxPayload, now: clock) { sendData(f) }
            blobSenders[chan] = s
        }
        for (_, t) in tuns {
            for f in t.sender.nextFrames(maxPayload: maxPayload, now: clock) { sendData(f) }
        }
    }

    private func tick() {
        let now = clock
        for (chan, var s) in blobSenders {
            switch s.tick(now: now) {
            case .retransmit?: for f in s.nextFrames(maxPayload: maxPayload, now: now) { sendData(f) }
            case .probe(let f)?: sendData(f)
            case .failed(let f)?: sendData(f); blobSenders[chan] = nil; continue
            case nil: break
            }
            blobSenders[chan] = s
        }
        for (_, t) in tuns {
            switch t.sender.tick(now: now) {
            case .retransmit?: for f in t.sender.nextFrames(maxPayload: maxPayload, now: now) { sendData(f) }
            case .probe(let f)?: sendData(f)
            case .failed(let f)?: sendData(f); t.done?.resume(returning: nil); t.done = nil
            case nil: break
            }
        }
    }

    // MARK: Strumienie przychodzące (DATA_RX)

    private func handleData(_ f: Frame) {
        let now = clock
        switch f.type {
        case .data:
            if var o = ota, f.chan == o.chan {
                let r = o.receiver.accept(f, now: now)
                if !r.data.isEmpty {
                    if o.written == 0, r.data.first != 0xE9 {
                        sendData(.rst(chan: o.chan, gen: o.gen, err: "E_IMAGE", detail: "magic"))
                        ota = nil
                        state = "menu"
                        return
                    }
                    o.hasher.update(r.data)
                    o.written += r.data.count
                    setOled(["Aktualizacja z telefonu", "\(o.written * 100 / max(1, o.size))%"])
                }
                ota = o
                if let reply = r.reply { notify?(reply.encoded(), .dataTx) }
                if dropLinkAtOtaBytes > 0, o.written >= dropLinkAtOtaBytes {
                    dropLinkAtOtaBytes = 0
                    onDisconnect?("link_lost")
                }
            } else if let t = tuns[f.chan] {
                let r = t.receiver.accept(f, now: now)
                t.response.append(r.data)
                if let reply = r.reply { notify?(reply.encoded(), .dataTx) }
                if r.finished {
                    t.sender.finish()
                    pumpBlobs()
                    t.done?.resume(returning: t.response)
                    t.done = nil
                }
            } else {
                notify?(Frame.rst(chan: f.chan, gen: f.seq, err: "E_NO_STREAM").encoded(), .dataTx)
            }
        case .ack:
            if var s = blobSenders[f.chan] {
                s.handleAck(off: f.off, window: f.ackWindow ?? 0, now: now)
                blobSenders[f.chan] = s.completed ? nil : s
                pumpBlobs()
            } else if let t = tuns[f.chan] {
                t.sender.handleAck(off: f.off, window: f.ackWindow ?? 0, now: now)
                pumpBlobs()
            }
        case .nak:
            if var s = blobSenders[f.chan] {
                if let rst = s.handleNak(off: f.off, now: now) {
                    sendData(rst)   // errata p.10: RST po złym NAK / limicie
                    blobSenders[f.chan] = nil
                } else {
                    blobSenders[f.chan] = s
                }
            } else if let t = tuns[f.chan] {
                if let rst = t.sender.handleNak(off: f.off, now: now) {
                    sendData(rst)
                    tuns[f.chan] = nil
                    t.done?.resume(returning: nil)
                    t.done = nil
                }
            }
            pumpBlobs()
        case .rst:
            blobSenders[f.chan] = nil
            if let o = ota, o.chan == f.chan { ota = nil; state = "menu" }
            if let t = tuns.removeValue(forKey: f.chan) { t.done?.resume(returning: nil); t.done = nil }
        default: break
        }
    }

    // MARK: OTA (11.3)

    private func otaPrepare(_ r: JSONValue) async -> JSONValue {
        guard let version = r["version"]?.stringValue, let size = r["size"]?.intValue,
              let sha = r["sha256"]?.stringValue else { return err("E_BAD_REQ", ["field": "version"]) }
        // Wznowienie tej samej sesji aktualizacji.
        if var o = ota {
            guard o.sha256 == sha else { return err("E_BUSY", ["state": "ota"]) }
            o.gen += 1
            o.receiver = StreamReceiver(chan: o.chan, gen: o.gen, startOffset: UInt32(o.written), window: 16384)
            o.state = "receiving"
            ota = o
            return ok(["chan": .num(o.chan), "gen": .num(o.gen), "offset": .num(o.written), "block": 4096, "window": 16384])
        }
        guard ["menu", "phone"].contains(state) else { return err("E_BUSY", ["state": .string(state)]) }
        guard batteryMv >= 3700 || charging || usb else { return err("E_BATTERY", ["mv": .num(batteryMv), "minMv": 3700]) }
        guard size > 65536 && size <= 0x640000 else { return err("E_IMAGE", ["detail": "size"]) }
        guard let sig = r["sig"]?.stringValue, !sig.isEmpty else { return err("E_SIG") }
        guard let nv = SemVer(version), let cv = SemVer(fw) else { return err("E_BAD_REQ", ["field": "version"]) }
        if nv == cv { return err("E_VERSION", ["current": .string(fw)]) }
        if nv < cv && r["downgrade"]?.boolValue != true { return err("E_VERSION", ["current": .string(fw)]) }
        setOled(["Aktualizacja z telefonu", "v\(fw) > v\(version)", "[OK] Instaluj  [C/CE] Anuluj"])
        await sleep(dialogDelay)
        let chan = allocChan()
        state = "ota"
        ota = Ota(version: version, size: size, sha256: sha, chan: chan, gen: 1,
                  receiver: StreamReceiver(chan: chan, gen: 1, window: 16384))
        event("state", ["state": "ota"])
        return ok(["chan": .num(chan), "gen": 1, "offset": 0, "block": 4096, "window": 16384])
    }

    // MARK: Relay zadania przez telefon (rozdz. 10)
    /// Surowe `tun.open` do dowolnego hosta (testy listy dozwolonych hostów, Z11).
    public func requestTunnel(host: String, port: Int) async -> JSONValue {
        let s = seq.take()
        return await withCheckedContinuation { c in
            phoneRequests[s] = c
            send(.req, seq: s, ["cmd": "tun.open", "chan": .num(allocChan()), "host": .string(host), "port": .num(port),
                                "window": 16384, "connectMs": 12000])
        }
    }


    /// Odtwarza ścieżkę kalkulatora: `evt solve` → `tun.open` → żądanie HTTP przez tunel →
    /// odpowiedź → `evt solve done`. W demo „TLS” jest pominięty (dane jawne do imitacji serwera).
    @discardableResult
    public func relaySolve(text: String = "Oblicz pole koła o promieniu 3") async -> Data? {
        let rid = String(format: "%016llx", UInt64.random(in: 0...UInt64.max))
        event("solve", ["phase": "connecting", "transport": "ble", "rid": .string(rid)])
        state = "solve"
        setOled(["AI rozwiązuje zadanie", "przez telefon"])
        let chan = allocChan()
        let s = seq.take()
        let resp: JSONValue = await withCheckedContinuation { c in
            phoneRequests[s] = c
            send(.req, seq: s, ["cmd": "tun.open", "chan": .num(chan), "host": "api.kalkmate.pl", "port": 443,
                                "window": 16384, "connectMs": 12000])
        }
        guard resp["ok"]?.boolValue == true else {
            event("solve", ["phase": "queued", "transport": "ble", "rid": .string(rid)])
            state = "menu"
            return nil
        }
        let t = Tun(chan: chan, window: UInt32(resp["window"]?.intValue ?? 65536))
        tuns[chan] = t
        let body = "{\"mode\":\"text\",\"text\":\"\(text)\"}"
        let req = "POST /api/device/solve HTTP/1.0\r\nHost: api.kalkmate.pl\r\nx-transport: ble\r\n"
            + "x-relay-app: demo\r\nx-request-id: \(rid)\r\nContent-Length: \(body.utf8.count)\r\n\r\n" + body
        event("solve", ["phase": "sending", "transport": "ble", "rid": .string(rid), "bytes": .num(req.utf8.count)])
        t.sender.append(Data(req.utf8))
        pumpBlobs()
        event("solve", ["phase": "waiting", "transport": "ble", "rid": .string(rid)])
        let response: Data? = await withCheckedContinuation { c in t.done = c }
        tuns[chan] = nil
        state = "menu"
        if let response {
            event("solve", ["phase": "done", "transport": "ble", "rid": .string(rid), "http": 200, "bytes": .num(response.count)])
            setOled(["Rozwiązanie gotowe"])
        } else {
            event("solve", ["phase": "error", "transport": "ble", "rid": .string(rid)])
        }
        return response
    }
}

/// Deterministyczny „obraz firmware” do demo: poprawny nagłówek (0xE9, chip 0x0009),
/// `esp_app_desc` z wersją, reszta pseudolosowa. Ten sam w aplikacji i w emulatorze.
public enum DemoFirmware {
    public static func image(version: String, size: Int = 320 * 1024) -> Data {
        var d = Data(count: size)
        var x: UInt32 = 0x1234_5678 ^ UInt32(truncatingIfNeeded: version.hashValueStable)
        d.withUnsafeMutableBytes { (buf: UnsafeMutableRawBufferPointer) in
            for i in 0..<size {
                x ^= x << 13; x ^= x >> 17; x ^= x << 5
                buf[i] = UInt8(truncatingIfNeeded: x)
            }
            buf[0] = 0xE9
            buf[12] = 0x09; buf[13] = 0x00
            // esp_app_desc_t pod offsetem 32: magic 0xABCD5432, wersja pod +16 (32 B).
            let magic: [UInt8] = [0x32, 0x54, 0xCD, 0xAB]
            for (k, b) in magic.enumerated() { buf[32 + k] = b }
            let v = Array(version.utf8.prefix(31))
            for k in 0..<32 { buf[48 + k] = k < v.count ? v[k] : 0 }
        }
        return d
    }
}

extension String {
    /// Stabilny hash (FNV-1a) — `hashValue` w Swifcie jest losowany per proces.
    var hashValueStable: UInt64 {
        var h: UInt64 = 0xcbf2_9ce4_8422_2325
        for b in utf8 { h ^= UInt64(b); h = h &* 0x100_0000_01b3 }
        return h
    }
}
