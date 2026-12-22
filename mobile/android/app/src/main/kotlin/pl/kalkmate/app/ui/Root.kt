package pl.kalkmate.app.ui

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.core.net.toUri
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withTimeoutOrNull
import pl.kalkmate.app.BuildConfig
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountException
import pl.kalkmate.app.ble.BlePermissions
import pl.kalkmate.app.ble.FoundCalculator
import pl.kalkmate.app.ble.Scanner
import pl.kalkmate.app.core.LinkState
import pl.kalkmate.app.core.Session
import pl.kalkmate.app.push.PushPrompt
import pl.kalkmate.app.ui.account.AccountRoute
import pl.kalkmate.app.ui.account.AssignDialog
import pl.kalkmate.app.ui.account.SolveDetailScreen
import pl.kalkmate.app.ui.account.TextDetailScreen
import pl.kalkmate.app.ui.account.attempt
import pl.kalkmate.app.ui.account.openUrl
import pl.kalkmate.app.ui.screens.*
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmIcon
import pl.kalkmate.proto.BleConfig
import pl.kalkmate.proto.BondList
import pl.kalkmate.proto.HistEntry
import pl.kalkmate.proto.HistList
import pl.kalkmate.proto.Note
import pl.kalkmate.proto.NoteList
import pl.kalkmate.proto.RpcException
import pl.kalkmate.proto.SettingsResp
import pl.kalkmate.proto.TestEntry
import pl.kalkmate.proto.TestList
import pl.kalkmate.proto.WifiAp
import pl.kalkmate.proto.WifiList

