package pl.kalkmate.app.ui.screens

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*
import pl.kalkmate.proto.Battery
import pl.kalkmate.proto.Caps
import pl.kalkmate.proto.Keys
import pl.kalkmate.proto.SolveEvt
import pl.kalkmate.proto.Status
import pl.kalkmate.proto.TunnelStats

/** Konto w aplikacji względem połączonego kalkulatora. */
data class AppAccount(val signedIn: Boolean = false, val email: String = "", /** null = jeszcze nie wiadomo */ val owns: Boolean? = null)

data class DashState(
    val name: String,
    val deviceId: String,
    val fw: String,
    val demo: Boolean,
    val locked: Boolean,
    val status: Status?,
    val tunnel: TunnelStats,
    val solve: SolveEvt?,
    val phoneOnline: Boolean,
    val caps: List<String>,
    val canRemember: Boolean,
    val hasStoredCode: Boolean,
    val account: AppAccount = AppAccount(),
    /** Nowsza wersja oprogramowania z ostatniego sprawdzenia. */
    val newVersion: String? = null,
)

class DashActions(
    val unlock: (code: String, remember: Boolean) -> Unit = { _, _ -> },
    val unlockBiometric: () -> Unit = {},
    val lock: () -> Unit = {},
    val open: (Screen) -> Unit = {},
    val disconnect: () -> Unit = {},
    val flushQueue: () -> Unit = {},
    val refreshAccount: () -> Unit = {},
    val signIn: () -> Unit = {},
    val assign: () -> Unit = {},
)

/** Zakładka „Kalkulator” z połączonym urządzeniem. */
@Composable
fun DashboardScreen(s: DashState, a: DashActions, busy: Boolean = false) {
    KmScaffold(
        stringResource(R.string.tab_calculator), null, busy = busy,
        actions = { if (!s.locked) IconButton(a.lock) { KmIcon(R.drawable.ic_lock, stringResource(R.string.lock), tint = Km.Text) } },
    ) {
        item { DeviceCard(s) }
        if (s.locked) item { UnlockCard(s, a) } else item { QuickActions(s, a.open) }
        if (Caps.TUN in s.caps) item { RelayCard(s) }
        val q = s.status?.queue
        if (!s.locked && q != null && q.count > 0) item {
            KmCard(spacing = 12.dp) {
                CardHeader(R.drawable.ic_queue, stringResource(R.string.queue)) { Pill("${q.count}/${q.max}", Km.Warn) }
                Para(stringResource(R.string.queue_hint))
                PrimaryButton(stringResource(R.string.queue_send), a.flushQueue, enabled = s.phoneOnline && !busy)
            }
        }
        if (!s.locked) {
            item { AccountCard(s, a) }
            if (Caps.OTA in s.caps) item {
                KmGroup {
                    KmRow(
                        stringResource(R.string.update_title), R.drawable.ic_system_update,
                        if (s.newVersion != null) stringResource(R.string.update_new, s.newVersion) else stringResource(R.string.update_sub, s.fw),
                        onClick = { a.open(Screen.Update) },
                    )
                }
            }
        }
        item { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { LinkButton(stringResource(R.string.disconnect), a.disconnect, icon = R.drawable.ic_link_off, color = Km.Danger) } }
    }
}

/** Karta-bohater: nazwa, stan, bateria, ekran OLED z bieżącym trybem i dane urządzenia. */
@Composable
private fun DeviceCard(s: DashState) = HeroCard {
    val st = s.status
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (!bigFont()) KalkMateMark(48.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(s.name, Modifier.semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.titleLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        Dot(Km.Ok)
                        Text(stringResource(R.string.connected), color = Km.Ok, style = MaterialTheme.typography.titleSmall)
                    }
                    if (s.demo) Pill(stringResource(R.string.demo_badge))
                }
            }
            st?.let { BatteryGauge(it.bat) }
        }
        val mode = calcStateText(st?.state ?: "menu")
        val desc = stringResource(R.string.calc_screen_a11y, mode)
        OledScreen(Modifier.clearAndSetSemantics { contentDescription = desc }, ratio = 5f) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    OledText("KalkMate", 11.sp, dim = true)
                    OledText("▸ $mode", 16.sp, bold = true)
                }
                OledText("AI", 13.sp, bold = true)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            InfoRow(stringResource(R.string.fw_version), "v${st?.fw ?: s.fw} · ${stringResource(if (st?.otaChannel == "beta") R.string.channel_beta else R.string.channel_stable)}")
            st?.wifi?.let { w ->
                InfoRow(stringResource(R.string.wifi_calc), if (w.connected) (w.ssid ?: stringResource(R.string.connected)) else stringResource(R.string.wifi_saved_n, w.saved), if (w.connected) Km.Ok else Km.Text)
            }
            InfoRow("Device ID", s.deviceId, mono = true)
        }
    }
}

