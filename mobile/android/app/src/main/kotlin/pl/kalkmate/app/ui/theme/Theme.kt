package pl.kalkmate.app.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Kolory marki KalkMate: ciemne tło, limonkowy akcent. */
object Km {
    val Bg = Color(0xFF0B0B0B)
    val Surface = Color(0xFF151515)
    val Surface2 = Color(0xFF1E1E1E)
    val Line = Color(0xFF2A2A2A)
    val Accent = Color(0xFFD8FF3D)
    val OnAccent = Color(0xFF0B0B0B)
    val Text = Color(0xFFF2F2F2)
    val Muted = Color(0xFF9A9A9A)
    val Danger = Color(0xFFFF6B5E)
    val Warn = Color(0xFFFFC14D)
    val Ok = Color(0xFF6BE28A)
}

private val scheme = darkColorScheme(
    primary = Km.Accent, onPrimary = Km.OnAccent,
    secondary = Km.Accent, onSecondary = Km.OnAccent,
    background = Km.Bg, onBackground = Km.Text,
    surface = Km.Surface, onSurface = Km.Text,
    surfaceVariant = Km.Surface2, onSurfaceVariant = Km.Muted,
    surfaceContainer = Km.Surface, surfaceContainerHigh = Km.Surface2, surfaceContainerHighest = Km.Surface2,
    surfaceContainerLow = Km.Surface, surfaceContainerLowest = Km.Bg,
    outline = Km.Line, outlineVariant = Km.Line,
    error = Km.Danger, onError = Km.Bg,
    secondaryContainer = Color(0xFF2B3310), onSecondaryContainer = Km.Accent,
    primaryContainer = Color(0xFF2B3310), onPrimaryContainer = Km.Accent,
)

private val typography = Typography(
    headlineMedium = TextStyle(fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp),
    titleMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 15.sp),
    labelSmall = TextStyle(fontWeight = FontWeight.Medium, fontSize = 11.sp, letterSpacing = 0.8.sp),
)

@Composable
fun KalkMateTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme, typography = typography, content = content)
}

/** Karta o zaokrąglonych rogach w stylu marki. */
@Composable
fun KmCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, accent: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Km.Surface)
            .border(1.dp, if (accent) Km.Accent.copy(alpha = 0.55f) else Km.Line, RoundedCornerShape(18.dp))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

/** Mała etykieta sekcji (WERSALIKI). */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = Km.Muted, modifier = modifier.padding(top = 8.dp, bottom = 2.dp))
}

/** Wiersz etykieta — wartość. */
@Composable
fun InfoRow(label: String, value: String, valueColor: Color = Km.Text) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
        Text(value, color = valueColor, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

/** Kropka statusu. */
@Composable
fun Dot(color: Color) { Box(Modifier.size(9.dp).clip(CircleShape).background(color)) }

/** Pigułka (chip) z tekstem. */
@Composable
fun Pill(text: String, color: Color = Km.Accent, modifier: Modifier = Modifier) {
    Text(
        text, color = color, style = MaterialTheme.typography.labelSmall,
        modifier = modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@Composable
fun MonoText(text: String, modifier: Modifier = Modifier) {
    Text(text, fontFamily = FontFamily.Monospace, color = Km.Text, style = MaterialTheme.typography.bodyMedium, modifier = modifier)
}

@Composable
fun RowScope.Spacer1() { Box(Modifier.weight(1f)) }
