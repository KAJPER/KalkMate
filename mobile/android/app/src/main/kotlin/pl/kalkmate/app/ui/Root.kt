package pl.kalkmate.app.ui

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withTimeoutOrNull
import pl.kalkmate.app.BuildConfig
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.R
import pl.kalkmate.app.ble.BlePermissions
import pl.kalkmate.app.ble.FoundCalculator
import pl.kalkmate.app.ble.Scanner
import pl.kalkmate.app.core.LinkState
import pl.kalkmate.app.ui.screens.AboutScreen
import pl.kalkmate.app.ui.screens.DashState
import pl.kalkmate.app.ui.screens.DashboardScreen
import pl.kalkmate.app.ui.screens.DevicesScreen
import pl.kalkmate.app.ui.screens.DevicesState
import pl.kalkmate.app.ui.screens.FoundItem
import pl.kalkmate.app.ui.screens.HistoryDetailScreen
import pl.kalkmate.app.ui.screens.HistoryScreen
import pl.kalkmate.app.ui.screens.NoteEditScreen
import pl.kalkmate.app.ui.screens.NotesScreen
import pl.kalkmate.app.ui.screens.PairScreen
import pl.kalkmate.app.ui.screens.PairState
import pl.kalkmate.app.ui.screens.PhonesScreen
import pl.kalkmate.app.ui.screens.SecStep
import pl.kalkmate.app.ui.screens.SecurityScreen
import pl.kalkmate.app.ui.screens.SettingsScreen
import pl.kalkmate.app.ui.screens.SettingsState
import pl.kalkmate.app.ui.screens.TestDetailScreen
import pl.kalkmate.app.ui.screens.TestsScreen
import pl.kalkmate.app.ui.screens.UpdateScreen
import pl.kalkmate.app.ui.screens.WifiScreen
import pl.kalkmate.app.ui.screens.WifiState
import pl.kalkmate.proto.BleConfig
import pl.kalkmate.proto.BondList
import pl.kalkmate.proto.HistEntry
import pl.kalkmate.proto.HistList
import pl.kalkmate.proto.Note
import pl.kalkmate.proto.NoteList
import pl.kalkmate.proto.SettingsResp
import pl.kalkmate.proto.TestEntry
import pl.kalkmate.proto.TestList
import pl.kalkmate.proto.WifiAp
import pl.kalkmate.proto.WifiList