/** Korzeń UI: zakładki, nawigacja i powiązanie ekranów (bezstanowych) z sesją kalkulatora i kontem. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KalkMateRoot(vm: AppViewModel, activity: FragmentActivity) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val graph = (ctx.applicationContext as KalkMateApp).graph
    val link by vm.conn.state.collectAsStateWithLifecycle()
    val known by graph.devices.devices.collectAsStateWithLifecycle()
    val user by vm.account.user.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(Unit) {
        vm.messages.collect { m ->
            snackbar.showSnackbar(
                when (m) {
                    is UiMessage.Error -> errorString(res, m.code, m.detail)
                    is UiMessage.Info -> res.getString(m.res)
                },
            )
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
    val installing = vm.otaProgress.value != null
    BackHandler(enabled = !vm.atRoot || vm.tab != Tab.Calculator || installing) { if (!installing) vm.back() }

    // Powitanie: nie ma jeszcze ani kalkulatora, ani konta.
    val idle = link is LinkState.Idle || link is LinkState.Failed
    val welcome = vm.top == Screen.Home && idle && known.isEmpty() && user == null
    val showBar = vm.atRoot && !welcome && !WindowInsets.isImeVisible
    val holder = rememberSaveableStateHolder()
    CompositionLocalProvider(LocalSnackbar provides snackbar) {
        Column(Modifier.fillMaxSize().background(Km.Bg)) {
            Box(Modifier.weight(1f).then(if (showBar) Modifier.consumeWindowInsets(WindowInsets.navigationBars) else Modifier)) {
                val top = vm.top
                holder.SaveableStateProvider("${vm.tab}/${vm.stack.size}/${top.key}") {
                    if (welcome) {
                        WelcomeScreen((link as? LinkState.Failed)?.let { it.code to it.detail }, { vm.push(Screen.Pair) }, vm.conn::connectDemo, { vm.open(Tab.Account) }) { vm.push(Screen.About) }
                    } else {
                        ScreenContent(vm, activity, top, link)
                    }
                }
            }
            if (showBar) BottomBar(vm.tab, vm::select)
        }
        if (!installing) PushPrompt(vm.push)
    }
}

@Composable
fun BottomBar(current: Tab, onSelect: (Tab) -> Unit) {
    Column {
        HorizontalDivider(color = Km.Line)
        NavigationBar(containerColor = Km.Bg) {
            Tab.entries.forEach { t ->
                NavigationBarItem(
                    selected = t == current, onClick = { onSelect(t) },
                    icon = { KmIcon(t.icon, null, tint = if (t == current) Km.Ink else Km.Muted) },
                    label = { Text(stringResource(t.title), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium) },
                    colors = NavigationBarItemDefaults.colors(indicatorColor = Km.Signal, selectedTextColor = Km.Text, unselectedTextColor = Km.Muted),
                )
            }
        }
    }
}

@Composable
private fun ScreenContent(vm: AppViewModel, activity: FragmentActivity, top: Screen, link: LinkState) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val graph = (ctx.applicationContext as KalkMateApp).graph
    val back: () -> Unit = { vm.back() }
    val session = (link as? LinkState.Connected)?.session
    val locked by vm.conn.locked.collectAsStateWithLifecycle()
    val busy by vm.busy
    val goCalculator = { vm.open(Tab.Calculator) }

    if (AccountRoute(vm, top, back)) return
    // Chwilowa utrata połączenia albo odnośnik bez kalkulatora: wyjaśnienie zamiast pustego ekranu.
    if (top.needsSession && (session == null || (locked && vm.otaProgress.value == null && !(top == Screen.Update && vm.otaDone.value != null)))) {
        NoCalculatorScreen(titleOf(top), session != null, back, goCalculator)
        return
    }
    when (top) {
        Screen.Home -> if (session != null) DashboardRoute(vm, activity, session) else {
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
                onAdd = { vm.push(Screen.Pair) }, onDemo = vm.conn::connectDemo, onCancel = vm.conn::disconnect,
            )
        }
        Screen.Pair -> PairRoute(vm, back)
        Screen.Notebook -> NotebookRoute(vm, session, locked, goCalculator)
        Screen.SettingsHome -> SettingsHomeScreen(session != null, locked, vm::push, goCalculator)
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
                busy = busy,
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
                busy = busy,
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
                busy = busy,
            )
        }
        is Screen.HistoryDetail -> {
            var e by remember(top.idx) { mutableStateOf<HistEntry?>(null) }
            LaunchedEffect(top.idx) { vm.call(onOk = { e = it }) { it.histGet(top.idx) } }
            SolveDetailScreen(e?.q, e?.a, e?.q == PHOTO_QUESTION, null, back)
        }
        is Screen.NoteEdit -> {
            var note by remember(top.idx) { mutableStateOf<Note?>(null) }
            LaunchedEffect(top.idx) { top.idx?.let { i -> vm.call(onOk = { note = it }) { it.notesGet(i) } } }
            NoteEditScreen(
                note, top.idx == null, back,
                onSave = { t, c -> vm.call(onOk = { _ -> vm.back() }) { it.notesPut(note?.i, t, c, idx = if (note?.i == null) top.idx else null) } },
                busy = busy,
            )
        }
        is Screen.TestDetail -> {
            var e by remember(top.idx) { mutableStateOf<TestEntry?>(null) }
            LaunchedEffect(top.idx) { vm.call(onOk = { e = it }) { it.testsGet(top.idx) } }
            TextDetailScreen(e?.t ?: stringResource(R.string.tests_title), e?.c, null, back)
        }
        Screen.Update -> UpdateRoute(vm, back)
        Screen.About -> {
            val pm = ctx.getSystemService(PowerManager::class.java)
            AboutScreen(
                BuildConfig.VERSION_NAME, !pm.isIgnoringBatteryOptimizations(ctx.packageName), back,
                onBatterySettings = { requestIgnoreBattery(ctx) },
                onBtSettings = { ctx.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) },
                onPrivacy = { ctx.openUrl(res.getString(R.string.privacy_url)) },
            )
        }
        else -> Unit
    }
}

@Composable
private fun titleOf(s: Screen): String = stringResource(
    when (s) {
        Screen.Settings -> R.string.calc_settings_title
        Screen.Wifi -> R.string.wifi_title
        Screen.Security -> R.string.security_title
        Screen.Phones -> R.string.phones_title
        Screen.Update -> R.string.update_title
        is Screen.HistoryDetail -> R.string.history_title
        is Screen.NoteEdit -> R.string.notes_title
        is Screen.TestDetail -> R.string.tests_title
        else -> R.string.tab_calculator
    },
)

@Composable
private fun DashboardRoute(vm: AppViewModel, activity: FragmentActivity, session: Session) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val graph = (ctx.applicationContext as KalkMateApp).graph
    val locked by vm.conn.locked.collectAsStateWithLifecycle()
    val status by vm.conn.status.collectAsStateWithLifecycle()
    val tunnel by vm.conn.tunnel.collectAsStateWithLifecycle()
    val solve by vm.conn.solve.collectAsStateWithLifecycle()
    val net by vm.conn.net.state.collectAsStateWithLifecycle()
    val busy by vm.busy
    val user by vm.account.user.collectAsStateWithLifecycle()
    val devices by vm.account.devices.collectAsStateWithLifecycle()
    LaunchedEffect(session) { while (true) { vm.conn.refreshStatus(); kotlinx.coroutines.delay(30_000) } }
    LaunchedEffect(vm.account, user?.id) { if (user != null && devices == null) runCatching { vm.account.deviceList() } }
    val dev = session.hello.dev
    var assigning by remember { mutableStateOf(false) }
    var assignBusy by remember { mutableStateOf(false) }
    var assignError by remember { mutableStateOf<AccountException?>(null) }
    val ticket = vm.ticket.value
    DashboardScreen(
        DashState(
            session.hello.name, dev, status?.fw ?: session.hello.fw, session.demo, locked, status, tunnel, solve,
            session.demo || net.online, session.hello.caps,
            canRemember = !session.demo && graph.vault.canUseBiometrics(),
            hasStoredCode = !session.demo && graph.vault.hasCode(dev),
            account = remember(user, devices, dev) { AppAccount(user != null, user?.email.orEmpty(), vm.account.owns(dev)) },
            newVersion = ticket?.takeIf { it.newer }?.version,
        ),
        DashActions(
            unlock = { code, rememberIt ->
                vm.launch {
                    try {
                        vm.busy.value = true
                        vm.conn.unlock(code)
                        if (rememberIt) graph.vault.store(activity, dev, code, res.getString(R.string.bio_store_title), res.getString(R.string.cancel))
                    } catch (e: RpcException) {
                        vm.message(UiMessage.Error(e.err, e.msg, e.int("left")?.toString()))
                    } finally { vm.busy.value = false }
                }
            },
            unlockBiometric = {
                vm.launch {
                    val code = graph.vault.load(activity, dev, res.getString(R.string.bio_unlock_title), res.getString(R.string.cancel)) ?: return@launch
                    try { vm.conn.unlock(code) } catch (e: RpcException) {
                        if (e.err == "E_AUTH") graph.vault.forget(dev)
                        vm.message(UiMessage.Error(e.err, e.msg, null))
                    }
                }
            },
            lock = { vm.launch { runCatching { vm.conn.lock() } } },
            open = vm::push,
            disconnect = vm.conn::disconnect,
            flushQueue = { vm.call(onOk = { _: Unit -> vm.launch { vm.conn.refreshStatus() } }) { it.queueFlush() } },
            refreshAccount = { vm.call(onOk = { _ -> vm.launch { vm.conn.refreshStatus() } }) { it.accountRefresh() } },
            signIn = { vm.open(Tab.Account) },
            assign = { assigning = true; assignError = null },
        ),
        busy = busy,
    )
    if (assigning) AssignDialog(session.hello.name, user?.email.orEmpty(), assignBusy, assignError, { assigning = false }) { code ->
        vm.launch {
            assignBusy = true
            assignError = attempt { vm.account.assignDevice(dev, code) }
            assignBusy = false
            if (assignError == null) { assigning = false; vm.afterAssigned() }
        }
    }
}

/** Zeszyt z kalkulatora; ostatnio wczytane listy zostają w pamięci na czas połączenia. */
@Composable
private fun NotebookRoute(vm: AppViewModel, session: Session?, locked: Boolean, goCalculator: () -> Unit) {
    val ready = session != null && !locked
    val user by vm.account.user.collectAsStateWithLifecycle()
    val busy by vm.busy
    var seg by rememberSaveable { mutableIntStateOf(0) }
    var hist by remember(session) { mutableStateOf(vm.cache["hist"] as HistList?) }
    var notes by remember(session) { mutableStateOf(vm.cache["calcNotes"] as NoteList?) }
    var tests by remember(session) { mutableStateOf(vm.cache["calcTests"] as TestList?) }
    val answers = remember(session) { mutableStateMapOf<Int, String>() }
    val reloadNotes = { vm.call(onOk = { notes = it; vm.cache["calcNotes"] = it }) { it.notesList() } }
    val reloadTests = { vm.call(onOk = { tests = it; vm.cache["calcTests"] = it }) { it.testsList() } }
    LaunchedEffect(session, ready, seg) {
        if (!ready) return@LaunchedEffect
        when (seg) {
            0 -> vm.call(onOk = { hist = it; vm.cache["hist"] = it }) { it.histList() }
            1 -> reloadNotes()
            else -> reloadTests()
        }
    }
    LaunchedEffect(session, hist) {
        // Początek rozwiązania do podglądu — najwyżej 5 wpisów, po cichu (błąd = brak podglądu).
        answers.clear()
        for (h in hist?.items.orEmpty()) runCatching { session?.client?.histGet(h.idx) }.getOrNull()?.let { answers[h.idx] = it.a.take(240) } ?: break
    }
    NotebookScreen(
        NotebookState(seg, hist, answers, notes, tests, busy, ready, session != null, user != null),
        NotebookActions(
            segment = { seg = it },
            openHistory = { vm.push(Screen.HistoryDetail(it)) },
            openNote = { vm.push(Screen.NoteEdit(it)) },
            newNote = { vm.push(Screen.NoteEdit(null)) },
            deleteNote = { idx ->
                val n = notes?.notes?.firstOrNull { it.idx == idx }
                vm.call(onOk = { _ -> reloadNotes() }) { it.notesDelete(if (notes?.claimed == false) null else n?.i, idx) }
            },
            openTest = { vm.push(Screen.TestDetail(it)) },
            sync = { if (seg == 1) vm.call(onOk = { _ -> reloadNotes() }) { it.notesSync() } else vm.call(onOk = { _ -> reloadTests() }) { it.testsSync() } },
            goCalculator = goCalculator,
            accountHistory = { vm.open(Tab.Account, Screen.Solves) },
        ),
    )
}

