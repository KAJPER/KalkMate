package pl.kalkmate.proto

/**
 * Wzory z odpowiedzi serwera (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`) jako proste drzewo do ładnego
 * rysowania (ułamki, pierwiastki, indeksy) i jako jednoznaczny tekst Unicode (listy, TalkBack).
 *
 * Zasada: nigdy nie zmieniać znaczenia. Nieznane polecenia zostają w oryginale, a w zwykłym tekście
 * `x^2` czy `x_1` zamieniamy na indeksy tylko wtedy, gdy zapis jest jednoznaczny
 * (`e^2x`, `2^3^2`, `x^2,5` zostają bez zmian).
 */
sealed interface MathNode {
    data class Text(val s: String) : MathNode
    /** Tekst prosty (`\text`, nazwy funkcji) — nie pochylamy go. */
    data class Upright(val s: String) : MathNode
    data class Sup(val body: List<MathNode>) : MathNode
    data class Sub(val body: List<MathNode>) : MathNode
    data class Frac(val num: List<MathNode>, val den: List<MathNode>) : MathNode
    data class Root(val index: String?, val body: List<MathNode>) : MathNode
}

object MathLite {
    sealed interface Segment {
        val nodes: List<MathNode>
        data class Text(override val nodes: List<MathNode>) : Segment
        data class Inline(override val nodes: List<MathNode>) : Segment
        data class Display(override val nodes: List<MathNode>) : Segment
    }

    /** Dzieli tekst na zwykły i wzory. `\$` to dosłowny znak dolara. */
    fun segments(s: String): List<Segment> {
        val out = ArrayList<Segment>()
        val text = StringBuilder()
        fun flush() { if (text.isNotEmpty()) { out += Segment.Text(plainScripts(text.toString())); text.clear() } }
        var i = 0
        while (i < s.length) {
            if (s.startsWith("\\$", i)) { text.append('$'); i += 2; continue }
            val m = DELIMS.firstOrNull { s.startsWith(it.open, i) }
            if (m != null) {
                val from = i + m.open.length
                val end = findClose(s, from, m.close)
                if (end > from && (m.open != "$" || looksLikeMath(s, from, end))) {
                    flush()
                    val nodes = parse(s.substring(from, end))
                    out += if (m.display) Segment.Display(nodes) else Segment.Inline(nodes)
                    i = end + m.close.length
                    continue
                }
                text.append(m.open); i = from; continue
            }
            text.append(s[i++])
        }
        flush()
        return out
    }

    private class Delim(val open: String, val close: String, val display: Boolean)
    private val DELIMS = listOf(Delim("$$", "$$", true), Delim("\\[", "\\]", true), Delim("\\(", "\\)", false), Delim("$", "$", false))

    private fun findClose(s: String, from: Int, close: String): Int {
        var j = from
        while (j < s.length) {
            if (s.startsWith(close, j)) return j
            j += if (s[j] == '\\') 2 else 1
        }
        return -1
    }

    /** `$5 i $10` to nie wzór: przy znakach `$` wzoru nie ma spacji, a po zamykającym — cyfry. */
    private fun looksLikeMath(s: String, from: Int, end: Int) =
        !s[from].isWhitespace() && !s[end - 1].isWhitespace() && s.getOrNull(end + 1)?.isDigit() != true && !s.substring(from, end).contains("\n\n")

    // ---------- zwykły tekst: tylko jednoznaczne potęgi i indeksy ----------

    private val SUP = Regex("""\^(-?\d{1,3}|[a-z]|\([^()\n]{1,12}\))""")
    private val SUB = Regex("""_(\d{1,2}|[a-z])""")