/** Bateria jako pierścień z procentem (albo ikoną, gdy kalkulator nie zna poziomu). */
@Composable
private fun BatteryGauge(b: Battery) {
    val state = stringResource(if (b.charging) R.string.bat_charging else if (b.usb) R.string.bat_usb else R.string.bat_level)
    val desc = if (b.pct >= 0) "$state ${b.pct}%" else state
    ProgressRing(b.pct.coerceAtLeast(0) / 100f, 56.dp, 4.5.dp, Modifier.clearAndSetSemantics { contentDescription = desc }, tint = batteryColor(b.pct)) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            KmIcon(if (b.charging || b.usb) R.drawable.ic_bolt else R.drawable.ic_battery_full, null, tint = if (b.charging) Km.Ok else Km.Muted, size = 13.dp)
            FixedText(if (b.pct >= 0) "${b.pct}%" else "—", 13.sp)
        }
    }
}

@Composable
fun batteryColor(pct: Int) = when {
    pct < 0 -> Km.Muted
    pct < 20 -> Km.Danger
    pct < 40 -> Km.Warn
    else -> Km.Signal
}

@Composable
fun calcStateText(state: String): String = when (state) {
    "calc" -> stringResource(R.string.state_calc)
    "menu" -> stringResource(R.string.state_menu)
    "phone", "settings" -> stringResource(R.string.state_settings)
    "solve" -> stringResource(R.string.state_solve)
    "camera" -> stringResource(R.string.state_camera)
    "ota" -> stringResource(R.string.state_ota)
    "pairing" -> stringResource(R.string.state_pairing)
    else -> stringResource(R.string.state_busy)
}

/** Kafelki szybkich akcji; przy dużej czcionce po dwa w rzędzie. */
@Composable
private fun QuickActions(s: DashState, open: (Screen) -> Unit) {
    val tiles = buildList {
        add(Triple(R.string.quick_settings, R.drawable.ic_tune, Screen.Settings))
        if (Caps.WIFI in s.caps) add(Triple(R.string.wifi_title, R.drawable.ic_wifi, Screen.Wifi))
        add(Triple(R.string.ai_code, R.drawable.ic_shield, Screen.Security))
        add(Triple(R.string.quick_phones, R.drawable.ic_smartphone, Screen.Phones))
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        tiles.chunked(if (bigFont()) 2 else 4).forEach { row ->
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEach { (t, ic, sc) -> Tile(stringResource(t), ic, Modifier.weight(1f).fillMaxHeight()) { open(sc) } }
            }
        }
    }
}

