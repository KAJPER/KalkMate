import Foundation
import KMDemo
import KMProto
import Observation
import UIKit

struct SolveLog: Identifiable, Equatable {
    let id: String
    var phase: String
    var transport: String
    var bytes: Int?
    var http: Int?
    var date: Date
}

enum PairingStep: Equatable {
    case instructions
    case scanning
    case connecting(String)
    // kod wpisuje się w okienku iOS, nie w aplikacji
    case enterCode(String)
    case success(String)
    case failed(String)
}

// historia i notatki żyją tylko w pamięci, tak obiecuje polityka prywatności
@MainActor
@Observable
final class AppModel {
    enum Connection: Equatable {
        case offline
        case connecting
        case securing
        case subscribing
        case handshaking
        case ready
        case failed(String)
        // kalkulator usunął bond, trzeba go też zapomnieć w iOS
        case pairingRemoved
    }

    let demo: Bool
    let demoScreen: String?
    private(set) var devices: [KnownDevice]
    private(set) var currentID: UUID?
    private(set) var connection: Connection = .offline
    private(set) var radio: RadioState = .unknown
    private(set) var hello: HelloResponse?
    var status: StatusResponse?
    private(set) var locked = true
    private(set) var calcState = ""
    private(set) var net = NetState(online: false, kind: "none")
    // nil = jeszcze nie pytaliśmy
    private(set) var aiConsent: Bool?
    private(set) var solves: [SolveLog] = []
    private(set) var tunnelActivity = TunnelService.Activity()
    private(set) var discovered: [DiscoveredCalculator] = []
    var pairing: PairingStep?
    var showUnlock = false
    var notice: String?
    private(set) var session: KMSession?

    let updater = FirmwareUpdater()
    let tunnels = TunnelService()
    let account: AccountStore
    private let netMon = NetworkMonitor()
    private let store = DeviceStore()
    private let driver: LinkDriver
    let demoDriver: DemoDriver?
    private var connectingFromPairing = false

    init(demo: Bool, demoScreen: String?) {
        self.demo = demo
        self.demoScreen = demoScreen
        if demo { DemoData.english = Bundle.main.preferredLocalizations.first != "pl" }
        aiConsent = demo ? (demoScreen == "parowanie-zgoda" ? nil : true)
                         : UserDefaults.standard.object(forKey: Self.consentKey) as? Bool
        account = AccountStore(demo: demo, demoScreen: demoScreen)
        PushCenter.shared.attach(account)
        if demo {
            let d = DemoDriver()
            d.fast = demoScreen != nil
            demoDriver = d
            driver = d
            devices = demoScreen == "powitanie" || demoScreen?.hasPrefix("parowanie") == true ? [] : [
                KnownDevice(id: DemoDriver.deviceID, name: d.calculator.name, deviceId: d.calculator.deviceId,
                            bondId: "a1b2c3d4", fw: d.calculator.fw, addedAt: Date()),
            ]
            updater.demo = true
            tunnels.demo = true
            netMon.setFixed(NetState(online: true, kind: "cell"))
        } else {
            demoDriver = nil
            driver = BLECentral()
            devices = DeviceStore().load()
            updater.restorePendingDownload()
        }
        currentID = devices.first?.id
        driver.delegate = self
        tunnels.onActivity = { [weak self] a in self?.tunnelActivity = a }
        net = netMon.state
        netMon.onChange = { [weak self] s in
            self?.net = s
            self?.sendNet()
        }
        tunnels.allowed = { [weak self] in self?.relayAllowed == true }
    }

    var current: KnownDevice? { devices.first { $0.id == currentID } }
    var caps: Set<String> { Set(hello?.caps ?? []) }
    var isReady: Bool { connection == .ready && session != nil }
    var canUse: Bool { isReady && !locked }

    func start() {
        if !demo { netMon.start() }
        Task {
            await account.restore()
            // bez pytania o zgodę przy starcie, tylko odświeżenie tokenu
            if account.isSignedIn { await PushCenter.shared.sessionRestored() }
        }
        if let id = currentID { driver.connect(id) }
        if demo, let screen = demoScreen, screen.hasPrefix("parowanie") { showDemoPairing(screen) }
    }

