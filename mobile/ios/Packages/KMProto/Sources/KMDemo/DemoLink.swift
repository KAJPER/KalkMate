import Foundation
import KMProto

/// Łącze „radiowe” między sesją telefonu a emulowanym kalkulatorem (bez BLE).
/// Zachowuje kolejność ramek i dostarcza je asynchronicznie, jak notyfikacje ATT.
@MainActor
public final class DemoLink: KMTransport {
    public let calculator: DemoCalculator
    /// Odbiorca notyfikacji po stronie telefonu (zwykle `KMSession.receive`).
    public var onNotify: ((Data, KMCharacteristic) -> Void)?
    public var maxWriteLength: Int { calculator.mtu - 3 }
    public private(set) var isUp = false
    private var toCalc: [(Data, KMCharacteristic)] = []
    private var toPhone: [(Data, KMCharacteristic)] = []
    private var flushingCalc = false
    private var flushingPhone = false

    public init(calculator: DemoCalculator) {
        self.calculator = calculator
        calculator.notify = { [weak self] data, ch in self?.enqueuePhone(data, ch) }
    }

    public func up() {
        isUp = true
        toCalc = []
        toPhone = []
        calculator.connected()
    }

    public func down() {
        guard isUp else { return }
        isUp = false
        toCalc = []
        toPhone = []
        calculator.disconnected()
    }

    public func send(_ data: Data, on characteristic: KMCharacteristic) {
        guard isUp else { return }
        toCalc.append((data, characteristic))
        guard !flushingCalc else { return }
        flushingCalc = true
        Task { @MainActor in
            await self.radioDelay()
            self.flushingCalc = false
            let batch = self.toCalc
            self.toCalc = []
            for (d, c) in batch where self.isUp { self.calculator.receive(d, on: c) }
        }
    }

    private func enqueuePhone(_ data: Data, _ ch: KMCharacteristic) {
        guard isUp else { return }
        toPhone.append((data, ch))
        guard !flushingPhone else { return }
        flushingPhone = true
        Task { @MainActor in
            await self.radioDelay()
            self.flushingPhone = false
            let batch = self.toPhone
            self.toPhone = []
            for (d, c) in batch where self.isUp { self.onNotify?(d, c) }
        }
    }

    private func radioDelay() async {
        let d = calculator.linkDelay
        if d > 0 { try? await Task.sleep(nanoseconds: UInt64(d * 1_000_000_000)) } else { await Task.yield() }
    }
}