@Composable
private fun Tile(title: String, @DrawableRes icon: Int, modifier: Modifier, onClick: () -> Unit) {
    KmCard(modifier, onClick = onClick, padding = 10.dp, spacing = 8.dp) {
        Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            KmIcon(icon, null, tint = Km.Accent, size = 26.dp)
            Text(title, color = Km.Text, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun UnlockCard(s: DashState, a: DashActions) {
    var code by remember { mutableStateOf("") }
    var remember by remember { mutableStateOf(false) }
    val submit = { if (Keys.isValidAiCode(code)) a.unlock(code, remember) }
    KmCard(accent = true, padding = 18.dp, spacing = 12.dp) {
        CardHeader(R.drawable.ic_lock, stringResource(R.string.unlock_title))
        Para(stringResource(R.string.unlock_body))
        if (s.demo) Para(stringResource(R.string.demo_code_hint), muted = false)
        KmField(
            code, { v -> code = v.filter { it.isDigit() }.take(11) }, stringResource(R.string.ai_code), secret = true,
            keyboard = KeyboardType.NumberPassword, ime = ImeAction.Go, onIme = submit,
        )
        if (s.canRemember) {
            Row(Modifier.fillMaxWidth().toggleable(remember, role = Role.Checkbox) { remember = it }.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Checkbox(remember, null, colors = CheckboxDefaults.colors(checkedColor = Km.Signal, checkmarkColor = Km.Ink, uncheckedColor = Km.Muted))
                Text(stringResource(R.string.remember_code), color = Km.Text, style = MaterialTheme.typography.bodyMedium)
            }
        }
        PrimaryButton(stringResource(R.string.unlock), submit, enabled = Keys.isValidAiCode(code), icon = R.drawable.ic_lock_open)
        if (s.hasStoredCode) SecondaryButton(stringResource(R.string.unlock_biometric), a.unlockBiometric, icon = R.drawable.ic_fingerprint)
    }
}

/** „Internet przez telefon”: czy telefon jest gotowy i co dzieje się z ostatnim zadaniem. */
@Composable
private fun RelayCard(s: DashState) {
    KmCard(spacing = 12.dp) {
        CardHeader(R.drawable.ic_sensors, stringResource(R.string.relay_title)) {
            if (!bigFont()) Pill(stringResource(if (s.phoneOnline) R.string.relay_on else R.string.relay_off), if (s.phoneOnline) Km.Ok else Km.Warn)
        }
        if (bigFont()) Pill(stringResource(if (s.phoneOnline) R.string.relay_on else R.string.relay_off), if (s.phoneOnline) Km.Ok else Km.Warn)
        val sv = s.solve?.takeIf { it.transport == "ble" }
        if (sv != null) {
            val step = when (sv.phase) { "connecting", "sending" -> 0; "waiting" -> 1; "done" -> 2; else -> -1 }
            if (step >= 0) {
                val names = listOf(stringResource(R.string.solve_step1), stringResource(R.string.solve_step2), stringResource(R.string.solve_step3))
                StageBar(names, step, stringResource(R.string.stage_a11y, step + 1, 3, names[step]))
            } else Pill(stringResource(if (sv.phase == "queued") R.string.notif_solve_queued else R.string.notif_solve_error), if (sv.phase == "queued") Km.Warn else Km.Danger)
        }
        Para(stringResource(if (s.phoneOnline) R.string.relay_ready else R.string.relay_offline))
        if (s.tunnel.total > 0) {
            HorizontalDivider(color = Km.Line)
            InfoRow(stringResource(R.string.relay_stats), stringResource(R.string.relay_stats_val, s.tunnel.total, fmtBytes(s.tunnel.bytesUp), fmtBytes(s.tunnel.bytesDown)))
        }
    }
}

/** Konto kalkulatora (co widzi samo urządzenie) i konto zalogowane w aplikacji. */
@Composable
private fun AccountCard(s: DashState, a: DashActions) {
    KmCard {
        CardHeader(R.drawable.ic_person, stringResource(R.string.acc_title)) {
            IconButton(a.refreshAccount) { KmIcon(R.drawable.ic_refresh, stringResource(R.string.account_refresh), tint = Km.Accent) }
        }
        val acc = s.status?.account
        if (acc?.paired == true) {
            acc.email?.let { InfoRow(stringResource(R.string.acc_email), it) }
            acc.licenseStatus?.let { l ->
                InfoRow(
                    stringResource(R.string.acc_license),
                    when (l) { "active" -> stringResource(R.string.lic_active); "expired" -> stringResource(R.string.lic_expired); "trial" -> stringResource(R.string.lic_trial); else -> l },
                    if (l == "active") Km.Ok else Km.Warn,
                )
            }
            acc.daysLeft?.let { InfoRow(stringResource(R.string.lic_left), pluralStringResource(R.plurals.days_left, it, it)) }
        } else Para(stringResource(R.string.account_unpaired_hint))
        HorizontalDivider(color = Km.Line)
        when {
            !s.account.signedIn -> {
                Para(stringResource(R.string.home_sign_in_hint))
                SecondaryButton(stringResource(R.string.acc_sign_in), a.signIn)
            }
            s.account.owns == true -> InfoRow(stringResource(R.string.home_app_account), stringResource(R.string.home_owned), Km.Ok)
            s.account.owns == false -> {
                Para(stringResource(R.string.home_not_owned, s.account.email))
                SecondaryButton(stringResource(R.string.home_assign), a.assign, icon = R.drawable.ic_link)
            }
            else -> InfoRow(stringResource(R.string.home_app_account), s.account.email)
        }
    }
}

fun fmtBytes(b: Long): String = when {
    b >= 1_048_576 -> "%.1f MB".format(b / 1_048_576.0)
    b >= 1024 -> "%.0f KB".format(b / 1024.0)
    else -> "$b B"
}

/** Zakładka lub ekran wymagający kalkulatora, gdy go nie ma albo jest zablokowany. */
fun LazyListScope.needCalculator(connected: Boolean, onGo: () -> Unit) = item {
    EmptyState(
        if (connected) R.drawable.ic_lock else R.drawable.ic_link_off,
        stringResource(if (connected) R.string.need_unlock else R.string.need_connect),
        stringResource(if (connected) R.string.need_unlock_hint else R.string.need_connect_hint),
    ) { PrimaryButton(stringResource(R.string.need_go), onGo, Modifier) }
}

@Composable
fun NoCalculatorScreen(title: String, connected: Boolean, onBack: (() -> Unit)?, onGo: () -> Unit) = KmScaffold(title, onBack) { needCalculator(connected, onGo) }
