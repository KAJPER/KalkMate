package pl.kalkmate.app.ui.screens

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.core.KnownCalculator
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

/** Powitanie (brak kalkulatorów i konta): rysunek KalkMate, co daje aplikacja i trzy drogi dalej. */
@Composable
fun WelcomeScreen(error: Pair<String, String?>?, onAdd: () -> Unit, onDemo: () -> Unit, onSignIn: () -> Unit, onAbout: () -> Unit) {
    KmScaffold(null, null, spacing = 14.dp) {
        item {
            HeroCard(Modifier.statusBarsPadding().padding(top = 8.dp)) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    CalculatorDrawing(Modifier.widthIn(max = 230.dp)) {
                        Column {
                            OledText("∫(3x²+2x)dx", 15.sp, bold = true)
                            OledText("= x³+x²+C", 13.sp, dim = true)
                        }
                    }
                }
            }
        }
        item {
            Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Eyebrow(stringResource(R.string.welcome_eyebrow))
                val a = stringResource(R.string.welcome_title)
                val b = stringResource(R.string.welcome_title_em)
                val accent = Km.Accent
                Text(
                    buildAnnotatedString { append(a); append(' '); withStyle(SpanStyle(color = accent, fontStyle = FontStyle.Italic)) { append(b) } },
                    Modifier.semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.displaySmall,
                )
            }
        }
        error?.let { item { ConnectError(it) } }
        item { PrimaryButton(stringResource(R.string.add_calculator), onAdd, icon = R.drawable.ic_add) }
        item { SecondaryButton(stringResource(R.string.demo_try), onDemo, icon = R.drawable.ic_play_circle) }
        item {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { LinkButton(stringResource(R.string.welcome_sign_in), onSignIn, icon = R.drawable.ic_person) }
        }
        item {
            KmGroup {
                KmRow(stringResource(R.string.feat_relay), R.drawable.ic_sensors, stringResource(R.string.feat_relay_sub))
                RowDivider()
                KmRow(stringResource(R.string.feat_settings), R.drawable.ic_tune, stringResource(R.string.feat_settings_sub))
                RowDivider()
                KmRow(stringResource(R.string.feat_history), R.drawable.ic_menu_book, stringResource(R.string.feat_history_sub))
                RowDivider()
                KmRow(stringResource(R.string.feat_update), R.drawable.ic_system_update, stringResource(R.string.feat_update_sub))
            }
        }
        item {
            Column {
                Footnote(stringResource(R.string.welcome_requires))
                LinkButton(stringResource(R.string.about_title), onAbout, icon = R.drawable.ic_info)
            }
        }
    }
}

@Composable
fun ConnectError(e: Pair<String, String?>) = Banner(errorText(e.first, e.second)) {
    if (e.first == "E_AUTH_PAIR" || e.first == "E_BOND") Para(stringResource(R.string.forget_device_hint))
}

data class DevicesState(
    val known: List<KnownCalculator>,
    /** Nazwa urządzenia, z którym trwa łączenie, i etap (7.1). */
    val connecting: Pair<String, String>? = null,
    val reconnecting: String? = null,
    val error: Pair<String, String?>? = null,
)

/** Zakładka „Kalkulator” bez połączenia: zapamiętane kalkulatory i łączenie. */
@Composable
fun DevicesScreen(
    s: DevicesState,
    onConnect: (KnownCalculator) -> Unit,
    onAdd: () -> Unit,
    onDemo: () -> Unit,
    onCancel: () -> Unit,
) {
    KmScaffold(stringResource(R.string.tab_calculator), null) {
        s.error?.let { item { ConnectError(it) } }
        val busy = s.connecting ?: s.reconnecting?.let { it to "reconnect" }
        item {
            HeroCard(glow = if (busy != null) 0.30f else 0.16f) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
                    CalculatorDrawing(Modifier.widthIn(max = 250.dp), keyRows = 2) {
                        Column {
                            OledText(if (busy != null) "KalkMate" else "0", 16.sp, bold = true)
                            if (busy != null) OledText("Bluetooth…", 12.sp, dim = true)
                        }
                    }
                    if (busy != null) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Dot(Km.Warn, pulsing = true)
                            Text(stringResource(R.string.connecting_to, busy.first), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                        }
                        Para(stageText(busy.second))
                        if (busy.second == "bond") Para(stringResource(R.string.pair_notification_hint))
                        SecondaryButton(stringResource(R.string.cancel), onCancel)
                    } else {
                        Para(stringResource(if (s.known.isEmpty()) R.string.home_no_calc else R.string.home_offline_hint))
                    }
                }
            }
        }
        if (busy == null) {
            if (s.known.isNotEmpty()) item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SectionLabel(stringResource(R.string.my_calculators))
                    KmGroup {
                        s.known.forEachIndexed { i, k ->
                            if (i > 0) RowDivider()
                            KmRow(k.name, R.drawable.ic_calculate, k.deviceId.takeIf { it.isNotEmpty() }?.let { "ID $it" }, onClick = { onConnect(k) }) {
                                Text(stringResource(R.string.connect), color = Km.Accent, style = MaterialTheme.typography.titleSmall)
                            }
                        }
                    }
                }
            }
            item {
                if (s.known.isEmpty()) PrimaryButton(stringResource(R.string.add_calculator), onAdd, icon = R.drawable.ic_add)
                else SecondaryButton(stringResource(R.string.add_calculator), onAdd, icon = R.drawable.ic_add)
            }
            item {
                Column {
                    LinkButton(stringResource(R.string.demo_try), onDemo, icon = R.drawable.ic_play_circle)
                    Footnote(stringResource(R.string.demo_mode_hint))
                }
            }
        }
    }
}