    // MARK: Zgoda na AI

    private static let consentKey = "km.aiConsent"

    // bez zgody kalkulator widzi telefon jako offline i nie proponuje wysyłki
    var relayNet: NetState { relayAllowed ? net : NetState(online: false, kind: "none") }
    private var relayAllowed: Bool { aiConsent == true || confirmingUpdate }
    // po aktualizacji kalkulator musi raz połączyć się z serwerem, to nie jest zadanie dla AI
    private var confirmingUpdate = false

    func setAIConsent(_ on: Bool) {
        aiConsent = on
        if !demo { UserDefaults.standard.set(on, forKey: Self.consentKey) }
        sendNet()
    }

    // RootView pokaże wtedy ekran zgody
    func askAIConsent() { aiConsent = nil }

    private func endUpdateConfirmation() {
        guard confirmingUpdate else { return }
        confirmingUpdate = false
        sendNet()
    }

    private func sendNet() {
        let n = relayNet
        session?.sendEvent("net", ["online": .bool(n.online), "kind": .string(n.kind)])
    }

    // MARK: Urządzenia

    func select(_ device: KnownDevice) {
        guard device.id != currentID else { return }
        if let id = currentID { driver.disconnect(id) }
        currentID = device.id
        resetSessionState()
        driver.connect(device.id)
    }

    func reconnect() {
        guard let id = currentID else { return }
        connection = .connecting
        driver.connect(id)
    }

    // bond po stronie iOS może usunąć tylko użytkownik
    func forget(_ device: KnownDevice, removeBondOnCalculator: Bool) async {
        if removeBondOnCalculator, device.id == currentID, let s = session, let bond = hello?.bondId, !locked {
            _ = try? await s.call("bonds.remove", ["id": .string(bond)])
        }
        driver.disconnect(device.id)
        AICodeVault.delete(device: device.deviceId ?? device.id.uuidString)
        devices.removeAll { $0.id == device.id }
        store.save(devices)
        if currentID == device.id {
            resetSessionState()
            currentID = devices.first?.id
            if let id = currentID { driver.connect(id) }
        }
    }

    private func resetSessionState() {
        session?.handleDisconnect()
        session = nil
        hello = nil
        status = nil
        locked = true
        calcState = ""
        connection = .offline
    }

    // MARK: Parowanie

    func beginPairing() {
        discovered = []
        pairing = .instructions
    }

    func startScan() {
        discovered = []
        pairing = .scanning
        driver.startScan()
    }

    func pick(_ calc: DiscoveredCalculator) {
        driver.stopScan()
        pairing = .connecting(calc.name)
        connectingFromPairing = true
        if let id = currentID, id != calc.id { driver.disconnect(id) }
        resetSessionState()
        currentID = calc.id
        if !devices.contains(where: { $0.id == calc.id }) {
            devices.append(KnownDevice(id: calc.id, name: calc.name, addedAt: Date()))
        }
        driver.connect(calc.id)
    }

    func endPairing() {
        driver.stopScan()
        if case .success = pairing {} else if connectingFromPairing, let id = currentID,
                                              !devices.contains(where: { $0.id == id && $0.deviceId != nil }) {
            // przerwane parowanie nie może zostawić pustego wpisu
            driver.disconnect(id)
            devices.removeAll { $0.id == id && $0.deviceId == nil }
            currentID = devices.first?.id
        }
        connectingFromPairing = false
        pairing = nil
    }

    // MARK: Odblokowanie

    private var vaultKey: String { current?.deviceId ?? currentID?.uuidString ?? "" }
    var hasSavedCode: Bool { !demo && AICodeVault.has(device: vaultKey) }

    func unlock(code: String, remember: Bool) async throws {
        guard let s = session else { throw KMError.disconnected }
        _ = try await s.call("auth.unlock", ["code": .string(code)])
        if remember && !demo { saveCode(code) }
        showUnlock = false
        await refreshStatus()
        Task { await updater.didUnlock(s) }
    }

