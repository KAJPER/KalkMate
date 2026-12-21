package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Loading
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.SectionLabel
import pl.kalkmate.proto.BleConfig
import pl.kalkmate.proto.Lang
import pl.kalkmate.proto.SettingsValues
import kotlin.math.roundToInt

data class SettingsState(val values: SettingsValues?, val langs: List<Lang>, val ble: BleConfig?)

/** Ustawienia kalkulatora (9.3) i Bluetooth (`ble.*`). Każda zmiana od razu wysyłana jako `settings.set` z jednym polem. */
@Composable
fun SettingsScreen(
    s: SettingsState,
    onBack: () -> Unit,
    onSet: (SettingsValues) -> Unit,
    onBle: (mode: String?, netPref: String?) -> Unit,
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
) {
    KmScaffold(stringResource(R.string.settings_title), onBack, snackbar, busy) {
        val v = s.values
        if (v == null) { item { Loading() }; return@KmScaffold }
        item { SectionLabel(stringResource(R.string.set_display)) }
        item {
            KmCard {
                ChoiceRow(
                    stringResource(R.string.set_language), s.langs.map { it.name }.ifEmpty { listOf("—") },
                    s.langs.indexOfFirst { it.i == v.language }.coerceAtLeast(0),
                ) { idx -> s.langs.getOrNull(idx)?.let { onSet(SettingsValues(language = it.i)) } }
                SliderRow(stringResource(R.string.set_brightness), v.brightness ?: 8, 0..15) { onSet(SettingsValues(brightness = it)) }
                SwitchRow(stringResource(R.string.set_rotate), v.rotate180 == true) { onSet(SettingsValues(rotate180 = it)) }
            }
        }
        item { SectionLabel(stringResource(R.string.set_power)) }
        item {
            KmCard {
                SwitchRow(stringResource(R.string.set_autosleep), v.autoSleep == true) { onSet(SettingsValues(autoSleep = it)) }
                if (v.autoSleep == true) {
                    ChoiceRow(stringResource(R.string.set_sleep_after), stringArrayResource(R.array.sleep_options).toList(), v.sleepMinutes ?: 2) {
                        onSet(SettingsValues(sleepMinutes = it))
                    }
                }
                ChoiceRow(stringResource(R.string.set_wifi_keep), stringArrayResource(R.array.wifi_keep_options).toList(), v.wifiKeep ?: 0) {
                    onSet(SettingsValues(wifiKeep = it))
                }
            }
        }
        item { SectionLabel(stringResource(R.string.set_ai)) }
        item {
            KmCard {
                ChoiceRow(stringResource(R.string.set_solve_mode), stringArrayResource(R.array.solve_mode_options).toList(), v.solveMode ?: 0) {
                    onSet(SettingsValues(solveMode = it))
                }
                ChoiceRow(stringResource(R.string.set_ai_effort), stringArrayResource(R.array.ai_effort_options).toList(), v.aiEffort ?: 0) {
                    onSet(SettingsValues(aiEffort = it))
                }
            }
        }
        item { SectionLabel(stringResource(R.string.set_camera)) }
        item {
            KmCard {
                ChoiceRow(stringResource(R.string.set_cam_wb), stringArrayResource(R.array.cam_wb_options).toList(), v.camWbMode ?: 0) {
                    onSet(SettingsValues(camWbMode = it))
                }
                SliderRow(stringResource(R.string.set_cam_brightness), v.camBrightness ?: 0, -2..2) { onSet(SettingsValues(camBrightness = it)) }
                ChoiceRow(stringResource(R.string.set_cam_model), stringArrayResource(R.array.cam_model_options).toList(), v.camModel ?: 0) {
                    onSet(SettingsValues(camModel = it))
                }
            }
        }
        item { SectionLabel(stringResource(R.string.set_updates)) }
        item {
            KmCard {
                SwitchRow(stringResource(R.string.set_beta), v.otaBeta == 1) { onSet(SettingsValues(otaBeta = if (it) 1 else 0)) }
                Para(stringResource(R.string.set_beta_hint))
            }
        }
        s.ble?.let { b ->
            item { SectionLabel(stringResource(R.string.set_bluetooth)) }
            item {
                KmCard {
                    ChoiceRow(stringResource(R.string.set_ble_mode), stringArrayResource(R.array.ble_mode_options).toList(), BleConfig.MODES.indexOf(b.mode).coerceAtLeast(0)) {
                        onBle(BleConfig.MODES[it], null)
                    }
                    if (b.mode == "off") Para(stringResource(R.string.set_ble_off_hint))
                    if (b.mode == "always") Para(stringResource(R.string.set_ble_always_hint))
                    ChoiceRow(stringResource(R.string.set_net_pref), stringArrayResource(R.array.net_pref_options).toList(), BleConfig.NET_PREFS.indexOf(b.netPref).coerceAtLeast(0)) {
                        onBle(null, BleConfig.NET_PREFS[it])
                    }
                }
            }
        }
    }
}

@Composable
fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onChange(!checked) }.padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Km.Text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Switch(
            checked, onChange,
            colors = SwitchDefaults.colors(checkedTrackColor = Km.Accent, checkedThumbColor = Km.OnAccent),
        )
    }
}

@Composable
fun SliderRow(label: String, value: Int, range: IntRange, onDone: (Int) -> Unit) {
    var pos by remember(value) { mutableFloatStateOf(value.toFloat()) }
    Column {
        Row {
            Text(label, color = Km.Text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Text(pos.roundToInt().toString(), color = Km.Accent, style = MaterialTheme.typography.bodyLarge)
        }
        Slider(
            value = pos, onValueChange = { pos = it }, valueRange = range.first.toFloat()..range.last.toFloat(),
            steps = (range.last - range.first - 1).coerceAtLeast(0),
            onValueChangeFinished = { onDone(pos.roundToInt()) },
            colors = SliderDefaults.colors(thumbColor = Km.Accent, activeTrackColor = Km.Accent, inactiveTrackColor = Km.Line),
        )
    }
}

@Composable
fun ChoiceRow(label: String, options: List<String>, selected: Int, onPick: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().clickable { open = true }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Km.Text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Text(options.getOrElse(selected) { "—" }, color = Km.Accent, style = MaterialTheme.typography.bodyLarge)
    }
    if (open) {
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text(label) },
            text = {
                Column {
                    options.forEachIndexed { i, o ->
                        Row(Modifier.fillMaxWidth().clickable { open = false; if (i != selected) onPick(i) }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            RadioButton(i == selected, { open = false; if (i != selected) onPick(i) })
                            Text(o, color = Km.Text)
                        }
                    }
                }
            },
            confirmButton = { TextButton({ open = false }) { Text(stringResource(R.string.cancel)) } },
            containerColor = Km.Surface2,
        )
    }
}
