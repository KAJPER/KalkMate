package pl.kalkmate.app.ui.theme

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R

/** Duża czcionka systemowa — układy „etykieta | wartość” przechodzą w pion. */
@Composable
fun bigFont(): Boolean = LocalDensity.current.fontScale >= 1.4f

@Composable
fun KmIcon(@DrawableRes id: Int, contentDescription: String?, modifier: Modifier = Modifier, tint: Color = Km.Muted, size: Dp = 24.dp) =
    Icon(painterResource(id), contentDescription, modifier.size(size), tint)

/** Karta: zaokrąglona powierzchnia z cienką krawędzią; w trybie jasnym delikatny cień. */
@Composable
fun KmCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    accent: Boolean = false,
    padding: Dp = 16.dp,
    spacing: Dp = 10.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(KmRadius.Card)
    Column(
        modifier
            .fillMaxWidth()
            .then(if (Km.colors.dark) Modifier else Modifier.shadow(6.dp, shape, ambientColor = Color.Black.copy(alpha = 0.25f), spotColor = Color.Black.copy(alpha = 0.18f)))
            .clip(shape)
            .background(Km.Card)
            .border(1.dp, if (accent) Km.Accent.copy(alpha = 0.55f) else Km.Line, shape)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(spacing),
        content = content,
    )
}

/** Karta z wierszami listy ([KmRow]) oddzielonymi kreskami. */
@Composable
fun KmGroup(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    KmCard(modifier, padding = 0.dp, spacing = 0.dp, content = content)

@Composable
fun RowDivider(inset: Dp = 66.dp) = HorizontalDivider(Modifier.padding(start = inset), color = Km.Line)

/** Mały nagłówek mono wersalikami (jak `km-mono-eyebrow` na kalkmate.pl). */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier, color: Color = Km.Muted) {
    Text(
        text.uppercase(), style = MaterialTheme.typography.labelSmall, color = color,
        modifier = modifier.padding(start = 4.dp, top = 10.dp, bottom = 0.dp).semantics { heading() },
    )
}

@Composable
fun Eyebrow(text: String, modifier: Modifier = Modifier, color: Color = Km.Accent) =
    Text(text.uppercase(), modifier, style = MaterialTheme.typography.labelSmall, color = color)

/** Ikona w zaokrąglonym kafelku. */
@Composable
fun IconBadge(@DrawableRes icon: Int, tint: Color = Km.Accent, filled: Boolean = false, size: Dp = 36.dp) {
    Box(
        Modifier.size(size).clip(RoundedCornerShape(size * 0.3f)).background(if (filled) Km.Signal else tint.copy(alpha = 0.13f)),
        contentAlignment = Alignment.Center,
    ) { KmIcon(icon, null, tint = if (filled) Km.Ink else tint, size = size * 0.56f) }
}

/** Nagłówek karty: ikona + tytuł + element po prawej. */
@Composable
fun CardHeader(@DrawableRes icon: Int, title: String, trailing: @Composable RowScope.() -> Unit = {}) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        IconBadge(icon)
        Text(title, Modifier.weight(1f).semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.titleMedium)
        trailing()
    }
}

/** Wiersz listy: ikona w kafelku, tytuł, podpis i strzałka albo własny element. */
@Composable
fun KmRow(
    title: String,
    @DrawableRes icon: Int? = null,
    subtitle: String? = null,
    tint: Color = Km.Accent,
    titleColor: Color = Km.Text,
    onClick: (() -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Row(
        Modifier.fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .heightIn(min = 60.dp)
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (icon != null) IconBadge(icon, tint)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, color = titleColor, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
            if (!subtitle.isNullOrEmpty()) Text(subtitle, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
        }
        if (trailing != null) trailing() else if (onClick != null) Chevron()
    }
}

@Composable
fun Chevron() = KmIcon(R.drawable.ic_chevron_right, null, tint = Km.Muted, size = 22.dp)

/** Para etykieta — wartość; przy dużej czcionce jedna pod drugą. */
@Composable
fun InfoRow(label: String, value: String, valueColor: Color = Km.Text, mono: Boolean = false) {
    val style = MaterialTheme.typography.bodyMedium
    val v = @Composable { m: Modifier, align: TextAlign ->
        Text(value, m, color = valueColor, style = if (mono) style.copy(fontFamily = KmMono) else style, fontWeight = FontWeight.Medium, textAlign = align)
    }
    if (bigFont()) {
        Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
            Text(label, color = Km.Muted, style = style)
            v(Modifier, TextAlign.Start)
        }
    } else {
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(label, color = Km.Muted, style = style)
            v(Modifier.weight(1f), TextAlign.End)
        }
    }
}

/** Kropka statusu; pulsuje, gdy coś trwa (chyba że wyłączono animacje). */
@Composable
fun Dot(color: Color, pulsing: Boolean = false, size: Dp = 9.dp) {
    val alpha = if (pulsing && !LocalReduceMotion.current) {
        rememberInfiniteTransition(label = "dot").animateFloat(1f, 0.25f, infiniteRepeatable(tween(700), RepeatMode.Reverse), label = "dot").value
    } else 1f
    Box(Modifier.size(size).clip(CircleShape).background(color.copy(alpha = alpha)))
}

