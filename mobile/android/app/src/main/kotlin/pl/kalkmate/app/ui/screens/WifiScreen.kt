package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*
import pl.kalkmate.proto.WifiAp
import pl.kalkmate.proto.WifiList
import pl.kalkmate.proto.WifiRules

data class WifiState(val saved: WifiList?, val scan: List<WifiAp>?, val scanning: Boolean)

/** Sieci Wi-Fi kalkulatora (9.5). Hasła są tylko do zapisu — kalkulator nigdy ich nie zwraca. */
@Composable
fun WifiScreen(
    s: WifiState,
    onBack: () -> Unit,
    onScan: () -> Unit,
    onAdd: (ssid: String, pass: String, test: Boolean) -> Unit,
    onForget: (Int) -> Unit,
    busy: Boolean = false,
) {
    var addFor by remember { mutableStateOf<WifiAp?>(null) }
    KmScaffold(stringResource(R.string.wifi_title), onBack, busy = busy) {
        val saved = s.saved
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(if (saved == null) stringResource(R.string.wifi_saved_title) else stringResource(R.string.wifi_saved, saved.nets.size, saved.max))
                if (saved == null) Loading() else KmGroup {
                    if (saved.nets.isEmpty()) KmRow(stringResource(R.string.wifi_none_saved), R.drawable.ic_wifi, tint = Km.Muted)
                    saved.nets.forEachIndexed { i, n ->
                        if (i > 0) RowDivider()
                        KmRow(n.ssid, R.drawable.ic_wifi, if (n.idx == 0) stringResource(R.string.wifi_last_used) else null) {
                            IconButton({ onForget(n.idx) }) { KmIcon(R.drawable.ic_delete, stringResource(R.string.wifi_forget_a11y, n.ssid), size = 22.dp) }
                        }
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.wifi_nearby))
                when {
                    s.scanning -> Loading()
                    s.scan == null -> Footnote(stringResource(R.string.wifi_scan_hint))
                    else -> KmGroup {
                        if (s.scan.isEmpty()) KmRow(stringResource(R.string.wifi_none_found), R.drawable.ic_wifi, tint = Km.Muted)
                        s.scan.forEachIndexed { i, ap ->
                            if (i > 0) RowDivider(16.dp)
                            val strength = stringResource(R.string.signal_a11y, signalLevel(ap.rssi))
                            KmRow(ap.ssid, subtitle = listOfNotNull(stringResource(if (ap.auth == "open") R.string.wifi_open else R.string.wifi_secured), if (ap.saved) stringResource(R.string.wifi_saved_badge) else null).joinToString(" · "), onClick = { addFor = ap }) {
                                SignalBars(signalLevel(ap.rssi), Modifier.clearAndSetSemantics { contentDescription = strength })
                            }
                        }
                    }
                }
            }
        }
        item { PrimaryButton(stringResource(R.string.wifi_scan), onScan, enabled = !s.scanning, icon = R.drawable.ic_search) }
        item { SecondaryButton(stringResource(R.string.wifi_add_manual), { addFor = WifiAp("", 0) }, icon = R.drawable.ic_add) }
    }
    addFor?.let { ap -> AddWifiDialog(ap, onDismiss = { addFor = null }) { ssid, pass, test -> addFor = null; onAdd(ssid, pass, test) } }
}

@Composable
private fun AddWifiDialog(ap: WifiAp, onDismiss: () -> Unit, onOk: (String, String, Boolean) -> Unit) {
    var ssid by remember { mutableStateOf(ap.ssid) }
    var pass by remember { mutableStateOf("") }
    var test by remember { mutableStateOf(true) }
    val bad = WifiRules.invalidField(ssid, pass)
    // Sieć z hasłem bez wpisanego hasła zapisałaby się jako otwarta.
    val missing = ap.ssid.isNotEmpty() && ap.auth != "open" && pass.isEmpty()
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = Km.Card,
        title = { Text(stringResource(R.string.wifi_add_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                KmField(ssid, { ssid = it }, stringResource(R.string.wifi_ssid))
                KmField(
                    pass, { pass = it }, stringResource(R.string.wifi_password), secret = true, keyboard = KeyboardType.Password, ime = ImeAction.Done, onIme = {},
                    error = if (bad == "pass" && pass.isNotEmpty()) stringResource(R.string.wifi_password_rules) else null,
                )
                Footnote(stringResource(R.string.wifi_password_rules))
                ToggleRow(stringResource(R.string.wifi_test), test, { test = it })
            }
        },
        confirmButton = { TextButton({ onOk(ssid, pass, test) }, enabled = bad == null && !missing) { Text(stringResource(R.string.save)) } },
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}
