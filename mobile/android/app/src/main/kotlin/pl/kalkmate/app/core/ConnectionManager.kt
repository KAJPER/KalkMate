package pl.kalkmate.app.core

import android.bluetooth.BluetoothDevice
import android.content.Context
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import pl.kalkmate.app.BuildConfig
import pl.kalkmate.app.ble.KmLink
import pl.kalkmate.app.ble.LinkException
import pl.kalkmate.app.service.LinkService
import pl.kalkmate.proto.Battery
import pl.kalkmate.proto.Caps
import pl.kalkmate.proto.FwTicket
import pl.kalkmate.proto.HelloReq
import pl.kalkmate.proto.HelloResp
import pl.kalkmate.proto.KalkClient
import pl.kalkmate.proto.KmEndpoint
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.Proto
import pl.kalkmate.proto.RpcException
import pl.kalkmate.proto.SolveEvt
import pl.kalkmate.proto.Status
import pl.kalkmate.proto.TunnelHost
import pl.kalkmate.proto.TunnelStats
import pl.kalkmate.proto.VersionCheck
import pl.kalkmate.proto.evtName
import pl.kalkmate.proto.sim.DemoCalculator
import pl.kalkmate.proto.sim.MemoryLinkPair
import pl.kalkmate.proto.str

/** Aktywna sesja z kalkulatorem (BLE albo demo). */
class Session(
    val client: KalkClient,
    val hello: HelloResp,
    val demo: Boolean,
    val tunnel: TunnelHost?,
    val demoCalculator: DemoCalculator?,
    internal val link: KmLink?,
) {
    fun has(cap: String) = cap in hello.caps
}

sealed interface LinkState {
    data object Idle : LinkState
    data class Connecting(val name: String, val stage: String) : LinkState
    data class Connected(val session: Session) : LinkState
    /** Połączenie zerwane — trwa ponowne łączenie w tle (autoConnect). */
    data class Reconnecting(val name: String, val reason: String?) : LinkState
    data class Failed(val code: String, val detail: String?) : LinkState
}

/**
 * Zarządza połączeniem z kalkulatorem: sekwencja 7.1, `hello`, odblokowanie, zdarzenia,
 * tunel (`tun.open`), `evt net`, ponowne łączenie i usługa pierwszoplanowa.
 */