@Composable
fun stageText(stage: String): String = when (stage) {
    "bond" -> stringResource(R.string.stage_bond)
    "connect" -> stringResource(R.string.stage_connect)
    "mtu", "services" -> stringResource(R.string.stage_services)
    "info" -> stringResource(R.string.stage_info)
    "notify", "hello" -> stringResource(R.string.stage_hello)
    "reconnect" -> stringResource(R.string.stage_reconnect)
    else -> stage
}

data class FoundItem(val key: String, val name: String, val rssi: Int)

/** Kroki parowania: przygotowanie kalkulatora → wybór z listy → kod z ekranu OLED → gotowe. */
enum class PairStep { Prepare, Pick, Code, Done }

data class PairState(
    val permissionsOk: Boolean,
    val bluetoothOn: Boolean,
    val scanning: Boolean,
    val found: List<FoundItem>,
    val step: PairStep = PairStep.Prepare,
    val name: String = "",
    /** Etap łączenia (7.1) w kroku [PairStep.Code]. */
    val stage: String = "",
    val error: Pair<String, String?>? = null,
)

/** Parowanie krok po kroku (kod z OLED, ostrzeżenie „method confusion” — Z2), uprawnienia, skan. */
@Composable
fun PairScreen(
    s: PairState,
    onBack: () -> Unit,
    onNext: () -> Unit,
    onGrant: () -> Unit,
    onEnableBt: () -> Unit,
    onScan: () -> Unit,
    onPick: (FoundItem) -> Unit,
    onDone: () -> Unit,
) {
    KmScaffold(stringResource(R.string.pair_title), onBack) {
        if (s.step != PairStep.Done) item {
            val titles = listOf(stringResource(R.string.pair_tab1), stringResource(R.string.pair_tab2), stringResource(R.string.pair_tab3))
            StageBar(titles, s.step.ordinal, stringResource(R.string.stage_a11y, s.step.ordinal + 1, 3, titles[s.step.ordinal]))
        }
        s.error?.let { item { ConnectError(it) } }
        when (s.step) {
            PairStep.Prepare -> {
                item {
                    HeroCard {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Eyebrow(stringResource(R.string.pair_on_calc))
                            // Podpowiedź na ekranie jak w menu kalkulatora (OLED bez ogonków).
                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                CalculatorDrawing(Modifier.widthIn(max = 290.dp)) {
                                    Column {
                                        OledText(stringResource(R.string.oled_menu_phone), 12.sp, dim = true)
                                        OledText(stringResource(R.string.oled_pair), 14.sp, bold = true)
                                    }
                                }
                            }
                        }
                    }
                }
                item { KmCard(padding = 18.dp) { Steps(listOf(stringResource(R.string.pair_step1), stringResource(R.string.pair_step2))) } }
                item { PrimaryButton(stringResource(R.string.pair_next), onNext) }
            }
            PairStep.Pick -> when {
                !s.permissionsOk -> item {
                    KmCard(padding = 20.dp, spacing = 14.dp) {
                        CardHeader(R.drawable.ic_bluetooth, stringResource(R.string.perm_title))
                        Para(stringResource(R.string.perm_rationale))
                        PrimaryButton(stringResource(R.string.perm_grant), onGrant)
                    }
                }
                !s.bluetoothOn -> item {
                    KmCard(padding = 20.dp, spacing = 14.dp) {
                        CardHeader(R.drawable.ic_bluetooth, stringResource(R.string.bt_off))
                        PrimaryButton(stringResource(R.string.bt_enable), onEnableBt)
                    }
                }
                else -> {
                    item { Radar(s.scanning) }
                    item {
                        Text(
                            stringResource(if (s.found.isNotEmpty()) R.string.pair_found else if (s.scanning) R.string.pair_searching else R.string.pair_none),
                            Modifier.fillMaxWidth().padding(horizontal = 8.dp), color = Km.Muted, style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center,
                        )
                    }
                    items(s.found, key = { it.key }) { f ->
                        KmCard(accent = true, onClick = { onPick(f) }) {
                            val strength = stringResource(R.string.signal_a11y, signalLevel(f.rssi))
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                KalkMateMark(46.dp)
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(f.name, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                                    SignalBars(signalLevel(f.rssi), Modifier.clearAndSetSemantics { contentDescription = strength })
                                }
                                Text(stringResource(R.string.connect), color = Km.Accent, style = MaterialTheme.typography.titleSmall)
                            }
                        }
                    }
                    if (!s.scanning) item { SecondaryButton(stringResource(R.string.pair_scan_again), onScan, icon = R.drawable.ic_refresh) }
                }
            }
            PairStep.Code -> {
                item {
                    HeroCard {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Eyebrow(stringResource(R.string.pair_code_on_oled))
                            OledScreen {
                                Column {
                                    OledText(stringResource(R.string.oled_code), 11.sp, dim = true)
                                    OledText("••• •••", 26.sp, bold = true)
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Dot(Km.Warn, pulsing = true)
                                Text(stageText(s.stage), color = Km.Text, style = MaterialTheme.typography.titleSmall)
                            }
                        }
                    }
                }
                item {
                    KmCard(padding = 18.dp, spacing = 12.dp) {
                        CardHeader(R.drawable.ic_pin, stringResource(R.string.pair_code_title))
                        Para(stringResource(R.string.pair_step3), muted = false)
                        Para(stringResource(R.string.pair_notification_hint))
                    }
                }
                item { Banner(stringResource(R.string.pair_mitm_warning)) }
                item { SecondaryButton(stringResource(R.string.cancel), onBack) }
            }
            PairStep.Done -> {
                item {
                    Column(Modifier.fillMaxWidth().padding(top = 40.dp, bottom = 16.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        SuccessBadge()
                        Text(stringResource(R.string.pair_done), color = Km.Text, style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
                        Text(stringResource(R.string.pair_done_hint, s.name), color = Km.Muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
                    }
                }
                item { PrimaryButton(stringResource(R.string.pair_finish), onDone) }
            }
        }
    }
}

