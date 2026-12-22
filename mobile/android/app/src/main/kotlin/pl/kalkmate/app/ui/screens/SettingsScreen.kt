package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.account.Section
import pl.kalkmate.app.ui.theme.*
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
    busy: Boolean = false,
) {
    KmScaffold(stringResource(R.string.calc_settings_title), onBack, busy = busy) {
        val v = s.values
        if (v == null) { item { Loading() }; return@KmScaffold }
        item {
            Section(R.string.set_display) {
                ChoiceRow(
                    stringResource(R.string.set_language), s.langs.map { it.name }.ifEmpty { listOf("—") },
                    s.langs.indexOfFirst { it.i == v.language }.coerceAtLeast(0),
                ) { idx -> s.langs.getOrNull(idx)?.let { onSet(SettingsValues(language = it.i)) } }
                SliderRow(stringResource(R.string.set_brightness), v.brightness ?: 8, 0..15) { onSet(SettingsValues(brightness = it)) }
                SwitchRow(stringResource(R.string.set_rotate), v.rotate180 == true) { onSet(SettingsValues(rotate180 = it)) }
            }
        }
        item {
            Section(R.string.set_power) {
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
        item {
            Section(R.string.set_ai) {
                ChoiceRow(stringResource(R.string.set_solve_mode), stringArrayResource(R.array.solve_mode_options).toList(), v.solveMode ?: 0) {
                    onSet(SettingsValues(solveMode = it))
                }
                ChoiceRow(stringResource(R.string.set_ai_effort), stringArrayResource(R.array.ai_effort_options).toList(), v.aiEffort ?: 0) {
                    onSet(SettingsValues(aiEffort = it))
                }
            }
        }
        item {
            Section(R.string.set_camera) {
                ChoiceRow(stringResource(R.string.set_cam_wb), stringArrayResource(R.array.cam_wb_options).toList(), v.camWbMode ?: 0) {
                    onSet(SettingsValues(camWbMode = it))
                }
                SliderRow(stringResource(R.string.set_cam_brightness), v.camBrightness ?: 0, -2..2) { onSet(SettingsValues(camBrightness = it)) }
                ChoiceRow(stringResource(R.string.set_cam_model), stringArrayResource(R.array.cam_model_options).toList(), v.camModel ?: 0) {
                    onSet(SettingsValues(camModel = it))
                }
            }
        }
        item {
            Section(R.string.set_updates) {
                SwitchRow(stringResource(R.string.set_beta), v.otaBeta == 1) { onSet(SettingsValues(otaBeta = if (it) 1 else 0)) }
                GroupNote(stringResource(R.string.set_beta_hint))
            }
        }
        s.ble?.let { b ->
            item {
                Section(R.string.set_bluetooth) {
                    ChoiceRow(stringResource(R.string.set_ble_mode), stringArrayResource(R.array.ble_mode_options).toList(), BleConfig.MODES.indexOf(b.mode).coerceAtLeast(0)) {
                        onBle(BleConfig.MODES[it], null)
                    }
                    if (b.mode == "off") GroupNote(stringResource(R.string.set_ble_off_hint))
                    if (b.mode == "always") GroupNote(stringResource(R.string.set_ble_always_hint))
                    ChoiceRow(stringResource(R.string.set_net_pref), stringArrayResource(R.array.net_pref_options).toList(), BleConfig.NET_PREFS.indexOf(b.netPref).coerceAtLeast(0)) {
                        onBle(null, BleConfig.NET_PREFS[it])
                    }
                }
            }
        }
    }
}

/** Zakładka „Ustawienia”: kalkulator, bezpieczeństwo i aplikacja. */
@Composable
fun SettingsHomeScreen(connected: Boolean, locked: Boolean, onOpen: (Screen) -> Unit, onGo: () -> Unit) {
    val ready = connected && !locked
    KmScaffold(stringResource(R.string.tab_settings), null) {
        if (!ready) item {
            Banner(stringResource(if (connected) R.string.settings_need_unlock else R.string.settings_need_connect), Km.Accent, if (connected) R.drawable.ic_lock else R.drawable.ic_info) {
                LinkButton(stringResource(R.string.need_go), onGo)
            }
        }
        val row = @Composable { t: Int, sub: Int, ic: Int, sc: Screen ->
            val open = { onOpen(sc) }
            KmRow(
                stringResource(t), ic, stringResource(sub), tint = if (ready) Km.Accent else Km.Muted, titleColor = if (ready) Km.Text else Km.Muted,
                onClick = if (ready) open else null, trailing = if (ready) null else ({ KmIcon(R.drawable.ic_lock, null, size = 18.dp) }),
            )
        }
        item {
            Section(R.string.section_calculator) {
                row(R.string.calc_settings_title, R.string.settings_sub, R.drawable.ic_tune, Screen.Settings); RowDivider()
                row(R.string.wifi_title, R.string.wifi_sub, R.drawable.ic_wifi, Screen.Wifi); RowDivider()
                row(R.string.update_title, R.string.update_settings_sub, R.drawable.ic_system_update, Screen.Update)
            }
        }
        item {
            Section(R.string.section_security) {
                row(R.string.security_title, R.string.security_sub, R.drawable.ic_shield, Screen.Security); RowDivider()
                row(R.string.phones_title, R.string.phones_sub, R.drawable.ic_smartphone, Screen.Phones)
            }
        }
        item {
            Section(R.string.section_app) {
                KmRow(stringResource(R.string.about_title), R.drawable.ic_info, stringResource(R.string.about_sub), onClick = { onOpen(Screen.About) })
            }
        }
    }
}

@Composable
fun GroupNote(text: String) = Text(text, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp), color = Km.Muted, style = MaterialTheme.typography.bodySmall)

@Composable
fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) = ToggleRow(label, checked, onChange)