/**
 * Prośba o wyłączenie optymalizacji baterii — dozwolona dla aplikacji „companion device”
 * utrzymujących połączenie z akcesorium (15.2).
 */
@SuppressLint("BatteryLife")
private fun requestIgnoreBattery(ctx: android.content.Context) {
    runCatching {
        ctx.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, "package:${ctx.packageName}".toUri()))
    }.onFailure { ctx.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
}

@Composable
private fun PairRoute(vm: AppViewModel, back: () -> Unit) {
    val ctx = LocalContext.current
    val link by vm.conn.state.collectAsStateWithLifecycle()
    var step by rememberSaveable { mutableStateOf(PairStep.Prepare) }
    var name by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf<Pair<String, String?>?>(null) }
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
    LaunchedEffect(permsOk, btOn, scanRound, step) {
        if (!permsOk || !btOn || step != PairStep.Pick) return@LaunchedEffect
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
    LaunchedEffect(link, step) {
        if (step != PairStep.Code) return@LaunchedEffect
        when (val l = link) {
            is LinkState.Connected -> step = PairStep.Done
            is LinkState.Failed -> { error = l.code to l.detail; step = PairStep.Pick }
            else -> Unit
        }
    }
    val cancel = {
        when (step) {
            PairStep.Pick -> { error = null; step = PairStep.Prepare }
            PairStep.Code -> { vm.conn.disconnect(); step = PairStep.Pick }
            else -> back()
        }
    }
    BackHandler(onBack = cancel)
    PairScreen(
        PairState(permsOk, btOn, scanning, found.map { FoundItem(it.device.address, it.name, it.rssi) }, step, name, (link as? LinkState.Connecting)?.stage ?: "connect", error),
        onBack = cancel,
        onNext = { step = PairStep.Pick },
        onGrant = { permLauncher.launch(BlePermissions.required()) },
        onEnableBt = { runCatching { btLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) } },
        onScan = { error = null; scanRound++ },
        onPick = { item ->
            val f = found.firstOrNull { it.device.address == item.key } ?: return@PairScreen
            error = null
            name = f.name
            vm.conn.connect(f.device, f.name)
            step = PairStep.Code
        },
        onDone = back,
    )
}
