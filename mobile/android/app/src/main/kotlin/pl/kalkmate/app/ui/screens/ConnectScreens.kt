package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.core.KnownCalculator
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.Steps
import pl.kalkmate.app.ui.errorText
import pl.kalkmate.app.ui.theme.Dot
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.SectionLabel

data class DevicesState(
    val known: List<KnownCalculator>,
    /** Nazwa urządzenia, z którym trwa łączenie, i etap (7.1). */
    val connecting: Pair<String, String>? = null,
    val reconnecting: String? = null,
    val error: Pair<String, String?>? = null,
)

/** Ekran startowy: sparowane kalkulatory, dodanie nowego, tryb demo. */
@Composable
fun DevicesScreen(
    s: DevicesState,
    onConnect: (KnownCalculator) -> Unit,
    onAdd: () -> Unit,
    onDemo: () -> Unit,
    onAbout: () -> Unit,
    onCancel: () -> Unit,
    snackbar: SnackbarHostState? = null,
) {
    KmScaffold(
        stringResource(R.string.app_name), onBack = null, snackbar = snackbar,
        actions = { IconButton(onClick = onAbout) { Icon(Icons.Filled.Info, stringResource(R.string.about_title)) } },
    ) {
        item {
            Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(stringResource(R.string.welcome_title), style = MaterialTheme.typography.headlineMedium, color = Km.Text)
                Para(stringResource(R.string.welcome_body))
            }
        }
        s.error?.let { (code, detail) ->
            item {
                KmCard(accent = false) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Filled.Warning, null, tint = Km.Warn)
                        Text(errorText(code, detail), color = Km.Text, style = MaterialTheme.typography.bodyMedium)
                    }
                    if (code == "E_AUTH_PAIR" || code == "E_BOND") Para(stringResource(R.string.forget_device_hint))
                }
            }
        }
        val busy = s.connecting ?: s.reconnecting?.let { it to "reconnect" }
        if (busy != null) {
            item {
                KmCard(accent = true) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                        Column {
                            Text(stringResource(R.string.connecting_to, busy.first), color = Km.Text, fontWeight = FontWeight.SemiBold)
                            Text(stageText(busy.second), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    if (busy.second == "bond") Para(stringResource(R.string.pair_notification_hint))
                    SecondaryButton(stringResource(R.string.cancel), onCancel)
                }
            }
        }
        if (s.known.isNotEmpty()) {
            item { SectionLabel(stringResource(R.string.my_calculators)) }
            items(s.known, key = { it.address }) { k ->
                KmCard(onClick = { onConnect(k) }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Dot(Km.Accent)
                        Column(Modifier.weight(1f)) {
                            Text(k.name, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                            if (k.deviceId.isNotEmpty()) Text("ID ${k.deviceId}", color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(stringResource(R.string.connect), color = Km.Accent, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
        item { Column(Modifier.padding(top = 8.dp)) { PrimaryButton(stringResource(R.string.add_calculator), onAdd) } }
        item { SecondaryButton(stringResource(R.string.demo_mode), onDemo) }
        item { Para(stringResource(R.string.demo_mode_hint)) }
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

data class PairState(
    val permissionsOk: Boolean,
    val bluetoothOn: Boolean,
    val scanning: Boolean,
    val found: List<FoundItem>,
)

/** Parowanie: instrukcja (kod z OLED, ostrzeżenie „method confusion” — Z2), uprawnienia, skan. */
@Composable
fun PairScreen(
    s: PairState,
    onBack: () -> Unit,
    onGrant: () -> Unit,
    onEnableBt: () -> Unit,
    onScan: () -> Unit,
    onPick: (FoundItem) -> Unit,
) {
    KmScaffold(stringResource(R.string.pair_title), onBack = onBack) {
        item {
            KmCard {
                Text(stringResource(R.string.pair_on_calc), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                Steps(
                    listOf(
                        stringResource(R.string.pair_step1),
                        stringResource(R.string.pair_step2),
                        stringResource(R.string.pair_step3),
                    ),
                )
            }
        }
        item {
            KmCard(accent = true) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Filled.Warning, null, tint = Km.Accent)
                    Text(stringResource(R.string.pair_mitm_warning), color = Km.Text, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        when {
            !s.permissionsOk -> item {
                KmCard {
                    Para(stringResource(R.string.perm_rationale), muted = false)
                    PrimaryButton(stringResource(R.string.perm_grant), onGrant)
                }
            }
            !s.bluetoothOn -> item {
                KmCard {
                    Para(stringResource(R.string.bt_off), muted = false)
                    PrimaryButton(stringResource(R.string.bt_enable), onEnableBt)
                }
            }
            else -> {
                item {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel(stringResource(R.string.pair_found), Modifier.weight(1f))
                        if (s.scanning) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                    }
                }
                if (s.found.isEmpty()) {
                    item { Para(if (s.scanning) stringResource(R.string.pair_searching) else stringResource(R.string.pair_none)) }
                }
                items(s.found, key = { it.key }) { f ->
                    KmCard(onClick = { onPick(f) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(f.name, color = Km.Text, style = MaterialTheme.typography.titleMedium, fontSize = 18.sp)
                                Text(stringResource(R.string.signal, f.rssi), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(stringResource(R.string.pair_action), color = Km.Accent, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
                if (!s.scanning) item { SecondaryButton(stringResource(R.string.pair_scan_again), onScan) }
            }
        }
    }
}
