package pl.kalkmate.proto

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/**
 * Łącze ramek (BLE albo pamięć w trybie demo). Implementacja MUSI zachować kolejność
 * wysyłanych ramek (kolejka GATT) i wołać [KmEndpoint.onCtrlFrame]/[KmEndpoint.onDataFrame]
 * w kolejności odbioru notyfikacji.
 */
interface FrameLink {
    /** Telefon: zapis do CTRL_RX; kalkulator: notyfikacja CTRL_TX. */
    suspend fun sendCtrl(frame: ByteArray)

    /** Telefon: zapis do DATA_RX; kalkulator: notyfikacja DATA_TX. */
    suspend fun sendData(frame: ByteArray)

    /** ATT_MTU − 3 − 12 − 4. */
    val maxPayload: Int
}

/** Błąd RPC: odpowiedź `ok:false` albo błąd lokalny (E_TIMEOUT, E_NET przy zerwaniu). */
class RpcException(val err: String, val msg: String? = null, val body: JsonObject = JsonObject(emptyMap())) :
    Exception("$err${if (msg != null) ": $msg" else ""}") {
    fun int(name: String): Int? = body[name]?.jsonPrimitive?.intOrNull
    fun str(name: String): String? = (body[name] as? JsonPrimitive)?.takeIf { it.isString }?.content
}

/** Strumień przychodzący (np. blob historii). */
class IncomingStream internal constructor(val chan: Int, internal val rx: StreamReceiver) {
    val completion = CompletableDeferred<Unit>()
    val received = MutableStateFlow(0L)
}

/** Strumień wychodzący (np. obraz firmware). */
class OutgoingStream internal constructor(val chan: Int, internal val tx: StreamSender) {
    val completion = CompletableDeferred<Unit>()
    /** Bajty potwierdzone przez odbiorcę. */
    val acked = MutableStateFlow(tx.acked)
    internal val wake = Channel<Unit>(Channel.CONFLATED)
    internal var job: Job? = null
}

/** Kontekst żądania przychodzącego — pozwala uruchomić akcję po wysłaniu RESP. */
class RequestContext internal constructor(val seq: Int) {
    internal var afterSend: (suspend () -> Unit)? = null
    /** Akcja wykonywana PO wysłaniu RESP (np. nadawanie blobu przez kalkulator). */
    fun afterResponse(block: suspend () -> Unit) { afterSend = block }
}

typealias RequestHandler = suspend (cmd: String, req: JsonObject, ctx: RequestContext) -> JsonObject

/**
 * Punkt końcowy protokołu (rozdz. 6–7): RPC z fragmentacją, zdarzenia i multipleksowanie strumieni.
 * Ta sama klasa działa po stronie telefonu i w emulowanym kalkulatorze ([phone] = false).
 */
