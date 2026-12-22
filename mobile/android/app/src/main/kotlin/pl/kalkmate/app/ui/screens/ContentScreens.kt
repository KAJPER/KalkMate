package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.account.NoteCard
import pl.kalkmate.app.ui.account.SolveCard
import pl.kalkmate.app.ui.theme.*
import pl.kalkmate.proto.HistList
import pl.kalkmate.proto.Note
import pl.kalkmate.proto.NoteList
import pl.kalkmate.proto.NoteRules
import pl.kalkmate.proto.TestList

/*
 * Zeszyt: historia, notatki i sprawdziany z kalkulatora (12). Zgodnie z polityką prywatności (3.21)
 * treści są trzymane wyłącznie w pamięci na czas sesji — aplikacja nie zapisuje ich w telefonie.
 */

const val PHOTO_QUESTION = "[Zdjecie]"

data class NotebookState(
    val segment: Int = 0,
    val history: HistList? = null,
    /** Początki rozwiązań (idx → treść), dociągane po liście. */
    val answers: Map<Int, String> = emptyMap(),
    val notes: NoteList? = null,
    val tests: TestList? = null,
    val busy: Boolean = false,
    /** Kalkulator połączony i odblokowany. */
    val ready: Boolean = true,
    val connected: Boolean = true,
    val signedIn: Boolean = false,
)

class NotebookActions(
    val segment: (Int) -> Unit = {},
    val openHistory: (Int) -> Unit = {},
    val openNote: (Int) -> Unit = {},
    val newNote: () -> Unit = {},
    val deleteNote: (Int) -> Unit = {},
    val openTest: (Int) -> Unit = {},
    val sync: () -> Unit = {},
    val goCalculator: () -> Unit = {},
    val accountHistory: () -> Unit = {},
)

@Composable
fun NotebookScreen(s: NotebookState, a: NotebookActions) {
    var delete by remember { mutableStateOf<Int?>(null) }
    KmScaffold(
        stringResource(R.string.tab_notebook), null, busy = s.busy,
        actions = {
            if (s.ready && s.segment > 0) IconButton(a.sync, enabled = !s.busy) { KmIcon(R.drawable.ic_sync, stringResource(R.string.notes_sync), tint = Km.Text) }
        },
    ) {
        item { Segments(listOf(stringResource(R.string.history_title), stringResource(R.string.notes_title), stringResource(R.string.tests_title)), s.segment, a.segment) }
        if (!s.ready) needCalculator(s.connected, a.goCalculator)
        else when (s.segment) {
            0 -> history(s, a)
            1 -> notes(s, a) { delete = it }
            else -> tests(s, a)
        }
        if (s.signedIn && s.segment == 0) item {
            KmGroup { KmRow(stringResource(R.string.acc_solves), R.drawable.ic_history, stringResource(R.string.notebook_account_sub), onClick = a.accountHistory) }
        }
    }
    delete?.let { idx ->
        AlertDialog(
            onDismissRequest = { delete = null }, containerColor = Km.Card,
            title = { Text(stringResource(R.string.notes_delete_q)) },
            text = { Text(s.notes?.notes?.firstOrNull { it.idx == idx }?.t.orEmpty()) },
            confirmButton = { TextButton({ delete = null; a.deleteNote(idx) }) { Text(stringResource(R.string.remove), color = Km.Danger) } },
            dismissButton = { TextButton({ delete = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

private fun LazyListScope.history(s: NotebookState, a: NotebookActions) {
    val list = s.history ?: run { item { Loading() }; return }
    if (list.items.isEmpty()) { item { EmptyState(R.drawable.ic_history, stringResource(R.string.history_empty), stringResource(R.string.history_hint)) }; return }
    items(list.items, key = { "h${it.idx}" }) { h ->
        // Kalkulator nie zna daty rozwiązania, więc pokazujemy treść zadania i początek odpowiedzi.
        SolveCard(h.q, s.answers[h.idx], h.q == PHOTO_QUESTION, null) { a.openHistory(h.idx) }
    }
    item { Footnote(stringResource(R.string.history_hint)) }
}

private fun LazyListScope.notes(s: NotebookState, a: NotebookActions, onDelete: (Int) -> Unit) {
    val list = s.notes ?: run { item { Loading() }; return }
    item { PrimaryButton(stringResource(R.string.notes_new), a.newNote, enabled = list.notes.size < list.max, icon = R.drawable.ic_add) }
    if (list.notes.isEmpty()) item { EmptyState(R.drawable.ic_description, stringResource(R.string.notes_empty), stringResource(R.string.notes_empty_hint)) }
    items(list.notes, key = { "n${it.idx}" }) { n ->
        NoteCard(n.t, null, false, trailing = {
            IconButton({ onDelete(n.idx) }) { KmIcon(R.drawable.ic_delete, stringResource(R.string.notes_delete_a11y, n.t), size = 22.dp) }
        }) { a.openNote(n.idx) }
    }
    item {
        Footnote(
            stringResource(R.string.notes_usage, list.notes.size, list.max) +
                when (list.claimed) { true -> " · " + stringResource(R.string.notes_synced); false -> " · " + stringResource(R.string.notes_local); null -> "" },
        )
    }
}

private fun LazyListScope.tests(s: NotebookState, a: NotebookActions) {
    val list = s.tests ?: run { item { Loading() }; return }
    if (list.tests.isEmpty()) item { EmptyState(R.drawable.ic_quiz, stringResource(R.string.tests_empty)) }
    items(list.tests, key = { "t${it.idx}" }) { t -> NoteCard(t.t, null, true) { a.openTest(t.idx) } }
    item { Footnote(stringResource(R.string.tests_hint)) }
}

@Composable
fun NoteEditScreen(note: Note?, isNew: Boolean, onBack: () -> Unit, onSave: (String, String) -> Unit, busy: Boolean = false) {
    KmScaffold(stringResource(if (isNew) R.string.notes_new else R.string.notes_edit), onBack, busy = busy) {
        if (!isNew && note == null) { item { Loading() }; return@KmScaffold }
        item {
            var t by remember(note) { mutableStateOf(note?.t ?: "") }
            var c by remember(note) { mutableStateOf(note?.c ?: "") }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                KmField(t, { t = it.take(NoteRules.TITLE_MAX) }, stringResource(R.string.notes_field_title), caps = KeyboardCapitalization.Sentences)
                KmField(c, { c = it.take(NoteRules.CONTENT_MAX) }, stringResource(R.string.notes_field_content), Modifier.heightIn(min = 240.dp), singleLine = false, minLines = 9, ime = ImeAction.Default, caps = KeyboardCapitalization.Sentences)
                Footnote("${NoteRules.utf16(c)}/${NoteRules.CONTENT_MAX} · " + stringResource(R.string.notes_oled_hint))
                PrimaryButton(stringResource(R.string.save), { onSave(t, c) }, enabled = t.isNotBlank() && NoteRules.invalidField(t, c) == null, busy = busy)
            }
        }
    }
}
