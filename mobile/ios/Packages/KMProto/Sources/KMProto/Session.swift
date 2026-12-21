import Foundation

/// Transport bajtów pod sesją: CoreBluetooth (aplikacja) albo emulowany kalkulator (demo, testy).
/// Kolejność zapisów MUSI być zachowana (ATT gwarantuje ją w obrębie połączenia).
@MainActor
public protocol KMTransport: AnyObject {
    /// Maksymalna długość jednego zapisu = ATT_MTU − 3.
    var maxWriteLength: Int { get }
    /// Zapis bez odpowiedzi na charakterystykę `*_RX` (transport sam pilnuje kontroli przepływu).
    func send(_ data: Data, on characteristic: KMCharacteristic)
}

/// Gniazdo TCP tunelu (po stronie telefonu — `NWConnection`; w demo — imitacja serwera).
@MainActor
public protocol KMTunnelSocket: AnyObject {
    /// Wysyła bajty do serwera; `completion(nil)` po przyjęciu przez stos TCP albo `completion(detail)` przy błędzie.
    func send(_ data: Data, completion: @escaping @MainActor (String?) -> Void)
    /// Odbiera do `maxLength` bajtów; `eof` = serwer zamknął kierunek; `error` = `detail` z 8.3.
    func receive(maxLength: Int, completion: @escaping @MainActor (Data?, _ eof: Bool, _ error: String?) -> Void)
    /// Półzamknięcie (TCP FIN w stronę serwera).
    func shutdownWrite()
    func close()
}

public enum KMTunnelOpenError: Error, Equatable, Sendable {
    /// `detail`: `offline`, `dns`, `refused`, `timeout`, `reset`.
    case net(String)
}

/// Dostawca gniazd tunelu. Lista dozwolonych hostów jest sprawdzana w sesji (`TunnelPolicy`).
@MainActor
public protocol KMTunnelProvider: AnyObject {
    func openSocket(host: String, port: Int, timeout: TimeInterval) async throws -> KMTunnelSocket
    /// Informacje dla UI / tła (np. `beginBackgroundTask`). Bez treści tunelu (3.2 p. 3).
    func tunnelDidOpen(chan: UInt16, host: String)
    func tunnelDidClose(chan: UInt16, host: String, bytesUp: Int, bytesDown: Int, error: String?)
}

public enum KMError: Error, Equatable, Sendable {
    /// Odpowiedź `ok:false` z kodem z rozdz. 8.3 (`info` = cała odpowiedź, np. `left`, `retryAfterMs`).
    case remote(code: String, message: String?, info: JSONValue)
    case timeout
    case disconnected
    /// Błąd warstwy ramek (`ERR`) albo przerwany strumień (`RST`).
    case frame(String)
    case versionMismatch(ProtocolVersion.Outcome)
    case invalidResponse(String)

    public var code: String {
        switch self {
        case .remote(let c, _, _): return c
        case .timeout: return "E_TIMEOUT"
        case .disconnected: return "E_DISCONNECTED"
        case .frame(let c): return c
        case .versionMismatch: return "E_PROTO"
        case .invalidResponse: return "E_INVALID"
        }
    }
}

/// Sesja protokołu po stronie telefonu: RPC (REQ/RESP), zdarzenia, bloby, upload (OTA) i tunele.
@MainActor
public final class KMSession {
    public struct Config: Sendable {
        public var app: String
        public var phone: String
        public var os: String
        public var caps: [String]
        public init(app: String, phone: String, os: String, caps: [String] = ["tun", "ota"]) {
            self.app = app; self.phone = phone; self.os = os; self.caps = caps
        }
    }

    /// Timeouty odpowiedzi wg tabel rozdz. 9 (domyślnie 5 s).
    public nonisolated static let timeouts: [String: TimeInterval] = [
        "hello": 5, "ping": 3, "auth.unlock": 5, "auth.lock": 3, "bye": 3,
        "status.get": 3, "account.refresh": 30, "fw.info": 3,
        "settings.get": 3, "settings.set": 5, "ble.get": 3, "ble.set": 5,
        "sec.setAiCode": 75, "sec.setPanicKey": 75,
        "wifi.list": 3, "wifi.add": 5, "wifi.forget": 3, "wifi.scan": 15,
        "bonds.list": 3, "bonds.remove": 5,
        "hist.list": 5, "hist.get": 5, "notes.list": 5, "notes.get": 5, "notes.put": 45,
        "notes.delete": 45, "notes.sync": 45, "tests.list": 5, "tests.get": 5, "tests.sync": 60,
        "queue.list": 3, "queue.flush": 5, "diag.evlog": 5,
        "fw.ticket": 45, "ota.prepare": 75, "ota.status": 3, "ota.commit": 30, "ota.abort": 5,
    ]
    public nonisolated static let maxInFlight = 4
    public nonisolated static let tunnelWindow: UInt32 = 65536
    public nonisolated static let blobWindow: UInt32 = 65536
    /// Brak ramek bloba przez tyle sekund → błąd (nadawca ponawia co 2 s, 5 razy).
    public nonisolated static let blobIdleTimeout: TimeInterval = 12

