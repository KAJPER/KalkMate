import XCTest
@testable import KMProto
import KMDemo

@MainActor
final class FakeTunnelProvider: KMTunnelProvider {
    var opened: [String] = []
    var closed: [(Int, Int, String?)] = []
    func openSocket(host: String, port: Int, timeout: TimeInterval) async throws -> KMTunnelSocket {
        opened.append(host)
        return DemoTunnelSocket(delay: 0.05)
    }
    func tunnelDidOpen(chan: UInt16, host: String) {}
    func tunnelDidClose(chan: UInt16, host: String, bytesUp: Int, bytesDown: Int, error: String?) {
        closed.append((bytesUp, bytesDown, error))
    }
}

/// Sesja telefonu ↔ emulowany kalkulator przez pełny stos ramek (etap T2 bez radia).
@MainActor
final class SessionTests: XCTestCase {
    var calc: DemoCalculator!
    var link: DemoLink!
    var session: KMSession!
    var provider = FakeTunnelProvider()

    override func setUp() async throws {
        calc = DemoCalculator()
        calc.dialogDelay = 0.05
        calc.linkDelay = 0
        link = DemoLink(calculator: calc)
        connect()
    }

    func connect() {
        session = KMSession(transport: link, config: .init(app: "ios/1.0.0", phone: "iPhone testowy", os: "iOS 18.2"))
        session.tunnelProvider = provider
        let s = session!
        link.onNotify = { d, c in s.receive(d, from: c) }
        link.up()
    }

    func testHelloLockedAndUnlock() async throws {
        let h = try await session.start(net: NetState(online: true, kind: "cell"))
        XCTAssertEqual(h.dev, "68FE71E43B94")
        XCTAssertEqual(h.name, "KalkMate-3B94")
        XCTAssertTrue(session.locked)
        do {
            _ = try await session.call("settings.get")
            XCTFail("powinno być E_LOCKED")
        } catch KMError.remote(let code, _, _) { XCTAssertEqual(code, "E_LOCKED") }
        let st = try await session.call(StatusResponse.self, "status.get")
        XCTAssertNil(st.wifi, "przed odblokowaniem bez wifi/account")
        _ = try await session.call("auth.unlock", ["code": "1234"])
        XCTAssertFalse(session.locked)
        let st2 = try await session.call(StatusResponse.self, "status.get")
        XCTAssertNotNil(st2.wifi)
        XCTAssertEqual(calc.phoneName, "iPhone testowy")
    }

    func testLockout() async throws {
        try await session.start(net: NetState(online: false, kind: "none"))
        var lefts: [Int] = []
        for _ in 0..<4 {
            do { _ = try await session.call("auth.unlock", ["code": "9999"]) } catch KMError.remote(let c, _, let info) {
                XCTAssertEqual(c, "E_AUTH"); lefts.append(info["left"]?.intValue ?? -1)
            }
        }
        XCTAssertEqual(lefts, [4, 3, 2, 1])
        do { _ = try await session.call("auth.unlock", ["code": "9999"]); XCTFail() } catch KMError.remote(let c, _, let info) {
            XCTAssertEqual(c, "E_AUTH_LOCKOUT")
            XCTAssertEqual(info["retryAfterMs"]?.intValue, 60000)
        }
        do { _ = try await session.call("auth.unlock", ["code": "1234"]); XCTFail() } catch KMError.remote(let c, _, _) {
            XCTAssertEqual(c, "E_AUTH_LOCKOUT", "w czasie blokady nawet dobry kod jest odrzucany")
        }
    }

    func unlocked() async throws {
        try await session.start(net: NetState(online: true, kind: "wifi"))
        _ = try await session.call("auth.unlock", ["code": "1234"])
    }