class ConnectionManager(
    private val context: Context,
    private val scope: CoroutineScope,
    val net: NetMonitor,
    val devices: DeviceStore,
) {
    private val tag = "KalkConn"
    private val _state = MutableStateFlow<LinkState>(LinkState.Idle)
    val state: StateFlow<LinkState> = _state

    private val _locked = MutableStateFlow(true)
    val locked: StateFlow<Boolean> = _locked

    private val _status = MutableStateFlow<Status?>(null)
    val status: StateFlow<Status?> = _status

    private val _solve = MutableStateFlow<SolveEvt?>(null)
    val solve: StateFlow<SolveEvt?> = _solve

    private val _tunnel = MutableStateFlow(TunnelStats())
    val tunnel: StateFlow<TunnelStats> = _tunnel

    /** Zdarzenia jednorazowe dla UI (np. `bye`). */
    private val _notices = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val notices: SharedFlow<String> = _notices

    private var sessionJob: Job? = null
    private var userDisconnect = false
    /** Po aktualizacji: wymuś `account.refresh` po ponownym połączeniu (11.5). */
    var refreshAccountAfterReconnect = false

    val session: Session? get() = (_state.value as? LinkState.Connected)?.session

    // ---------- demo ----------

    fun connectDemo() {
        disconnect()
        userDisconnect = false
        val job = Job()
        sessionJob = job
        val s = CoroutineScope(scope.coroutineContext + job)
        val pair = MemoryLinkPair(s)
        val calc = pair.calculator
        calc.ticketProvider = { beta -> KmJson.toObj(demoTicket(beta, calc.fw)) }
        calc.onReboot = { scope.launch { delay(1500); if (session?.demo == true) afterDemoReboot(pair) } }
        _state.value = LinkState.Connecting("KalkMate-3B94", "hello")
        s.launch {
            try {
                startSession(pair.client, pair.phone, demo = true, link = null, tunnel = null, demoCalc = calc, mtu = pair.mtu)
            } catch (e: Exception) {
                _state.value = LinkState.Failed(code(e), e.message)
            }
        }
    }

    private suspend fun afterDemoReboot(pair: MemoryLinkPair) {
        // Demo: po „restarcie” ta sama para łączy — nowy hello pokazuje nową wersję.
        _locked.value = true
        startSession(pair.client, pair.phone, demo = true, link = null, tunnel = null, demoCalc = pair.calculator, mtu = pair.mtu)
    }

    private fun demoTicket(beta: Boolean, current: String): FwTicket {
        val version = if (beta) "3.1.0" else "3.0.1"
        val img = DemoCalculator.fakeImage(version, 320 * 1024)
        val downgrade = pl.kalkmate.proto.SemVer.compare(version, current) < 0
        return FwTicket(
            version = version, channel = if (beta) "beta" else "stable", downgrade = downgrade,
            notes = if (beta) "Beta: szybsze rozwiązywanie zdjęć, nowe ekrany OLED." else "Poprawki stabilności BLE i Wi-Fi.",
            size = img.size.toLong(), sha256 = DemoCalculator.sha256Hex(img), sig = "TUVZQ0lRRGVtbw==",
            url = "demo://firmware/v$version.bin", expiresAt = System.currentTimeMillis() / 1000 + 86400,
            newer = pl.kalkmate.proto.SemVer.compare(version, current) != 0,
        )
    }

    // ---------- BLE ----------

    fun connect(device: BluetoothDevice, displayName: String, autoConnect: Boolean = false) {
        disconnect()
        userDisconnect = false
        val job = Job()
        sessionJob = job
        val s = CoroutineScope(scope.coroutineContext + job)
        s.launch { connectLoop(s, device, displayName, autoConnect) }
    }

    private suspend fun connectLoop(s: CoroutineScope, device: BluetoothDevice, name: String, autoFirst: Boolean) {
        var auto = autoFirst
        var failures = 0
        while (!userDisconnect) {
            _state.value = if (auto) LinkState.Reconnecting(name, null) else LinkState.Connecting(name, "connect")
            lateinit var endpoint: KmEndpoint
            val link = KmLink(context, device, { endpoint.onCtrlFrame(it) }, { endpoint.onDataFrame(it) })
            endpoint = KmEndpoint(phone = true, link = link, parentScope = s, log = { Log.d(tag, it) })
            val lost = kotlinx.coroutines.CompletableDeferred<Int>()
            link.onDisconnect = { lost.complete(it) }
            try {
                val info = link.open(auto) { st -> if (!auto) _state.value = LinkState.Connecting(name, st) }
                when (val v = VersionCheck.negotiate(Proto.VERSION, Proto.VERSION_MIN, info.p, info.pm)) {
                    is VersionCheck.Ok -> Unit
                    else -> throw LinkException(if (v == VersionCheck.UpdateApp) "E_UPDATE_APP" else "E_UPDATE_CALC", info.fw)
                }
                val base = net.connector()
                val connector = if (BuildConfig.DEBUG && BuildConfig.DEBUG_TUNNEL_IP.isNotEmpty()) {
                    pl.kalkmate.proto.TcpConnector { _, port, t -> base.connect(BuildConfig.DEBUG_TUNNEL_IP, port, t) }
                } else {
                    base
                }
                val tunnel = TunnelHost(endpoint, s, connector, online = { net.state.value.online }, log = { Log.i(tag, it) })
                endpoint.handler = { cmd, req, ctx ->
                    when (cmd) {
                        "tun.open" -> { link.setHighPriority(true); tunnel.handleOpen(req, ctx) }
                        "ping" -> buildJsonObject { put("time", System.currentTimeMillis() / 1000); put("upS", 0) }
                        else -> throw RpcException("E_UNKNOWN_CMD")
                    }
                }
                startSession(KalkClient(endpoint), endpoint, demo = false, link = link, tunnel = tunnel, demoCalc = null, mtu = link.attMtu)
                failures = 0
                devices.upsert(KnownCalculator(device.address, session?.hello?.name ?: name, session?.hello?.dev ?: "", session?.hello?.bondId ?: "", System.currentTimeMillis()))
                LinkService.start(context)
                val status = lost.await()
                Log.i(tag, "rozłączono (status $status)")
            } catch (e: Exception) {
                Log.w(tag, "połączenie nieudane: ${e.message}")
                if (e is LinkException && e.code in setOf("E_UPDATE_APP", "E_UPDATE_CALC", "E_BOND")) {
                    link.close(); endpoint.close()
                    _state.value = LinkState.Failed(e.code, e.message); return
                }
                failures++
                if (!auto && failures >= 1) {
                    link.close(); endpoint.close()
                    _state.value = LinkState.Failed(code(e), e.message); return
                }
            } finally {
                endpoint.close()
                link.close()
            }
            if (userDisconnect) break
            // Ponowne łączenie w tle (autoConnect na adresie tożsamości z bondu, 15.2).
            auto = true
            delay((1000L * failures).coerceAtMost(10_000))
        }
        _state.value = LinkState.Idle
        LinkService.stop(context)
    }

    private suspend fun startSession(
        client: KalkClient,
        endpoint: KmEndpoint,
        demo: Boolean,
        link: KmLink?,
        tunnel: TunnelHost?,
        demoCalc: DemoCalculator?,
        mtu: Int,
    ) {
        if (!demo) _state.value = LinkState.Connecting((_state.value as? LinkState.Connecting)?.name ?: "", "hello")
        val hello = client.hello(
            HelloReq(
                app = "android/${BuildConfig.VERSION_NAME}", phone = PhoneInfo.name(context), os = PhoneInfo.os(),
                mtu = mtu, time = System.currentTimeMillis() / 1000,
                net = if (demo) pl.kalkmate.proto.NetState(true, "wifi") else net.state.value, caps = Caps.PHONE,
            ),
        )
        _locked.value = hello.locked
        val session = Session(client, hello, demo, tunnel, demoCalc, link)
        _state.value = LinkState.Connected(session)
        val sc = CoroutineScope(scope.coroutineContext + (sessionJob ?: Job()))
        sc.launch { endpoint.events.collect { onEvent(session, it) } }
        if (!demo) sc.launch { net.state.drop(1).collect { runCatching { client.sendNet(it) } } }
        tunnel?.let { t -> sc.launch { t.stats.collect { st -> _tunnel.value = st; if (st.open == 0) link?.setHighPriority(false) } } }
        refreshStatus()
        if (refreshAccountAfterReconnect && !hello.locked) {
            refreshAccountAfterReconnect = false
            runCatching { client.accountRefresh() }
        }
    }

    private fun onEvent(session: Session, e: JsonObject) {
        when (e.evtName) {
            "state" -> _status.value = _status.value?.copy(state = e.str("state") ?: return)
            "battery" -> _status.value = _status.value?.copy(bat = runCatching { KmJson.decode<Battery>(e) }.getOrNull() ?: return)
            "solve" -> {
                val ev = runCatching { KmJson.decode<SolveEvt>(e) }.getOrNull() ?: return
                _solve.value = ev
                if (!session.demo) LinkService.onSolve(context, ev)
            }
            "bye" -> {
                val reason = e.str("reason") ?: "user"
                _locked.value = true
                _notices.tryEmit("bye:$reason")
                if (reason == "reboot") refreshAccountAfterReconnect = true
            }
        }
    }

    suspend fun refreshStatus() {
        val s = session ?: return
        runCatching { s.client.status() }.onSuccess { _status.value = it }
    }

    suspend fun unlock(code: String) {
        val s = session ?: throw RpcException("E_NET")
        s.client.unlock(code)
        _locked.value = false
        refreshStatus()
        if (refreshAccountAfterReconnect) {
            refreshAccountAfterReconnect = false
            runCatching { s.client.accountRefresh() }
        }
    }

    suspend fun lock() {
        session?.client?.lock()
        _locked.value = true
    }

    /** Oznacza zablokowanie po błędzie E_LOCKED (np. kalkulator wrócił do trybu kalkulatora). */
    fun markLocked() { _locked.value = true }

    fun disconnect() {
        userDisconnect = true
        val s = session
        sessionJob?.cancel()
        sessionJob = null
        s?.link?.close()
        _status.value = null
        _solve.value = null
        _locked.value = true
        _state.value = LinkState.Idle
        if (s != null && !s.demo) LinkService.stop(context)
    }

    companion object {
        fun code(e: Throwable): String = when (e) {
            is LinkException -> e.code
            is RpcException -> e.err
            is KalkClient.VersionMismatch -> if (e.check == VersionCheck.UpdateApp) "E_UPDATE_APP" else "E_UPDATE_CALC"
            else -> "E_INTERNAL"
        }
    }
}

/** Pomocnicze: czy błąd oznacza zablokowaną sesję. */
fun Throwable.isLocked() = this is RpcException && err == "E_LOCKED"