    func unlockWithBiometrics() async throws {
        let key = vaultKey
        let reason = L("Odblokuj kalkulator zapisanym kodem AI")
        let code = try await Task.detached { try AICodeVault.load(device: key, reason: reason) }.value
        do {
            try await unlock(code: code, remember: false)
        } catch KMError.remote("E_AUTH", let message, let info) {
            // kod zmieniono na kalkulatorze, stary wpis tylko zjadałby próby
            forgetSavedCode()
            throw KMError.remote(code: "E_AUTH", message: message, info: info)
        }
    }

    private func saveCode(_ code: String) {
        do { try AICodeVault.save(code, device: vaultKey) } catch {
            notice = L("Nie udało się zapamiętać kodu AI.") + " " + error.localizedDescription
        }
    }

    func updateSavedCode(_ code: String) {
        guard hasSavedCode else { return }
        forgetSavedCode()
        saveCode(code)
    }

    func forgetSavedCode() { AICodeVault.delete(device: vaultKey) }

    @discardableResult
    func requireUnlocked() -> Bool {
        if !locked { return true }
        if isReady { showUnlock = true }
        return false
    }

    // MARK: Komendy

    func refreshStatus() async {
        guard let s = session else { return }
        if let st = try? await s.call(StatusResponse.self, "status.get") {
            status = st
            calcState = st.state
        }
    }

    func run<T>(_ body: (KMSession) async throws -> T) async throws -> T {
        guard let s = session, connection == .ready else { throw KMError.disconnected }
        do {
            return try await body(s)
        } catch KMError.remote(let code, _, _) where code == "E_LOCKED" {
            showUnlock = true
            throw KMError.remote(code: code, message: nil, info: .null)
        }
    }

    private func handleEvent(_ name: String, _ v: JSONValue) {
        switch name {
        case "state":
            calcState = v["state"]?.stringValue ?? calcState
            status?.state = calcState
        case "battery":
            if let b = try? v.decode(Battery.self) { status?.bat = b }
        case "solve":
            guard let e = try? v.decode(SolveEvent.self) else { return }
            let id = e.rid ?? UUID().uuidString
            if let i = solves.firstIndex(where: { $0.id == id }) {
                solves[i].phase = e.phase
                solves[i].bytes = e.bytes ?? solves[i].bytes
                solves[i].http = e.http ?? solves[i].http
                solves[i].date = Date()
            } else {
                solves.insert(SolveLog(id: id, phase: e.phase, transport: e.transport ?? "ble", bytes: e.bytes,
                                       http: e.http, date: Date()), at: 0)
                if solves.count > 8 { solves.removeLast() }
            }
            if e.transport == "ble" { Notifier.solvePhase(e.phase) }
        case "bye":
            switch v["reason"]?.stringValue {
            case "panic", "calc_mode": notice = L("Kalkulator przeszedł w tryb kalkulatora — połączenie zakończone.")
            case "sleep": notice = L("Kalkulator zasnął. Naciśnij dowolny klawisz, aby go obudzić.")
            case "off": notice = L("Bluetooth w kalkulatorze został wyłączony.")
            case "reboot": notice = L("Kalkulator uruchamia się ponownie…")
            case "bond_removed": notice = L("Ten telefon został usunięty z kalkulatora.")
            default: break
            }
        default: break
        }
    }

    // MARK: Demo

    private func prepareDemoScreen(_ s: KMSession) async {
        switch demoScreen {
        case "kalkulator", "kalkulator-dol", "internet": demoRelaySolve()
        case "aktualizacja":
            if case .idle = updater.phase { await updater.check(s) }
        case "aktualizacja-postep":
            if case .idle = updater.phase { await updater.check(s) }
            updater.demoShow(.uploading(0.64))
        default: break
        }
    }

    private func showDemoPairing(_ screen: String) {
        let name = demoDriver?.calculator.name ?? "KalkMate-3B94"
        switch screen {
        case "parowanie-szukanie": startScan()
        case "parowanie-kod": pairing = .enterCode(name)
        case "parowanie-ok": pairing = .success(name)
        default: beginPairing()
        }
    }

    func demoRelaySolve() {
        guard let calc = demoDriver?.calculator else { return }
        Task { await calc.relaySolve() }
    }
}

