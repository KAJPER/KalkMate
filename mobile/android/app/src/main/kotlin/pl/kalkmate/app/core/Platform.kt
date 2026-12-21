package pl.kalkmate.app.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.provider.Settings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.NetState
import pl.kalkmate.proto.SocketConnector
import pl.kalkmate.proto.TcpConn
import java.net.Socket

/**
 * Dostępność internetu w telefonie → `evt net` (7.1 p. 8) i decyzje tunelu.
 */
class NetMonitor(context: Context) {
    private val cm = context.getSystemService(ConnectivityManager::class.java)
    private val _state = MutableStateFlow(current())
    val state: StateFlow<NetState> = _state

    init {
        runCatching {
            cm.registerNetworkCallback(
                NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(),
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) { _state.value = current() }
                    override fun onLost(network: Network) { _state.value = current() }
                    override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) { _state.value = current() }
                },
            )
        }
    }

    fun current(): NetState {
        val n = cm.activeNetwork ?: return NetState.OFFLINE
        val caps = cm.getNetworkCapabilities(n) ?: return NetState.OFFLINE
        val online = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        val kind = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> NetState.WIFI
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetState.CELL
            else -> NetState.OTHER
        }
        return NetState(online, if (online) kind else NetState.NONE)
    }

    /** Gniazdo przez aktywną sieć (`network.socketFactory`, 15.2) z TCP_NODELAY. */
    fun connector() = object : SocketConnector({ cm.activeNetwork?.socketFactory?.createSocket() ?: Socket() }) {
        override fun connect(host: String, port: Int, timeoutMs: Int): TcpConn = super.connect(host, port, timeoutMs)
    }
}

/** Zapamiętany kalkulator (bez danych wrażliwych — Device ID i nazwa nie są sekretami, 15.1). */
@Serializable
data class KnownCalculator(val address: String, val name: String, val deviceId: String = "", val bondId: String = "", val lastSeen: Long = 0)

/** Lista sparowanych kalkulatorów w SharedPreferences (wyłączone z kopii zapasowej). */
class DeviceStore(context: Context) {
    private val prefs = context.getSharedPreferences("devices", Context.MODE_PRIVATE)
    private val _devices = MutableStateFlow(load())
    val devices: StateFlow<List<KnownCalculator>> = _devices

    private fun load(): List<KnownCalculator> = runCatching {
        KmJson.json.decodeFromString(ListSerializer(KnownCalculator.serializer()), prefs.getString("list", "[]")!!)
    }.getOrDefault(emptyList())

    fun upsert(c: KnownCalculator) {
        val l = _devices.value.filterNot { it.address == c.address || (c.deviceId.isNotEmpty() && it.deviceId == c.deviceId) } + c
        save(l.sortedByDescending { it.lastSeen })
    }

    fun remove(address: String) = save(_devices.value.filterNot { it.address == address })

    private fun save(l: List<KnownCalculator>) {
        _devices.value = l
        prefs.edit().putString("list", KmJson.json.encodeToString(ListSerializer(KnownCalculator.serializer()), l)).apply()
    }
}

object PhoneInfo {
    fun name(ctx: Context): String =
        (runCatching { Settings.Global.getString(ctx.contentResolver, Settings.Global.DEVICE_NAME) }.getOrNull() ?: Build.MODEL)
            .take(24)

    fun os(): String = "Android ${Build.VERSION.RELEASE}".take(24)
}
