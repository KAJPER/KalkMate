package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.EmptyHint
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Loading
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.Pill
import pl.kalkmate.app.ui.theme.SectionLabel
import pl.kalkmate.proto.HistEntry
import pl.kalkmate.proto.HistList
import pl.kalkmate.proto.Note
import pl.kalkmate.proto.NoteList
import pl.kalkmate.proto.NoteRules
import pl.kalkmate.proto.TestEntry
import pl.kalkmate.proto.TestList

/*
 * Historia, notatki i sprawdziany (12). Zgodnie z polityką prywatności (3.21) treści są trzymane
 * wyłącznie w pamięci na czas sesji — aplikacja niczego z nich nie zapisuje w telefonie.
 */

@Composable
fun HistoryScreen(list: HistList?, onBack: () -> Unit, onOpen: (Int) -> Unit, snackbar: SnackbarHostState? = null) {
    KmScaffold(stringResource(R.string.history_title), onBack, snackbar) {
        if (list == null) { item { Loading() }; return@KmScaffold }
        if (list.items.isEmpty()) item { EmptyHint(stringResource(R.string.history_empty)) }
        items(list.items, key = { it.idx }) { h ->
            KmCard(onClick = { onOpen(h.idx) }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (h.q == "[Zdjecie]") Pill(stringResource(R.string.history_photo))
                    Text(
                        if (h.q == "[Zdjecie]") stringResource(R.string.history_photo_q) else h.q,
                        color = Km.Text, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(stringResource(R.string.history_meta, fmtBytes(h.aLen.toLong())), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
        item { Para(stringResource(R.string.history_hint)) }
    }
}

@Composable
fun HistoryDetailScreen(entry: HistEntry?, onBack: () -> Unit, snackbar: SnackbarHostState? = null) {
    KmScaffold(stringResource(R.string.history_answer), onBack, snackbar) {
        if (entry == null) { item { Loading() }; return@KmScaffold }
        item { SectionLabel(stringResource(R.string.history_question)) }
        item { KmCard { Text(if (entry.q == "[Zdjecie]") stringResource(R.string.history_photo_q) else entry.q, color = Km.Text, style = MaterialTheme.typography.bodyLarge) } }
        item { SectionLabel(stringResource(R.string.history_answer)) }
        item { KmCard(accent = true) { SelectionContainer { MathText(entry.a) } } }
    }
}

/**
 * Prosty widok odpowiedzi: wzory LaTeX między `$…$` wyróżnione kolorem (pełne renderowanie LaTeX
 * — np. jlatexmath — można dodać później; tu bez dodatkowych bibliotek).
 */
@Composable
fun MathText(text: String) {
    val parts = text.split('$')
    val s = androidx.compose.ui.text.buildAnnotatedString {
        parts.forEachIndexed { i, p ->
            if (i % 2 == 1) {
                pushStyle(androidx.compose.ui.text.SpanStyle(color = Km.Accent, fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace))
                append(p); pop()
            } else append(p)
        }
    }
    Text(s, color = Km.Text, style = MaterialTheme.typography.bodyLarge)
}

@Composable
fun NotesScreen(
    list: NoteList?,
    onBack: () -> Unit,
    onOpen: (Int) -> Unit,
    onNew: () -> Unit,
    onSync: () -> Unit,
    onDelete: (Int) -> Unit,
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
) {
    KmScaffold(
        stringResource(R.string.notes_title), onBack, snackbar, busy,
        actions = { IconButton(onClick = onSync) { Icon(Icons.Filled.Refresh, stringResource(R.string.notes_sync)) } },
    ) {
        if (list == null) { item { Loading() }; return@KmScaffold }
        item {
            SectionLabel(
                stringResource(R.string.notes_usage, list.notes.size, list.max, list.bytes / 1024, list.maxBytes / 1024) +
                    when (list.claimed) { true -> " · " + stringResource(R.string.notes_synced); false -> " · " + stringResource(R.string.notes_local); null -> "" },
            )
        }
        if (list.notes.isEmpty()) item { EmptyHint(stringResource(R.string.notes_empty)) }
        items(list.notes, key = { it.idx }) { n ->
            KmCard(onClick = { onOpen(n.idx) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(n.t.ifEmpty { "—" }, color = Km.Text, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(pluralStringResource(R.plurals.notes_chars, n.cLen, n.cLen), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                    }
                    IconButton(onClick = { onDelete(n.idx) }) { Icon(Icons.Filled.Delete, stringResource(R.string.remove), tint = Km.Muted) }
                }
            }
        }
        item { PrimaryButton(stringResource(R.string.notes_new), onNew, enabled = list.notes.size < list.max) }
    }
}

@Composable
fun NoteEditScreen(note: Note?, isNew: Boolean, onBack: () -> Unit, onSave: (String, String) -> Unit, snackbar: SnackbarHostState? = null, busy: Boolean = false) {
    KmScaffold(if (isNew) stringResource(R.string.notes_new) else stringResource(R.string.notes_edit), onBack, snackbar, busy) {
        if (!isNew && note == null) { item { Loading() }; return@KmScaffold }
        item {
            var t by remember(note) { mutableStateOf(note?.t ?: "") }
            var c by remember(note) { mutableStateOf(note?.c ?: "") }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    t, { t = it.take(NoteRules.TITLE_MAX) }, label = { Text(stringResource(R.string.notes_field_title)) }, singleLine = true,
                    supportingText = { Text("${NoteRules.utf16(t)}/${NoteRules.TITLE_MAX}") }, modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    c, { c = it.take(NoteRules.CONTENT_MAX) }, label = { Text(stringResource(R.string.notes_field_content)) },
                    supportingText = { Text("${NoteRules.utf16(c)}/${NoteRules.CONTENT_MAX}") },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 220.dp),
                )
                Para(stringResource(R.string.notes_oled_hint))
                PrimaryButton(stringResource(R.string.save), { onSave(t, c) }, enabled = t.isNotBlank() && NoteRules.invalidField(t, c) == null && !busy)
            }
        }
    }
}

@Composable
fun TestsScreen(list: TestList?, onBack: () -> Unit, onOpen: (Int) -> Unit, onSync: () -> Unit, snackbar: SnackbarHostState? = null, busy: Boolean = false) {
    KmScaffold(
        stringResource(R.string.tests_title), onBack, snackbar, busy,
        actions = { IconButton(onClick = onSync) { Icon(Icons.Filled.Refresh, stringResource(R.string.notes_sync)) } },
    ) {
        if (list == null) { item { Loading() }; return@KmScaffold }
        if (list.tests.isEmpty()) item { EmptyHint(stringResource(R.string.tests_empty)) }
        items(list.tests, key = { it.idx }) { t ->
            KmCard(onClick = { onOpen(t.idx) }) {
                Text(t.t, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                Text(pluralStringResource(R.plurals.notes_chars, t.cLen, t.cLen), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
        item { Para(stringResource(R.string.tests_hint)) }
    }
}

@Composable
fun TestDetailScreen(entry: TestEntry?, onBack: () -> Unit, snackbar: SnackbarHostState? = null) {
    KmScaffold(entry?.t ?: stringResource(R.string.tests_title), onBack, snackbar) {
        if (entry == null) { item { Loading() }; return@KmScaffold }
        item { KmCard { SelectionContainer { MathText(entry.c) } } }
    }
}