    fun plainScripts(s: String): List<MathNode> {
        val out = ArrayList<MathNode>()
        val buf = StringBuilder()
        var i = 0
        while (i < s.length) {
            val m = when (s[i]) {
                '^' -> SUP.matchAt(s, i)?.takeIf { supBase(s, i) }
                '_' -> SUB.matchAt(s, i)?.takeIf { subBase(s, i) }
                else -> null
            }
            if (m == null || !cleanEnd(s, m.range.last + 1)) { buf.append(s[i++]); continue }
            if (buf.isNotEmpty()) { out += MathNode.Text(buf.toString()); buf.clear() }
            val body = listOf(MathNode.Text(m.groupValues[1].removeSurrounding("(", ")").replace('-', '−')))
            out += if (s[i] == '^') MathNode.Sup(body) else MathNode.Sub(body)
            i = m.range.last + 1
        }
        if (buf.isNotEmpty()) out += MathNode.Text(buf.toString())
        return out
    }

    /** Podstawa potęgi: litera, cyfra albo nawias; nie może sama być wykładnikiem ani indeksem. */
    private fun supBase(s: String, i: Int): Boolean {
        val b = s.getOrNull(i - 1) ?: return false
        if (b == ')' || b == ']') return true
        if (!b.isLetterOrDigit()) return false
        var j = i - 1
        while (j >= 0 && (s[j].isLetterOrDigit() || s[j] == '.' || s[j] == ',')) j--
        if (s.getOrNull(j) == '-') j--
        return s.getOrNull(j) != '^'
    }

    /** Podstawa indeksu: pojedyncza litera (`x_1`) albo `log_2` — nie nazwy w rodzaju `zad_1`. */
    private fun subBase(s: String, i: Int): Boolean {
        var j = i - 1
        while (j >= 0 && s[j].isLetterOrDigit()) j--
        if (s.getOrNull(j) == '_' || s.getOrNull(j) == '^') return false
        val word = s.substring(j + 1, i)
        return (word.length == 1 && word[0].isLetter()) || word == "log"
    }

    private fun cleanEnd(s: String, i: Int): Boolean {
        val c = s.getOrNull(i) ?: return true
        if (c.isLetterOrDigit() || c in "^_({") return false
        return !(c in ".,/" && s.getOrNull(i + 1)?.isDigit() == true)
    }

    // ---------- LaTeX ----------

    fun parse(src: String): List<MathNode> = trim(Parser(src).row(null))

    private fun trim(n: List<MathNode>): List<MathNode> {
        val l = merge(n).toMutableList()
        (l.firstOrNull() as? MathNode.Text)?.let { l[0] = MathNode.Text(it.s.trimStart()) }
        (l.lastOrNull() as? MathNode.Text)?.let { l[l.lastIndex] = MathNode.Text(it.s.trimEnd()) }
        return l.filterNot { it is MathNode.Text && it.s.isEmpty() }
    }

    private fun merge(n: List<MathNode>): List<MathNode> {
        val out = ArrayList<MathNode>()
        for (x in n) {
            val last = out.lastOrNull()
            if (x is MathNode.Text && last is MathNode.Text) out[out.lastIndex] = MathNode.Text((last.s + x.s).replace(SPACES, " ")) else out += x
        }
        return out
    }
    private val SPACES = Regex(" {2,}")

    private class Parser(private val c: String) {
        var i = 0

        fun row(end: Char?): List<MathNode> {
            val out = ArrayList<MathNode>()
            while (i < c.length) {
                val ch = c[i]
                if (ch == end) { i++; return out }
                when (ch) {
                    '\\' -> out += command()
                    '{' -> { i++; out += row('}') }
                    '^' -> { i++; out += degree(argument()) }
                    '_' -> { i++; out += MathNode.Sub(argument()) }
                    '-' -> { i++; out += MathNode.Text("−") }
                    '*' -> { i++; out += MathNode.Text("·") }
                    '~', '&', '\n' -> { i++; out += MathNode.Text(" ") }
                    else -> { i++; out += MathNode.Text(ch.toString()) }
                }
            }
            return out
        }

