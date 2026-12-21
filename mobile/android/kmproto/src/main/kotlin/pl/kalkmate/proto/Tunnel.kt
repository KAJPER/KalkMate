package pl.kalkmate.proto

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.ConnectException
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/** Lista dozwolonych celów tunelu (3.2 p. 2, Z11). Wbudowana w aplikację. */
object TunnelPolicy {
    val ALLOWED_HOSTS = setOf("api.kalkmate.pl", "ca.kalkmate.pl", "kalkmate.pl")
    const val ALLOWED_PORT = 443
    const val MAX_TUNNELS = 2

    fun isAllowed(host: String, port: Int): Boolean = port == ALLOWED_PORT && host.lowercase() in ALLOWED_HOSTS
}

/** Połączenie TCP (abstrakcja dla testów i `Network.socketFactory` na Androidzie). */
interface TcpConn {
    val input: InputStream
    val output: OutputStream
    fun shutdownOutput()
    fun close()
}

fun interface TcpConnector {
    /** Blokujące połączenie TCP — wołane na Dispatchers.IO. */
    fun connect(host: String, port: Int, timeoutMs: Int): TcpConn
}

/** Domyślny łącznik JVM (`java.net.Socket`, TCP_NODELAY). */
open class SocketConnector(private val socketFactory: () -> Socket = { Socket() }) : TcpConnector {
    override fun connect(host: String, port: Int, timeoutMs: Int): TcpConn {
        val s = socketFactory()
        s.tcpNoDelay = true
        s.connect(InetSocketAddress(host, port), timeoutMs)
        return object : TcpConn {
            override val input: InputStream = s.getInputStream()
            override val output: OutputStream = s.getOutputStream()
            override fun shutdownOutput() { runCatching { s.shutdownOutput() } }
            override fun close() { runCatching { s.close() } }
        }
    }
}

/** Statystyki tunelu — wolno logować wyłącznie metadane (3.2 p. 3). */
data class TunnelStats(val open: Int = 0, val total: Int = 0, val bytesUp: Long = 0, val bytesDown: Long = 0, val lastError: String? = null)

/**
 * Strona telefonu tunelu (9.9): obsługuje `tun.open` od kalkulatora, łączy TCP z hostem z listy
 * i przepycha bajty bez zmian w obu kierunkach. TLS jest końcówka-końcówka (kalkulator ↔ serwer).
 */
