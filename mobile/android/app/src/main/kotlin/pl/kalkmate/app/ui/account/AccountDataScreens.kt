package pl.kalkmate.app.ui.account

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.*
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

// ---------- kalkulatory na koncie ----------

data class AccountDevicesState(
    val load: Load<DevicesResponse>,
    /** Device ID kalkulatora połączonego teraz przez Bluetooth. */
    val connected: String? = null,
    val connectedName: String? = null,
    val email: String = "",
    val busy: Boolean = false,
    val assignError: AccountException? = null,
    val assigning: Boolean = false,
)

@Composable
fun AccountDevicesScreen(
    s: AccountDevicesState, onBack: () -> Unit, onReload: () -> Unit, onUnassign: (AccountDevice) -> Unit,
    onAssignOpen: (Boolean) -> Unit, onAssign: (aiCode: String) -> Unit,
) {
    var confirm by remember { mutableStateOf<AccountDevice?>(null) }
    val conn = s.connected?.let(::normalizedDeviceId)
    KmScaffold(stringResource(R.string.acc_devices), onBack, busy = s.busy, refreshing = s.load.loading && s.load.value != null, onRefresh = onReload) {
        loadHeader(s.load, onReload)
        val d = s.load.value ?: return@KmScaffold
        if (d.devices.isEmpty()) item { EmptyState(R.drawable.ic_calculate, stringResource(R.string.acc_devices_empty)) }
        items(d.devices, key = { it.deviceId }) { dev ->
            KmCard {
                CardHeader(R.drawable.ic_calculate, "KalkMate-" + normalizedDeviceId(dev.deviceId).takeLast(4)) {
                    if (conn == normalizedDeviceId(dev.deviceId)) Pill(stringResource(R.string.connected), Km.Ok)
                }
                InfoRow("Device ID", dev.deviceId, mono = true)
                dev.firmwareVersion?.let { InfoRow(stringResource(R.string.fw_version), "v$it") }
                InfoRow(stringResource(R.string.acc_last_online), AccountFormat.date(dev.lastSeen, time = true))
                LinkButton(stringResource(R.string.acc_unassign), { confirm = dev }, icon = R.drawable.ic_link_off, color = Km.Danger)
            }
        }
        if (conn != null && d.devices.none { normalizedDeviceId(it.deviceId) == conn }) {
            item { SecondaryButton(stringResource(R.string.acc_assign_this, s.connectedName ?: s.connected), { onAssignOpen(true) }, icon = R.drawable.ic_link) }
        }
        item { Footnote(stringResource(R.string.acc_devices_hint)) }
        d.license?.let { lic ->
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SectionLabel(stringResource(R.string.acc_license))
                    KmCard {
                        InfoRow(stringResource(R.string.acc_license_code), lic.code, mono = true)
                        InfoRow(stringResource(R.string.acc_license_active), AccountFormat.date(lic.activatedAt), Km.Ok)
                    }
                }
            }
        }
    }
    confirm?.let { dev ->
        AlertDialog(
            onDismissRequest = { confirm = null }, containerColor = Km.Card,
            title = { Text(stringResource(R.string.acc_unassign_q)) }, text = { Text(stringResource(R.string.acc_unassign_info)) },
            confirmButton = { TextButton({ confirm = null; onUnassign(dev) }) { Text(stringResource(R.string.acc_unassign), color = Km.Danger) } },
            dismissButton = { TextButton({ confirm = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    if (s.assigning) AssignDialog(s.connectedName ?: "KalkMate", s.email, s.busy, s.assignError, { onAssignOpen(false) }, onAssign)
}

/** Przypisanie kalkulatora do konta — kod AI jest dowodem posiadania, jak na www. */
@Composable
fun AssignDialog(name: String, email: String, busy: Boolean, error: AccountException?, onDismiss: () -> Unit, onAssign: (String) -> Unit) {
    var code by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = Km.Card,
        icon = { KmIcon(R.drawable.ic_link, null, tint = Km.Accent) },
        title = { Text(stringResource(R.string.acc_assign_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.acc_assign_info, name, email))
                KmField(code, { c -> code = c.filter { it.isDigit() }.take(11) }, stringResource(R.string.ai_code), secret = true, keyboard = KeyboardType.NumberPassword, ime = ImeAction.Done, onIme = { if (code.length >= 4) onAssign(code) })
                if (error != null) Banner(accountError(error))
                Text(stringResource(R.string.acc_assign_factory), color = Km.Muted, style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton({ onAssign(code) }, enabled = code.length >= 4 && !busy) { Text(stringResource(R.string.acc_assign)) } },
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

// ---------- tokeny AI ----------

/** Saldo, zużycie i doładowania. Wyłącznie informacja: bez zakupu w aplikacji i bez odnośników do niego. */
@Composable
fun TokensScreen(l: Load<TokensInfo>, balance: Long, onBack: () -> Unit, onReload: () -> Unit) {
    KmScaffold(stringResource(R.string.acc_tokens), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        val i = l.value
        item { TokenBalanceCard(i?.balance ?: balance, i?.estimatedTasks, low = i?.minForAi != null && i.balance < i.minForAi) }
        item { Footnote(stringResource(R.string.tokens_hint)) }
        loadHeader(l, onReload)
        if (i == null) return@KmScaffold
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.tokens_usage, i.usageDays))
                KmCard(spacing = 12.dp) {
                    if (i.usage.isEmpty()) Para(stringResource(R.string.tokens_no_usage))
                    val max = i.usage.maxOfOrNull { it.solves }?.coerceAtLeast(1) ?: 1
                    i.usage.forEach { UsageRow(it, max) }
                    if (i.usage.isNotEmpty()) InfoRow(stringResource(R.string.tokens_total), "${i.solvesInPeriod}", Km.Accent)
                }
            }
        }
        item {
            Section(R.string.tokens_credits) {
                if (i.credits.isEmpty() && i.referralTokens == 0L) Para(stringResource(R.string.tokens_no_credits), modifier = Modifier.padding(16.dp))
                val rows = i.credits.map { Triple(creditLabel(it.kind), AccountFormat.date(it.at), it.tokens) } +
                    if (i.referralTokens > 0) listOf(Triple(stringResource(R.string.credit_referral), null, i.referralTokens)) else emptyList()
                rows.forEachIndexed { n, (title, date, tokens) ->
                    if (n > 0) RowDivider(14.dp)
                    AmountRow(title, date, "+" + AccountFormat.tokens(tokens), Km.Ok)
                }
            }
        }
    }
}

/** Wiersz „opis | kwota”; przy dużej czcionce kwota pod opisem. */
@Composable
fun AmountRow(title: String, subtitle: String?, amount: String, color: androidx.compose.ui.graphics.Color = Km.Text, note: String? = null, noteColor: androidx.compose.ui.graphics.Color = Km.Muted) {
    val left = @Composable { m: Modifier ->
        Column(m) {
            Text(title, color = Km.Text, style = MaterialTheme.typography.bodyLarge)
            if (subtitle != null) Text(subtitle, color = Km.Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
    val right = @Composable { al: Alignment.Horizontal ->
        Column(horizontalAlignment = al) {
            Text(amount, color = color, style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"))
            if (note != null) Text(note, color = noteColor, style = MaterialTheme.typography.bodySmall)
        }
    }
    val pad = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)
    if (bigFont()) Column(pad) { left(Modifier); right(Alignment.Start) }
    else Row(pad, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) { left(Modifier.weight(1f)); right(Alignment.End) }
}

@Composable
private fun UsageRow(u: UsageDay, max: Int) {
    val date = AccountFormat.date(FlexDate.parse(u.day))
    val desc = stringResource(R.string.tokens_day_a11y, date, u.solves)
    val bar = @Composable { m: Modifier -> KmProgress(u.solves.toFloat() / max, m) }
    val count = @Composable { Text("${u.solves}", Modifier.widthIn(min = 24.dp), color = Km.Text, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.End) }
    val label = @Composable { m: Modifier -> Text(date, m, color = Km.Text, style = MaterialTheme.typography.bodyMedium) }
    Column(Modifier.clearAndSetSemantics { contentDescription = desc }) {
        if (bigFont()) label(Modifier)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!bigFont()) label(Modifier.width(104.dp))
            bar(Modifier.weight(1f)); count()
        }
    }
}

@Composable
private fun creditLabel(kind: String): String = when (kind) {
    "license" -> stringResource(R.string.credit_license)
    "topup" -> stringResource(R.string.credit_topup)
    "affiliate" -> stringResource(R.string.credit_affiliate)
    else -> kind
}

// ---------- historia rozwiązań ----------

val AccountSolve.isPhoto: Boolean get() = mode == "photo" || question.startsWith("[Zdj")

@Composable
fun SolvesScreen(l: Load<SolvesPage>, loadingMore: Boolean, onBack: () -> Unit, onReload: () -> Unit, onMore: () -> Unit, onOpen: (AccountSolve) -> Unit) {
    KmScaffold(stringResource(R.string.acc_solves), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        loadHeader(l, onReload)
        val p = l.value ?: return@KmScaffold
        if (p.items.isEmpty()) item { EmptyState(R.drawable.ic_history, stringResource(R.string.solves_empty), stringResource(R.string.solves_hint)) }
        items(p.items, key = { it.id }) { s -> SolveCard(s.question, s.answer, s.isPhoto, AccountFormat.date(s.createdAt, time = true)) { onOpen(s) } }
        if (p.nextBefore != null) item { SecondaryButton(stringResource(R.string.solves_more), onMore, enabled = !loadingMore) }
        if (p.items.isNotEmpty()) item { Footnote(stringResource(R.string.solves_hint)) }
    }
}

/** Wiersz rozwiązania: treść zadania (albo „ze zdjęcia” i początek rozwiązania) i data, jeśli jest znana. */
@Composable
fun SolveCard(question: String, answer: String?, photo: Boolean, date: String?, onClick: () -> Unit) {
    KmCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            IconBadge(if (photo) R.drawable.ic_photo_camera else R.drawable.ic_calculate)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    if (photo) stringResource(R.string.history_photo_q) else mathPreview(question), color = Km.Text,
                    style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
                answer?.let(::mathPreview)?.takeIf { it.isNotBlank() }?.let {
                    Text(it, color = Km.Muted, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                if (date != null) Text(date, color = Km.Muted, style = MaterialTheme.typography.bodySmall)
            }
            Chevron()
        }
    }
}

@Composable
fun SolveDetailScreen(question: String?, answer: String?, photo: Boolean, date: String?, onBack: () -> Unit) {
    KmScaffold(stringResource(R.string.history_answer), onBack) {
        if (question == null || answer == null) { item { Loading() }; return@KmScaffold }
        item {
            KmCard {
                Eyebrow(stringResource(R.string.history_question))
                if (photo) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        KmIcon(R.drawable.ic_photo_camera, null, tint = Km.Accent)
                        Text(stringResource(R.string.history_photo_q), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                    }
                } else SelectionContainer { MathText(question, MaterialTheme.typography.titleMedium) }
            }
        }
        item {
            KmCard {
                Eyebrow(stringResource(R.string.history_answer))
                SelectionContainer { MathText(answer) }
            }
        }
        if (date != null) item { Footnote(date) }
    }
}

// ---------- notatki i sprawdziany z konta ----------

data class AccountNotesData(val notes: List<AccountNote>, val tests: List<AccountNote>)

@Composable
fun AccountNotesScreen(l: Load<AccountNotesData>, onBack: () -> Unit, onReload: () -> Unit, onOpen: (AccountNote) -> Unit) {
    var seg by rememberSaveable { mutableIntStateOf(0) }
    KmScaffold(stringResource(R.string.acc_notes), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        item { Segments(listOf(stringResource(R.string.notes_title), stringResource(R.string.tests_title)), seg) { seg = it } }
        loadHeader(l, onReload)
        val list = l.value?.let { if (seg == 0) it.notes else it.tests } ?: return@KmScaffold
        if (list.isEmpty()) item { EmptyState(R.drawable.ic_description, stringResource(if (seg == 0) R.string.acc_notes_empty else R.string.acc_tests_empty)) }
        items(list, key = { it.id }) { n -> NoteCard(n.title, mathPreview(n.content), seg == 1) { onOpen(n) } }
        item { Footnote(stringResource(R.string.acc_notes_hint)) }
    }
}

@Composable
fun NoteCard(title: String, preview: String?, test: Boolean, trailing: (@Composable () -> Unit)? = null, onClick: () -> Unit) {
    KmCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            IconBadge(if (test) R.drawable.ic_quiz else R.drawable.ic_description)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title.ifBlank { stringResource(R.string.untitled) }, color = Km.Text, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (!preview.isNullOrBlank()) Text(preview, color = Km.Muted, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (trailing != null) trailing() else Chevron()
        }
    }
}

@Composable
fun TextDetailScreen(title: String, content: String?, date: String?, onBack: () -> Unit) {
    KmScaffold(title.ifBlank { stringResource(R.string.untitled) }, onBack) {
        if (content == null) { item { Loading() }; return@KmScaffold }
        item { KmCard { SelectionContainer { MathText(content) } } }
        if (date != null) item { Footnote(stringResource(R.string.acc_note_updated, date)) }
    }
}
