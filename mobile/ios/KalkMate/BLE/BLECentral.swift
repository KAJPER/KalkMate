import CoreBluetooth
import Foundation
import KMProto
import os

// po połączeniu: odczyt INFO → notyfikacje CTRL_TX → DATA_TX, w tej kolejności
// callbacki idą na główną kolejkę (queue: nil), stąd assumeIsolated
@MainActor
final class BLECentral: NSObject, LinkDriver {
    static let restoreIdentifier = "pl.kalkmate.app.central"
    private static let log = Logger(subsystem: "pl.kalkmate.app", category: "ble")

    weak var delegate: LinkDriverDelegate?
    private(set) var radio: RadioState = .unknown

    private var manager: CBCentralManager!
    private var peripherals: [UUID: CBPeripheral] = [:]
    private var pipes: [UUID: BLEPipe] = [:]
    private var wantScan = false
    private var wantConnect: Set<UUID> = []
    private var userDisconnect: Set<UUID> = []
    // błąd już zgłoszony, didDisconnect nie może go nadpisać
    private var failed: Set<UUID> = []

    private let serviceUUID = CBUUID(string: KMCharacteristic.serviceUUID)

    override init() {
        super.init()
        manager = CBCentralManager(delegate: self, queue: nil, options: [
            CBCentralManagerOptionRestoreIdentifierKey: BLECentral.restoreIdentifier,
            CBCentralManagerOptionShowPowerAlertKey: true,
        ])
    }

