package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.theme.InfoRow
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.Pill
import pl.kalkmate.app.ui.theme.SectionLabel
import pl.kalkmate.proto.FirmwareMeta
import pl.kalkmate.proto.FwTicket
import pl.kalkmate.proto.OtaProgress

data class UpdateState(
    val current: String,
    val beta: Boolean,
    val phoneOnline: Boolean,
    val checking: Boolean = false,
    val ticket: FwTicket? = null,
    /** Pobieranie: (pobrane, rozmiar) albo null. */
    val download: Pair<Long, Long>? = null,
    val ready: FirmwareMeta? = null,
    val install: OtaProgress? = null,
    val done: String? = null,
)

/** Aktualizacja przez telefon (11): bilet → pobranie (Range) → instalacja przez BLE z potwierdzeniem na OLED. */
@Composable
fun UpdateScreen(
    s: UpdateState,
    onBack: () -> Unit,
    onChannel: (beta: Boolean) -> Unit,
    onCheck: () -> Unit,
    onDownload: () -> Unit,
    onInstall: () -> Unit,
    onDeleteFile: () -> Unit,
    snackbar: SnackbarHostState? = null,
) {
    val installing = s.install != null
    KmScaffold(stringResource(R.string.update_title), if (installing) null else onBack, snackbar) {
        item {
            KmCard {
                InfoRow(stringResource(R.string.fw_version), s.current)
                SwitchRow(stringResource(R.string.set_beta), s.beta) { if (!installing) onChannel(it) }
                Para(if (s.beta) stringResource(R.string.update_beta_on) else stringResource(R.string.update_beta_off))
            }
        }
        s.done?.let {
            item {
                KmCard(accent = true) {
                    Text(stringResource(R.string.update_done, it), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                    Para(stringResource(R.string.update_done_hint))
                }
            }
        }
        s.install?.let { p ->
            item {
                KmCard(accent = true) {
                    val (title, frac) = when (p) {
                        OtaProgress.Preparing -> stringResource(R.string.ota_preparing) to null
                        OtaProgress.Confirm -> stringResource(R.string.ota_confirm) to null
                        is OtaProgress.Sending -> stringResource(R.string.ota_sending, (p.sent * 100 / p.total.coerceAtLeast(1)).toInt()) to p.sent.toFloat() / p.total.coerceAtLeast(1)
                        OtaProgress.Verifying -> stringResource(R.string.ota_verifying) to null
                        is OtaProgress.Rebooting -> stringResource(R.string.ota_rebooting) to 1f
                    }
                    Text(title, color = Km.Text, style = MaterialTheme.typography.titleMedium)
                    if (frac != null) LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth(), color = Km.Accent, trackColor = Km.Line)
                    else LinearProgressIndicator(Modifier.fillMaxWidth(), color = Km.Accent, trackColor = Km.Line)
                    if (p == OtaProgress.Confirm) Para(stringResource(R.string.ota_confirm_hint), muted = false)
                    if (p is OtaProgress.Sending && p.resumedFrom > 0) Para(stringResource(R.string.ota_resumed))
                    Para(stringResource(R.string.ota_keep_close))
                }
            }
            return@KmScaffold
        }
        s.ready?.let { m ->
            item { SectionLabel(stringResource(R.string.update_ready)) }
            item {
                KmCard(accent = true) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("v${m.version}", color = Km.Text, style = MaterialTheme.typography.titleLarge)
                        Pill(if (m.channel == "beta") stringResource(R.string.channel_beta) else stringResource(R.string.channel_stable))
                        if (m.downgrade) Pill(stringResource(R.string.update_downgrade), Km.Warn)
                    }
                    if (m.notes.isNotEmpty()) Para(m.notes, muted = false)
                    Para(stringResource(R.string.update_offline_ok))
                    PrimaryButton(stringResource(R.string.update_install), onInstall)
                    TextButton(onDeleteFile) { Text(stringResource(R.string.update_delete_file), color = Km.Muted) }
                }
            }
        }
        val t = s.ticket
        if (s.ready == null) {
            if (t != null) {
                item { SectionLabel(stringResource(R.string.update_available)) }
                item {
                    KmCard(accent = t.newer) {
                        if (!t.newer) {
                            Text(stringResource(R.string.update_up_to_date), color = Km.Text, style = MaterialTheme.typography.titleMedium)
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("v${t.version}", color = Km.Text, style = MaterialTheme.typography.titleLarge)
                                Pill(if (t.channel == "beta") stringResource(R.string.channel_beta) else stringResource(R.string.channel_stable))
                                if (t.downgrade) Pill(stringResource(R.string.update_downgrade), Km.Warn)
                            }
                            if (t.notes.isNotEmpty()) Para(t.notes, muted = false)
                            InfoRow(stringResource(R.string.update_size), fmtBytes(t.size))
                            if (t.downgrade) Para(stringResource(R.string.update_downgrade_hint))
                            val d = s.download
                            if (d != null) {
                                Text(stringResource(R.string.update_downloading, fmtBytes(d.first), fmtBytes(d.second)), color = Km.Muted)
                                LinearProgressIndicator(progress = { d.first.toFloat() / d.second.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth(), color = Km.Accent, trackColor = Km.Line)
                            } else {
                                PrimaryButton(stringResource(R.string.update_download), onDownload, enabled = s.phoneOnline)
                            }
                        }
                    }
                }
            }
            item { SecondaryButton(stringResource(R.string.update_check), onCheck, enabled = !s.checking && s.phoneOnline) }
            if (!s.phoneOnline) item { Para(stringResource(R.string.err_net_offline)) }
        }
        item { Para(stringResource(R.string.update_privacy)) }
    }
}
