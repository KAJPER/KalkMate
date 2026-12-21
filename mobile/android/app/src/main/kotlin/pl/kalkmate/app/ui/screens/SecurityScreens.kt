package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Loading
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.Pill
import pl.kalkmate.app.ui.theme.SectionLabel
import pl.kalkmate.proto.BondList
import pl.kalkmate.proto.Keys

/** Etap zmiany kodu/klawisza: czekamy na potwierdzenie na klawiaturze kalkulatora (9.4). */
enum class SecStep { Form, WaitingAiCode, WaitingPanic }

@Composable
fun SecurityScreen(
    step: SecStep,
    onBack: () -> Unit,
    onChangeCode: (current: String, new: String) -> Unit,
    onChangePanic: (current: String, key: String) -> Unit,
    hasStoredCode: Boolean,
    onForgetStored: () -> Unit,
    snackbar: SnackbarHostState? = null,
) {
    var current by remember { mutableStateOf("") }
    var new1 by remember { mutableStateOf("") }
    var new2 by remember { mutableStateOf("") }
    var key by remember { mutableIntStateOf(Keys.PANIC_ALLOWED.indexOf("MU")) }
    KmScaffold(stringResource(R.string.security_title), onBack, snackbar) {
        if (step != SecStep.Form) {
            item {
                KmCard(accent = true) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                        Text(stringResource(R.string.sec_on_calc), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                    }
                    Para(
                        if (step == SecStep.WaitingAiCode) stringResource(R.string.sec_type_new_code)
                        else stringResource(R.string.sec_press_panic, panicLabel(Keys.PANIC_ALLOWED[key])),
                        muted = false,
                    )
                    Para(stringResource(R.string.sec_cancel_hint))
                }
            }
            return@KmScaffold
        }
        item { Para(stringResource(R.string.sec_intro)) }
        item {
            CodeField(current, { current = it }, stringResource(R.string.sec_current_code))
        }
        item { SectionLabel(stringResource(R.string.sec_change_code)) }
        item {
            KmCard {
                CodeField(new1, { new1 = it }, stringResource(R.string.sec_new_code))
                CodeField(new2, { new2 = it }, stringResource(R.string.sec_new_code_again))
                if (new2.isNotEmpty() && new1 != new2) Text(stringResource(R.string.sec_codes_differ), color = Km.Danger, style = MaterialTheme.typography.bodyMedium)
                Para(stringResource(R.string.sec_code_hint))
                PrimaryButton(
                    stringResource(R.string.sec_change_code), { onChangeCode(current, new1) },
                    enabled = Keys.isValidAiCode(current) && Keys.isValidAiCode(new1) && new1 == new2,
                )
            }
        }
        item { SectionLabel(stringResource(R.string.sec_panic)) }
        item {
            KmCard {
                Para(stringResource(R.string.sec_panic_hint))
                ChoiceRow(stringResource(R.string.sec_panic_key), Keys.PANIC_ALLOWED.map { panicLabel(it) }, key) { key = it }
                SecondaryButton(stringResource(R.string.sec_panic_save), { onChangePanic(current, Keys.PANIC_ALLOWED[key]) }, enabled = Keys.isValidAiCode(current))
            }
        }
        if (hasStoredCode) {
            item {
                KmCard {
                    Para(stringResource(R.string.sec_stored_code))
                    TextButton(onForgetStored) { Text(stringResource(R.string.sec_forget_stored), color = Km.Accent) }
                }
            }
        }
    }
}

/** Etykieta klawisza z kalkulatora (KalkKey). */
fun panicLabel(k: String) = when (k) {
    "MUL" -> "×"; "DIV" -> "÷"; "MPLUS" -> "M+"; "MMINUS" -> "M−"; "MR" -> "MR"; "MC" -> "MC"
    "SQRT" -> "√"; "PERCENT" -> "%"; "MU" -> "MU"; else -> k
}

@Composable
private fun CodeField(v: String, onChange: (String) -> Unit, label: String) {
    OutlinedTextField(
        v, { s -> onChange(s.filter { it.isDigit() }.take(11)) }, label = { Text(label) }, singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** Sparowane telefony (9.6). Usunięcie własnego bondu → rozłączenie i instrukcja „Zapomnij urządzenie”. */
@Composable
fun PhonesScreen(
    bonds: BondList?,
    onBack: () -> Unit,
    onRemove: (id: String, self: Boolean) -> Unit,
    onBtSettings: () -> Unit,
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
) {
    var confirm by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    KmScaffold(stringResource(R.string.phones_title), onBack, snackbar, busy) {
        if (bonds == null) { item { Loading() }; return@KmScaffold }
        item { SectionLabel(stringResource(R.string.phones_count, bonds.bonds.size, bonds.max)) }
        items(bonds.bonds, key = { it.id }) { b ->
            KmCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(b.name.ifEmpty { b.id }, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                            if (b.self) Pill(stringResource(R.string.phones_this))
                        }
                        if (b.lastSeen > 0) Text(stringResource(R.string.phones_last_seen, fmtDate(b.lastSeen)), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                    }
                    IconButton(onClick = { confirm = b.id to b.self }) { Icon(Icons.Filled.Delete, stringResource(R.string.remove), tint = Km.Muted) }
                }
            }
        }
        item { Para(stringResource(R.string.phones_hint)) }
        item { SecondaryButton(stringResource(R.string.open_bt_settings), onBtSettings) }
    }
    confirm?.let { (id, self) ->
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(stringResource(R.string.phones_remove_q)) },
            text = { Text(if (self) stringResource(R.string.phones_remove_self) else stringResource(R.string.phones_remove_other)) },
            confirmButton = { TextButton({ confirm = null; onRemove(id, self) }) { Text(stringResource(R.string.remove), color = Km.Danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text(stringResource(R.string.cancel)) } },
            containerColor = Km.Surface2,
        )
    }
}

fun fmtDate(unix: Long): String =
    java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.MEDIUM, java.text.DateFormat.SHORT).format(java.util.Date(unix * 1000))