@Composable
fun SliderRow(label: String, value: Int, range: IntRange, onDone: (Int) -> Unit) {
    var pos by remember(value) { mutableFloatStateOf(value.toFloat()) }
    Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
        Row {
            Text(label, Modifier.weight(1f), color = Km.Text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
            Text(pos.roundToInt().toString(), color = Km.Accent, style = MaterialTheme.typography.titleMedium)
        }
        Slider(
            value = pos, onValueChange = { pos = it }, valueRange = range.first.toFloat()..range.last.toFloat(),
            modifier = Modifier.semantics { contentDescription = label; stateDescription = pos.roundToInt().toString() },
            steps = (range.last - range.first - 1).coerceAtLeast(0),
            onValueChangeFinished = { onDone(pos.roundToInt()) },
            colors = SliderDefaults.colors(thumbColor = Km.Accent, activeTrackColor = Km.Accent, inactiveTrackColor = Km.CardHigh, activeTickColor = androidx.compose.ui.graphics.Color.Transparent, inactiveTickColor = androidx.compose.ui.graphics.Color.Transparent),
        )
    }
}

/** Wybór z listy: wartość po prawej (albo pod etykietą przy dużej czcionce), lista w oknie. */
@Composable
fun ChoiceRow(label: String, options: List<String>, selected: Int, inset: Dp = 16.dp, onPick: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val value = options.getOrElse(selected) { "—" }
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button) { open = true }.heightIn(min = 56.dp).padding(horizontal = inset, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, color = Km.Text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
            if (bigFont()) Text(value, color = Km.Accent, style = MaterialTheme.typography.bodyLarge)
        }
        if (!bigFont()) Text(value, Modifier.widthIn(max = 170.dp), color = Km.Accent, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.End)
        Chevron()
    }
    if (open) {
        AlertDialog(
            onDismissRequest = { open = false }, containerColor = Km.Card,
            title = { Text(label) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                    options.forEachIndexed { i, o ->
                        Row(
                            Modifier.fillMaxWidth().selectable(i == selected, role = Role.RadioButton) { open = false; if (i != selected) onPick(i) }.heightIn(min = 48.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            RadioButton(i == selected, null)
                            Text(o, color = Km.Text, style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
            },
            confirmButton = { TextButton({ open = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}
