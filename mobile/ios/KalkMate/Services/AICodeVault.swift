import Foundation
import LocalAuthentication
import Security

// tylko Keychain na tym urządzeniu, za Face ID / Touch ID, bez iCloud i kopii zapasowej
// biometryCurrentSet: nowa twarz lub palec unieważnia wpis
enum AICodeVault {
    private static let service = "pl.kalkmate.app.aicode"

    enum VaultError: LocalizedError {
        case biometryUnavailable, cancelled, notRecognized, missing, failed(OSStatus)

        var errorDescription: String? {
            switch self {
            case .biometryUnavailable: return L("Face ID / Touch ID jest niedostępne. Włącz je dla KalkMate w Ustawieniach iPhone'a.")
            case .cancelled: return nil
            case .notRecognized: return L("Nie rozpoznano. Spróbuj ponownie albo wpisz kod AI.")
            case .missing: return L("Zapisany kod wygasł (zmieniono Face ID / Touch ID). Wpisz kod AI i zapamiętaj go ponownie.")
            case .failed(let st): return L("Pęk kluczy iOS zgłosił błąd (%d). Wpisz kod AI.", Int(st))
            }
        }
    }

    static var biometryAvailable: Bool {
        var e: NSError?
        return LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &e)
    }

    static func save(_ code: String, device: String) throws {
        guard biometryAvailable else { throw VaultError.biometryUnavailable }
        var err: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                                                           .biometryCurrentSet, &err) else {
            throw VaultError.failed(errSecParam)
        }
        delete(device: device)
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: device,
            kSecAttrAccessControl as String: access,
            kSecAttrSynchronizable as String: false,
            kSecValueData as String: Data(code.utf8),
        ]
        let st = SecItemAdd(q as CFDictionary, nil)
        guard st == errSecSuccess else { throw VaultError.failed(st) }
    }

    // blokuje, wołać poza głównym wątkiem
    static func load(device: String, reason: String) throws -> String {
        let ctx = LAContext()
        ctx.localizedReason = reason
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: device,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
            kSecUseAuthenticationContext as String: ctx,
        ]
        var out: CFTypeRef?
        let st = SecItemCopyMatching(q as CFDictionary, &out)
        switch st {
        case errSecSuccess: break
        case errSecUserCanceled: throw VaultError.cancelled
        case errSecAuthFailed: throw VaultError.notRecognized
        case errSecItemNotFound: throw VaultError.missing
        default: throw VaultError.failed(st)
        }
        guard let d = out as? Data, let code = String(data: d, encoding: .utf8) else { throw VaultError.missing }
        return code
    }

    // nie wywołuje okienka Face ID
    static func has(device: String) -> Bool {
        let ctx = LAContext()
        ctx.interactionNotAllowed = true
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: device,
            kSecUseAuthenticationContext as String: ctx,
        ]
        let st = SecItemCopyMatching(q as CFDictionary, nil)
        return st == errSecSuccess || st == errSecInteractionNotAllowed
    }

    static func delete(device: String) {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: device,
        ]
        SecItemDelete(q as CFDictionary)
    }
}