    func startScan() {
        wantScan = true
        guard manager.state == .poweredOn else { return }
        // serwis jest ogłaszany tylko w trybie PAIRING, a z filtrem skan działa też w tle
        manager.scanForPeripherals(withServices: [serviceUUID], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    }

    func stopScan() {
        wantScan = false
        if manager.state == .poweredOn { manager.stopScan() }
    }

    func connect(_ id: UUID) {
        userDisconnect.remove(id)
        wantConnect.insert(id)
        guard manager.state == .poweredOn else { return }
        let p = peripherals[id] ?? manager.retrievePeripherals(withIdentifiers: [id]).first
        guard let p else {
            delegate?.driverDisconnected(id: id, error: .other(L("Nie znaleziono kalkulatora. Dodaj go ponownie.")))
            return
        }
        peripherals[id] = p
        p.delegate = self
        if p.state == .connected {
            discover(p)
            return
        }
        delegate?.driverPhase(.connecting, id: id)
        // bez limitu czasu, iOS sam rozpozna RPA po IRK z bondu
        var opts: [String: Any] = [CBConnectPeripheralOptionNotifyOnDisconnectionKey: false]
        if #available(iOS 17.0, *) { opts[CBConnectPeripheralOptionEnableAutoReconnect] = true }
        manager.connect(p, options: opts)
    }

    func disconnect(_ id: UUID) {
        userDisconnect.insert(id)
        wantConnect.remove(id)
        if let p = peripherals[id] { manager.cancelPeripheralConnection(p) }
    }

    private func discover(_ p: CBPeripheral) {
        delegate?.driverPhase(.securing, id: p.identifier)
        p.discoverServices([serviceUUID])
    }

    private func updateRadio() {
        let r: RadioState
        switch manager.state {
        case .poweredOn: r = .poweredOn
        case .poweredOff: r = .poweredOff
        case .unauthorized: r = .unauthorized
        case .unsupported: r = .unsupported
        default: r = .unknown
        }
        radio = r
        delegate?.driverRadioChanged(r)
    }

    private func mapError(_ error: Error?) -> LinkError? {
        guard let error else { return nil }
        if let e = error as? CBError, e.code == .peerRemovedPairingInformation { return .peerRemovedPairing }
        if let e = error as? CBATTError, [.insufficientAuthentication, .insufficientEncryption].contains(e.code) {
            return .pairingFailed
        }
        return .other(error.localizedDescription)
    }

    fileprivate func fail(_ p: CBPeripheral, _ error: LinkError, retry: Bool = true) {
        Self.log.error("łącze \(p.identifier.uuidString, privacy: .public): \(String(describing: error), privacy: .public)")
        pipes[p.identifier] = nil
        failed.insert(p.identifier)
        if !retry || error == .peerRemovedPairing { wantConnect.remove(p.identifier) }
        delegate?.driverDisconnected(id: p.identifier, error: error)
        manager.cancelPeripheralConnection(p)
    }
}

extension BLECentral: CBCentralManagerDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        MainActor.assumeIsolated {
            updateRadio()
            guard central.state == .poweredOn else { return }
            if wantScan { startScan() }
            for id in wantConnect { connect(id) }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, willRestoreState dict: [String: Any]) {
        MainActor.assumeIsolated {
            // iOS wznowił aplikację po zabiciu przez system
            let restored = dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral] ?? []
            for p in restored {
                peripherals[p.identifier] = p
                p.delegate = self
                wantConnect.insert(p.identifier)
            }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                                    advertisementData: [String: Any], rssi RSSI: NSNumber) {
        MainActor.assumeIsolated {
            peripherals[peripheral.identifier] = peripheral
            let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? "KalkMate"
            delegate?.driverDiscovered(DiscoveredCalculator(id: peripheral.identifier, name: name, rssi: RSSI.intValue))
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        MainActor.assumeIsolated {
            peripheral.delegate = self
            failed.remove(peripheral.identifier)
            discover(peripheral)
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        MainActor.assumeIsolated {
            delegate?.driverDisconnected(id: peripheral.identifier, error: mapError(error) ?? .other(L("Nie udało się połączyć.")))
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral,
                                    timestamp: CFAbsoluteTime, isReconnecting: Bool, error: Error?) {
        MainActor.assumeIsolated {
            let id = peripheral.identifier
            pipes[id] = nil
            if failed.remove(id) != nil {
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                    MainActor.assumeIsolated {
                        guard let self, self.wantConnect.contains(id), peripheral.state == .disconnected else { return }
                        self.connect(id)
                    }
                }
                return
            }
            delegate?.driverDisconnected(id: id, error: mapError(error))
            // iOS 17 zwykle łączy ponownie sam (EnableAutoReconnect)
            if !isReconnecting, wantConnect.contains(id), !userDisconnect.contains(id),
               mapError(error) != .peerRemovedPairing {
                connect(id)
            }
        }
    }
}

extension BLECentral: CBPeripheralDelegate {
    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        MainActor.assumeIsolated {
            if let error { return fail(peripheral, mapError(error) ?? .other("services")) }
            guard let svc = peripheral.services?.first(where: { $0.uuid == serviceUUID }) else {
                return fail(peripheral, .other(L("To urządzenie nie jest kalkulatorem KalkMate.")), retry: false)
            }
            peripheral.discoverCharacteristics(KMCharacteristic.allCases.map { CBUUID(string: $0.uuid) }, for: svc)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        MainActor.assumeIsolated {
            if let error { return fail(peripheral, mapError(error) ?? .other("chars")) }
            var map: [KMCharacteristic: CBCharacteristic] = [:]
            for c in service.characteristics ?? [] {
                if let k = KMCharacteristic.allCases.first(where: { CBUUID(string: $0.uuid) == c.uuid }) { map[k] = c }
            }
            guard map.count == KMCharacteristic.allCases.count, let info = map[.info] else {
                return fail(peripheral, .other(L("Niepełna tablica GATT — zaktualizuj kalkulator.")))
            }
            pipes[peripheral.identifier] = BLEPipe(peripheral: peripheral, chars: map)
            // bez bondu ten odczyt wywołuje okienko parowania iOS
            peripheral.readValue(for: info)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        MainActor.assumeIsolated {
            guard let pipe = pipes[peripheral.identifier] else { return }
            let kind = pipe.kind(of: characteristic)
            if kind == .info {
                if let error { return fail(peripheral, mapError(error) ?? .pairingFailed) }
                let info = characteristic.value.flatMap { try? JSONDecoder().decode(InfoValue.self, from: $0) }
                if let info {
                    let outcome = ProtocolVersion.negotiate(calcP: info.p, calcPm: info.pm)
                    if case .ok = outcome {} else { return fail(peripheral, .incompatible(outcome), retry: false) }
                }
                pipe.info = info
                delegate?.driverPhase(.subscribing, id: peripheral.identifier)
                if let c = pipe.chars[.ctrlTx] { peripheral.setNotifyValue(true, for: c) }
                return
            }
            guard error == nil, let data = characteristic.value, let kind else { return }
            delegate?.driverReceived(data, from: kind, id: peripheral.identifier)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        MainActor.assumeIsolated {
            guard let pipe = pipes[peripheral.identifier] else { return }
            if let error { return fail(peripheral, mapError(error) ?? .pairingFailed) }
            switch pipe.kind(of: characteristic) {
            case .ctrlTx?:
                if let c = pipe.chars[.dataTx] { peripheral.setNotifyValue(true, for: c) }
            case .dataTx?:
                delegate?.driverReady(pipe, info: pipe.info, id: peripheral.identifier)
            default: break
            }
        }
    }

    nonisolated func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) {
        MainActor.assumeIsolated { pipes[peripheral.identifier]?.flush() }
    }
}

// kolejka, bo zapis bez odpowiedzi gubi dane, gdy canSendWriteWithoutResponse == false
@MainActor
final class BLEPipe: KMTransport {
    let peripheral: CBPeripheral
    let chars: [KMCharacteristic: CBCharacteristic]
    var info: InfoValue?
    private var queue: [(Data, CBCharacteristic)] = []

    init(peripheral: CBPeripheral, chars: [KMCharacteristic: CBCharacteristic]) {
        self.peripheral = peripheral
        self.chars = chars
    }

    var maxWriteLength: Int { peripheral.maximumWriteValueLength(for: .withoutResponse) }

    func kind(of c: CBCharacteristic) -> KMCharacteristic? {
        chars.first { $0.value.uuid == c.uuid }?.key
    }

    func send(_ data: Data, on characteristic: KMCharacteristic) {
        guard let c = chars[characteristic] else { return }
        queue.append((data, c))
        flush()
    }

    func flush() {
        while !queue.isEmpty, peripheral.state == .connected, peripheral.canSendWriteWithoutResponse {
            let (d, c) = queue.removeFirst()
            peripheral.writeValue(d, for: c, type: .withoutResponse)
        }
    }
}