        private fun degree(a: List<MathNode>): MathNode =
            if (a.size == 1 && a[0] in DEGREE) MathNode.Text("°") else MathNode.Sup(a)

        /** Jeden argument: `{…}`, polecenie albo pojedynczy znak. */
        private fun argument(): List<MathNode> {
            while (i < c.length && c[i] == ' ') i++
            if (i >= c.length) return emptyList()
            return when (c[i]) {
                '{' -> { i++; trim(row('}')) }
                '\\' -> command()
                '-' -> { i++; listOf(MathNode.Text("−")) }
                else -> listOf(MathNode.Text(c[i++].toString()))
            }
        }

        /** Treść `{…}` bez interpretacji (dla `\text`, `\begin`). */
        private fun rawArgument(): String {
            while (i < c.length && c[i] == ' ') i++
            if (c.getOrNull(i) != '{') return if (i < c.length) c[i++].toString() else ""
            val start = ++i
            var depth = 1
            while (i < c.length) {
                when (c[i]) { '\\' -> i++; '{' -> depth++; '}' -> if (--depth == 0) break }
                i++
            }
            return c.substring(start, minOf(i, c.length)).also { i++ }
        }

        private fun command(): List<MathNode> {
            val start = i++
            if (i >= c.length) return listOf(MathNode.Text("\\"))
            val name = if (c[i].isLetter()) c.substring(i).takeWhile { it.isLetter() } else c[i].toString()
            i += name.length
            when (name) {
                "frac", "dfrac", "tfrac", "cfrac" -> return listOf(MathNode.Frac(argument(), argument()))
                "sqrt" -> {
                    var idx: String? = null
                    if (c.getOrNull(i) == '[') { i++; idx = plain(trim(row(']'))) }
                    return listOf(MathNode.Root(idx, argument()))
                }
                "text", "mathrm", "textbf", "textit", "operatorname", "mbox", "textrm" -> return listOf(MathNode.Upright(rawArgument().replace("\\%", "%")))
                "mathbf", "mathit", "boldsymbol", "boxed" -> return argument()
                "mathbb" -> { val a = rawArgument(); return listOf(MathNode.Text(BB[a] ?: a)) }
                "vec", "overrightarrow" -> return accent("\u20D7", start)
                "overline", "bar" -> return accent("\u0305", start)
                "hat" -> return accent("\u0302", start)
                "dot" -> return accent("\u0307", start)
                "left", "right", "big", "Big", "bigl", "bigr" -> { if (c.getOrNull(i) == '.') i++; return emptyList() }
                "begin", "end" -> return listOf(MathNode.Text(ENV[rawArgument()]?.let { if (name == "begin") it.first else it.second } ?: ""))
                "\\" -> return listOf(MathNode.Text("\n"))
            }
            if (name in FUNCTIONS) {
                val glue = c.getOrNull(i)?.let { it.isLetterOrDigit() || it == '\\' } == true
                return listOf(MathNode.Upright(if (glue) "$name " else name))
            }
            SYMBOLS[name]?.let { return listOf(MathNode.Text(it)) }
            // Nieznane polecenie: zostaje dosłownie, razem z argumentami w klamrach.
            while (c.getOrNull(i) == '{') rawArgument()
            return listOf(MathNode.Upright(c.substring(start, minOf(i, c.length))))
        }

        /** Znak nad literą — tylko nad pojedynczym symbolem; dłuższe wyrażenie zostaje dosłownie. */
        private fun accent(mark: String, start: Int): List<MathNode> {
            val a = plain(argument())
            return if (a.length == 1) listOf(MathNode.Text(a + mark))
            else if (mark == "\u20D7" || mark == "\u0305") listOf(MathNode.Text(a.map { "$it$mark" }.joinToString("")))
            else listOf(MathNode.Upright(c.substring(start, minOf(i, c.length))))
        }
    }

