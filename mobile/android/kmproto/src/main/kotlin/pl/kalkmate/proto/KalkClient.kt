package pl.kalkmate.proto

import kotlinx.coroutines.flow.SharedFlow
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Typowane API telefonu nad [KmEndpoint] — katalog komend z rozdz. 9.
 * Timeouty z kolumny „TO”.
 */
class KalkClient(val endpoint: KmEndpoint) {
    val events: SharedFlow<JsonObject> get() = endpoint.events

    var hello: HelloResp? = null
        private set

    private suspend inline fun <reified T> call(cmd: String, args: JsonObject = JsonObject(emptyMap()), timeoutMs: Long = 5000): T =
        KmJson.decode(endpoint.request(cmd, args, timeoutMs))

    private suspend fun callRaw(cmd: String, args: JsonObject = JsonObject(emptyMap()), timeoutMs: Long = 5000) =
        endpoint.request(cmd, args, timeoutMs)

    // 9.1
    suspend fun hello(req: HelloReq): HelloResp {
        val r: HelloResp = call("hello", KmJson.toObj(req), 5000)
        when (val v = VersionCheck.negotiate(req.p, req.pm, r.p, r.pm)) {
            is VersionCheck.Ok -> Unit
            else -> throw VersionMismatch(v)
        }
        endpoint.maxMsg = r.maxMsg
        hello = r
        return r
    }

    class VersionMismatch(val check: VersionCheck) : Exception("niezgodna wersja protokołu: $check")

    suspend fun ping(): JsonObject = callRaw("ping", timeoutMs = 3000)

    suspend fun unlock(code: String) {
        callRaw("auth.unlock", buildJsonObject { put("code", code) })
    }

    suspend fun lock() { callRaw("auth.lock", timeoutMs = 3000) }

    suspend fun bye(reason: String = "user") { runCatching { callRaw("bye", buildJsonObject { put("reason", reason) }, 3000) } }

    suspend fun sendNet(net: NetState) = endpoint.event("net", KmJson.toObj(net))

    // 9.2
    suspend fun status(): Status = call("status.get", timeoutMs = 3000)
    suspend fun accountRefresh(): Account? =
        callRaw("account.refresh", timeoutMs = 30_000).obj("account")?.let { KmJson.decode<Account>(it) }
    suspend fun fwInfo(): FwInfo = call("fw.info", timeoutMs = 3000)

    // 9.3
    suspend fun settings(): SettingsResp = call("settings.get", timeoutMs = 3000)
    suspend fun setSettings(v: SettingsValues): SettingsValues {
        v.invalidField()?.let { throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", it) }) }
        val r = callRaw("settings.set", buildJsonObject { put("values", KmJson.toObj(v)) })
        return KmJson.decode(r["values"] ?: JsonObject(emptyMap()))
    }
    suspend fun bleGet(): BleConfig = call("ble.get", timeoutMs = 3000)
    suspend fun bleSet(mode: String? = null, netPref: String? = null): BleConfig = call(
        "ble.set",
        buildJsonObject {
            if (mode != null) put("mode", mode)
            if (netPref != null) put("netPref", netPref)
        },
    )

    // 9.4
    suspend fun setAiCode(current: String, new: String) {
        callRaw("sec.setAiCode", buildJsonObject { put("current", current); put("new", new) }, 75_000)
    }
    suspend fun setPanicKey(current: String, key: String) {
        callRaw("sec.setPanicKey", buildJsonObject { put("current", current); put("key", key) }, 75_000)
    }

    // 9.5
    suspend fun wifiList(): WifiList = call("wifi.list", timeoutMs = 3000)
    suspend fun wifiAdd(ssid: String, pass: String, test: Boolean = false): WifiAddResp {
        WifiRules.invalidField(ssid, pass)?.let { throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", it) }) }
        return call(
            "wifi.add",
            buildJsonObject { put("ssid", ssid); put("pass", pass); if (test) put("test", true) },
            if (test) 30_000 else 5000,
        )
    }
    suspend fun wifiForget(idx: Int): Int = callRaw("wifi.forget", buildJsonObject { put("idx", idx) }, 3000).int("count") ?: 0
    suspend fun wifiScan(max: Int = 20): WifiScan = call("wifi.scan", buildJsonObject { put("max", max) }, 15_000)

    // 9.6
    suspend fun bonds(): BondList = call("bonds.list", timeoutMs = 3000)
    suspend fun removeBond(id: String) { callRaw("bonds.remove", buildJsonObject { put("id", id) }) }

    // 9.7
    suspend fun histList(): HistList = call("hist.list")
    suspend fun histGet(idx: Int): HistEntry {
        val r = callRaw("hist.get", buildJsonObject { put("idx", idx) })
        return KmJson.json.decodeFromString(HistEntry.serializer(), endpoint.awaitBlob(r).decodeToString())
    }
    suspend fun notesList(): NoteList = call("notes.list")
    suspend fun notesGet(idx: Int): Note = call("notes.get", buildJsonObject { put("idx", idx) })
    /** Errata 5: notatka lokalna (bez `i`) edytowana przez `idx`; brak `i` i `idx` = nowa notatka. */
    suspend fun notesPut(i: String?, t: String, c: String, idx: Int? = null): NotePutResp {
        NoteRules.invalidField(t, c)?.let { throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", it) }) }
        return call(
            "notes.put",
            buildJsonObject { if (i != null) put("i", i) else if (idx != null) put("idx", idx); put("t", t); put("c", c) },
            45_000,
        )
    }
    /** Usuwa notatkę: po `i`, gdy urządzenie połączone z kontem, inaczej po `idx` (tryb lokalny). */
    suspend fun notesDelete(i: String?, idx: Int): String =
        callRaw("notes.delete", buildJsonObject { if (i != null) put("i", i) else put("idx", idx) }, 45_000).str("mode") ?: "server"
    suspend fun notesSync(): JsonObject = callRaw("notes.sync", timeoutMs = 45_000)
    suspend fun testsList(): TestList = call("tests.list")
    suspend fun testsGet(idx: Int): TestEntry {
        val r = callRaw("tests.get", buildJsonObject { put("idx", idx) })
        return KmJson.json.decodeFromString(TestEntry.serializer(), endpoint.awaitBlob(r).decodeToString())
    }
    suspend fun testsSync(): Int = callRaw("tests.sync", timeoutMs = 60_000).int("count") ?: 0
    suspend fun queueList(): QueueList = call("queue.list", timeoutMs = 3000)
    suspend fun queueFlush() { callRaw("queue.flush") }
    suspend fun diagEvlog(): String = endpoint.awaitBlob(callRaw("diag.evlog")).decodeToString()

    // 9.8
    suspend fun fwTicket(): FwTicket = call("fw.ticket", timeoutMs = 45_000)
    suspend fun otaPrepare(version: String, size: Long, sha256: String, sig: String, channel: String, downgrade: Boolean): OtaPrepareResp =
        call(
            "ota.prepare",
            buildJsonObject {
                put("version", version); put("size", size); put("sha256", sha256); put("sig", sig)
                put("channel", channel); put("downgrade", downgrade)
            },
            75_000,
        )
    suspend fun otaStatus(): OtaStatus = call("ota.status", timeoutMs = 3000)
    suspend fun otaCommit(): Int = callRaw("ota.commit", timeoutMs = 30_000).int("rebootInMs") ?: 1500
    suspend fun otaAbort() { callRaw("ota.abort") }
}

/** Pomocnicze — JsonPrimitive dla liczb Long w buildJsonObject. */
internal fun jp(v: Long) = JsonPrimitive(v)
