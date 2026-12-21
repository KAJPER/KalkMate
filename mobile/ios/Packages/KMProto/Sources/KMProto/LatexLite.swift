import Foundation

/// „LaTeX-lite”: prosty zamiennik wzorów z odpowiedzi serwera (`$…$`, `$$…$$`, 12.1)
/// na czytelny tekst Unicode (ułamki, potęgi, indeksy, pierwiastki, greka, symbole).
/// Bez zewnętrznych bibliotek — pełny LaTeX (iosMath/KaTeX) można dodać później.
public enum LatexLite {
    public enum Segment: Equatable, Sendable {
        case text(String)
        case inlineMath(String)
        case displayMath(String)
    }

    /// Dzieli tekst na fragmenty zwykłe i matematyczne. `\$` to dosłowny znak dolara.
    public static func segments(_ s: String) -> [Segment] {
        var out: [Segment] = []
        var text = ""
        let chars = Array(s)
        var i = 0
        func flushText() {
            if !text.isEmpty { out.append(.text(text)); text = "" }
        }
        while i < chars.count {
            let c = chars[i]
            if c == "\\", i + 1 < chars.count, chars[i + 1] == "$" {
                text.append("$"); i += 2; continue
            }
            if c == "$" {
                let display = i + 1 < chars.count && chars[i + 1] == "$"
                let delim = display ? 2 : 1
                var j = i + delim
                var found = -1
                while j < chars.count {
                    if chars[j] == "\\" { j += 2; continue }
                    if chars[j] == "$" {
                        if display {
                            if j + 1 < chars.count && chars[j + 1] == "$" { found = j; break }
                        } else { found = j; break }
                    }
                    j += 1
                }
                if found >= 0 {
                    let body = String(chars[(i + delim)..<found])
                    flushText()
                    out.append(display ? .displayMath(toUnicode(body)) : .inlineMath(toUnicode(body)))
                    i = found + delim
                    continue
                }
            }
            text.append(c)
            i += 1
        }
        flushText()
        return out
    }

    // MARK: Konwersja

    static let symbols: [String: String] = [
        "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "epsilon": "ε", "varepsilon": "ε",
        "zeta": "ζ", "eta": "η", "theta": "θ", "vartheta": "ϑ", "iota": "ι", "kappa": "κ",
        "lambda": "λ", "mu": "μ", "nu": "ν", "xi": "ξ", "pi": "π", "rho": "ρ", "sigma": "σ",
        "tau": "τ", "upsilon": "υ", "phi": "φ", "varphi": "φ", "chi": "χ", "psi": "ψ", "omega": "ω",
        "Gamma": "Γ", "Delta": "Δ", "Theta": "Θ", "Lambda": "Λ", "Xi": "Ξ", "Pi": "Π", "Sigma": "Σ",
        "Phi": "Φ", "Psi": "Ψ", "Omega": "Ω",
        "cdot": "·", "times": "×", "div": "÷", "pm": "±", "mp": "∓", "le": "≤", "leq": "≤",
        "ge": "≥", "geq": "≥", "neq": "≠", "ne": "≠", "approx": "≈", "equiv": "≡", "sim": "∼",
        "infty": "∞", "to": "→", "rightarrow": "→", "leftarrow": "←", "Rightarrow": "⇒",
        "Leftarrow": "⇐", "Leftrightarrow": "⇔", "iff": "⇔", "implies": "⇒", "in": "∈", "notin": "∉",
        "subset": "⊂", "subseteq": "⊆", "cup": "∪", "cap": "∩", "emptyset": "∅", "varnothing": "∅",
        "forall": "∀", "exists": "∃", "partial": "∂", "nabla": "∇", "sum": "∑", "prod": "∏",
        "int": "∫", "degree": "°", "circ": "°", "angle": "∠", "perp": "⊥", "parallel": "∥",
        "ldots": "…", "cdots": "⋯", "dots": "…", "quad": "  ", "qquad": "    ", ",": " ", ";": " ",
        "!": "", " ": " ", "{": "{", "}": "}", "%": "%", "_": "_", "&": "&", "#": "#",
        "lim": "lim", "log": "log", "ln": "ln", "sin": "sin", "cos": "cos", "tan": "tan", "tg": "tg",
        "ctg": "ctg", "cot": "cot", "min": "min", "max": "max", "exp": "exp",
        "left": "", "right": "", "big": "", "Big": "", "displaystyle": "", "limits": "",
        "langle": "⟨", "rangle": "⟩", "lfloor": "⌊", "rfloor": "⌋", "lceil": "⌈", "rceil": "⌉",
        "mid": "|", "vert": "|", "|": "‖", "neg": "¬", "land": "∧", "lor": "∨", "ell": "ℓ",
        "hbar": "ħ", "Omega_": "Ω", "uparrow": "↑", "downarrow": "↓", "rightleftharpoons": "⇌",
        "longrightarrow": "⟶", "triangle": "△", "square": "□", "percent": "%",
    ]