    public let config: Config
    public private(set) var hello: HelloResponse?
    public private(set) var locked = true
    public private(set) var closed = false
    public private(set) var maxMsg = 32768
    public private(set) var block = 4096
    public private(set) var rxWindow: UInt32 = 16384

    /// Zdarzenia z kalkulatora (`evt`): nazwa + cały obiekt.
    public var onEvent: ((String, JSONValue) -> Void)?
    /// Zmiana stanu blokady sesji (po `auth.unlock`, `auth.lock`, `E_LOCKED`).
    public var onLockChange: ((Bool) -> Void)?
    public weak var tunnelProvider: KMTunnelProvider?
    /// Logowanie metadanych (bez treści tunelu i kodów — Z12).
    public var log: ((String) -> Void)?

    private weak var transport: KMTransport?
    private let now: () -> TimeInterval
    private var seq = SeqCounter.phone()
    private var evtSeq = SeqCounter.phone()
    private var reassembler = CtrlReassembler()

    private struct Pending {
        var cmd: String
        var message: Data
        var crcRetried = false
        var continuation: CheckedContinuation<JSONValue, Error>
    }
    private var pending: [UInt16: Pending] = [:]
    private var slotWaiters: [CheckedContinuation<Void, Never>] = []

    private final class BlobState {
        var receiver: StreamReceiver
        var info: BlobInfo
        var data = Data()
        var lastFrameAt: TimeInterval
        var continuation: CheckedContinuation<Data, Error>?
        var result: Result<Data, Error>?
        var progress: ((Int, Int) -> Void)?
        init(info: BlobInfo, now: TimeInterval) {
            self.info = info
            self.receiver = StreamReceiver(chan: UInt16(info.chan), gen: 1, window: KMSession.blobWindow)
            self.lastFrameAt = now
        }
    }
    private var blobs: [UInt16: BlobState] = [:]

    private final class UploadState {
        var sender: StreamSender
        var continuation: CheckedContinuation<Void, Error>?
        var progress: ((Int) -> Void)?
        init(sender: StreamSender) { self.sender = sender }
    }
    private var uploads: [UInt16: UploadState] = [:]

    private final class Tunnel {
        let chan: UInt16
        let host: String
        var socket: KMTunnelSocket
        var sender: StreamSender      // telefon → kalkulator (odpowiedź serwera)
        var receiver: StreamReceiver  // kalkulator → telefon (żądanie do serwera)
        var socketPending = 0
        var reading = false
        var socketEOF = false
        var upDone = false
        var bytesUp = 0
        var bytesDown = 0
        init(chan: UInt16, host: String, socket: KMTunnelSocket, calcWindow: UInt32, block: Int) {
            self.chan = chan
            self.host = host
            self.socket = socket
            self.sender = StreamSender(chan: chan, gen: 1, window: calcWindow, block: block)
            self.receiver = StreamReceiver(chan: chan, gen: 1, window: KMSession.tunnelWindow)
        }
    }
    private var tunnels: [UInt16: Tunnel] = [:]
    private var opening: Set<UInt16> = []
    private var ticker: Task<Void, Never>?