/** Pigułka z tekstem i opcjonalną ikoną. */
@Composable
fun Pill(text: String, color: Color = Km.Accent, modifier: Modifier = Modifier, @DrawableRes icon: Int? = null) {
    Row(
        modifier.clip(CircleShape).background(color.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (icon != null) KmIcon(icon, null, tint = color, size = 14.dp)
        Text(text, color = color, style = MaterialTheme.typography.labelMedium)
    }
}

/** Znak marki: logo w kolorze ink na limonkowym kafelku. */
@Composable
fun KalkMateMark(size: Dp = 48.dp) {
    Box(
        Modifier.size(size).clip(RoundedCornerShape(size * 0.26f)).background(Km.Signal).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) { Icon(painterResource(R.drawable.km_logo), null, Modifier.size(size * 0.4f, size * 0.66f), Km.Ink) }
}

/** Pasek postępu marki. */
@Composable
fun KmProgress(value: Float, modifier: Modifier = Modifier, height: Dp = 8.dp) {
    val v by animateFloatAsState(value.coerceIn(0f, 1f), if (LocalReduceMotion.current) snap() else tween(400), label = "progress")
    val track = Km.CardHigh
    val fill = Km.Signal
    val edge = if (Km.colors.dark) Color.Transparent else Km.Accent
    Canvas(modifier.fillMaxWidth().size(height)) {
        val h = size.height
        val mid = h / 2
        drawLine(track, Offset(mid, mid), Offset(size.width - mid, mid), h, StrokeCap.Round)
        if (v > 0f) {
            val end = Offset(mid + (size.width - h) * v, mid)
            // Jasny motyw: oliwkowa obwódka, bo sama limonka na papierze ma za mały kontrast.
            if (edge != Color.Transparent) drawLine(edge, Offset(mid, mid), end, h, StrokeCap.Round)
            drawLine(fill, Offset(mid, mid), end, if (edge != Color.Transparent) h - 3.dp.toPx() else h, StrokeCap.Round)
        }
    }
}

/** Pierścień postępu z treścią w środku; `value == null` — trwa, bez znanego postępu. */
@Composable
fun ProgressRing(value: Float?, side: Dp, lineWidth: Dp, modifier: Modifier = Modifier, tint: Color = Km.Signal, content: @Composable () -> Unit) {
    val reduce = LocalReduceMotion.current
    val v by animateFloatAsState((value ?: 0.25f).coerceIn(0f, 1f), if (reduce) snap() else tween(400), label = "ring")
    val spin = if (value == null && !reduce) {
        rememberInfiniteTransition(label = "ring").animateFloat(0f, 360f, infiniteRepeatable(tween(1400)), label = "spin").value
    } else 0f
    val track = Km.CardHigh
    Box(modifier.size(side), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(side)) {
            val w = lineWidth.toPx()
            val s = Size(size.width - w, size.height - w)
            drawArc(track, 0f, 360f, false, Offset(w / 2, w / 2), s, style = Stroke(w))
            if (v > 0f) drawArc(tint, -90f + spin, 360f * v, false, Offset(w / 2, w / 2), s, style = Stroke(w, cap = StrokeCap.Round))
        }
        content()
    }
}

/** Pusty stan: ikona w kółku, tytuł, wyjaśnienie i opcjonalna akcja. */
@Composable
fun EmptyState(@DrawableRes icon: Int, title: String, text: String? = null, action: (@Composable () -> Unit)? = null) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 36.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(76.dp).clip(CircleShape).background(Km.Accent.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            KmIcon(icon, null, tint = Km.Accent, size = 34.dp)
        }
        Text(title, color = Km.Text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        if (text != null) Text(text, color = Km.Muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
        if (action != null) Box(Modifier.defaultMinSize(minWidth = 200.dp).padding(top = 4.dp)) { action() }
    }
}

/** Komunikat (błąd, ostrzeżenie, informacja) z opcjonalną akcją. */
@Composable
fun Banner(text: String, color: Color = Km.Warn, @DrawableRes icon: Int = R.drawable.ic_warning, action: (@Composable () -> Unit)? = null) {
    val shape = RoundedCornerShape(KmRadius.Control)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(color.copy(alpha = 0.12f)).border(1.dp, color.copy(alpha = 0.28f), shape).padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        KmIcon(icon, null, tint = color, size = 20.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(text, color = Km.Text, style = MaterialTheme.typography.bodyMedium)
            action?.invoke()
        }
    }
}

/** Etapy procesu (parowanie, aktualizacja): paski z podpisami. */
@Composable
fun StageBar(titles: List<String>, current: Int, description: String) {
    Row(Modifier.fillMaxWidth().clearAndSetSemantics { this[androidx.compose.ui.semantics.SemanticsProperties.ContentDescription] = listOf(description) }, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        titles.forEachIndexed { i, t ->
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                KmProgress(if (i <= current) 1f else 0f, height = 6.dp)
                Text(
                    t, color = if (i <= current) Km.Text else Km.Muted, style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (i == current) FontWeight.Bold else FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Siła sygnału jako kreski (0–4). */
@Composable
fun SignalBars(level: Int, modifier: Modifier = Modifier, color: Color = Km.Accent) {
    Row(modifier, verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (i in 1..4) Box(Modifier.width(4.dp).size(4.dp, (3 + i * 3).dp).clip(RoundedCornerShape(1.dp)).background(if (i <= level) color else Km.Line))
    }
}

/** Tekst w grafice o stałym rozmiarze (pierścienie) — treść jest zawsze także w opisie dla TalkBack. */
@Composable
fun FixedText(text: String, size: androidx.compose.ui.unit.TextUnit, color: Color = Km.Text, weight: FontWeight = FontWeight.Bold) {
    androidx.compose.runtime.CompositionLocalProvider(LocalDensity provides androidx.compose.ui.unit.Density(LocalDensity.current.density, 1f)) {
        Text(text, color = color, fontSize = size, fontWeight = weight, lineHeight = size * 1.1f, maxLines = 1, style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"))
    }
}
