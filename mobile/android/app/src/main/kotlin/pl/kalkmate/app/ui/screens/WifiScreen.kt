package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.EmptyHint
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Loading
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.Pill
import pl.kalkmate.app.ui.theme.SectionLabel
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
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
) {
    var addFor by remember { mutableStateOf<String?>(null) }
    KmScaffold(stringResource(R.string.wifi_title), onBack, snackbar, busy) {
        item { SectionLabel(stringResource(R.string.wifi_saved, s.saved?.nets?.size ?: 0, s.saved?.max ?: 8)) }
        val saved = s.saved
        if (saved == null) item { Loading() }
        else if (saved.nets.isEmpty()) item { EmptyHint(stringResource(R.string.wifi_none_saved)) }
        else items(saved.nets, key = { "s${it.idx}" }) { n ->
            KmCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(n.ssid, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                        if (n.idx == 0) Text(stringResource(R.string.wifi_last_used), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                    }
                    IconButton(onClick = { onForget(n.idx) }) { Icon(Icons.Filled.Delete, stringResource(R.string.wifi_forget), tint = Km.Muted) }
                }
            }
        }
        item { SectionLabel(stringResource(R.string.wifi_nearby)) }
        if (s.scan == null && !s.scanning) item { Para(stringResource(R.string.wifi_scan_hint)) }
        if (s.scanning) item { Loading() }
        s.scan?.let { aps ->
            items(aps, key = { "a${it.ssid}" }) { ap ->
                KmCard(onClick = { addFor = ap.ssid }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(ap.ssid, color = Km.Text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        if (ap.saved) Pill(stringResource(R.string.wifi_saved_badge))
                        if (ap.auth != "open") Icon(Icons.Filled.Lock, null, tint = Km.Muted)
                        Text(signalBars(ap.rssi), color = Km.Accent)
                    }
                }
            }
        }
        item { PrimaryButton(stringResource(R.string.wifi_scan), onScan, enabled = !s.scanning) }
        item { SecondaryButton(stringResource(R.string.wifi_add_manual), { addFor = "" }) }
    }
    addFor?.let { ssid0 ->
        AddWifiDialog(ssid0, onDismiss = { addFor = null }) { ssid, pass, test -> addFor = null; onAdd(ssid, pass, test) }
    }
}

fun signalBars(rssi: Int) = when {
    rssi >= -55 -> "▂▄▆█"
    rssi >= -67 -> "▂▄▆"
    rssi >= -78 -> "▂▄"
    else -> "▂"
}

@Composable
private fun AddWifiDialog(ssid0: String, onDismiss: () -> Unit, onOk: (String, String, Boolean) -> Unit) {
    var ssid by remember { mutableStateOf(ssid0) }
    var pass by remember { mutableStateOf("") }
    var test by remember { mutableStateOf(true) }
    val bad = WifiRules.invalidField(ssid, pass)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.wifi_add_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(ssid, { ssid = it }, label = { Text("SSID") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    pass, { pass = it }, label = { Text(stringResource(R.string.wifi_password)) }, singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    isError = bad == "pass" && pass.isNotEmpty(),
                    supportingText = { Text(stringResource(R.string.wifi_password_rules)) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(test, { test = it })
                    Text(stringResource(R.string.wifi_test), color = Km.Muted)
                }
            }
        },
        confirmButton = { TextButton({ onOk(ssid, pass, test) }, enabled = bad == null) { Text(stringResource(R.string.save)) } },
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel)) } },
        containerColor = Km.Surface2,
    )
}