class TunnelHost(
    private val endpoint: KmEndpoint,
    private val scope: CoroutineScope,
    private val connector: TcpConnector,
    /** Czy telefon ma teraz internet (z `ConnectivityManager`). */
    private val online: () -> Boolean = { true },
    private val log: (String) -> Unit = {},
) {
    private val openCount = AtomicInteger(0)
    private val _stats = MutableStateFlow(TunnelStats())
    val stats: StateFlow<TunnelStats> = _stats
    private val up = AtomicLong(0)
    private val down = AtomicLong(0)

    suspend fun handleOpen(req: JsonObject, ctx: RequestContext): JsonObject {
        val chan = req.int("chan") ?: throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", "chan") })
        val host = req.str("host") ?: throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", "host") })
        val port = req.int("port") ?: 443
        val calcWindow = req.int("window") ?: 16384
        val connectMs = (req.int("connectMs") ?: 12_000).coerceIn(1000, 15_000)
        if (!TunnelPolicy.isAllowed(host, port)) {
            log("tunel odrzucony: $host:$port")
            throw RpcException("E_FORBIDDEN")
        }
        if (!online()) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
        if (openCount.incrementAndGet() > TunnelPolicy.MAX_TUNNELS) {
            openCount.decrementAndGet(); throw RpcException("E_BUSY")
        }
        val t0 = System.currentTimeMillis()
        val conn = try {
            withTimeout(connectMs.toLong()) { withContext(Dispatchers.IO) { connector.connect(host, port, connectMs) } }
        } catch (e: Exception) {
            closed()
            val detail = when (e) {
                is UnknownHostException -> "dns"
                is ConnectException -> "refused"
                is SocketTimeoutException, is TimeoutCancellationException -> "timeout"
                else -> "reset"
            }
            log("tunel $host: błąd połączenia ($detail)")
            throw RpcException("E_NET", body = buildJsonObject { put("detail", detail) })
        }
        log("tunel #$chan → $host:$port połączony w ${System.currentTimeMillis() - t0} ms")
        _stats.value = _stats.value.copy(open = openCount.get(), total = _stats.value.total + 1)

        // Kalkulator → serwer: bloki z DATA_TX trafiają do kolejki zapisu gniazda.
        val queued = AtomicLong(0)
        val toSocket = Channel<ByteArray>(Channel.UNLIMITED)
        val windowFn = { (Proto.PHONE_WINDOW - queued.get()).coerceAtLeast(0).toInt() }
        val rx = endpoint.receive(chan, window = windowFn) { _, b ->
            queued.addAndGet(b.size.toLong())
            toSocket.trySend(b)
        }
        val src = BufferSource()
        var finished = false
        val finish: (String?, String?) -> Unit = { err, detail ->
            if (!finished) {
                finished = true
                conn.close()
                toSocket.close()
                closed()
                if (err != null) _stats.value = _stats.value.copy(lastError = "$err${detail?.let { "/$it" } ?: ""}")
                log("tunel #$chan zamknięty${err?.let { " ($it)" } ?: ""}, ↑${up.get()} B ↓${down.get()} B")
            }
        }
        endpoint.onReset(chan) { err, msg -> finish(err, msg) }

        // Zapis do gniazda.
        scope.launch(Dispatchers.IO) {
            try {
                for (b in toSocket) {
                    conn.output.write(b)
                    conn.output.flush()
                    val before = queued.getAndAdd(-b.size.toLong())
                    up.addAndGet(b.size.toLong())
                    _stats.value = _stats.value.copy(bytesUp = up.get())
                    if (Proto.PHONE_WINDOW - before < Proto.DEFAULT_BLOCK) endpoint.sendWindowUpdate(chan)
                }
            } catch (e: IOException) {
                if (!finished) { endpoint.reset(chan, "E_NET", "reset"); finish("E_NET", "reset") }
            }
        }
        rx.completion.invokeOnCompletion { t ->
            if (t == null) {
                // LAST od kalkulatora → po opróżnieniu kolejki shutdown(SHUT_WR).
                toSocket.close()
                scope.launch(Dispatchers.IO) {
                    while (queued.get() > 0 && !finished) delay(20)
                    conn.shutdownOutput()
                }
            }
        }

        ctx.afterResponse {
            val tx = endpoint.send(chan, src, window = calcWindow)
            tx.completion.invokeOnCompletion { t ->
                if (t == null) scope.launch {
                    // Oba kierunki zakończone → zamknij gniazdo.
                    rx.completion.join()
                    finish(null, null)
                }
            }
            // Odczyt z gniazda → strumień do kalkulatora.
            scope.launch(Dispatchers.IO) {
                val buf = ByteArray(4096)
                try {
                    while (!finished) {
                        if (src.buffered > Proto.PHONE_WINDOW) { delay(10); continue }
                        val n = conn.input.read(buf)
                        if (n < 0) break
                        src.offer(buf, 0, n)
                        down.addAndGet(n.toLong())
                        _stats.value = _stats.value.copy(bytesDown = down.get())
                        endpoint.wake(chan)
                    }
                    src.finish()
                    endpoint.wake(chan)
                } catch (e: IOException) {
                    if (!finished) { endpoint.reset(chan, "E_NET", "reset"); finish("E_NET", "reset") }
                }
            }
        }
        return buildJsonObject { put("window", Proto.PHONE_WINDOW) }
    }

    private fun closed() {
        val n = openCount.decrementAndGet().coerceAtLeast(0)
        _stats.value = _stats.value.copy(open = n)
    }
}
