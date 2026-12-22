package pl.kalkmate.app.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Ciemna karta-bohater („urządzenie”) z limonkową poświatą — ta sama w obu motywach. */
@Composable
fun HeroCard(modifier: Modifier = Modifier, glow: Float = 0.28f, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(KmRadius.Hero)
    Box(
        modifier.fillMaxWidth().clip(shape).background(Color(0xFF101010)).drawBehind {
            drawRect(Brush.radialGradient(listOf(Km.Signal.copy(alpha = glow), Color.Transparent), Offset(size.width, 0f), size.width * 0.95f))
        }.border(1.dp, Color.White.copy(alpha = 0.09f), shape)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).padding(18.dp),
    ) { DeviceSurfaceTheme(content) }
}

/** Wyświetlacz OLED 256×64 (proporcje 4:1): czarne szkło i limonkowe piksele. */
@Composable
fun OledScreen(modifier: Modifier = Modifier, ratio: Float = 4f, content: @Composable BoxScope.() -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    // Rysunek ekranu — czcionka nie skaluje się z ustawieniami systemu (treść jest też w opisie dla TalkBack).
    CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1f)) {
        Box(
            modifier.fillMaxWidth().aspectRatio(ratio).clip(shape).background(Color.Black)
                .background(Brush.verticalGradient(0f to Color.White.copy(alpha = 0.08f), 0.5f to Color.Transparent))
                .border(1.dp, Color.White.copy(alpha = 0.13f), shape).padding(horizontal = 14.dp, vertical = 6.dp),
            contentAlignment = Alignment.CenterStart, content = content,
        )
    }
}

@Composable
fun OledText(text: String, size: TextUnit = 15.sp, bold: Boolean = false, dim: Boolean = false, modifier: Modifier = Modifier) = Text(
    text, modifier, color = Km.Signal.copy(alpha = if (dim) 0.72f else 1f), maxLines = 1, overflow = TextOverflow.Ellipsis,
    style = TextStyle(
        fontFamily = KmMono, fontWeight = if (bold) FontWeight.Bold else FontWeight.Medium, fontSize = size,
        shadow = Shadow(Km.Signal.copy(alpha = 0.55f), blurRadius = 14f),
    ),
)

/** Rysunek kalkulatora KalkMate: obudowa, ekran OLED z dowolną treścią i klawiatura. Tylko dekoracja. */
@Composable
fun CalculatorDrawing(modifier: Modifier = Modifier, keyRows: Int = 4, screen: @Composable BoxScope.() -> Unit) {
    val shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp, bottomStart = 34.dp, bottomEnd = 34.dp)
    Column(
        modifier.clip(shape).background(Brush.verticalGradient(listOf(Color(0xFF2E2E2E), Color(0xFF171717))))
            .border(1.dp, Color.White.copy(alpha = 0.12f), shape).padding(14.dp).clearAndSetSemantics {},
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OledScreen(content = screen)
        if (keyRows > 0) Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            KEYS.take(keyRows).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    row.forEach { k -> Key(k, Modifier.weight(1f)) }
                }
            }
        }
    }
}

private val KEYS = listOf(
    listOf("MC", "MR", "M−", "M+", "C/CE"),
    listOf("7", "8", "9", "%", "√"),
    listOf("4", "5", "6", "×", "÷"),
    listOf("1", "2", "3", "+", "="),
)

@Composable
private fun Key(label: String, modifier: Modifier) {
    val ok = label == "="
    val op = !(label.length == 1 && label[0].isDigit())
    val shape = RoundedCornerShape(8.dp)
    Box(
        modifier.height(30.dp).clip(shape)
            .background(Brush.verticalGradient(if (ok) listOf(Km.Signal, Color(0xFFBFE52E)) else if (op) listOf(Color(0xFF4A4A4A), Color(0xFF383838)) else listOf(Color(0xFF353535), Color(0xFF262626))))
            .border(1.dp, Color.White.copy(alpha = if (ok) 0.25f else 0.07f), shape),
        contentAlignment = Alignment.Center,
    ) {
        CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1f)) {
            Text(label, color = if (ok) Km.Ink else Color(0xFFE9E5DC), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
    }
}