    public init(transport: KMTransport, config: Config,
                clock: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }) {
        self.transport = transport
        self.config = config
        self.now = clock
    }

    private var maxPayload: Int {
        Frame.maxPayload(forWriteLength: transport?.maxWriteLength ?? 20)
    }

    public var openTunnelCount: Int { tunnels.count }

    // MARK: - Start / koniec

    /// Wysyła `hello` (7.1 p. 6) i uruchamia zegar timeoutów.
    @discardableResult
    public func start(net: NetState, now unix: UInt32 = UInt32(Date().timeIntervalSince1970)) async throws -> HelloResponse {
        startTicker()
        let mtu = (transport?.maxWriteLength ?? 20) + 3
        guard mtu >= Frame.minimumMTU else { throw KMError.remote(code: "E_PROTO", message: "mtu", info: .null) }
        let req = HelloRequest(p: ProtocolVersion.p, pm: ProtocolVersion.pm,
                               app: Validation.truncateUTF8(config.app, maxBytes: 24),
                               phone: Validation.truncateUTF8(config.phone, maxBytes: 24),
                               os: Validation.truncateUTF8(config.os, maxBytes: 24),
                               mtu: mtu, time: unix, net: net, caps: config.caps)
        var args = (try JSONValue.from(req)).objectValue ?? [:]
        args.removeValue(forKey: "cmd")
        let resp: JSONValue
        do {
            resp = try await call("hello", args)
        } catch KMError.remote(let code, let msg, let info) where code == "E_PROTO" {
            if info["detail"]?.stringValue == "version" || msg == "version" {
                // Kalkulator nie podał p — zakładamy, że jest starszy/nowszy wg pola `p` w błędzie.
                let calcP = info["p"]?.intValue ?? 0
                throw KMError.versionMismatch(calcP > ProtocolVersion.p ? .updateApp : .updateCalculator)
            }
            throw KMError.remote(code: code, message: msg, info: info)
        }
        let h: HelloResponse
        do { h = try resp.decode(HelloResponse.self) } catch {
            throw KMError.invalidResponse("hello")
        }
        if case .ok = ProtocolVersion.negotiate(calcP: h.p, calcPm: h.pm) {} else {
            throw KMError.versionMismatch(ProtocolVersion.negotiate(calcP: h.p, calcPm: h.pm))
        }
        hello = h
        maxMsg = h.maxMsg ?? 32768
        reassembler.maxMessage = maxMsg
        block = h.block ?? 4096
        rxWindow = UInt32(h.rxWindow ?? 16384)
        setLocked(h.locked)
        return h
    }

    /// Zerwanie łącza: niejawny RST wszystkich strumieni, błędy dla oczekujących żądań.
    public func handleDisconnect() {
        guard !closed else { return }
        closed = true
        ticker?.cancel()
        ticker = nil
        let p = pending
        pending = [:]
        for (_, v) in p { v.continuation.resume(throwing: KMError.disconnected) }
        for w in slotWaiters { w.resume() }
        slotWaiters = []
        for (_, b) in blobs { finishBlob(b, .failure(KMError.disconnected)) }
        blobs = [:]
        for (_, u) in uploads {
            u.continuation?.resume(throwing: KMError.disconnected)
            u.continuation = nil
        }
        uploads = [:]
        for (chan, _) in tunnels { closeTunnel(chan, error: "disconnected", sendRst: false) }
    }

    private func startTicker() {
        guard ticker == nil else { return }
        ticker = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 200_000_000)
                guard let self, !self.closed else { return }
                self.tick()
            }
        }
    }

    // MARK: - RPC

    /// Wysyła komendę i czeka na odpowiedź. `ok:false` → `KMError.remote`.
    public func call(_ cmd: String, _ args: [String: JSONValue] = [:], timeout: TimeInterval? = nil) async throws -> JSONValue {
        guard !closed else { throw KMError.disconnected }
        while pending.count >= KMSession.maxInFlight {
            await withCheckedContinuation { slotWaiters.append($0) }
            if closed { throw KMError.disconnected }
        }
        var obj = args
        obj["cmd"] = .string(cmd)
        let message = JSONValue.object(obj).encoded()
        guard message.count <= maxMsg else { throw KMError.remote(code: "E_TOO_BIG", message: nil, info: .null) }
        let s = seq.take()
        let limit = timeout ?? KMSession.timeouts[cmd] ?? 5
        log?("→ \(cmd) seq=\(s)")
        let result: JSONValue = try await withCheckedThrowingContinuation { cont in
            pending[s] = Pending(cmd: cmd, message: message, continuation: cont)
            sendCtrl(.req, seq: s, message: message)
            Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(limit * 1_000_000_000))
                self?.failPending(s, KMError.timeout)
            }
        }
        if result["ok"]?.boolValue == false {
            let code = result["err"]?.stringValue ?? "E_INTERNAL"
            if code == "E_LOCKED" { setLocked(true) }
            throw KMError.remote(code: code, message: result["msg"]?.stringValue, info: result)
        }
        switch cmd {
        case "auth.unlock": setLocked(result["locked"]?.boolValue ?? false)
        case "auth.lock": setLocked(true)
        default: break
        }
        return result
    }

    public func call<T: Decodable>(_ type: T.Type, _ cmd: String, _ args: [String: JSONValue] = [:],
                                   timeout: TimeInterval? = nil) async throws -> T {
        let v = try await call(cmd, args, timeout: timeout)
        do { return try v.decode(T.self) } catch { throw KMError.invalidResponse(cmd) }
    }

    /// Zdarzenie telefon → kalkulator (np. `net`).
    public func sendEvent(_ name: String, _ fields: [String: JSONValue] = [:]) {
        guard !closed else { return }
        var obj = fields
        obj["evt"] = .string(name)
        sendCtrl(.evt, seq: evtSeq.take(), message: JSONValue.object(obj).encoded())
    }

    private func failPending(_ s: UInt16, _ error: Error) {
        guard let p = pending.removeValue(forKey: s) else { return }
        log?("✕ \(p.cmd) seq=\(s) \(error)")
        p.continuation.resume(throwing: error)
        releaseSlot()
    }

    private func releaseSlot() {
        if !slotWaiters.isEmpty { slotWaiters.removeFirst().resume() }
    }

    private func setLocked(_ v: Bool) {
        guard locked != v else { return }
        locked = v
        onLockChange?(v)
    }

    private func sendCtrl(_ type: FrameType, seq: UInt16, message: Data) {
        for f in CtrlFragmenter.frames(type: type, seq: seq, message: message, maxPayload: maxPayload) {
            transport?.send(f.encoded(), on: .ctrlRx)
        }
    }

    private func sendData(_ f: Frame) {
        transport?.send(f.encoded(), on: .dataRx)
    }

    // MARK: - Odbiór

    /// Notyfikacja z `CTRL_TX` albo `DATA_TX`.
    public func receive(_ data: Data, from characteristic: KMCharacteristic) {
        guard !closed else { return }
        let frame: Frame
        do { frame = try Frame.decode(data) } catch {
            log?("odrzucona ramka: \(error)")
            return
        }
        switch characteristic {
        case .ctrlTx:
            guard frame.type.isCtrl else { return }
            if frame.type == .err {
                handleErr(frame)
                return
            }
            switch reassembler.accept(frame, now: now()) {
            case .message(let type, let s, let payload)?: handleCtrl(type: type, seq: s, payload: payload)
            case .error(let s, let code)?: sendCtrl(.err, seq: s, message: JSONValue.object(["err": .string(code)]).encoded())
            case nil: break
            }
        case .dataTx:
            guard !frame.type.isCtrl else { return }
            handleStreamFrame(frame)
        default:
            break
        }
    }

    private func handleErr(_ frame: Frame) {
        let code = (try? JSONValue.decode(frame.payload))?["err"]?.stringValue ?? "E_PROTO"
        guard var p = pending[frame.seq] else { return }
        if code == "E_CRC" && !p.crcRetried {
            p.crcRetried = true
            pending[frame.seq] = p
            sendCtrl(.req, seq: frame.seq, message: p.message)
            return
        }
        failPending(frame.seq, KMError.frame(code))
    }

    private func handleCtrl(type: FrameType, seq s: UInt16, payload: Data) {
        guard let json = try? JSONValue.decode(payload) else {
            log?("niepoprawny JSON (seq=\(s))")
            return
        }
        switch type {
        case .resp:
            guard let p = pending.removeValue(forKey: s) else { return }
            log?("← \(p.cmd) seq=\(s) ok=\(json["ok"]?.boolValue ?? false)")
            // Blob: odbiorca strumienia musi istnieć, zanim przyjdzie pierwsza ramka DATA.
            if json["ok"]?.boolValue == true, let b = json["blob"], let info = try? b.decode(BlobInfo.self) {
                blobs[UInt16(info.chan)] = BlobState(info: info, now: now())
            }
            p.continuation.resume(returning: json)
            releaseSlot()
        case .evt:
            guard let name = json["evt"]?.stringValue else { return }
            if name == "state", json["state"]?.stringValue == "calc" { setLocked(true) }
            if name == "bye", json["reason"]?.stringValue == "panic" { setLocked(true) }
            onEvent?(name, json)
        case .req:
            handleIncomingRequest(seq: s, json)
        default:
            break
        }
    }

    private func respond(_ s: UInt16, _ obj: [String: JSONValue]) {
        sendCtrl(.resp, seq: s, message: JSONValue.object(obj).encoded())
    }

    private func respondError(_ s: UInt16, _ code: String, _ extra: [String: JSONValue] = [:]) {
        var o = extra
        o["ok"] = false
        o["err"] = .string(code)
        respond(s, o)
    }

    private func handleIncomingRequest(seq s: UInt16, _ json: JSONValue) {
        switch json["cmd"]?.stringValue {
        case "ping":
            respond(s, ["ok": true, "time": .num(Int(Date().timeIntervalSince1970)),
                        "upS": .num(Int(ProcessInfo.processInfo.systemUptime))])
        case "tun.open":
            handleTunOpen(seq: s, json)
        default:
            respondError(s, "E_UNKNOWN_CMD")
        }
    }

    // MARK: - Strumienie

    private func handleStreamFrame(_ f: Frame) {
        let t = now()
        switch f.type {
        case .data:
            if let b = blobs[f.chan] {
                b.lastFrameAt = t
                let r = b.receiver.accept(f, now: t)
                b.data.append(r.data)
                if let reply = r.reply { sendData(reply) }
                if !r.data.isEmpty { b.progress?(b.data.count, b.info.size) }
                if r.finished {
                    blobs[f.chan] = nil
                    if b.data.count == b.info.size && CRC32.checksum(b.data) == b.info.crc32 {
                        finishBlob(b, .success(b.data))
                    } else {
                        finishBlob(b, .failure(KMError.frame("E_CRC")))
                    }
                }
            } else if let tun = tunnels[f.chan] {
                handleTunnelData(tun, f, now: t)
            } else {
                sendData(.rst(chan: f.chan, gen: f.seq, err: "E_NO_STREAM"))
            }
        case .ack:
            let w = f.ackWindow ?? 0
            if let u = uploads[f.chan] {
                u.sender.handleAck(off: f.off, window: w, now: t)
                u.progress?(Int(u.sender.acked))
                if u.sender.completed {
                    uploads[f.chan] = nil
                    u.continuation?.resume()
                    u.continuation = nil
                } else {
                    pump()
                }
            } else if let tun = tunnels[f.chan] {
                tun.sender.handleAck(off: f.off, window: w, now: t)
                readSocketIfNeeded(tun)
                pump()
                closeTunnelIfDone(tun)
            }
        case .nak:
            // Errata p.10: zły offset NAK albo limit NAK bez postępu → RST i zamknięcie.
            if let u = uploads[f.chan] {
                if let rst = u.sender.handleNak(off: f.off, now: t) {
                    sendData(rst)
                    uploads[f.chan] = nil
                    u.continuation?.resume(throwing: KMError.frame(u.sender.failure?.err ?? "E_TIMEOUT"))
                    u.continuation = nil
                    return
                }
            } else if let tun = tunnels[f.chan] {
                if let rst = tun.sender.handleNak(off: f.off, now: t) {
                    sendData(rst)
                    closeTunnel(f.chan, error: tun.sender.failure?.err ?? "E_TIMEOUT", sendRst: false)
                    return
                }
            }
            pump()
        case .rst:
            let err = (try? JSONValue.decode(f.payload))?["err"]?.stringValue ?? "E_INTERNAL"
            if let b = blobs.removeValue(forKey: f.chan) { finishBlob(b, .failure(KMError.frame(err))) }
            if let u = uploads.removeValue(forKey: f.chan) {
                u.continuation?.resume(throwing: KMError.frame(err))
                u.continuation = nil
            }
            if tunnels[f.chan] != nil { closeTunnel(f.chan, error: err, sendRst: false) }
        default:
            break
        }
    }

    private func finishBlob(_ b: BlobState, _ r: Result<Data, Error>) {
        if let c = b.continuation {
            b.continuation = nil
            c.resume(with: r)
        } else if !closed {
            // `fetchBlob` jeszcze nie czeka (krótki blob przyszedł zaraz po RESP) — zachowaj wynik.
            b.result = r
            completedBlobs[UInt16(b.info.chan)] = b
        }
    }

    /// Komenda zwracająca blob (`hist.get`, `tests.get`, `diag.evlog`) → złożona i sprawdzona treść.
    public func fetchBlob(_ cmd: String, _ args: [String: JSONValue] = [:],
                          progress: ((Int, Int) -> Void)? = nil) async throws -> Data {
        let resp = try await call(cmd, args)
        guard let chanV = resp["blob"]?["chan"]?.intValue else { throw KMError.invalidResponse(cmd) }
        let chan = UInt16(chanV)
        // Blob mógł się już zakończyć (zarejestrowany przy RESP), zanim tu wróciliśmy.
        if let done = completedBlobs.removeValue(forKey: chan), let r = done.result { return try r.get() }
        guard let b = blobs[chan] else { throw KMError.frame("E_NO_STREAM") }
        b.progress = progress
        return try await withCheckedThrowingContinuation { b.continuation = $0 }
    }

    // Bloby zakończone, zanim `fetchBlob` zdążył się zarejestrować (krótka treść w jednym bloku).
    private var completedBlobs: [UInt16: BlobState] = [:]

    /// Przesyła dane do kalkulatora (OTA) od `offset`; kończy się po potwierdzeniu LAST.
    public func upload(chan: UInt16, gen: UInt16, offset: Int, window: Int, block: Int, data: Data,
                       progress: ((Int) -> Void)? = nil) async throws {
        guard !closed else { throw KMError.disconnected }
        var s = StreamSender(chan: chan, gen: gen, startOffset: UInt32(offset), window: UInt32(window), block: block)
        if offset < data.count { s.append(data.subdata(in: offset..<data.count)) }
        s.finish()
        let u = UploadState(sender: s)
        u.progress = progress
        uploads[chan] = u
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            u.continuation = c
            pump()
        }
    }

    /// Przerywa upload (np. użytkownik anulował) — RST do kalkulatora.
    public func cancelUpload(chan: UInt16, gen: UInt16) {
        guard let u = uploads.removeValue(forKey: chan) else { return }
        sendData(.rst(chan: chan, gen: gen, err: "E_CANCELLED"))
        u.continuation?.resume(throwing: KMError.frame("E_CANCELLED"))
        u.continuation = nil
    }

    private func pump() {
        guard !closed else { return }
        let mp = maxPayload
        let t = now()
        for (_, u) in uploads {
            for f in u.sender.nextFrames(maxPayload: mp, now: t) { sendData(f) }
        }
        for (_, tun) in tunnels {
            let frames = tun.sender.nextFrames(maxPayload: mp, now: t)
            for f in frames {
                tun.bytesDown += f.payload.count
                sendData(f)
            }
        }
    }

    private func tick() {
        let t = now()
        if case .error(let s, let code)? = reassembler.checkTimeout(now: t) {
            sendCtrl(.err, seq: s, message: JSONValue.object(["err": .string(code)]).encoded())
        }
        for (chan, u) in uploads {
            switch u.sender.tick(now: t) {
            case .retransmit?: pump()
            case .probe(let f)?: sendData(f)
            case .failed(let f)?:
                sendData(f)
                uploads[chan] = nil
                u.continuation?.resume(throwing: KMError.frame("E_TIMEOUT"))
                u.continuation = nil
            case nil: break
            }
        }
        for (chan, tun) in tunnels {
            switch tun.sender.tick(now: t) {
            case .retransmit?: pump()
            case .probe(let f)?: sendData(f)
            case .failed(let f)?:
                sendData(f)
                closeTunnel(chan, error: "E_TIMEOUT", sendRst: false)
            case nil: break
            }
        }
        for (chan, b) in blobs where t - b.lastFrameAt > KMSession.blobIdleTimeout {
            blobs[chan] = nil
            sendData(.rst(chan: chan, gen: 1, err: "E_TIMEOUT"))
            finishBlob(b, .failure(KMError.timeout))
        }
    }

    // MARK: - Tunel (9.9, 10)

    private func handleTunOpen(seq s: UInt16, _ json: JSONValue) {
        guard let chanV = json["chan"]?.intValue, (1...0xFFFE).contains(chanV),
              let host = json["host"]?.stringValue, let port = json["port"]?.intValue else {
            respondError(s, "E_BAD_REQ")
            return
        }
        let chan = UInt16(chanV)
        guard TunnelPolicy.isAllowed(host: host, port: port) else {
            log?("tunel odrzucony: \(host):\(port)")
            respondError(s, "E_FORBIDDEN")
            return
        }
        guard tunnels.count + opening.count < TunnelPolicy.maxTunnels, tunnels[chan] == nil, !opening.contains(chan) else {
            respondError(s, "E_BUSY")
            return
        }
        guard let provider = tunnelProvider else {
            respondError(s, "E_NET", ["detail": "offline"])
            return
        }
        let calcWindow = UInt32(max(0, json["window"]?.intValue ?? Int(rxWindow)))
        let connectMs = json["connectMs"]?.intValue ?? 12000
        opening.insert(chan)
        Task { @MainActor [weak self] in
            do {
                let sock = try await provider.openSocket(host: host.lowercased(), port: port,
                                                         timeout: TimeInterval(connectMs) / 1000)
                guard let self else { sock.close(); return }
                self.opening.remove(chan)
                guard !self.closed else { sock.close(); return }
                let tun = Tunnel(chan: chan, host: host.lowercased(), socket: sock, calcWindow: calcWindow, block: self.block)
                self.tunnels[chan] = tun
                self.respond(s, ["ok": true, "window": .num(KMSession.tunnelWindow)])
                provider.tunnelDidOpen(chan: chan, host: tun.host)
                self.readSocketIfNeeded(tun)
            } catch {
                guard let self else { return }
                self.opening.remove(chan)
                let detail: String
                if case KMTunnelOpenError.net(let d) = error { detail = d } else { detail = "refused" }
                self.respondError(s, "E_NET", ["detail": .string(detail)])
            }
        }
    }

    private func handleTunnelData(_ tun: Tunnel, _ f: Frame, now t: TimeInterval) {
        let r = tun.receiver.accept(f, now: t)
        if !r.data.isEmpty {
            tun.bytesUp += r.data.count
            tun.socketPending += r.data.count
            _ = tun.receiver.updateWindow(UInt32(max(0, Int(KMSession.tunnelWindow) - tun.socketPending)))
            let chan = tun.chan
            tun.socket.send(r.data) { [weak self] err in
                guard let self, let tun = self.tunnels[chan] else { return }
                if let err {
                    self.closeTunnel(chan, error: err, sendRst: true)
                    return
                }
                tun.socketPending -= r.data.count
                if let ack = tun.receiver.updateWindow(UInt32(max(0, Int(KMSession.tunnelWindow) - tun.socketPending))) {
                    self.sendData(ack)
                }
            }
        }
        if let reply = r.reply {
            // ACK niesie aktualne okno (po uwzględnieniu danych czekających na gniazdo).
            if reply.type == .ack {
                sendData(.ack(chan: tun.chan, gen: 1, off: reply.off, window: tun.receiver.window))
            } else {
                sendData(reply)
            }
        }
        if r.finished {
            tun.upDone = true
            tun.socket.shutdownWrite()
            closeTunnelIfDone(tun)
        }
    }

    private func readSocketIfNeeded(_ tun: Tunnel) {
        guard !tun.reading, !tun.socketEOF, tun.sender.bufferedCount < Int(KMSession.tunnelWindow) else { return }
        tun.reading = true
        let chan = tun.chan
        tun.socket.receive(maxLength: 16384) { [weak self] data, eof, err in
            guard let self, let tun = self.tunnels[chan] else { return }
            tun.reading = false
            if let err {
                self.closeTunnel(chan, error: err, sendRst: true)
                return
            }
            if let data, !data.isEmpty { tun.sender.append(data) }
            if eof {
                tun.socketEOF = true
                tun.sender.finish()
            }
            self.pump()
            self.readSocketIfNeeded(tun)
        }
    }

    private func closeTunnelIfDone(_ tun: Tunnel) {
        if tun.upDone && tun.sender.completed {
            closeTunnel(tun.chan, error: nil, sendRst: false)
        }
    }

    private func closeTunnel(_ chan: UInt16, error: String?, sendRst: Bool) {
        guard let tun = tunnels.removeValue(forKey: chan) else { return }
        if sendRst && !closed {
            sendData(.rst(chan: chan, gen: 1, err: "E_NET", detail: error))
        }
        tun.socket.close()
        log?("tunel \(chan) zamknięty: ↑\(tun.bytesUp) B ↓\(tun.bytesDown) B \(error ?? "")")
        tunnelProvider?.tunnelDidClose(chan: chan, host: tun.host, bytesUp: tun.bytesUp, bytesDown: tun.bytesDown, error: error)
    }
}