/** Korzeń UI: nawigacja + powiązanie ekranów (bezstanowych) z sesją kalkulatora. */
@Composable
fun KalkMateRoot(vm: AppViewModel, activity: FragmentActivity) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val graph = (ctx.applicationContext as KalkMateApp).graph
    val link by vm.conn.state.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val busy by vm.busy

    LaunchedEffect(link) { vm.onLinkState(link) }
    LaunchedEffect(Unit) {
        vm.messages.collect { m ->
            val text = when (m) {
                is UiMessage.Error -> errorString(res, m.code, m.detail)
                is UiMessage.Info -> res.getString(m.res)
            }
            snackbar.showSnackbar(text)
        }
    }
    LaunchedEffect(Unit) {
        vm.conn.notices.collect { n ->
            when (n) {
                "bye:panic", "bye:calc_mode" -> vm.message(UiMessage.Info(R.string.bye_panic))
                "bye:sleep" -> vm.message(UiMessage.Info(R.string.bye_sleep))
                "bye:reboot" -> vm.message(UiMessage.Info(R.string.bye_reboot))
                "bye:bond_removed" -> vm.message(UiMessage.Info(R.string.bye_bond_removed))
                "bye:off" -> vm.message(UiMessage.Info(R.string.bye_off))
            }
        }
    }
    BackHandler(enabled = vm.stack.size > 1) { vm.back() }
    val back: () -> Unit = { vm.back() }
    val session = (link as? LinkState.Connected)?.session

    when (val top = vm.top) {
        Screen.Devices -> {
            val known by graph.devices.devices.collectAsStateWithLifecycle()
            DevicesScreen(
                DevicesState(
                    known,
                    (link as? LinkState.Connecting)?.let { it.name to it.stage },
                    (link as? LinkState.Reconnecting)?.name,
                    (link as? LinkState.Failed)?.let { it.code to it.detail },
                ),
                onConnect = { k ->
                    if (!BlePermissions.granted(ctx) || !BlePermissions.adapterEnabled(ctx)) vm.push(Screen.Pair)
                    else Scanner(ctx).remoteDevice(k.address)?.let { vm.conn.connect(it, k.name) }
                },
                onAdd = { vm.push(Screen.Pair) },
                onDemo = { vm.conn.connectDemo() },
                onAbout = { vm.push(Screen.About) },
                onCancel = { vm.conn.disconnect() },
                snackbar = snackbar,
            )
        }
        Screen.Pair -> PairRoute(vm, back)
        Screen.Dashboard -> {
            if (session == null) return
            val locked by vm.conn.locked.collectAsStateWithLifecycle()
            val status by vm.conn.status.collectAsStateWithLifecycle()
            val tunnel by vm.conn.tunnel.collectAsStateWithLifecycle()
            val solve by vm.conn.solve.collectAsStateWithLifecycle()
            val net by vm.conn.net.state.collectAsStateWithLifecycle()
            LaunchedEffect(session) { while (true) { vm.conn.refreshStatus(); kotlinx.coroutines.delay(30_000) } }
            val dev = session.hello.dev
            DashboardScreen(
                DashState(
                    session.hello.name, dev, status?.fw ?: session.hello.fw, session.demo, locked, status, tunnel, solve,
                    session.demo || net.online, session.hello.caps,
                    canRemember = !session.demo && graph.vault.canUseBiometrics(),
                    hasStoredCode = !session.demo && graph.vault.hasCode(dev),
                ),
                onUnlock = { code, rememberIt ->
                    vm.launch {
                        try {
                            vm.busy.value = true
                            vm.conn.unlock(code)
                            if (rememberIt) {
                                graph.vault.store(activity, dev, code, res.getString(R.string.bio_store_title), res.getString(R.string.cancel))
                            }
                        } catch (e: pl.kalkmate.proto.RpcException) {
                            vm.message(UiMessage.Error(e.err, e.msg, e.int("left")?.toString()))
                        } finally { vm.busy.value = false }
                    }
                },
                onUnlockBiometric = {
                    vm.launch {
                        val code = graph.vault.load(activity, dev, res.getString(R.string.bio_unlock_title), res.getString(R.string.cancel)) ?: return@launch
                        try { vm.conn.unlock(code) } catch (e: pl.kalkmate.proto.RpcException) {
                            if (e.err == "E_AUTH") graph.vault.forget(dev)
                            vm.message(UiMessage.Error(e.err, e.msg, null))
                        }
                    }
                },
                onLock = { vm.launch { runCatching { vm.conn.lock() } } },
                onOpen = { s -> if (locked && s != Screen.About) vm.message(UiMessage.Error("E_LOCKED", null, null)) else vm.push(s) },
                onDisconnect = { vm.conn.disconnect() },
                snackbar = snackbar, busy = busy,
            )
        }
        Screen.Settings -> {
            var st by remember { mutableStateOf<SettingsResp?>(null) }
            var ble by remember { mutableStateOf<BleConfig?>(null) }
            LaunchedEffect(Unit) {
                vm.call(onOk = { st = it }) { it.settings() }
                vm.call(onOk = { ble = it }) { it.bleGet() }
            }
            SettingsScreen(
                SettingsState(st?.values, st?.langs ?: emptyList(), ble), back,
                onSet = { v -> vm.call(onOk = { nv -> st = st?.copy(values = nv); vm.launch { vm.conn.refreshStatus() } }) { it.setSettings(v) } },
                onBle = { m, n -> vm.call(onOk = { ble = it }) { it.bleSet(m, n) } },
                snackbar = snackbar, busy = busy,
            )
        }
        Screen.Wifi -> {
            var saved by remember { mutableStateOf<WifiList?>(null) }
            var scan by remember { mutableStateOf<List<WifiAp>?>(null) }
            var scanning by remember { mutableStateOf(false) }
            val reload = { vm.call(onOk = { saved = it }) { it.wifiList() } }
            LaunchedEffect(Unit) { reload() }
            WifiScreen(
                WifiState(saved, scan, scanning), back,
                onScan = { scanning = true; vm.call(onOk = { scan = it.aps; scanning = false }, onErr = { scanning = false }) { it.wifiScan() } },
                onAdd = { ssid, pass, test ->
                    vm.call(onOk = { r ->
                        reload()
                        vm.message(UiMessage.Info(if (r.connected == false) R.string.wifi_added_fail else R.string.wifi_added))
                    }) { it.wifiAdd(ssid, pass, test) }
                },
                onForget = { idx -> vm.call(onOk = { reload() }) { it.wifiForget(idx) } },
                snackbar = snackbar, busy = busy,
            )
        }
        Screen.Security -> {
            var step by remember { mutableStateOf(SecStep.Form) }
            val dev = session?.hello?.dev ?: ""
            var stored by remember { mutableStateOf(graph.vault.hasCode(dev)) }
            SecurityScreen(
                step, back,
                onChangeCode = { cur, new ->
                    step = SecStep.WaitingAiCode
                    vm.call(onOk = { _: Unit ->
                        step = SecStep.Form
                        if (stored) { graph.vault.forget(dev); stored = false }
                        vm.message(UiMessage.Info(R.string.sec_code_changed))
                    }, onErr = { step = SecStep.Form }) { it.setAiCode(cur, new) }
                },
                onChangePanic = { cur, key ->
                    step = SecStep.WaitingPanic
                    vm.call(onOk = { _: Unit -> step = SecStep.Form; vm.message(UiMessage.Info(R.string.sec_panic_changed)) }, onErr = { step = SecStep.Form }) {
                        it.setPanicKey(cur, key)
                    }
                },
                hasStoredCode = stored,
                onForgetStored = { graph.vault.forget(dev); stored = false },
                snackbar = snackbar,
            )
        }
        Screen.Phones -> {
            var bonds by remember { mutableStateOf<BondList?>(null) }
            LaunchedEffect(Unit) { vm.call(onOk = { bonds = it }) { it.bonds() } }
            PhonesScreen(
                bonds, back,
                onRemove = { id, self ->
                    vm.call(onOk = { _: Unit ->
                        if (self) {
                            session?.link?.device?.address?.let { graph.devices.remove(it) }
                            vm.conn.disconnect()
                            vm.message(UiMessage.Info(R.string.phones_removed_self))
                        } else {
                            vm.call(onOk = { bonds = it }) { it.bonds() }
                        }
                    }) { it.removeBond(id) }
                },
                onBtSettings = { ctx.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) },
                snackbar = snackbar, busy = busy,
            )
        }
        Screen.History -> {
            var list by remember { mutableStateOf<HistList?>(null) }
            LaunchedEffect(Unit) { vm.call(onOk = { list = it }) { it.histList() } }
            HistoryScreen(list, back, onOpen = { vm.push(Screen.HistoryDetail(it)) }, snackbar = snackbar)
        }
        is Screen.HistoryDetail -> {
            var e by remember(top.idx) { mutableStateOf<HistEntry?>(null) }
            LaunchedEffect(top.idx) { vm.call(onOk = { e = it }) { it.histGet(top.idx) } }
            HistoryDetailScreen(e, back, snackbar)
        }
        Screen.Notes -> {
            var list by remember { mutableStateOf<NoteList?>(null) }
            val reload = { vm.call(onOk = { list = it }) { it.notesList() } }
            LaunchedEffect(Unit) { reload() }
            NotesScreen(
                list, back,
                onOpen = { vm.push(Screen.NoteEdit(it)) },
                onNew = { vm.push(Screen.NoteEdit(null)) },
                onSync = { vm.call(onOk = { _ -> reload() }) { it.notesSync() } },
                onDelete = { idx ->
                    val n = list?.notes?.firstOrNull { it.idx == idx }
                    vm.call(onOk = { _ -> reload() }) { it.notesDelete(if (list?.claimed == false) null else n?.i, idx) }
                },
                snackbar = snackbar, busy = busy,
            )
        }
        is Screen.NoteEdit -> {
            var note by remember(top.idx) { mutableStateOf<Note?>(null) }
            LaunchedEffect(top.idx) { top.idx?.let { i -> vm.call(onOk = { note = it }) { it.notesGet(i) } } }
            NoteEditScreen(
                note, top.idx == null, back,
                onSave = { t, c -> vm.call(onOk = { _ -> vm.back() }) { it.notesPut(note?.i, t, c, idx = if (note?.i == null) top.idx else null) } },
                snackbar = snackbar, busy = busy,
            )
        }
        Screen.Tests -> {
            var list by remember { mutableStateOf<TestList?>(null) }
            val reload = { vm.call(onOk = { list = it }) { it.testsList() } }
            LaunchedEffect(Unit) { reload() }
            TestsScreen(list, back, onOpen = { vm.push(Screen.TestDetail(it)) }, onSync = { vm.call(onOk = { _ -> reload() }) { it.testsSync() } }, snackbar = snackbar, busy = busy)
        }
        is Screen.TestDetail -> {
            var e by remember(top.idx) { mutableStateOf<TestEntry?>(null) }
            LaunchedEffect(top.idx) { vm.call(onOk = { e = it }) { it.testsGet(top.idx) } }
            TestDetailScreen(e, back, snackbar)
        }
        Screen.Update -> UpdateRoute(vm, snackbar, back)
        Screen.About -> {
            val pm = ctx.getSystemService(PowerManager::class.java)
            AboutScreen(
                BuildConfig.VERSION_NAME, !pm.isIgnoringBatteryOptimizations(ctx.packageName), back,
                onBatterySettings = { requestIgnoreBattery(ctx) },
                onBtSettings = { ctx.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) },
                onPrivacy = { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(res.getString(R.string.privacy_url)))) },
            )
        }
    }
}

