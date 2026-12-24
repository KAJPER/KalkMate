import Foundation

/// Linia `@IMG <szer> <wys> <base64 XBM>`, 1 bit na piksel, najmłodszy bit z lewej
public struct FigureBitmap: Equatable, Hashable, Sendable {
    public let width: Int
    public let height: Int
    public let bits: [UInt8]

    public init?(line: String) {
        let p = line.trimmingCharacters(in: .whitespaces).split(separator: " ")
        guard p.count == 4, p[0] == "@IMG", let w = Int(p[1]), let h = Int(p[2]),
              (1...512).contains(w), (1...512).contains(h),
              let data = Data(base64Encoded: String(p[3])), data.count == (w + 7) / 8 * h else { return nil }
        width = w
        height = h
        bits = [UInt8](data)
    }

    public func isSet(x: Int, y: Int) -> Bool {
        bits[y * ((width + 7) / 8) + x / 8] >> UInt8(x % 8) & 1 == 1
    }
}

public enum SolutionPart: Equatable, Sendable {
    case text(String)
    case figure(FigureBitmap)
}

public enum Solution {
    /// Serwer pisze „[Rysunek]”, kalkulator w swoim języku („[Drawing]” itd.)
    static func isLabel(_ line: some StringProtocol) -> Bool {
        let t = line.trimmingCharacters(in: .whitespaces)
        return t.count >= 4 && t.count <= 24 && t.hasPrefix("[") && t.hasSuffix("]")
            && t.dropFirst().dropLast().allSatisfy { $0.isLetter || $0 == "'" || $0 == "’" }
    }

    private static func isImage(_ line: some StringProtocol) -> Bool { line.hasPrefix("@IMG ") }

    /// Rysunki są w treści (`@IMG`, z kalkulatora) albo w `figures` (z konta), wtedy n-ty podpis to n-ty rysunek
    public static func parts(_ source: String, figures: [String] = []) -> [SolutionPart] {
        var out: [SolutionPart] = []
        var text: [Substring] = []
        var next = 0
        func flush() {
            let t = text.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
            if !t.isEmpty { out.append(.text(t)) }
            text = []
        }
        for line in source.split(separator: "\n", omittingEmptySubsequences: false) {
            if isImage(line) {
                // uszkodzony pomijamy, żeby nie pokazać base64
                if let f = FigureBitmap(line: String(line)) { flush(); out.append(.figure(f)) }
            } else if isLabel(line), next < figures.count {
                let f = FigureBitmap(line: figures[next])
                next += 1
                if let f { flush(); out.append(.figure(f)) } else { text.append(line) }
            } else {
                text.append(line)
            }
        }
        flush()
        return out
    }

    public static func plainText(_ source: String) -> String {
        guard source.contains("@IMG ") else { return source }
        return source.split(separator: "\n", omittingEmptySubsequences: false).filter { !isImage($0) }.joined(separator: "\n")
    }

    /// Kalkulator i konto różnią się podpisami, odstępami i znacznikami wzorów, zostają same litery i cyfry
    static func key(_ source: String) -> [Character] {
        source.split(separator: "\n").filter { !isImage($0) && !isLabel($0) }.joined()
            .filter { $0.isLetter || $0.isNumber }.map { $0 }
    }

    public static func match(_ answer: String, in candidates: [String]) -> Int? {
        let k = key(answer)
        guard !k.isEmpty else { return nil }
        let keys = candidates.map(key)
        let exact = keys.indices.filter { keys[$0] == k }
        // krótkie „x=2” mogło paść w kilku zadaniach, lepiej nic niż cudze
        if k.count < 12 { return exact.count == 1 ? exact[0] : nil }
        if let first = exact.first { return first }
        // kalkulator mógł zapisać treść uciętą
        return keys.indices.first { i in
            let common = zip(k, keys[i]).prefix { $0 == $1 }.count
            return common >= 60 && common * 10 >= min(k.count, keys[i].count) * 9
        }
    }
}
