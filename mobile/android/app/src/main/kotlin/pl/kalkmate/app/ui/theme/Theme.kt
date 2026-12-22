package pl.kalkmate.app.ui.theme

import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R

/**
 * Wygląd wg `mobile/DESIGN.md`. Kolory marki KalkMate (kalkmate.pl: ink #0B0B0B, paper #F2EDE3, signal #D8FF3D) — te same co w iOS.
 *
 * Zasada kontrastu: limonka [signal] jest wyłącznie WYPEŁNIENIEM z ciemnym tekstem [ink] na wierzchu;
 * tekst i ikony akcentu używają [accent], który w trybie jasnym jest ciemną oliwką (≥ 4,5:1).
 */
@Immutable
data class KmColors(
    val dark: Boolean,
    val bg: Color,
    val card: Color,
    /** Wyższa powierzchnia: pola, przyciski drugorzędne, tła ikon. */
    val cardHigh: Color,
    val stroke: Color,
    val text: Color,
    val muted: Color,
    val accent: Color,
    val ok: Color,
    val warn: Color,
    val danger: Color,
)

private val Dark = KmColors(
    dark = true,
    bg = Color(0xFF0B0B0B), card = Color(0xFF161616), cardHigh = Color(0xFF232323), stroke = Color(0xFF2B2A28),
    text = Color(0xFFF2EDE3), muted = Color(0xFFA6A29A), accent = Color(0xFFD8FF3D),
    ok = Color(0xFF5AD973), warn = Color(0xFFFFB840), danger = Color(0xFFFF6A52),
)

private val Light = KmColors(
    dark = false,
    bg = Color(0xFFF3EFE7), card = Color(0xFFFFFFFF), cardHigh = Color(0xFFECE6DA), stroke = Color(0xFFE2DBCD),
    text = Color(0xFF0B0B0B), muted = Color(0xFF5E5A52), accent = Color(0xFF4A6600),
    ok = Color(0xFF1D7A36), warn = Color(0xFF9A5600), danger = Color(0xFFC4321A),
)

private val LocalKm = staticCompositionLocalOf { Dark }

object Km {
    /** Limonka marki jako wypełnienie — zawsze z tekstem [Ink]. */
    val Signal = Color(0xFFD8FF3D)
    val Ink = Color(0xFF0B0B0B)

    val colors: KmColors @Composable @ReadOnlyComposable get() = LocalKm.current
    val Bg: Color @Composable @ReadOnlyComposable get() = colors.bg
    val Card: Color @Composable @ReadOnlyComposable get() = colors.card
    val CardHigh: Color @Composable @ReadOnlyComposable get() = colors.cardHigh
    val Line: Color @Composable @ReadOnlyComposable get() = colors.stroke
    val Text: Color @Composable @ReadOnlyComposable get() = colors.text
    val Muted: Color @Composable @ReadOnlyComposable get() = colors.muted
    val Accent: Color @Composable @ReadOnlyComposable get() = colors.accent
    val Ok: Color @Composable @ReadOnlyComposable get() = colors.ok
    val Warn: Color @Composable @ReadOnlyComposable get() = colors.warn
    val Danger: Color @Composable @ReadOnlyComposable get() = colors.danger
}

/** Promienie jak w iOS (`KMRadius`). */
object KmRadius {
    val Card = 22.dp
    val Hero = 26.dp
    val Control = 14.dp
}

/** Nagłówki szeryfowe jak na kalkmate.pl (Fraunces, SIL OFL). */
val KmSerif = FontFamily(
    Font(R.font.fraunces_semibold, FontWeight.SemiBold),
    Font(R.font.fraunces_semibold_italic, FontWeight.SemiBold, FontStyle.Italic),
)

/** Ekran OLED i małe nagłówki (JetBrains Mono, SIL OFL). */
val KmMono = FontFamily(
    Font(R.font.jetbrains_mono_medium, FontWeight.Medium),
    Font(R.font.jetbrains_mono_bold, FontWeight.Bold),
)

private fun scheme(c: KmColors) = (if (c.dark) darkColorScheme() else lightColorScheme()).copy(
    // `primary` maluje też teksty i zaznaczenia Material — stąd akcent bezpieczny dla tekstu.
    primary = c.accent, onPrimary = if (c.dark) Km.Ink else Color.White,
    primaryContainer = Km.Signal, onPrimaryContainer = Km.Ink,
    secondary = c.accent, onSecondary = if (c.dark) Km.Ink else Color.White,
    secondaryContainer = Km.Signal, onSecondaryContainer = Km.Ink,
    tertiary = c.accent, onTertiary = if (c.dark) Km.Ink else Color.White,
    background = c.bg, onBackground = c.text,
    surface = c.bg, onSurface = c.text, surfaceTint = c.bg,
    surfaceVariant = c.cardHigh, onSurfaceVariant = c.muted,
    surfaceContainerLowest = c.bg, surfaceContainerLow = c.card, surfaceContainer = c.card,
    surfaceContainerHigh = c.card, surfaceContainerHighest = c.cardHigh,
    inverseSurface = if (c.dark) Color(0xFFF2EDE3) else Color(0xFF1C1B1A),
    inverseOnSurface = if (c.dark) Km.Ink else Color(0xFFF2EDE3),
    inversePrimary = if (c.dark) Color(0xFF4A6600) else Km.Signal,
    outline = c.muted, outlineVariant = c.stroke,
    error = c.danger, onError = if (c.dark) Km.Ink else Color.White,
)

private val typography = Typography(
    displaySmall = TextStyle(fontFamily = KmSerif, fontWeight = FontWeight.SemiBold, fontSize = 34.sp, lineHeight = 40.sp, letterSpacing = (-0.6).sp),
    headlineLarge = TextStyle(fontFamily = KmSerif, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, lineHeight = 36.sp, letterSpacing = (-0.4).sp),
    headlineMedium = TextStyle(fontFamily = KmSerif, fontWeight = FontWeight.SemiBold, fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.3).sp),
    headlineSmall = TextStyle(fontFamily = KmSerif, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp),
    titleLarge = TextStyle(fontFamily = KmSerif, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp),
    titleMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    titleSmall = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 20.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    labelMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp),
    labelSmall = TextStyle(fontFamily = KmMono, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 16.sp, letterSpacing = 1.2.sp),
)

@Composable
fun KalkMateTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val c = if (dark) Dark else Light
    CompositionLocalProvider(LocalKm provides c, LocalReduceMotion provides reduceMotion()) {
        MaterialTheme(colorScheme = remember(c) { scheme(c) }, typography = typography, content = content)
    }
}

/** Treść na ciemnej karcie „urządzenia” — kolory trybu ciemnego także w jasnym motywie. */
@Composable
fun DeviceSurfaceTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalKm provides Dark) {
        MaterialTheme(colorScheme = remember { scheme(Dark) }, typography = MaterialTheme.typography, content = content)
    }
}

/** „Usuń animacje” w ułatwieniach dostępu (skala animacji = 0) → bez ruchu w tle. */
val LocalReduceMotion = staticCompositionLocalOf { false }

@Composable
private fun reduceMotion(): Boolean {
    val ctx = LocalContext.current
    return remember(ctx) { Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
}