class KmEndpoint(
    private val phone: Boolean,
    private val link: FrameLink,
    parentScope: CoroutineScope,
    private val clock: () -> Long = System::currentTimeMillis,
    private val log: (String) -> Unit = {},
) {
    private val scope = CoroutineScope(parentScope.coroutineContext + SupervisorJob(parentScope.coroutineContext[Job]))
    private val seq = SeqCounter(phone)
    var maxMsg = Proto.DEFAULT_MAX_MSG
    private val reasm = CtrlReassembler(Proto.DEFAULT_MAX_MSG)
    private val inbound = Channel<Pair<Boolean, ByteArray>>(Channel.UNLIMITED)
    private val ctrlMutex = Mutex()
    private val dataMutex = Mutex()
    private val stateLock = Any()

    private class Pending(val bytes: ByteArray, val deferred: CompletableDeferred<JsonObject>, var crcRetried: Boolean = false)

    private val pending = HashMap<Int, Pending>()
    private val receivers = HashMap<Int, IncomingStream>()
    private val senders = HashMap<Int, OutgoingStream>()
    private val rstListeners = HashMap<Int, (String, String?) -> Unit>()
    private val pendingSlots = kotlinx.coroutines.sync.Semaphore(Proto.MAX_PENDING_REQUESTS)

    private val _events = MutableSharedFlow<JsonObject>(extraBufferCapacity = 128)
    val events: SharedFlow<JsonObject> = _events

    private val _closed = MutableStateFlow(false)
    val closed: StateFlow<Boolean> = _closed

    /** Obsługa żądań przychodzących (telefon: `tun.open`, `ping`; kalkulator: cały katalog). */
    var handler: RequestHandler = { _, _, _ -> throw RpcException("E_UNKNOWN_CMD") }

    init {
        scope.launch { for ((isCtrl, b) in inbound) process(isCtrl, b) }
        scope.launch {
            while (isActive) {
                delay(100)
                tick()
            }
        }
    }

    // ---- wejście z łącza ----

    fun onCtrlFrame(bytes: ByteArray) { inbound.trySend(true to bytes) }
    fun onDataFrame(bytes: ByteArray) { inbound.trySend(false to bytes) }

    // ---- RPC ----

    /** Wysyła żądanie i czeka na odpowiedź `ok:true`; inaczej [RpcException]. */
    suspend fun request(cmd: String, args: JsonObject = JsonObject(emptyMap()), timeoutMs: Long = 5000): JsonObject {
        if (_closed.value) throw RpcException("E_NET", "rozłączono")
        val body = buildJsonObject {
            put("cmd", JsonPrimitive(cmd))
            for ((k, v) in args) put(k, v)
        }
        val bytes = KmJson.encode(body)
        if (bytes.size > maxMsg) throw RpcException("E_TOO_BIG")
        pendingSlots.acquire()
        try {
            val s = seq.next()
            val d = CompletableDeferred<JsonObject>()
            synchronized(stateLock) { pending[s] = Pending(bytes, d) }
            try {
                sendMessage(FrameType.REQ, s, bytes)
                val resp = try {
                    withTimeout(timeoutMs) { d.await() }
                } catch (e: TimeoutCancellationException) {
                    throw RpcException("E_TIMEOUT", "brak odpowiedzi na $cmd")
                }
                if (resp["ok"]?.jsonPrimitive?.content != "true") {
                    val err = resp["err"]?.jsonPrimitive?.content ?: "E_INTERNAL"
                    val msg = (resp["msg"] as? JsonPrimitive)?.content
                    throw RpcException(err, msg, resp)
                }
                return resp
            } finally {
                synchronized(stateLock) { pending.remove(s) }
            }
        } finally {
            pendingSlots.release()
        }
    }

    /** Wysyła zdarzenie (EVT). */
    suspend fun event(name: String, fields: JsonObject = JsonObject(emptyMap())) {
        val body = buildJsonObject {
            put("evt", JsonPrimitive(name))
            for ((k, v) in fields) put(k, v)
        }
        sendMessage(FrameType.EVT, seq.next(), KmJson.encode(body))
    }

    private suspend fun sendMessage(type: Int, s: Int, bytes: ByteArray) {
        val frames = CtrlFragmenter.fragment(type, s, bytes, link.maxPayload)
        ctrlMutex.withLock { for (f in frames) link.sendCtrl(f.encode()) }
    }

    // ---- strumienie ----

    /** Rejestruje odbiorcę strumienia [chan] (przed nadejściem pierwszej ramki DATA). */
    fun receive(
        chan: Int,
        gen: Int = 1,
        startOffset: Long = 0,
        window: () -> Int = { Proto.PHONE_WINDOW },
        sink: (Long, ByteArray) -> Unit,
    ): IncomingStream {
        lateinit var s: IncomingStream
        val rx = StreamReceiver(chan, gen, startOffset, window, { off, b ->
            sink(off, b)
            s.received.value = off + b.size
        })
        s = IncomingStream(chan, rx)
        synchronized(stateLock) { receivers[chan] = s }
        return s
    }

    /** Odbiera cały blob do pamięci (rozdz. 9.7) i sprawdza końcowy CRC32 oraz rozmiar. */
    fun receiveBlob(chan: Int, size: Long, crc32: Long?): Pair<IncomingStream, CompletableDeferred<ByteArray>> {
        val out = java.io.ByteArrayOutputStream(size.toInt().coerceIn(0, 1 shl 20))
        val result = CompletableDeferred<ByteArray>()
        val s = receive(chan) { _, b -> out.write(b) }
        s.completion.invokeOnCompletion { t ->
            if (t != null) { result.completeExceptionally(t); return@invokeOnCompletion }
            val bytes = out.toByteArray()
            when {
                bytes.size.toLong() != size -> result.completeExceptionally(RpcException("E_PROTO", "zły rozmiar blobu"))
                crc32 != null && Crc.crc32(bytes) != crc32 -> result.completeExceptionally(RpcException("E_CRC", "zły CRC blobu"))
                else -> result.complete(bytes)
            }
        }
        return s to result
    }

    /** Uruchamia nadawanie strumienia [chan] ze źródła [source]. */
    fun send(
        chan: Int,
        source: StreamSource,
        gen: Int = 1,
        startOffset: Long = 0,
        block: Int = Proto.DEFAULT_BLOCK,
        window: Int,
    ): OutgoingStream {
        val s = OutgoingStream(chan, StreamSender(chan, gen, block, startOffset, window, source))
        synchronized(stateLock) { senders[chan] = s }
        s.job = scope.launch { pump(s) }
        return s
    }

    /** Budzi nadawcę (np. tunel dostał nowe bajty z gniazda). */
    fun wake(chan: Int) { synchronized(stateLock) { senders[chan] }?.wake?.trySend(Unit) }

    /** Wysyła ACK z bieżącym oknem (np. gdy zwolniło się miejsce w buforze). */
    suspend fun sendWindowUpdate(chan: Int) {
        val r = synchronized(stateLock) { receivers[chan] } ?: return
        sendDataFrame(r.rx.ackNow())
    }

    /** Słuchacz RST dla kanału (tunel). */
    fun onReset(chan: Int, listener: (String, String?) -> Unit) { synchronized(stateLock) { rstListeners[chan] = listener } }

    /** Przerywa strumień(e) [chan] i wysyła RST. */
    suspend fun reset(chan: Int, err: String, msg: String? = null, detail: String? = null) {
        val gen = synchronized(stateLock) { senders[chan]?.tx?.gen ?: receivers[chan]?.rx?.gen ?: 1 }
        dropStreams(chan, RpcException(err, msg ?: detail))
        runCatching { sendDataFrame(Frame.rst(chan, gen, err, msg, detail)) }
    }

    /** Zamyka lokalnie bez wysyłania (np. rozłączenie BLE = niejawny RST). */
    fun close() {
        if (_closed.value) return
        _closed.value = true
        val ex = RpcException("E_NET", "rozłączono")
        synchronized(stateLock) {
            pending.values.forEach { it.deferred.completeExceptionally(ex) }
            pending.clear()
            receivers.keys.toList() + senders.keys.toList()
        }.toSet().forEach { dropStreams(it, ex) }
        scope.cancel()
    }

    private fun dropStreams(chan: Int, ex: Throwable) {
        val (r, s, l) = synchronized(stateLock) { Triple(receivers.remove(chan), senders.remove(chan), rstListeners.remove(chan)) }
        r?.completion?.completeExceptionally(ex)
        s?.completion?.completeExceptionally(ex)
        s?.job?.cancel()
        if (l != null) {
            val re = ex as? RpcException
            l(re?.err ?: "E_NET", re?.msg)
        }
    }

    private suspend fun pump(s: OutgoingStream) {
        try {
            while (true) {
                val f = synchronized(stateLock) { s.tx.poll(clock(), link.maxPayload) }
                if (f != null) {
                    sendDataFrame(f)
                    continue
                }
                if (s.tx.done) break
                withTimeoutOrNull(100) { s.wake.receive() }
            }
            synchronized(stateLock) { if (senders[s.chan] === s) senders.remove(s.chan) }
            s.completion.complete(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            s.completion.completeExceptionally(e)
        }
    }

    private suspend fun sendDataFrame(f: Frame) {
        dataMutex.withLock { link.sendData(f.encode()) }
    }

    // ---- przetwarzanie ----

    private suspend fun process(isCtrl: Boolean, bytes: ByteArray) {
        val f = try {
            Frame.decode(bytes)
        } catch (e: ProtoException) {
            log("odrzucono ramkę: ${e.message}"); return
        }
        if (isCtrl) {
            if (!FrameType.isCtrl(f.type)) { log("zły typ na CTRL: $f"); return }
            when (val r = reasm.accept(f, clock())) {
                is CtrlResult.Complete -> onMessage(r.type, r.seq, r.message)
                is CtrlResult.Error -> sendErr(r.seq, r.code)
                else -> Unit
            }
        } else {
            if (!FrameType.isData(f.type)) { log("zły typ na DATA: $f"); return }
            onStreamFrame(f)
        }
    }

    private suspend fun sendErr(s: Int, code: String) {
        val body = KmJson.encode(buildJsonObject { put("err", JsonPrimitive(code)) })
        sendMessage(FrameType.ERR, s, body)
    }

    private suspend fun onMessage(type: Int, s: Int, bytes: ByteArray) {
        val obj = try {
            KmJson.parse(bytes)
        } catch (e: Exception) {
            if (type == FrameType.REQ) respond(s, errorBody("E_BAD_REQ", "zły JSON"))
            return
        }
        when (type) {
            FrameType.REQ -> {
                val cmd = (obj["cmd"] as? JsonPrimitive)?.content
                if (cmd == null) { respond(s, errorBody("E_BAD_REQ", null)); return }
                scope.launch {
                    val ctx = RequestContext(s)
                    val resp = try {
                        val r = handler(cmd, obj, ctx)
                        if (r["ok"] == null) JsonObject(mapOf("ok" to JsonPrimitive(true)) + r) else r
                    } catch (e: RpcException) {
                        JsonObject(e.body + mapOf("ok" to JsonPrimitive(false), "err" to JsonPrimitive(e.err)) +
                            (e.msg?.let { mapOf("msg" to JsonPrimitive(it)) } ?: emptyMap()))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        errorBody("E_INTERNAL", e.message)
                    }
                    respond(s, resp)
                    ctx.afterSend?.invoke()
                }
            }
            FrameType.RESP -> {
                val p = synchronized(stateLock) { pending[s] } ?: return
                // Blob: rejestracja odbiorcy, zanim przyjdą ramki DATA (6.5).
                (obj["blob"] as? JsonObject)?.let { b ->
                    val chan = b["chan"]?.jsonPrimitive?.intOrNull
                    if (chan != null) {
                        val size = b["size"]?.jsonPrimitive?.longOrNull ?: 0
                        val crc = b["crc32"]?.jsonPrimitive?.longOrNull
                        val (_, d) = receiveBlob(chan, size, crc)
                        synchronized(stateLock) { blobs[chan] = d }
                    }
                }
                p.deferred.complete(obj)
            }
            FrameType.EVT -> _events.tryEmit(obj)
            FrameType.ERR -> {
                val err = (obj["err"] as? JsonPrimitive)?.content ?: "E_PROTO"
                val p = synchronized(stateLock) { pending[s] } ?: return
                if (err == "E_CRC" && !p.crcRetried) {
                    p.crcRetried = true
                    sendMessage(FrameType.REQ, s, p.bytes)
                } else {
                    p.deferred.complete(errorBody(err, "błąd ramek"))
                }
            }
        }
    }

    private val blobs = HashMap<Int, CompletableDeferred<ByteArray>>()

    /** Treść blobu z odpowiedzi (`hist.get`, `tests.get`, `diag.evlog`). */
    suspend fun awaitBlob(resp: JsonObject, timeoutMs: Long = 60_000): ByteArray {
        val chan = (resp["blob"] as? JsonObject)?.get("chan")?.jsonPrimitive?.intOrNull
            ?: throw RpcException("E_PROTO", "brak blob.chan")
        val d = synchronized(stateLock) { blobs.remove(chan) } ?: throw RpcException("E_NO_STREAM")
        return try {
            withTimeout(timeoutMs) { d.await() }
        } catch (e: TimeoutCancellationException) {
            reset(chan, "E_TIMEOUT"); throw RpcException("E_TIMEOUT", "blob")
        }
    }

    private suspend fun respond(s: Int, body: JsonObject) = sendMessage(FrameType.RESP, s, KmJson.encode(body))

    private fun errorBody(err: String, msg: String?): JsonObject = buildJsonObject {
        put("ok", JsonPrimitive(false)); put("err", JsonPrimitive(err))
        if (msg != null) put("msg", JsonPrimitive(msg))
    }

    private suspend fun onStreamFrame(f: Frame) {
        when (f.type) {
            FrameType.DATA -> {
                val r = synchronized(stateLock) { receivers[f.chan] }
                if (r == null) {
                    sendDataFrame(Frame.rst(f.chan, f.seq, "E_NO_STREAM")); return
                }
                val res = synchronized(stateLock) {
                    try {
                        r.rx.onData(f, clock())
                    } catch (e: Exception) {
                        null.also { log("sink: ${e.message}") }
                    }
                }
                if (res == null) { reset(f.chan, "E_INTERNAL", "sink"); return }
                res.reply?.let { sendDataFrame(it) }
                if (res.finished) {
                    synchronized(stateLock) { if (receivers[f.chan] === r) receivers.remove(f.chan) }
                    r.completion.complete(Unit)
                }
            }
            FrameType.ACK, FrameType.NAK -> {
                val s = synchronized(stateLock) { senders[f.chan] } ?: return
                if (f.seq != s.tx.gen) return
                val fail = synchronized(stateLock) {
                    if (f.type == FrameType.ACK) { s.tx.onAck(f.off, f.ackWindow()); null } else s.tx.onNak(f.off)
                }
                // Errata p.10: zły offset NAK albo limit NAK bez postępu → RST.
                if (fail != null) { reset(f.chan, fail.err, detail = fail.detail); return }
                s.acked.value = s.tx.acked
                s.wake.trySend(Unit)
            }
            FrameType.RST -> {
                val o = runCatching { KmJson.parse(f.payload) }.getOrNull()
                val err = (o?.get("err") as? JsonPrimitive)?.content ?: "E_NET"
                val msg = (o?.get("msg") as? JsonPrimitive)?.content
                val detail = (o?.get("detail") as? JsonPrimitive)?.content
                dropStreams(f.chan, RpcException(err, msg ?: detail, o ?: JsonObject(emptyMap())))
            }
        }
    }

    private suspend fun tick() {
        reasm.checkTimeout(clock())?.let { sendErr(it.seq, it.code) }
        val timedOut = synchronized(stateLock) {
            senders.values.filter { it.tx.tick(clock()) }.map { it.chan to it.tx.failure }.also {
                senders.values.forEach { s -> s.wake.trySend(Unit) }
            }
        }
        for ((c, fail) in timedOut) reset(c, fail?.err ?: "E_TIMEOUT", detail = fail?.detail)
    }
}

/** Pomocnicze: odczyt pól z JsonObject. */
fun JsonObject.str(name: String): String? = (this[name] as? JsonPrimitive)?.takeIf { it.isString }?.content
fun JsonObject.int(name: String): Int? = (this[name] as? JsonPrimitive)?.intOrNull
fun JsonObject.long(name: String): Long? = (this[name] as? JsonPrimitive)?.longOrNull
fun JsonObject.bool(name: String): Boolean? = (this[name] as? JsonPrimitive)?.content?.toBooleanStrictOrNull()
fun JsonObject.obj(name: String): JsonObject? = this[name] as? JsonObject
fun JsonElement.asObj(): JsonObject = jsonObject
