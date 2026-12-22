package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*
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
) {
    var current by remember { mutableStateOf("") }
    var new1 by remember { mutableStateOf("") }
    var new2 by remember { mutableStateOf("") }
    var key by remember { mutableIntStateOf(Keys.PANIC_ALLOWED.indexOf("MU")) }
    KmScaffold(stringResource(R.string.security_title), onBack) {
        if (step != SecStep.Form) {
            item {
                HeroCard {
                    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        CalculatorDrawing(Modifier.widthIn(max = 250.dp), keyRows = 2) {
                            Column {
                                OledText(stringResource(if (step == SecStep.WaitingAiCode) R.string.oled_new_code else R.string.oled_press_key), 12.sp, dim = true)
                                OledText(if (step == SecStep.WaitingAiCode) "_" else panicLabel(Keys.PANIC_ALLOWED[key]), 20.sp, bold = true)
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Dot(Km.Warn, pulsing = true)
                            Text(stringResource(R.string.sec_on_calc), Modifier.semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.titleLarge)
                        }
                        Text(
                            if (step == SecStep.WaitingAiCode) stringResource(R.string.sec_type_new_code) else stringResource(R.string.sec_press_panic, panicLabel(Keys.PANIC_ALLOWED[key])),
                            color = Km.Text, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center,
                        )
                        Para(stringResource(R.string.sec_cancel_hint))
                    }
                }
            }
            return@KmScaffold
        }
        item {
            KmCard(padding = 18.dp, spacing = 12.dp) {
                Para(stringResource(R.string.sec_intro))
                CodeField(current, { current = it }, stringResource(R.string.sec_current_code))
            }
        }
        item {
            KmCard(padding = 18.dp, spacing = 12.dp) {
                CardHeader(R.drawable.ic_pin, stringResource(R.string.sec_change_code))
                CodeField(new1, { new1 = it }, stringResource(R.string.sec_new_code))
                CodeField(new2, { new2 = it }, stringResource(R.string.sec_new_code_again), error = if (new2.isNotEmpty() && new1 != new2) stringResource(R.string.sec_codes_differ) else null)
                Para(stringResource(R.string.sec_code_hint))
                PrimaryButton(
                    stringResource(R.string.sec_change_code), { onChangeCode(current, new1) },
                    enabled = Keys.isValidAiCode(current) && Keys.isValidAiCode(new1) && new1 == new2,
                )
            }
        }
        item {
            KmCard(padding = 18.dp, spacing = 12.dp) {
                CardHeader(R.drawable.ic_warning, stringResource(R.string.sec_panic))
                Para(stringResource(R.string.sec_panic_hint))
                ChoiceRow(stringResource(R.string.sec_panic_key), Keys.PANIC_ALLOWED.map { panicLabel(it) }, key, inset = 0.dp) { key = it }
                SecondaryButton(stringResource(R.string.sec_panic_save), { onChangePanic(current, Keys.PANIC_ALLOWED[key]) }, enabled = Keys.isValidAiCode(current))
            }
        }
        if (hasStoredCode) {
            item {
                KmCard(padding = 18.dp, spacing = 12.dp) {
                    CardHeader(R.drawable.ic_fingerprint, stringResource(R.string.sec_stored_title))
                    Para(stringResource(R.string.sec_stored_code))
                    SecondaryButton(stringResource(R.string.sec_forget_stored), onForgetStored, danger = true)
                }
            }
        }
    }
}

/** Etykieta klawisza z kalkulatora (KalkKey). */
fun panicLabel(k: String) = when (k) {
    "MUL" -> "×"; "DIV" -> "÷"; "MPLUS" -> "M+"; "MMINUS" -> "M−"; "SQRT" -> "√"; "PERCENT" -> "%"
    else -> k
}

@Composable
private fun CodeField(v: String, onChange: (String) -> Unit, label: String, error: String? = null) =
    KmField(v, { s -> onChange(s.filter { it.isDigit() }.take(11)) }, label, secret = true, keyboard = KeyboardType.NumberPassword, ime = ImeAction.Next, error = error)

/** Sparowane telefony (9.6). Usunięcie własnego bondu → rozłączenie i instrukcja „Zapomnij urządzenie”. */
@Composable
fun PhonesScreen(bonds: BondList?, onBack: () -> Unit, onRemove: (id: String, self: Boolean) -> Unit, onBtSettings: () -> Unit, busy: Boolean = false) {
    var confirm by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    KmScaffold(stringResource(R.string.phones_title), onBack, busy = busy) {
        if (bonds == null) { item { Loading() }; return@KmScaffold }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.phones_count, bonds.bonds.size, bonds.max))
                KmGroup {
                    bonds.bonds.forEachIndexed { i, b ->
                        if (i > 0) RowDivider()
                        val name = b.name.ifEmpty { b.id }
                        KmRow(
                            name, R.drawable.ic_smartphone,
                            listOfNotNull(if (b.self) stringResource(R.string.phones_this) else null, if (b.lastSeen > 0) stringResource(R.string.phones_last_seen, fmtDate(b.lastSeen)) else null).joinToString("\n"),
                        ) {
                            IconButton({ confirm = b.id to b.self }) { KmIcon(R.drawable.ic_delete, stringResource(R.string.phones_remove_a11y, name), size = 22.dp) }
                        }
                    }
                }
            }
        }
        item { Footnote(stringResource(R.string.phones_hint)) }
        item { SecondaryButton(stringResource(R.string.open_bt_settings), onBtSettings, icon = R.drawable.ic_bluetooth) }
    }
    confirm?.let { (id, self) ->
        AlertDialog(
            onDismissRequest = { confirm = null }, containerColor = Km.Card,
            title = { Text(stringResource(R.string.phones_remove_q)) },
            text = { Text(stringResource(if (self) R.string.phones_remove_self else R.string.phones_remove_other)) },
            confirmButton = { TextButton({ confirm = null; onRemove(id, self) }) { Text(stringResource(R.string.remove), color = Km.Danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

fun fmtDate(unix: Long): String =
    java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.MEDIUM, java.text.DateFormat.SHORT).format(java.util.Date(unix * 1000))