extension AppModel: LinkDriverDelegate {
    func driverRadioChanged(_ state: RadioState) { radio = state }

    func driverDiscovered(_ calc: DiscoveredCalculator) {
        if let i = discovered.firstIndex(where: { $0.id == calc.id }) { discovered[i] = calc } else { discovered.append(calc) }
    }

    func driverPhase(_ phase: LinkPhase, id: UUID) {
        guard id == currentID else { return }
        switch phase {
        case .connecting: connection = .connecting
        case .securing:
            connection = .securing
            if case .connecting(let n)? = pairing { pairing = .enterCode(n) }
        case .subscribing: connection = .subscribing
        }
    }

    func driverReady(_ transport: KMTransport, info: InfoValue?, id: UUID) {
        guard id == currentID else { return }
        connection = .handshaking
        session?.handleDisconnect()
        let device = UIDevice.current
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0"
        let s = KMSession(transport: transport, config: .init(app: "ios/\(version)", phone: device.name,
                                                              os: "iOS \(device.systemVersion)"))
        s.tunnelProvider = tunnels
        s.onEvent = { [weak self] n, v in self?.handleEvent(n, v) }
        s.onLockChange = { [weak self] l in self?.locked = l }
        session = s
        if case .rebooting = updater.phase { confirmingUpdate = true }
        Task {
            defer { endUpdateConfirmation() }
            do {
                let h = try await s.start(net: relayNet)
                guard session === s else { return }
                hello = h
                locked = h.locked
                calcState = h.state
                connection = .ready
                notice = nil
                if let i = devices.firstIndex(where: { $0.id == id }) {
                    devices[i].name = h.name
                    devices[i].deviceId = h.dev
                    devices[i].bondId = h.bondId
                    devices[i].fw = h.fw
                    if !demo { store.save(devices) }
                }
                if account.isSignedIn, account.owns(deviceId: h.dev) != true { Task { await account.loadDevices() } }
                if connectingFromPairing {
                    pairing = .success(h.name)
                    connectingFromPairing = false
                    Notifier.requestPermission()
                }
                if demo, demoScreen != "odblokuj" { try? await unlock(code: "1234", remember: false) }
                await refreshStatus()
                await updater.didConnect(hello: h, session: s)
                endUpdateConfirmation()
                if locked, case .interrupted = updater.phase, UIApplication.shared.applicationState == .active { showUnlock = true }
                if demo { await prepareDemoScreen(s) }
            } catch {
                if session === s { connection = .failed(ErrorText.describe(error)) }
                if connectingFromPairing { pairing = .failed(ErrorText.describe(error)) }
            }
        }
    }

    func driverReceived(_ data: Data, from ch: KMCharacteristic, id: UUID) {
        guard id == currentID else { return }
        session?.receive(data, from: ch)
    }

    func driverDisconnected(id: UUID, error: LinkError?) {
        guard id == currentID else { return }
        session?.handleDisconnect()
        session = nil
        hello = nil
        locked = true
        switch error {
        case .peerRemovedPairing?:
            connection = .pairingRemoved
        case .pairingFailed?:
            connection = .failed(L("Parowanie nieudane. Sprawdź kod i spróbuj ponownie."))
        case .incompatible(let o)?:
            connection = .failed(o == .updateApp ? L("Zaktualizuj aplikację KalkMate.") : L("Zaktualizuj kalkulator przez Wi-Fi."))
        case .other(let m)?:
            connection = .failed(m)
        case nil:
            connection = .offline
        }
        if connectingFromPairing, error != nil {
            pairing = .failed(error == .peerRemovedPairing
                ? L("iPhone ma stare dane parowania. Zapomnij urządzenie w Ustawieniach → Bluetooth i spróbuj ponownie.")
                : L("Parowanie nieudane. Na kalkulatorze wybierz ponownie „Połącz z telefonem” i wpisz kod w ciągu 30 s."))
            // nowy kalkulator: bez ponawiania, bo iOS co chwilę pokazywałby okienko z kodem
            if current?.deviceId == nil { driver.disconnect(id) }
        }
    }
}
