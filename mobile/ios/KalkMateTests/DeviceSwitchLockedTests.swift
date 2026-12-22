import XCTest
@testable import KalkMate

/// 409 `device_switch_locked`: własny komunikat (PL/EN) z terminem z `availableAt` (zaokrąglonym w górę do minuty).
final class DeviceSwitchLockedTests: XCTestCase {
    private struct Fixed: AccountTransport {
        let body: String
        func send(_ request: AccountRequest) async throws -> (Int, Data) { (409, Data(body.utf8)) }
    }

    private func error(_ extra: String) async -> AccountError? {
        let api = AccountAPI(transport: Fixed(body: #"{"ok":false,"code":"device_switch_locked","error":"Tekst serwera""# + extra + "}"))
        do {
            _ = try await api.call(AccountAPI.Empty.self, "POST", "/api/mobile/devices", token: "t")
            return nil
        } catch {
            return error as? AccountError
        }
    }

    func testWithDate() async throws {
        let e = await error(#","availableAt":"2027-01-21T12:30:15.500Z""#)
        guard case .deviceSwitchLocked(let at)? = e else { return XCTFail("zły błąd: \(String(describing: e))") }
        let base = ISO8601DateFormatter().date(from: "2027-01-21T12:30:15Z")!.timeIntervalSince1970
        XCTAssertEqual(at?.timeIntervalSince1970 ?? 0, base + 0.5, accuracy: 0.01)
        XCTAssertEqual(e?.code, "device_switch_locked")
        let text = e?.localizedDescription ?? ""
        XCTAssertFalse(text.contains("Tekst serwera"))
        XCTAssertTrue(text.contains("kontakt@kalkmate.pl"))
        // Termin zaokrąglony w górę do pełnej minuty (12:31), zgodnie z aplikacją na Androida.
        let expected = AccountFormat.date(FlexDate(ISO8601DateFormatter().date(from: "2027-01-21T12:31:00Z")), time: true)
        XCTAssertTrue(text.contains(expected), text)
    }

    func testWithoutDate() async throws {
        let e = await error("")
        XCTAssertEqual(e, .deviceSwitchLocked(availableAt: nil))
        XCTAssertTrue(e?.localizedDescription.contains("30") == true)
    }

    func testOtherConflictStaysServerError() async throws {
        let api = AccountAPI(transport: Fixed(body: #"{"code":"already_assigned","error":"Zajęty"}"#))
        do {
            _ = try await api.call(AccountAPI.Empty.self, "POST", "/api/mobile/devices", token: "t")
            XCTFail("oczekiwano błędu")
        } catch {
            XCTAssertEqual(error as? AccountError, .server(status: 409, code: "already_assigned", message: "Zajęty"))
        }
    }
}
