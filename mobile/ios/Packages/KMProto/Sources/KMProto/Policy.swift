import Foundation

/// `p` = wersja, `pm` = najniższa jeszcze obsługiwana
public enum ProtocolVersion {
    public static let p = 1
    public static let pm = 1

    public enum Outcome: Equatable, Sendable {
        case ok(Int)
        case updateApp
        case updateCalculator
    }

    public static func negotiate(phoneP: Int = p, phonePm: Int = pm, calcP: Int, calcPm: Int) -> Outcome {
        let chosen = min(phoneP, calcP)
        if chosen >= max(phonePm, calcPm) { return .ok(chosen) }
        return calcP > phoneP ? .updateApp : .updateCalculator
    }
}

/// Telefon nie może być otwartym proxy: tunel tylko do naszych hostów
public enum TunnelPolicy {
    public static let allowedHosts: Set<String> = ["api.kalkmate.pl", "ca.kalkmate.pl", "kalkmate.pl"]
    public static let allowedPort = 443
    public static let maxTunnels = 2

    public static func isAllowed(host: String, port: Int) -> Bool {
        port == allowedPort && allowedHosts.contains(host.lowercased())
    }
}

public enum Validation {
    public static func isValidAiCode(_ s: String) -> Bool {
        (1...11).contains(s.count) && s.allSatisfy { ("0"..."9").contains($0) }
    }

    public static func isValidSSID(_ s: String) -> Bool { (1...32).contains(s.utf8.count) }

    /// puste = sieć otwarta, 64 znaki = gotowy klucz hex
    public static func isValidWifiPassword(_ s: String) -> Bool {
        if s.isEmpty { return true }
        if s.utf8.count == 64 { return s.allSatisfy { $0.isHexDigit } }
        return (8...63).contains(s.count) && s.allSatisfy { $0.isASCII && !$0.isNewline }
    }

    /// W jednostkach UTF-16, jak `String.length` w JS
    public static let noteTitleMax = 60
    public static let noteContentMax = 4000
    public static let notesMaxCount = 50

    public static func utf16Length(_ s: String) -> Int { s.utf16.count }

    public static func truncateUTF8(_ s: String, maxBytes: Int) -> String {
        var out = ""
        var used = 0
        for ch in s {
            let n = String(ch).utf8.count
            if used + n > maxBytes { break }
            out.append(ch)
            used += n
        }
        return out
    }
}

public struct SemVer: Comparable, Equatable, Sendable, CustomStringConvertible {
    public var major: Int
    public var minor: Int
    public var patch: Int

    public init?(_ s: String) {
        let core = s.split(separator: "-").first.map(String.init) ?? s
        let parts = core.split(separator: ".").map { Int($0) }
        guard parts.count == 3, let a = parts[0], let b = parts[1], let c = parts[2] else { return nil }
        major = a; minor = b; patch = c
    }

    public static func < (l: SemVer, r: SemVer) -> Bool {
        (l.major, l.minor, l.patch) < (r.major, r.minor, r.patch)
    }

    public var description: String { "\(major).\(minor).\(patch)" }
}
