package pl.kalkmate.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*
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
) {
    val installing = s.install != null
    val stage = when {
        s.done != null && !installing && s.ready == null -> 3
        s.install is OtaProgress.Rebooting -> 3
        s.install == OtaProgress.Verifying -> 2
        installing || s.ready != null -> 1
        s.download != null || s.ticket?.newer == true -> 0
        else -> -1
    }
    KmScaffold(stringResource(R.string.update_title), if (installing) null else onBack) {
        if (stage >= 0) item {
            val names = listOf(stringResource(R.string.ota_stage1), stringResource(R.string.ota_stage2), stringResource(R.string.ota_stage3), stringResource(R.string.ota_stage4))
            StageBar(names, stage, stringResource(R.string.stage_a11y, stage + 1, 4, names[stage]))
        }
        item {
            when {
                s.install != null -> InstallCard(s.install)
                s.download != null -> RingCard(
                    s.download.first.toFloat() / s.download.second.coerceAtLeast(1), stringResource(R.string.update_downloading_title, s.ticket?.version.orEmpty()),
                    stringResource(R.string.update_downloading, fmtBytes(s.download.first), fmtBytes(s.download.second)),
                )
                s.done != null && s.ready == null -> HeroCard {
                    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        SuccessBadge()
                        Text(stringResource(R.string.update_done, s.done), Modifier.semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                        Text(stringResource(R.string.update_done_hint), color = Km.Muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
                    }
                }
                else -> VersionCard(s)
            }
        }
        if (installing) { item { Banner(stringResource(R.string.ota_keep_close), Km.Accent, R.drawable.ic_info) }; return@KmScaffold }
        val m = s.ready
        val t = s.ticket
        if (m != null) {
            item {
                KmCard(accent = true, padding = 18.dp, spacing = 12.dp) {
                    CardHeader(R.drawable.ic_download, stringResource(R.string.update_ready))
                    VersionLine(m.version, m.channel, m.downgrade)
                    if (m.notes.isNotEmpty()) Para(m.notes, muted = false)
                    if (m.downgrade) Para(stringResource(R.string.update_downgrade_hint))
                    Para(stringResource(R.string.update_offline_ok))
                    PrimaryButton(stringResource(R.string.update_install), onInstall, icon = R.drawable.ic_system_update)
                    LinkButton(stringResource(R.string.update_delete_file), onDeleteFile, color = Km.Muted)
                }
            }
        } else if (t != null && t.newer && s.download == null) {
            item {
                KmCard(accent = true, padding = 18.dp, spacing = 12.dp) {
                    CardHeader(R.drawable.ic_system_update, stringResource(R.string.update_available))
                    VersionLine(t.version, t.channel, t.downgrade)
                    if (t.notes.isNotEmpty()) Para(t.notes, muted = false)
                    InfoRow(stringResource(R.string.update_size), fmtBytes(t.size))
                    if (t.downgrade) Para(stringResource(R.string.update_downgrade_hint))
                    PrimaryButton(stringResource(R.string.update_download), onDownload, enabled = s.phoneOnline, icon = R.drawable.ic_download)
                }
            }
        }
        if (m == null && s.download == null) item {
            val primary = t?.newer != true
            if (primary) PrimaryButton(stringResource(R.string.update_check), onCheck, enabled = s.phoneOnline, busy = s.checking, icon = R.drawable.ic_refresh)
            else SecondaryButton(stringResource(R.string.update_check), onCheck, enabled = !s.checking && s.phoneOnline, icon = R.drawable.ic_refresh)
        }
        if (!s.phoneOnline && m == null) item { Banner(stringResource(R.string.err_net_offline), icon = R.drawable.ic_cloud_off) }
        item {
            KmGroup { ToggleRow(stringResource(R.string.set_beta), s.beta, onChannel, stringResource(if (s.beta) R.string.update_beta_on else R.string.update_beta_off), R.drawable.ic_science) }
        }
        item { Footnote(stringResource(R.string.update_privacy)) }
    }
}

@Composable
private fun VersionCard(s: UpdateState) = HeroCard {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Eyebrow(stringResource(R.string.update_on_calc), Modifier.weight(1f))
            Pill(stringResource(if (s.beta) R.string.channel_beta else R.string.channel_stable))
        }
        Text("v${s.current}", color = Km.Text, style = pl.kalkmate.app.ui.account.heroNumber())
        if (s.ticket?.newer == false) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KmIcon(R.drawable.ic_check_circle, null, tint = Km.Ok, size = 20.dp)
            Text(stringResource(R.string.update_up_to_date), color = Km.Ok, style = MaterialTheme.typography.titleSmall)
        }
    }
}

@Composable
private fun VersionLine(version: String, channel: String, downgrade: Boolean) = FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
    Text("v$version", color = Km.Text, style = MaterialTheme.typography.headlineSmall)
    Pill(stringResource(if (channel == "beta") R.string.channel_beta else R.string.channel_stable))
    if (downgrade) Pill(stringResource(R.string.update_downgrade), Km.Warn)
}

@Composable
private fun InstallCard(p: OtaProgress) {
    if (p == OtaProgress.Confirm) {
        HeroCard {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                CalculatorDrawing(Modifier.widthIn(max = 260.dp), keyRows = 2) {
                    Column {
                        OledText(stringResource(R.string.oled_update), 14.sp, bold = true)
                        OledText(stringResource(R.string.oled_ok_cancel), 12.sp, dim = true)
                    }
                }
                Text(stringResource(R.string.ota_confirm), Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite }, color = Km.Text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
                Text(stringResource(R.string.ota_confirm_hint), color = Km.Muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            }
        }
        return
    }
    val frac = when (p) {
        is OtaProgress.Sending -> p.sent.toFloat() / p.total.coerceAtLeast(1)
        is OtaProgress.Rebooting -> 1f
        else -> null
    }
    val title = stringResource(
        when (p) {
            OtaProgress.Preparing, OtaProgress.Confirm -> R.string.ota_preparing
            is OtaProgress.Sending -> R.string.ota_sending
            OtaProgress.Verifying -> R.string.ota_verifying
            is OtaProgress.Rebooting -> R.string.ota_rebooting
        },
    )
    RingCard(frac, title, when {
        p is OtaProgress.Sending -> stringResource(R.string.update_downloading, fmtBytes(p.sent), fmtBytes(p.total)) + if (p.resumedFrom > 0) "\n" + stringResource(R.string.ota_resumed) else ""
        else -> null
    })
}

/** Duży pierścień postępu — główny element ekranu w trakcie pobierania i instalacji. */
@Composable
private fun RingCard(value: Float?, title: String, detail: String?) = HeroCard(glow = 0.34f) {
    Column(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
        val info = if (value != null) ProgressBarRangeInfo(value, 0f..1f) else ProgressBarRangeInfo.Indeterminate
        ProgressRing(value, 196.dp, 14.dp, Modifier.semantics(mergeDescendants = true) { progressBarRangeInfo = info }) {
            if (value != null) FixedText("${(value * 100).toInt()}%", 46.sp) else KmIcon(R.drawable.ic_memory, null, tint = Km.Accent, size = 52.dp)
        }
        Text(title, Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite }, color = Km.Text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        if (detail != null) Text(detail, color = Km.Muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
    }
}
