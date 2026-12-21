package pl.kalkmate.app.ui

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.work.WorkInfo
import androidx.work.WorkManager
import kotlinx.coroutines.flow.map
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.R
import pl.kalkmate.app.core.ConnectionManager
import pl.kalkmate.app.ota.FirmwareDownloadWorker
import pl.kalkmate.app.ui.screens.UpdateScreen
import pl.kalkmate.app.ui.screens.UpdateState
import pl.kalkmate.proto.OtaInstaller
import pl.kalkmate.proto.RpcException
import pl.kalkmate.proto.SettingsValues

@Composable
fun UpdateRoute(vm: AppViewModel, snackbar: SnackbarHostState, back: () -> Unit) {
    val ctx = LocalContext.current
    val graph = (ctx.applicationContext as KalkMateApp).graph
    val session = vm.conn.session ?: return
    val status by vm.conn.status.collectAsStateWithLifecycle()
    val net by vm.conn.net.state.collectAsStateWithLifecycle()
    var ready by remember { mutableStateOf(graph.firmware.ready()) }
    var checking by remember { mutableStateOf(false) }
    val work by remember {
        WorkManager.getInstance(ctx).getWorkInfosForUniqueWorkFlow(FirmwareDownloadWorker.WORK).map { it.firstOrNull() }
    }.collectAsStateWithLifecycle(null)
    val running = work?.state == WorkInfo.State.RUNNING || work?.state == WorkInfo.State.ENQUEUED
    LaunchedEffect(work?.state) {
        if (work?.state == WorkInfo.State.SUCCEEDED) ready = graph.firmware.ready()
        if (work?.state == WorkInfo.State.FAILED) vm.message(UiMessage.Info(R.string.update_download_failed))
    }
    val progress = work?.progress?.let { p ->
        val t = p.getLong(FirmwareDownloadWorker.KEY_TOTAL, 0)
        if (t > 0) p.getLong(FirmwareDownloadWorker.KEY_DONE, 0) to t else null
    }
    val ticket = vm.ticket.value
    val beta = status?.otaChannel == "beta"
    // Plik z innego kanału niż wybrany jest nadal instalowalny — pokazujemy go, póki nie zostanie usunięty.
    UpdateScreen(
        UpdateState(
            current = status?.fw ?: session.hello.fw, beta = beta, phoneOnline = session.demo || net.online,
            checking = checking, ticket = ticket,
            download = if (running) (progress ?: (0L to (ticket?.size ?: 1L))) else null,
            ready = ready?.second, install = vm.otaProgress.value, done = vm.otaDone.value,
        ),
        onBack = back,
        onChannel = { b ->
            vm.call(onOk = { _ -> vm.ticket.value = null; vm.launch { vm.conn.refreshStatus() } }) { it.setSettings(SettingsValues(otaBeta = if (b) 1 else 0)) }
        },
        onCheck = {
            checking = true
            vm.call(onOk = { t -> vm.ticket.value = t; checking = false }, onErr = { checking = false }) { it.fwTicket() }
        },
        onDownload = { ticket?.let { FirmwareDownloadWorker.enqueue(ctx, it) } },
        onInstall = {
            val (file, meta) = ready ?: return@UpdateScreen
            vm.otaDone.value = null
            vm.launch {
                session.link?.setHighPriority(true)
                try {
                    OtaInstaller(session.client).install(file, meta) { p -> vm.otaProgress.value = p }
                    graph.firmware.delete(meta.version) // plik kasowany po instalacji (polityka 3.21)
                    ready = null
                    vm.ticket.value = null
                    vm.otaDone.value = meta.version
                    vm.conn.refreshAccountAfterReconnect = true
                } catch (e: RpcException) {
                    vm.message(UiMessage.Error(e.err, e.msg, e.str("detail")))
                } catch (e: Exception) {
                    vm.message(UiMessage.Error(ConnectionManager.code(e), e.message, null))
                } finally {
                    vm.otaProgress.value = null
                    session.link?.setHighPriority(false)
                }
            }
        },
        onDeleteFile = { ready?.let { graph.firmware.delete(it.second.version) }; ready = null },
        snackbar = snackbar,
    )
}