/**
 * Prośba o wyłączenie optymalizacji baterii — dozwolona dla aplikacji „companion device”
 * utrzymujących połączenie z akcesorium (15.2).
 */
@SuppressLint("BatteryLife")
private fun requestIgnoreBattery(ctx: android.content.Context) {
    runCatching {
        ctx.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${ctx.packageName}")))
    }.onFailure { ctx.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
}

@Composable
private fun PairRoute(vm: AppViewModel, back: () -> Unit) {
    val ctx = LocalContext.current
    var permsOk by remember { mutableStateOf(BlePermissions.granted(ctx)) }
    var btOn by remember { mutableStateOf(BlePermissions.adapterEnabled(ctx)) }
    var scanning by remember { mutableStateOf(false) }
    var scanRound by remember { mutableIntStateOf(0) }
    val found = remember { mutableStateListOf<FoundCalculator>() }
    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permsOk = BlePermissions.granted(ctx)
        btOn = BlePermissions.adapterEnabled(ctx)
    }
    val btLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { btOn = BlePermissions.adapterEnabled(ctx) }
    LaunchedEffect(permsOk, btOn, scanRound) {
        if (!permsOk || !btOn) return@LaunchedEffect
        scanning = true
        found.clear()
        runCatching {
            withTimeoutOrNull(30_000) {
                Scanner(ctx).scan().collectLatest { f ->
                    val i = found.indexOfFirst { it.device.address == f.device.address }
                    if (i >= 0) found[i] = f else found.add(f)
                }
            }
        }
        scanning = false
    }
    PairScreen(
        PairState(permsOk, btOn, scanning, found.map { FoundItem(it.device.address, it.name, it.rssi) }),
        onBack = back,
        onGrant = { permLauncher.launch(BlePermissions.required()) },
        onEnableBt = { runCatching { btLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) } },
        onScan = { scanRound++ },
        onPick = { item ->
            val f = found.firstOrNull { it.device.address == item.key } ?: return@PairScreen
            vm.conn.connect(f.device, f.name)
            vm.back()
        },
    )
}
