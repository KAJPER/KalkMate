package pl.kalkmate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.BaselineShift
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.proto.MathLite
import pl.kalkmate.proto.MathNode

/** Podgląd w listach: jedna linia, wzory zapisane znakami Unicode. */
fun mathPreview(s: String): String = MathLite.preview(s)

/**
 * Treść zadania lub rozwiązania z wzorami: `$…$` w linii (kursywa, indeksy podniesione/obniżone),
 * `$$…$$` jako osobny blok z prawdziwą kreską ułamkową i pierwiastkiem, przewijany w bok, gdy szeroki.
 */
@Composable
fun MathText(text: String, style: TextStyle = MaterialTheme.typography.bodyLarge) {
    val segments = remember(text) { MathLite.segments(text) }
    val accent = Km.Accent
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val line = ArrayList<MathLite.Segment>()
        for (s in segments + null) {
            if (s != null && s !is MathLite.Segment.Display) { line += s; continue }
            if (line.isNotEmpty()) {
                val a = trimmed(buildAnnotatedString { line.forEach { appendSegment(it, accent) } })
                if (a.isNotEmpty()) Text(a, color = Km.Text, style = style.copy(lineHeight = if (style.fontSize.isSp) style.fontSize * 1.6f else TextUnit.Unspecified))
                line.clear()
            }
            if (s != null) DisplayMath(s.nodes, style)
        }
    }
}

private fun trimmed(a: AnnotatedString): AnnotatedString {
    val from = a.text.indexOfFirst { !it.isWhitespace() }
    return if (from < 0) AnnotatedString("") else a.subSequence(from, a.text.indexOfLast { !it.isWhitespace() } + 1)
}

private val MATH = SpanStyle(fontFamily = FontFamily.Serif, fontStyle = FontStyle.Italic)

private fun AnnotatedString.Builder.appendSegment(s: MathLite.Segment, accent: Color) {
    if (s is MathLite.Segment.Text) appendNodes(s.nodes) else withStyle(MATH.copy(color = accent)) { appendNodes(s.nodes) }
}

/** Indeksy jako prawdziwe przesunięcie linii bazowej; ułamki i pierwiastki w linii — zapis jednoznaczny z nawiasami. */
private fun AnnotatedString.Builder.appendNodes(nodes: List<MathNode>) {
    nodes.forEachIndexed { i, n ->
        when (n) {
            is MathNode.Text -> append(n.s)
            is MathNode.Upright -> withStyle(SpanStyle(fontStyle = FontStyle.Normal)) { append(n.s) }
            is MathNode.Sup -> withStyle(SpanStyle(fontSize = 0.7.em, baselineShift = BaselineShift(0.42f))) { appendScript(n.body, '^') }
            is MathNode.Sub -> withStyle(SpanStyle(fontSize = 0.7.em, baselineShift = BaselineShift(-0.18f))) { appendScript(n.body, '_') }
            else -> {
                // Kontekst sąsiadów decyduje o nawiasach, więc liczymy zapis razem z sąsiednimi znakami.
                val before = nodes.take(i)
                val whole = MathLite.plain(before + n + listOfNotNull(nodes.getOrNull(i + 1)))
                append(whole.removePrefix(MathLite.plain(before)).let { w -> nodes.getOrNull(i + 1)?.let { w.dropLast(MathLite.plain(listOf(it)).length) } ?: w })
            }
        }
    }
}

/** Indeks w indeksie (np. `x^{a^2}`) — zapis z `^`, bo drugie przesunięcie byłoby nieczytelne. */
private fun AnnotatedString.Builder.appendScript(body: List<MathNode>, mark: Char) {
    if (body.none { it is MathNode.Sup || it is MathNode.Sub }) appendNodes(body)
    else append(MathLite.plain(body).let { if (it.length > 1 && mark == '_') "($it)" else it })
}

@Composable
private fun DisplayMath(nodes: List<MathNode>, style: TextStyle) {
    val desc = remember(nodes) { MathLite.plain(nodes) }
    val st = style.copy(fontFamily = FontFamily.Serif, fontStyle = FontStyle.Italic, fontSize = style.fontSize * 1.15f, lineHeight = style.fontSize * 1.5f, color = Km.Accent)
    Box(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Km.Accent.copy(alpha = 0.08f)).clearAndSetSemantics { contentDescription = desc },
        contentAlignment = Alignment.Center,
    ) {
        Column(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            lines(nodes).forEach { MathRow(it, st) }
        }
    }
}

private fun lines(nodes: List<MathNode>): List<List<MathNode>> {
    val out = mutableListOf(mutableListOf<MathNode>())
    for (n in nodes) {
        if (n is MathNode.Text && '\n' in n.s) n.s.split('\n').forEachIndexed { i, p ->
            if (i > 0) out += mutableListOf<MathNode>()
            if (p.isNotBlank()) out.last() += MathNode.Text(p)
        } else out.last() += n
    }
    return out.filter { it.isNotEmpty() }
}

/** Wiersz wzoru: kolejne fragmenty tekstu, ułamki i pierwiastki wyśrodkowane względem osi. */
@Composable
private fun MathRow(nodes: List<MathNode>, st: TextStyle) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        val run = ArrayList<MathNode>()
        nodes.forEachIndexed { i, n ->
            // Indeks po ułamku/pierwiastku rysujemy jako osobny element, żeby nie zgubić podstawy.
            if (n is MathNode.Frac || n is MathNode.Root) {
                if (run.isNotEmpty()) { TextRun(run.toList(), st); run.clear() }
                if (n is MathNode.Frac) Fraction(n, st) else RootBox(n as MathNode.Root, st)
            } else run += n
            if (i == nodes.lastIndex && run.isNotEmpty()) TextRun(run.toList(), st)
        }
    }
}

@Composable
private fun TextRun(nodes: List<MathNode>, st: TextStyle) = Text(remember(nodes) { buildAnnotatedString { appendNodes(nodes) } }, style = st, softWrap = false)

@Composable
private fun Fraction(f: MathNode.Frac, st: TextStyle) {
    val line = st.color
    val small = st.copy(fontSize = st.fontSize * 0.92f, lineHeight = st.fontSize * 1.25f)
    Column(Modifier.padding(horizontal = 4.dp).width(IntrinsicSize.Max), horizontalAlignment = Alignment.CenterHorizontally) {
        MathRow(f.num, small)
        Box(Modifier.fillMaxWidth().padding(vertical = 2.dp).height(1.5.dp).background(line))
        MathRow(f.den, small)
    }
}

@Composable
private fun RootBox(r: MathNode.Root, st: TextStyle) {
    val color = st.color
    Row(verticalAlignment = Alignment.CenterVertically) {
        r.index?.let { Text(it, style = st.copy(fontSize = st.fontSize * 0.6f), modifier = Modifier.align(Alignment.Top)) }
        Box(
            Modifier.drawBehind {
                val w = 1.5.dp.toPx()
                val hook = 13.dp.toPx()
                val p = Path().apply {
                    moveTo(1.dp.toPx(), size.height * 0.62f)
                    lineTo(hook * 0.35f, size.height * 0.55f)
                    lineTo(hook * 0.62f, size.height - w)
                    lineTo(hook, w)
                    lineTo(size.width, w)
                }
                drawPath(p, color, style = Stroke(w, join = StrokeJoin.Round))
                drawLine(color, Offset(size.width, w), Offset(size.width, 4.dp.toPx()), w)
            }.padding(start = 15.dp, top = 4.dp, end = 3.dp),
        ) { MathRow(r.body, st) }
    }
}