    static let superscripts: [Character: Character] = [
        "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
        "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ", "x": "ˣ",
        "a": "ᵃ", "b": "ᵇ", "c": "ᶜ", "d": "ᵈ", "e": "ᵉ", "k": "ᵏ", "m": "ᵐ", "o": "ᵒ", "t": "ᵗ",
        "y": "ʸ", "°": "°",
    ]

    static let subscripts: [Character: Character] = [
        "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
        "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ",
        "x": "ₓ", "i": "ᵢ", "n": "ₙ", "k": "ₖ", "m": "ₘ", "p": "ₚ", "s": "ₛ", "t": "ₜ", "r": "ᵣ",
    ]

    /// Zamienia treść wzoru (bez `$`) na tekst Unicode.
    public static func toUnicode(_ src: String) -> String {
        var p = Parser(Array(src))
        return p.parse(until: nil).replacingOccurrences(of: "  ", with: " ")
            .trimmingCharacters(in: .whitespaces)
    }

    private struct Parser {
        let c: [Character]
        var i = 0
        init(_ c: [Character]) { self.c = c }

        mutating func parse(until end: Character?) -> String {
            var out = ""
            while i < c.count {
                let ch = c[i]
                if let end, ch == end { i += 1; return out }
                switch ch {
                case "\\": out += command()
                case "{": i += 1; out += parse(until: "}")
                case "^": i += 1; out += script(LatexLite.superscripts, fallback: "^")
                case "_": i += 1; out += script(LatexLite.subscripts, fallback: "_")
                case "-": i += 1; out += "−"
                case "*": i += 1; out += "·"
                case "~": i += 1; out += " "
                case "&": i += 1; out += " "
                default: i += 1; out.append(ch)
                }
            }
            return out
        }

        /// Jeden argument: `{…}`, komenda albo pojedynczy znak.
        mutating func argument() -> String {
            while i < c.count, c[i] == " " { i += 1 }
            guard i < c.count else { return "" }
            if c[i] == "{" { i += 1; return parse(until: "}") }
            if c[i] == "\\" { return command() }
            let ch = c[i]; i += 1
            return ch == "-" ? "−" : String(ch)
        }

        mutating func optionalArgument() -> String? {
            guard i < c.count, c[i] == "[" else { return nil }
            i += 1
            return parse(until: "]")
        }

        mutating func script(_ map: [Character: Character], fallback: String) -> String {
            let arg = argument()
            if !arg.isEmpty, arg.allSatisfy({ map[$0] != nil }) {
                return String(arg.map { map[$0]! })
            }
            return arg.count == 1 ? fallback + arg : fallback + "(" + arg + ")"
        }

        static func group(_ s: String) -> String {
            let simple = s.allSatisfy { $0.isLetter || $0.isNumber || $0 == "." || $0 == "," }
            return simple || s.count <= 1 ? s : "(" + s + ")"
        }

        mutating func command() -> String {
            i += 1 // backslash
            guard i < c.count else { return "\\" }
            var name = ""
            if c[i].isLetter {
                while i < c.count, c[i].isLetter { name.append(c[i]); i += 1 }
            } else {
                name = String(c[i]); i += 1
            }
            switch name {
            case "frac", "dfrac", "tfrac":
                let a = argument(), b = argument()
                return Parser.group(a) + "/" + Parser.group(b)
            case "sqrt":
                let n = optionalArgument()
                let a = argument()
                let root: String
                switch n {
                case "3": root = "∛"
                case "4": root = "∜"
                case .some(let k): root = (k.allSatisfy { LatexLite.superscripts[$0] != nil }
                    ? String(k.map { LatexLite.superscripts[$0]! }) : k) + "√"
                case nil: root = "√"
                }
                return root + Parser.group(a)
            case "text", "mathrm", "mathit", "mathbf", "textbf", "textit", "operatorname", "mbox", "mathbb":
                let a = argument()
                if name == "mathbb" {
                    let m: [String: String] = ["R": "ℝ", "N": "ℕ", "Z": "ℤ", "Q": "ℚ", "C": "ℂ"]
                    return m[a] ?? a
                }
                return a
            case "vec": return argument() + "\u{20D7}"
            case "overline", "bar": return argument() + "\u{0305}"
            case "hat": return argument() + "\u{0302}"
            case "dot": return argument() + "\u{0307}"
            case "begin", "end": _ = argument(); return ""
            case "\\": return "\n"
            default:
                return LatexLite.symbols[name] ?? name
            }
        }
    }
}
