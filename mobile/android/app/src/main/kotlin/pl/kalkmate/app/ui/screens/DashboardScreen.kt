package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.Screen
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.theme.Dot
import pl.kalkmate.app.ui.theme.InfoRow
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.Pill
import pl.kalkmate.app.ui.theme.SectionLabel
import pl.kalkmate.proto.Caps
import pl.kalkmate.proto.Keys
import pl.kalkmate.proto.SolveEvt
import pl.kalkmate.proto.Status
import pl.kalkmate.proto.TunnelStats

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
)

@Composable
fun DashboardScreen(
    s: DashState,
    onUnlock: (code: String, remember: Boolean) -> Unit,
    onUnlockBiometric: () -> Unit,
    onLock: () -> Unit,
    onOpen: (Screen) -> Unit,
    onDisconnect: () -> Unit,
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
) {
    KmScaffold(
        s.name, onBack = null, snackbar = snackbar, busy = busy,
        actions = { if (!s.locked) IconButton(onClick = onLock) { Icon(Icons.Filled.Lock, stringResource(R.string.lock)) } },
    ) {
        item { StatusHeader(s) }
        if (s.locked) item { UnlockCard(s, onUnlock, onUnlockBiometric) }
        if (Caps.TUN in s.caps) item { RelayCard(s) }
        item { SectionLabel(stringResource(R.string.section_calculator)) }
        val locked = s.locked
        item { NavRow(stringResource(R.string.settings_title), stringResource(R.string.settings_sub), locked) { onOpen(Screen.Settings) } }
        if (Caps.WIFI in s.caps) item { NavRow(stringResource(R.string.wifi_title), stringResource(R.string.wifi_sub), locked) { onOpen(Screen.Wifi) } }
        if (Caps.HIST in s.caps) item { NavRow(stringResource(R.string.history_title), stringResource(R.string.history_sub), locked) { onOpen(Screen.History) } }
        item { NavRow(stringResource(R.string.notes_title), stringResource(R.string.notes_sub), locked) { onOpen(Screen.Notes) } }
        if (Caps.TESTS in s.caps) item { NavRow(stringResource(R.string.tests_title), stringResource(R.string.tests_sub), locked) { onOpen(Screen.Tests) } }
        if (Caps.OTA in s.caps) item { NavRow(stringResource(R.string.update_title), stringResource(R.string.update_sub, s.fw), locked) { onOpen(Screen.Update) } }
        item { SectionLabel(stringResource(R.string.section_security)) }
        item { NavRow(stringResource(R.string.security_title), stringResource(R.string.security_sub), locked) { onOpen(Screen.Security) } }
        item { NavRow(stringResource(R.string.phones_title), stringResource(R.string.phones_sub), locked) { onOpen(Screen.Phones) } }
        item { NavRow(stringResource(R.string.about_title), stringResource(R.string.about_sub), false) { onOpen(Screen.About) } }
        item { Column(Modifier.padding(top = 8.dp)) { SecondaryButton(stringResource(R.string.disconnect), onDisconnect) } }
    }
}

@Composable
private fun StatusHeader(s: DashState) {
    val st = s.status
    KmCard(accent = true) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Dot(Km.Ok)
            Text(stringResource(R.string.connected), color = Km.Text, fontWeight = FontWeight.SemiBold)
            if (s.demo) Pill(stringResource(R.string.demo_badge))
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.End) {
                st?.let { Pill(calcStateText(it.state), Km.Muted) }
            }
        }
        if (st != null) {
            val pct = st.bat.pct
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(if (pct >= 0) "$pct%" else "—", style = MaterialTheme.typography.headlineMedium, color = batteryColor(pct))
                Text(
                    when {
                        st.bat.charging -> stringResource(R.string.bat_charging)
                        st.bat.usb -> stringResource(R.string.bat_usb)
                        else -> stringResource(R.string.bat_level)
                    },
                    color = Km.Muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 4.dp),
                )
            }
            LinearProgressIndicator(
                progress = { (pct.coerceAtLeast(0)) / 100f }, modifier = Modifier.fillMaxWidth(),
                color = batteryColor(pct), trackColor = Km.Line,
            )
            InfoRow(stringResource(R.string.fw_version), "${st.fw} · ${if (st.otaChannel == "beta") stringResource(R.string.channel_beta) else stringResource(R.string.channel_stable)}")
            st.wifi?.let { w ->
                InfoRow(stringResource(R.string.wifi_title), if (w.connected) (w.ssid ?: "✓") else stringResource(R.string.wifi_saved_n, w.saved))
            }
            st.account?.let { a ->
                InfoRow(
                    stringResource(R.string.account),
                    if (a.paired) (a.email ?: "✓") + (a.daysLeft?.let { " · " + pluralStringResource(R.plurals.days_left, it, it) } ?: "") else stringResource(R.string.account_not_paired),
                )
            }
            if (st.queue.count > 0) InfoRow(stringResource(R.string.queue), "${st.queue.count}/${st.queue.max}", Km.Warn)
        }
        InfoRow("Device ID", s.deviceId)
    }
}

