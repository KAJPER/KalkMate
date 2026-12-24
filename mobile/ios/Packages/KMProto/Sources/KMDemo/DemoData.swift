import Foundation
import KMProto

/// Czytana też z aktora konta demo, stąd blokada zamiast @MainActor
private final class DemoFlag: @unchecked Sendable {
    private let lock = NSLock()
    private var on = false
    var value: Bool {
        get { lock.lock(); defer { lock.unlock() }; return on }
        set { lock.lock(); defer { lock.unlock() }; on = newValue }
    }
}

public enum DemoData {
    private static let flag = DemoFlag()

    /// Ustawić przed utworzeniem DemoCalculator, bo kopiuje dane przy starcie
    public static var english: Bool {
        get { flag.value }
        set { flag.value = newValue }
    }

    public static func tr(_ pl: String, _ en: String) -> String { english ? en : pl }

    public static var history: [HistoryEntry] { english ? historyEN : historyPL }
    public static var notes: [NoteContent] { english ? notesEN : notesPL }
    public static var tests: [TestEntry] { english ? testsEN : testsPL }

    private static let historyPL: [HistoryEntry] = [
        HistoryEntry(
            q: "Rozwiąż równanie x^2 - 5x + 6 = 0",
            a: """
            Równanie kwadratowe $x^2 - 5x + 6 = 0$.
            Obliczamy wyróżnik: $\\Delta = b^2 - 4ac = 25 - 24 = 1$, więc $\\sqrt{\\Delta} = 1$.
            $$x_1 = \\frac{5 - 1}{2} = 2, \\quad x_2 = \\frac{5 + 1}{2} = 3$$
            Odpowiedź: $x \\in \\{2, 3\\}$.
            """, upS: 5412),
        HistoryEntry(
            q: "[Zdjecie]",
            a: """
            Zadanie: ciało spada swobodnie z wysokości $h = 20\\,m$. Oblicz czas spadania ($g \\approx 10\\,\\frac{m}{s^2}$).
            Z ruchu jednostajnie przyspieszonego: $h = \\frac{g t^2}{2}$, stąd
            $$t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{40}{10}} = 2\\,s$$
            Odpowiedź: ciało spada przez 2 s.
            """, upS: 4980),
        HistoryEntry(
            q: "Ile moli to 36 g wody?",
            a: """
            Masa molowa wody: $M(H_2O) = 2 \\cdot 1 + 16 = 18\\,\\frac{g}{mol}$.
            $$n = \\frac{m}{M} = \\frac{36}{18} = 2\\,mol$$
            Odpowiedź: 36 g wody to 2 mole.
            """, upS: 3301),
        HistoryEntry(
            q: "Oblicz sin 30° + cos 60°",
            a: "Z wartości funkcji trygonometrycznych: $\\sin 30° = \\frac{1}{2}$ oraz $\\cos 60° = \\frac{1}{2}$. Suma: $\\frac{1}{2} + \\frac{1}{2} = 1$.",
            upS: 2875),
        HistoryEntry(
            q: "Wyznacz dziedzinę f(x) = √(x - 2)",
            a: "Wyrażenie pod pierwiastkiem musi być nieujemne: $x - 2 \\geq 0$, czyli $x \\geq 2$. Dziedzina: $D = [2, \\infty)$.",
            upS: 1904),
    ]

    private static let notesPL: [NoteContent] = [
        NoteContent(idx: 0, i: "clx8f2k1a0001", t: "Wzory skróconego mnożenia",
                    c: "$(a+b)^2 = a^2 + 2ab + b^2$\n$(a-b)^2 = a^2 - 2ab + b^2$\n$a^2 - b^2 = (a-b)(a+b)$"),
        NoteContent(idx: 1, i: "clx8f2k1a0002", t: "Fizyka — kinematyka",
                    c: "Droga w ruchu jednostajnie przyspieszonym: $s = v_0 t + \\frac{a t^2}{2}$\nPrędkość: $v = v_0 + a t$"),
        NoteContent(idx: 2, i: "clx8f2k1a0003", t: "Chemia — mol",
                    c: "$n = \\frac{m}{M}$, $N_A \\approx 6{,}02 \\cdot 10^{23}$"),
        NoteContent(idx: 3, i: "clx8f2k1a0004", t: "Logarytmy",
                    c: "$\\log_a b = c \\iff a^c = b$\n$\\log_a (xy) = \\log_a x + \\log_a y$"),
    ]

    private static let testsPL: [TestEntry] = [
        TestEntry(t: "Sprawdzian — funkcja kwadratowa",
                  c: "1. Wyznacz miejsca zerowe $f(x) = x^2 - 4$.\n2. Podaj wierzchołek paraboli $y = (x-1)^2 + 3$."),
        TestEntry(t: "Kartkówka — stechiometria",
                  c: "Oblicz masę 0,5 mola $CO_2$ ($M = 44\\,\\frac{g}{mol}$)."),
    ]