    func testSettingsWifiBonds() async throws {
        try await unlocked()
        var s = try await session.call(SettingsResponse.self, "settings.get")
        XCTAssertEqual(s.langs?.count, 12)
        var changed = SettingsValues()
        changed.otaBeta = 1
        changed.brightness = 3
        s = try await session.call(SettingsResponse.self, "settings.set", ["values": try JSONValue.from(changed)])
        XCTAssertEqual(s.values.otaBeta, 1)
        XCTAssertEqual(calc.settings.brightness, 3)
        do {
            _ = try await session.call("settings.set", ["values": ["brightness": 99]])
            XCTFail()
        } catch KMError.remote(let c, _, let info) {
            XCTAssertEqual(c, "E_BAD_REQ"); XCTAssertEqual(info["field"], "brightness")
        }
        let scan = try await session.call(WifiScanResponse.self, "wifi.scan", ["max": 20])
        XCTAssertEqual(scan.aps.first?.ssid, "Dom_5G")
        _ = try await session.call("wifi.add", ["ssid": "Nowa", "pass": "tajnehaslo"])
        let list = try await session.call(WifiListResponse.self, "wifi.list")
        XCTAssertEqual(list.nets.first?.ssid, "Nowa")
        let bonds = try await session.call(BondsResponse.self, "bonds.list")
        XCTAssertEqual(bonds.bonds.filter(\.isSelf).count, 1)
        _ = try await session.call("sec.setAiCode", ["current": "1234", "new": "5678"])
        XCTAssertEqual(calc.aiCode, "5678")
        _ = try await session.call("sec.setPanicKey", ["current": "5678", "key": "SQRT"])
        XCTAssertEqual(calc.panicKey, "SQRT")
    }

    func testLargeMessageFragmentation() async throws {
        try await unlocked()
        let content = String(repeating: "Wzór $x^2$ — zażółć. ", count: 180) // > 3000 B, wiele ramek
        let put = try await session.call(NotePutResponse.self, "notes.put", ["t": "Długa", "c": .string(content)])
        XCTAssertEqual(put.mode, "server")
        let list = try await session.call(NotesListResponse.self, "notes.list")
        let idx = list.notes.first { $0.i == put.i }!.idx
        let note = try await session.call(NoteContent.self, "notes.get", ["idx": .num(idx)])
        XCTAssertEqual(note.c, content)
    }

    func testBlobs() async throws {
        try await unlocked()
        let list = try await session.call(HistoryListResponse.self, "hist.list")
        XCTAssertEqual(list.items.count, 5)
        let data = try await session.fetchBlob("hist.get", ["idx": 0])
        let entry = try JSONDecoder().decode(HistoryEntry.self, from: data)
        XCTAssertTrue(entry.a.contains("frac"))
        let log = try await session.fetchBlob("diag.evlog")
        XCTAssertTrue(String(decoding: log, as: UTF8.self).contains("boot"))
    }

    func testBlobWithCorruptedFrames() async throws {
        try await unlocked()
        calc.corruptEveryNthDataFrame = 2
        let data = try await session.fetchBlob("hist.get", ["idx": 1])
        XCTAssertNoThrow(try JSONDecoder().decode(HistoryEntry.self, from: data))
    }

    func otaTicketAndImage() async throws -> (FirmwareTicket, Data) {
        let t = try await session.call(FirmwareTicket.self, "fw.ticket")
        let img = DemoFirmware.image(version: t.version)
        XCTAssertEqual(SHA256Digest.hex(img), t.sha256)
        XCTAssertEqual(img.count, t.size)
        return (t, img)
    }

    func prepareArgs(_ t: FirmwareTicket) -> [String: JSONValue] {
        ["version": .string(t.version), "size": .num(t.size), "sha256": .string(t.sha256), "sig": .string(t.sig),
         "channel": .string(t.channel), "downgrade": .bool(t.downgrade)]
    }

    func testOtaFullUpload() async throws {
        try await unlocked()
        let (t, img) = try await otaTicketAndImage()
        XCTAssertEqual(t.version, "3.0.2")
        let prep = try await session.call(OtaPrepareResponse.self, "ota.prepare", prepareArgs(t))
        XCTAssertEqual(prep.offset, 0)
        var lastProgress = 0
        try await session.upload(chan: UInt16(prep.chan), gen: UInt16(prep.gen), offset: prep.offset,
                                 window: prep.window ?? 16384, block: prep.block ?? 4096, data: img) { lastProgress = $0 }
        XCTAssertEqual(lastProgress, img.count)
        let commit = try await session.call("ota.commit")
        XCTAssertEqual(commit["rebootInMs"]?.intValue, 1500)
        XCTAssertEqual(calc.fw, "3.0.2")
    }