@Composable
fun batteryColor(pct: Int) = when {
    pct < 0 -> Km.Muted
    pct < 20 -> Km.Danger
    pct < 40 -> Km.Warn
    else -> Km.Accent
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

@Composable
private fun UnlockCard(s: DashState, onUnlock: (String, Boolean) -> Unit, onBio: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var remember by remember { mutableStateOf(false) }
    KmCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.Lock, null, tint = Km.Accent)
            Text(stringResource(R.string.unlock_title), color = Km.Text, style = MaterialTheme.typography.titleMedium)
        }
        Para(stringResource(R.string.unlock_body))
        OutlinedTextField(
            value = code, onValueChange = { v -> code = v.filter { it.isDigit() }.take(11) },
            label = { Text(stringResource(R.string.ai_code)) }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            modifier = Modifier.fillMaxWidth(),
        )
        if (s.canRemember) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(remember, { remember = it })
                Text(stringResource(R.string.remember_code), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
        PrimaryButton(stringResource(R.string.unlock), { onUnlock(code, remember) }, enabled = Keys.isValidAiCode(code))
        if (s.hasStoredCode) TextButton(onClick = onBio) { Text(stringResource(R.string.unlock_biometric), color = Km.Accent) }
    }
}

@Composable
private fun RelayCard(s: DashState) {
    KmCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Dot(if (s.phoneOnline) Km.Ok else Km.Danger)
            Text(stringResource(R.string.relay_title), color = Km.Text, style = MaterialTheme.typography.titleMedium)
        }
        Para(if (s.phoneOnline) stringResource(R.string.relay_ready) else stringResource(R.string.relay_offline))
        val sv = s.solve
        if (sv != null && sv.transport == "ble") {
            val text = when (sv.phase) {
                "connecting", "sending" -> stringResource(R.string.notif_solve_sending)
                "waiting" -> stringResource(R.string.notif_solve_waiting)
                "done" -> stringResource(R.string.notif_solve_done)
                "queued" -> stringResource(R.string.notif_solve_queued)
                else -> stringResource(R.string.notif_solve_error)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pill(text, if (sv.phase == "error") Km.Danger else Km.Accent)
            }
            if (sv.phase != "done" && sv.phase != "error" && sv.phase != "queued") LinearProgressIndicator(Modifier.fillMaxWidth(), color = Km.Accent, trackColor = Km.Line)
        }
        if (s.tunnel.total > 0) {
            InfoRow(stringResource(R.string.relay_stats), stringResource(R.string.relay_stats_val, s.tunnel.total, fmtBytes(s.tunnel.bytesUp), fmtBytes(s.tunnel.bytesDown)))
        }
    }
}

fun fmtBytes(b: Long): String = when {
    b >= 1_048_576 -> "%.1f MB".format(b / 1_048_576.0)
    b >= 1024 -> "%.0f KB".format(b / 1024.0)
    else -> "$b B"
}

@Composable
fun NavRow(title: String, sub: String, locked: Boolean, onClick: () -> Unit) {
    KmCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(title, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                Text(sub, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
            }
            Icon(if (locked) Icons.Filled.Lock else Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = if (locked) Km.Muted else Km.Accent)
        }
    }
}