/** Zielone „gotowe”: kółko signal ze znakiem ✓. */
@Composable
fun SuccessBadge() {
    Box(Modifier.size(112.dp).clip(CircleShape).background(Km.Signal.copy(alpha = 0.22f)), contentAlignment = Alignment.Center) {
        Box(Modifier.size(80.dp).clip(CircleShape).background(Km.Signal), contentAlignment = Alignment.Center) { KmIcon(R.drawable.ic_check, null, tint = Km.Ink, size = 44.dp) }
    }
}

/** Fale radaru wokół ikony Bluetooth podczas szukania. */
@Composable
private fun Radar(active: Boolean) {
    val moving = active && !LocalReduceMotion.current
    val t = if (moving) rememberInfiniteTransition(label = "radar").animateFloat(0f, 1f, infiniteRepeatable(tween(2600, easing = LinearEasing)), label = "radar").value else 0.4f
    val color = Km.Accent
    Box(Modifier.fillMaxWidth().height(190.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(180.dp)) {
            for (k in 0..2) {
                val f = (t + k / 3f) % 1f
                drawCircle(color.copy(alpha = (1f - f) * if (active) 0.55f else 0.25f), radius = size.minDimension / 2 * (0.3f + 0.7f * f), style = Stroke(2.dp.toPx()))
            }
        }
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(20.dp)).background(Km.Signal), contentAlignment = Alignment.Center) {
            KmIcon(R.drawable.ic_bluetooth_searching, null, tint = Km.Ink, size = 32.dp)
        }
    }
}

/** Siła sygnału w skali 1–4. */
fun signalLevel(rssi: Int): Int = when {
    rssi >= -55 -> 4
    rssi >= -67 -> 3
    rssi >= -78 -> 2
    else -> 1
}