    private static let historyEN: [HistoryEntry] = [
        HistoryEntry(
            q: "Solve the equation x^2 - 5x + 6 = 0",
            a: """
            This is a quadratic equation: $x^2 - 5x + 6 = 0$.
            Find the discriminant: $\\Delta = b^2 - 4ac = 25 - 24 = 1$, so $\\sqrt{\\Delta} = 1$.
            $$x_1 = \\frac{5 - 1}{2} = 2, \\quad x_2 = \\frac{5 + 1}{2} = 3$$
            Answer: $x = 2$ or $x = 3$.
            """, upS: 5412),
        HistoryEntry(
            q: "[Zdjecie]",
            a: """
            Problem: an object falls freely from a height of $h = 20\\,m$. Find the time of the fall ($g \\approx 10\\,\\frac{m}{s^2}$).
            For uniformly accelerated motion $h = \\frac{g t^2}{2}$, so
            $$t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{40}{10}} = 2\\,s$$
            Answer: the object falls for 2 s.
            """, upS: 4980),
        HistoryEntry(
            q: "How many moles are in 36 g of water?",
            a: """
            Molar mass of water: $M(H_2O) = 2 \\cdot 1 + 16 = 18\\,\\frac{g}{mol}$.
            $$n = \\frac{m}{M} = \\frac{36}{18} = 2\\,mol$$
            Answer: 36 g of water is 2 moles.
            """, upS: 3301),
        HistoryEntry(
            q: "Calculate sin 30° + cos 60°",
            a: "From the standard trigonometric values: $\\sin 30° = \\frac{1}{2}$ and $\\cos 60° = \\frac{1}{2}$. Sum: $\\frac{1}{2} + \\frac{1}{2} = 1$.",
            upS: 2875),
        HistoryEntry(
            q: "Find the domain of f(x) = √(x - 2)",
            a: "The expression under the square root cannot be negative: $x - 2 \\geq 0$, so $x \\geq 2$. Domain: $D = [2, \\infty)$.",
            upS: 1904),
    ]

    private static let notesEN: [NoteContent] = [
        NoteContent(idx: 0, i: "clx8f2k1a0001", t: "Algebraic identities",
                    c: "$(a+b)^2 = a^2 + 2ab + b^2$\n$(a-b)^2 = a^2 - 2ab + b^2$\n$a^2 - b^2 = (a-b)(a+b)$"),
        NoteContent(idx: 1, i: "clx8f2k1a0002", t: "Physics: kinematics",
                    c: "Distance in uniformly accelerated motion: $s = v_0 t + \\frac{a t^2}{2}$\nVelocity: $v = v_0 + a t$"),
        NoteContent(idx: 2, i: "clx8f2k1a0003", t: "Chemistry: the mole",
                    c: "$n = \\frac{m}{M}$, $N_A \\approx 6.02 \\cdot 10^{23}$"),
        NoteContent(idx: 3, i: "clx8f2k1a0004", t: "Logarithms",
                    c: "$\\log_a b = c \\iff a^c = b$\n$\\log_a (xy) = \\log_a x + \\log_a y$"),
    ]

    private static let testsEN: [TestEntry] = [
        TestEntry(t: "Test: quadratic functions",
                  c: "1. Find the zeros of $f(x) = x^2 - 4$.\n2. State the vertex of the parabola $y = (x-1)^2 + 3$."),
        TestEntry(t: "Quiz: stoichiometry",
                  c: "Calculate the mass of 0.5 mol of $CO_2$ ($M = 44\\,\\frac{g}{mol}$)."),
    ]

    public static let langs: JSONValue = .array([
        ["i": 0, "code": "pl", "name": "Polski"], ["i": 1, "code": "en", "name": "English"],
        ["i": 2, "code": "de", "name": "Deutsch"], ["i": 3, "code": "cs", "name": "Čeština"],
        ["i": 4, "code": "sk", "name": "Slovenčina"], ["i": 5, "code": "lt", "name": "Lietuvių"],
        ["i": 6, "code": "be", "name": "Беларуская"], ["i": 7, "code": "es", "name": "Español"],
        ["i": 8, "code": "pt", "name": "Português"], ["i": 9, "code": "fr", "name": "Français"],
        ["i": 10, "code": "it", "name": "Italiano"], ["i": 11, "code": "ko", "name": "한국어"],
    ])
}

@MainActor
public final class DemoTunnelSocket: KMTunnelSocket {
    private var request = Data()
    private var responded = false
    private var outbox = Data()
    private var eof = false
    private var waiting: (@MainActor (Data?, Bool, String?) -> Void)?
    private var waitingMax = 0
    public var delay: TimeInterval

    public init(delay: TimeInterval = 0.3) { self.delay = delay }

    public func send(_ data: Data, completion: @escaping @MainActor (String?) -> Void) {
        request.append(data)
        completion(nil)
        if !responded, let s = String(data: request, encoding: .utf8), let r = s.range(of: "\r\n\r\n") {
            let headers = s[..<r.lowerBound]
            let len = headers.split(separator: "\r\n").first { $0.lowercased().hasPrefix("content-length:") }
                .flatMap { Int($0.split(separator: ":")[1].trimmingCharacters(in: .whitespaces)) } ?? 0
            if s[r.upperBound...].utf8.count >= len {
                responded = true
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: UInt64(self.delay * 1_000_000_000))
                    let answer = DemoData.tr("Pole koła: $P = \\pi r^2 = 9\\pi \\approx 28{,}27$",
                                             "Area of the circle: $A = \\pi r^2 = 9\\pi \\approx 28.27$")
                    let body = "  \u{02}\(answer)\u{03}{\"ok\":true,\"status\":200,\"streamed\":true}"
                    self.outbox.append(Data("HTTP/1.0 200 OK\r\nContent-Type: text/plain\r\n\r\n\(body)".utf8))
                    self.eof = true
                    self.deliver()
                }
            }
        }
    }

    public func receive(maxLength: Int, completion: @escaping @MainActor (Data?, Bool, String?) -> Void) {
        waiting = completion
        waitingMax = maxLength
        deliver()
    }

    private func deliver() {
        guard let w = waiting, !outbox.isEmpty || eof else { return }
        waiting = nil
        let n = min(waitingMax, outbox.count)
        let chunk = outbox.prefix(n)
        outbox.removeFirst(n)
        w(Data(chunk), eof && outbox.isEmpty, nil)
    }

    public func shutdownWrite() {}
    public func close() {}
}
