package pl.kalkmate.proto

import org.junit.Assert.assertEquals
import org.junit.Test

class MathLiteTest {
    private fun p(s: String) = MathLite.preview(s)
    private fun tex(s: String) = MathLite.plain(MathLite.parse(s))

    @Test fun plainTextScriptsOnlyWhenUnambiguous() {
        assertEquals("f(x)=x³-6x²+9x+1", p("f(x)=x^3-6x^2+9x+1"))
        assertEquals("x⁻¹ + (a+b)²", p("x^-1 + (a+b)^2"))
        assertEquals("aⁿ⁺¹", p("a^(n+1)").replace("−", "-"))
        assertEquals("x₁ = 2, x₂ = 3", p("x_1 = 2, x_2 = 3"))
        assertEquals("log₂ 8 = 3", p("log_2 8 = 3"))
        assertEquals("Wynik to x².", p("Wynik to x^2."))
        // Niejednoznaczne albo to nie wzór — bez zmian.
        for (s in listOf("e^2x", "2^3^2", "x^2,5", "zad_1", "a_b_c", "x^1/2", "plik_12.txt", "^2", "x^{2}")) assertEquals(s, p(s))
    }

    @Test fun dollarsInPlainText() {
        assertEquals("Cena \$5 i \$10", p("Cena \$5 i \$10"))
        assertEquals("100 \$ za x", p("100 \\\$ za x"))
        assertEquals("tylko \$ jeden", p("tylko \$ jeden"))
    }

    @Test fun fractionsKeepMeaningInOneLine() {
        assertEquals("(5 − 1)/2", tex("\\frac{5 - 1}{2}"))
        assertEquals("b/(2a)", tex("\\frac{b}{2a}"))
        assertEquals("(1/2)x", tex("\\frac{1}{2}x"))
        assertEquals("3 1/2", tex("3\\frac{1}{2}"))
        assertEquals("(1/2)²", tex("{\\frac{1}{2}}^2"))
        assertEquals("√((2h)/g)", tex("\\sqrt{\\frac{2h}{g}}"))
        assertEquals("(√2)x", tex("\\sqrt{2}x"))
        assertEquals("∛8 = 2", tex("\\sqrt[3]{8} = 2"))
    }

    @Test fun symbolsAndText() {
        assertEquals("Δ = b² − 4ac", tex("\\Delta = b^2 - 4ac"))
        assertEquals("sin 30° + cos α", tex("\\sin 30^\\circ + \\cos\\alpha"))
        assertEquals("20 m-c", tex("20\\,\\text{m-c}"))
        assertEquals("x ∈ {2, 3}", tex("x \\in \\{2, 3\\}"))
        assertEquals("M(H₂O)", tex("M(H_2O)"))
        assertEquals("2,5", tex("2{,}5"))
        assertEquals("x^(2w)", tex("x^{2w}"))
        assertEquals("( a + b )", tex("\\left( a + b \\right)"))
    }

    @Test fun unknownCommandsStayVerbatim() {
        assertEquals("\\binom{n}{k} + 1", tex("\\binom{n}{k} + 1"))
        assertEquals("\\foo", tex("\\foo"))
    }

    @Test fun delimitersAndBrokenInput() {
        val s = MathLite.segments("Mamy \$x=1\$ oraz\n\$\$y=2\$\$ i \\(z\\) i \\[w\\]")
        assertEquals(listOf("Text", "Inline", "Text", "Display", "Text", "Inline", "Text", "Display"), s.map { it::class.simpleName })
        for (bad in listOf("\$x", "\$\$", "\\", "\$\\frac{1\$", "\$x^\$", "\$\\sqrt[\$", "\\(", "{", "\$}\$")) MathLite.preview(bad)
    }

    @Test fun previewKeepsLinesApart() {
        assertEquals("a² + b²\n(a−b)²", p("\$a^2 + b^2\$\n\n\$(a-b)^2\$"))
        assertEquals("Wynik:\nx = 2\nkoniec", p("Wynik: \$\$x = 2\$\$ koniec"))
        assertEquals("18 g/mol", tex("18\\,\\frac{\\text{g}}{\\text{mol}}"))
        assertEquals("m/s²", tex("\\frac{m}{s^2}"))
        assertEquals("m/(vt)", tex("\\frac{m}{vt}"))
        assertEquals("(1/2) x", tex("\\frac12 x"))
    }
}