    private val DEGREE = setOf(MathNode.Text("∘"), MathNode.Text("°"))
    private val BB = mapOf("R" to "ℝ", "N" to "ℕ", "Z" to "ℤ", "Q" to "ℚ", "C" to "ℂ")
    private val ENV = mapOf("cases" to ("{ " to ""), "pmatrix" to ("(" to ")"), "bmatrix" to ("[" to "]"), "vmatrix" to ("|" to "|"))
    private val FUNCTIONS = setOf("sin", "cos", "tan", "tg", "ctg", "cot", "log", "ln", "lg", "lim", "min", "max", "exp", "arcsin", "arccos", "arctan", "arctg", "det", "deg")

    private val SYMBOLS = mapOf(
        "alpha" to "α", "beta" to "β", "gamma" to "γ", "delta" to "δ", "epsilon" to "ε", "varepsilon" to "ε", "zeta" to "ζ", "eta" to "η",
        "theta" to "θ", "vartheta" to "ϑ", "iota" to "ι", "kappa" to "κ", "lambda" to "λ", "mu" to "μ", "nu" to "ν", "xi" to "ξ", "pi" to "π",
        "rho" to "ρ", "sigma" to "σ", "tau" to "τ", "upsilon" to "υ", "phi" to "φ", "varphi" to "φ", "chi" to "χ", "psi" to "ψ", "omega" to "ω",
        "Gamma" to "Γ", "Delta" to "Δ", "Theta" to "Θ", "Lambda" to "Λ", "Xi" to "Ξ", "Pi" to "Π", "Sigma" to "Σ", "Phi" to "Φ", "Psi" to "Ψ", "Omega" to "Ω",
        "cdot" to "·", "times" to "×", "div" to "÷", "pm" to "±", "mp" to "∓", "le" to "≤", "leq" to "≤", "leqslant" to "≤", "ge" to "≥", "geq" to "≥", "geqslant" to "≥",
        "neq" to "≠", "ne" to "≠", "approx" to "≈", "equiv" to "≡", "sim" to "∼", "infty" to "∞", "to" to "→", "rightarrow" to "→", "leftarrow" to "←",
        "Rightarrow" to "⇒", "Leftarrow" to "⇐", "Leftrightarrow" to "⇔", "iff" to "⇔", "implies" to "⇒", "longrightarrow" to "⟶", "rightleftharpoons" to "⇌",
        "uparrow" to "↑", "downarrow" to "↓", "in" to "∈", "notin" to "∉", "subset" to "⊂", "subseteq" to "⊆", "cup" to "∪", "cap" to "∩", "setminus" to "∖",
        "emptyset" to "∅", "varnothing" to "∅", "forall" to "∀", "exists" to "∃", "partial" to "∂", "nabla" to "∇", "sum" to "∑", "prod" to "∏", "int" to "∫",
        "degree" to "°", "circ" to "∘", "angle" to "∠", "perp" to "⊥", "parallel" to "∥", "ldots" to "…", "cdots" to "⋯", "dots" to "…", "colon" to ":",
        "quad" to "\u2003", "qquad" to "\u2003\u2003", "," to " ", ";" to " ", ":" to " ", "!" to "", " " to " ", "{" to "{", "}" to "}", "%" to "%", "_" to "_", "&" to "&", "#" to "#",
        "$" to "$", "displaystyle" to "", "limits" to "", "nonumber" to "", "langle" to "⟨", "rangle" to "⟩", "lfloor" to "⌊", "rfloor" to "⌋", "lceil" to "⌈", "rceil" to "⌉",
        "mid" to "|", "vert" to "|", "|" to "‖", "neg" to "¬", "land" to "∧", "lor" to "∨", "ell" to "ℓ", "hbar" to "ħ", "triangle" to "△", "square" to "□", "percent" to "%",
    )

    // ---------- tekst Unicode ----------