    func testOtaResumeAfterLinkLoss() async throws {
        try await unlocked()
        let (t, img) = try await otaTicketAndImage()
        calc.dropLinkAtOtaBytes = 100_000
        calc.onDisconnect = { [weak self] _ in
            self?.link.down()
            self?.session.handleDisconnect()
        }
        let prep = try await session.call(OtaPrepareResponse.self, "ota.prepare", prepareArgs(t))
        do {
            try await session.upload(chan: UInt16(prep.chan), gen: UInt16(prep.gen), offset: 0,
                                     window: prep.window ?? 16384, block: 4096, data: img)
            XCTFail("łącze miało się zerwać")
        } catch { XCTAssertEqual(error as? KMError, .disconnected) }

        calc.onDisconnect = nil
        connect()
        let h = try await session.start(net: NetState(online: true, kind: "wifi"))
        XCTAssertEqual(h.state, "ota")
        _ = try await session.call("auth.unlock", ["code": "1234"])
        let st = try await session.call(OtaStatus.self, "ota.status")
        XCTAssertEqual(st.state, "waiting")
        let prep2 = try await session.call(OtaPrepareResponse.self, "ota.prepare", prepareArgs(t))
        XCTAssertGreaterThan(prep2.offset, 0)
        XCTAssertEqual(prep2.gen, prep.gen + 1)
        XCTAssertEqual(prep2.offset % 4096, 0)
        try await session.upload(chan: UInt16(prep2.chan), gen: UInt16(prep2.gen), offset: prep2.offset,
                                 window: prep2.window ?? 16384, block: 4096, data: img)
        _ = try await session.call("ota.commit")
        XCTAssertEqual(calc.fw, "3.0.2")
    }

    func testOtaRejectsSameVersionAndLowBattery() async throws {
        try await unlocked()
        var (t, _) = try await otaTicketAndImage()
        t.version = calc.fw
        do { _ = try await session.call("ota.prepare", prepareArgs(t)); XCTFail() } catch KMError.remote(let c, _, _) {
            XCTAssertEqual(c, "E_VERSION")
        }
        calc.batteryMv = 3500
        t.version = "3.9.9"
        do { _ = try await session.call("ota.prepare", prepareArgs(t)); XCTFail() } catch KMError.remote(let c, _, let i) {
            XCTAssertEqual(c, "E_BATTERY"); XCTAssertEqual(i["minMv"]?.intValue, 3700)
        }
    }

    func testTunnelRelay() async throws {
        try await session.start(net: NetState(online: true, kind: "cell"))
        var phases: [String] = []
        session.onEvent = { name, v in if name == "solve" { phases.append(v["phase"]?.stringValue ?? "") } }
        let response = await calc.relaySolve(text: "2+2")
        let text = String(decoding: response ?? Data(), as: UTF8.self)
        XCTAssertTrue(text.hasPrefix("HTTP/1.0 200"), text)
        XCTAssertTrue(text.contains("\"streamed\":true"))
        XCTAssertEqual(provider.opened, ["api.kalkmate.pl"])
        try await Task.sleep(nanoseconds: 300_000_000)
        XCTAssertEqual(phases, ["connecting", "sending", "waiting", "done"])
        XCTAssertEqual(session.openTunnelCount, 0, "tunel zamknięty po obu LAST")
        XCTAssertEqual(provider.closed.count, 1)
    }

    func testTunnelForbiddenHost() async throws {
        try await session.start(net: NetState(online: true, kind: "cell"))
        let r = await calc.requestTunnel(host: "example.com", port: 443)
        XCTAssertEqual(r["err"], "E_FORBIDDEN")
        let r2 = await calc.requestTunnel(host: "api.kalkmate.pl", port: 8443)
        XCTAssertEqual(r2["err"], "E_FORBIDDEN")
        XCTAssertTrue(provider.opened.isEmpty)
    }

    func testDisconnectFailsPending() async throws {
        try await unlocked()
        calc.dialogDelay = 5
        async let r: JSONValue = session.call("sec.setAiCode", ["current": "1234", "new": "1111"])
        try await Task.sleep(nanoseconds: 50_000_000)
        session.handleDisconnect()
        do { _ = try await r; XCTFail() } catch { XCTAssertEqual(error as? KMError, .disconnected) }
    }
}