    private fun table(from: String, to: String) = from.toList().zip(to.toList()).toMap()
    private val SUPS = table("0123456789+-−=()nixabcdekmoty", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ⁿⁱˣᵃᵇᶜᵈᵉᵏᵐᵒᵗʸ")
    private val SUBS = table("0123456789+-−=()aeoxinkmpstr", "₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₒₓᵢₙₖₘₚₛₜᵣ")

    /** Zapis w jednej linii, jednoznaczny także bez kreski ułamkowej: `(a+b)/(2a)`, `(1/2)x`. */
    fun plain(nodes: List<MathNode>): String {
        val sb = StringBuilder()
        nodes.forEachIndexed { i, n ->
            when (n) {
                is MathNode.Text -> sb.append(n.s)
                is MathNode.Upright -> sb.append(n.s)
                is MathNode.Sup -> sb.append(script(plain(n.body), SUPS, '^'))
                is MathNode.Sub -> sb.append(script(plain(n.body), SUBS, '_'))
                is MathNode.Frac, is MathNode.Root -> {
                    val s = if (n is MathNode.Frac) atom(n.num) + "/" + atom(n.den)
                    else { n as MathNode.Root; root(n.index) + atom(n.body) }
                    if (n is MathNode.Frac && sb.lastOrNull()?.isLetterOrDigit() == true) sb.append(' ') // liczba mieszana 3 1/2
                    sb.append(if (glued(nodes.getOrNull(i + 1))) "($s)" else s)
                }
            }
        }
        return sb.toString().replace('\u2003', ' ').replace(SPACES, " ")
    }

    private fun glued(next: MathNode?): Boolean = when (next) {
        is MathNode.Text -> next.s.trimStart().firstOrNull()?.let { it.isLetterOrDigit() || it == '(' } == true
        is MathNode.Upright, null -> false
        is MathNode.Sup, is MathNode.Frac, is MathNode.Root, is MathNode.Sub -> true
    }

    fun root(index: String?): String = when (index) {
        null -> "√"; "3" -> "∛"; "4" -> "∜"
        else -> script(index, SUPS, '^') + "√"
    }

    /** Liczba albo pojedynczy znak bez nawiasu, reszta w nawiasie. */
    private fun atom(n: List<MathNode>): String = if (single(n)) plain(n) else atom(plain(n))

    /** Jednostka (`mol`) albo jeden symbol z potęgą lub indeksem (`s²`, `v₀`) — nawias zbędny. */
    private fun single(n: List<MathNode>): Boolean {
        val base = n.firstOrNull()
        val word = (base as? MathNode.Upright)?.s ?: (base as? MathNode.Text)?.s?.takeIf { it.length == 1 } ?: return false
        return word.isNotEmpty() && word.all { it.isLetter() } && (n.size == 1 || n.size == 2 && (n[1] is MathNode.Sup || n[1] is MathNode.Sub))
    }

    private fun atom(s: String): String =
        if (s.length <= 1 || s.all { it.isDigit() || it == ',' || it == '.' } || (s.startsWith("(") && s.endsWith(")") && s.count { it == '(' } == 1)) s else "($s)"

    private fun script(s: String, map: Map<Char, Char>, mark: Char): String = when {
        s.isNotEmpty() && s.all { it in map } -> s.map { map.getValue(it) }.joinToString("")
        s.all { it == '′' || it == '\'' } -> s
        s.length == 1 -> "$mark$s"
        else -> "$mark($s)"
    }

    /**
     * Podgląd do list: wzory jako Unicode, bez `$` i pustych wierszy. Łamania zostają — sklejone
     * wzory `… + b²` i `(a−b)² …` wyglądałyby jak mnożenie.
     */
    fun preview(s: String): String = segments(s).joinToString("") { val t = plain(it.nodes); if (it is Segment.Display) "\n$t\n" else t }
        .lineSequence().map { it.replace(BLANKS, " ").trim() }.filter { it.isNotEmpty() }.joinToString("\n")
    private val BLANKS = Regex("\\s+")
}
