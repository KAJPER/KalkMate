package pl.kalkmate.proto.sim

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import pl.kalkmate.proto.Account
import pl.kalkmate.proto.Battery
import pl.kalkmate.proto.BlobInfo
import pl.kalkmate.proto.Bond
import pl.kalkmate.proto.BleConfig
import pl.kalkmate.proto.BufferSource
import pl.kalkmate.proto.ByteArraySource
import pl.kalkmate.proto.CalcState
import pl.kalkmate.proto.Crc
import pl.kalkmate.proto.FrameLink
import pl.kalkmate.proto.HistEntry
import pl.kalkmate.proto.Keys
import pl.kalkmate.proto.KmEndpoint
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.Lang
import pl.kalkmate.proto.Note
import pl.kalkmate.proto.NoteRules
import pl.kalkmate.proto.Proto
import pl.kalkmate.proto.QueueInfo
import pl.kalkmate.proto.RequestContext
import pl.kalkmate.proto.RpcException
import pl.kalkmate.proto.SemVer
import pl.kalkmate.proto.SettingsValues
import pl.kalkmate.proto.Status
import pl.kalkmate.proto.TestEntry
import pl.kalkmate.proto.WifiAp
import pl.kalkmate.proto.WifiNet
import pl.kalkmate.proto.WifiRules
import pl.kalkmate.proto.WifiStatus
import pl.kalkmate.proto.bool
import pl.kalkmate.proto.int
import pl.kalkmate.proto.long
import pl.kalkmate.proto.obj
import pl.kalkmate.proto.str
import java.security.MessageDigest

/**
 * Emulowany kalkulator (strona peryferium) — tryb demo aplikacji, zrzuty ekranu, recenzja Google Play
 * i testy jednostkowe. Implementuje katalog komend z rozdz. 9 na tym samym [KmEndpoint] co telefon,
 * więc demo przechodzi przez prawdziwe ramkowanie, fragmentację i strumienie.
 *
 * Różnice względem prawdziwego firmware: dialogi „na OLED” są potwierdzane automatycznie po
 * [dialogDelayMs] (chyba że [dialogAnswer] mówi inaczej), podpis obrazu nie jest weryfikowany
 * kryptograficznie (sprawdzany jest SHA-256 i nagłówek).
 */
class DemoCalculator(
    link: FrameLink,
    scope: CoroutineScope,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    val endpoint = KmEndpoint(phone = false, link = link, parentScope = scope, clock = clock)
    private val scope = scope

    // ---- stan (publiczny, by testy mogły go zmieniać) ----
    var deviceId = "68FE71E43B94"
    var fw = "3.0.0"
    var aiCode = "1234"
    var panicKey = "MU"
    var state = CalcState.MENU
    var settings = SettingsValues(8, 0, 0, true, 2, false, 0, 0, 0, 1, 0, 0)
    var ble = BleConfig("ai", "ask")
    var battery = Battery(3980, 78, false, false, "max17048")
    val wifi = mutableListOf(WifiNet(0, "Dom_5G"), WifiNet(1, "Szkoła-Uczniowie"))
    var scanList = listOf(
        WifiAp("Dom_5G", -48, "wpa2", 6, true),
        WifiAp("Szkoła-Uczniowie", -67, "wpa2", 11, true),
        WifiAp("UPC-Sasiad", -74, "wpa2", 1, false),
        WifiAp("Biblioteka_Free", -81, "open", 3, false),
    )
    var account: Account? = Account(true, "k***@example.com", "active", 214, "Claude", 120)
    val bonds = mutableListOf(Bond("a1b2c3d4", "Pixel 9 Kasi", true, 1766300000), Bond("9f8e7d6c", "iPhone Taty", false, 1766000000))
    var selfBondId = "a1b2c3d4"
    val history = mutableListOf(
        HistEntry("Oblicz pochodną f(x)=x^3-6x^2+9x+1 i wyznacz ekstrema.",
            "f'(x)=3x^2-12x+9=3(x-1)(x-3).\nf' > 0 dla x<1 i x>3, f' < 0 dla 1<x<3.\nMaksimum lokalne: x=1, f(1)=5.\nMinimum lokalne: x=3, f(3)=1.\nOdpowiedź: max f(1)=5, min f(3)=1.", 5412),
        HistEntry("[Zdjecie]",
            "Zadanie 7 (fizyka): v = s/t = 120 m / 8 s = 15 m/s.\nEnergia kinetyczna: Ek = m·v²/2 = 2 kg · (15 m/s)² / 2 = 225 J.\nOdpowiedź: 225 J.", 4380),
        HistEntry("Rozwiąż równanie log2(x-1)+log2(x+1)=3",
            "Dziedzina: x>1.\nlog2((x-1)(x+1))=3 → x²-1=8 → x²=9 → x=3 (x=-3 odrzucamy).\nOdpowiedź: x=3.", 2210),
        HistEntry("Ile moli to 11 g CO2?", "M(CO2)=44 g/mol, n = m/M = 11/44 = 0,25 mol.\nOdpowiedź: 0,25 mol.", 960),
    )
    val notes = mutableListOf(
        Note(0, "clx01", "Wzory skróconego mnożenia", "(a+b)² = a²+2ab+b²\n(a−b)² = a²−2ab+b²\na²−b² = (a−b)(a+b)"),
        Note(1, "clx02", "Trygonometria", "sin²x + cos²x = 1\ntg x = sin x / cos x\nsin 2x = 2 sin x cos x"),
        Note(2, "clx03", "Chemia — mol", "n = m/M\nn = V/22,4 dm³ (w. n.)\nCm = n/V"),
    )
    var claimed: Boolean? = true
    val tests = mutableListOf(
        TestEntry("Sprawdzian: funkcja kwadratowa", "1. Wyznacz wierzchołek paraboli y=x²-4x+3.\n2. Rozwiąż nierówność x²-4x+3<0."),
        TestEntry("Kartkówka: kinematyka", "1. Samochód jedzie 72 km/h. Ile to m/s?\n2. Oblicz drogę w ruchu jednostajnie przyspieszonym."),
    )
    var queue = mutableListOf<Pair<String, Int>>() // typ, rozmiar
    var phoneOnline = false
    var rebootDelayMs = 2000L
    /** Opóźnienie automatycznego potwierdzenia dialogu „na OLED”. */
    var dialogDelayMs = 800L
    /** Odpowiedź dialogu: true = OK, false = C/CE (E_CANCELLED). */
    var dialogAnswer: () -> Boolean = { true }
    /** Wywoływane przy „restarcie” po OTA (nowa wersja). */
    var onReboot: (newFw: String) -> Unit = {}

    // ---- sesja ----
    private var locked = true
    private var badTries = 0
    private var lockoutUntil = 0L
    private var lockoutMs = 60_000L
    private var nextChan = 1
    private val bootAt = clock()

    // ---- OTA ----
    private var otaState = "idle"
    private var otaVersion = ""
    private var otaSize = 0L
    private var otaSha = ""
    private var otaGen = 0
    private var otaChan = 0
    private var otaWritten = 0L
    private var otaDigest: MessageDigest? = null
    private var otaHeaderOk = false

    init {
        endpoint.handler = { cmd, req, ctx -> handle(cmd, req, ctx) }
        scope.launch {
            endpoint.events.collect { e -> if (e.str("evt") == "net") phoneOnline = e.bool("online") == true }
        }
    }

    private fun upS() = (clock() - bootAt) / 1000

    private fun needUnlock() { if (locked) throw RpcException("E_LOCKED") }

    private fun needState(allowed: Set<String>) {
        if (state !in allowed) throw RpcException("E_BUSY", body = buildJsonObject { put("state", state) })
    }

    private fun notIn(vararg bad: String) {
        if (state in bad || state == CalcState.OTA || state == CalcState.PAIRING) {
            throw RpcException("E_BUSY", body = buildJsonObject { put("state", state) })
        }
    }

    private fun bad(field: String): Nothing = throw RpcException("E_BAD_REQ", body = buildJsonObject { put("field", field) })

    private fun checkCode(code: String?) {
        val now = clock()
        if (now < lockoutUntil) throw RpcException("E_AUTH_LOCKOUT", body = buildJsonObject { put("retryAfterMs", lockoutUntil - now) })
        if (code == null || !Keys.isValidAiCode(code)) bad("code")
        if (!MessageDigest.isEqual(code.encodeToByteArray(), aiCode.encodeToByteArray())) {
            badTries++
            if (badTries >= 5) {
                lockoutUntil = now + lockoutMs
                lockoutMs = (lockoutMs * 2).coerceAtMost(3_600_000)
                throw RpcException("E_AUTH_LOCKOUT", body = buildJsonObject { put("retryAfterMs", lockoutUntil - now) })
            }
            throw RpcException("E_AUTH", body = buildJsonObject { put("left", 5 - badTries) })
        }
        badTries = 0
        lockoutMs = 60_000L
    }

    private suspend fun dialog() {
        delay(dialogDelayMs)
        if (!dialogAnswer()) throw RpcException("E_CANCELLED")
    }

    private fun statusObj(): JsonObject {
        val s = Status(
            fw, if (settings.otaBeta == 1) "beta" else "stable", state, upS(), battery, QueueInfo(queue.size, 3),
            if (locked) null else WifiStatus(wifi.size, false, null, null),
            if (locked) null else account,
        )
        return KmJson.toObj(s)
    }

    private suspend fun blob(ctx: RequestContext, data: ByteArray, ctype: String): JsonObject {
        val chan = nextChan++
        ctx.afterResponse { endpoint.send(chan, ByteArraySource(data), window = Proto.PHONE_WINDOW) }
        return buildJsonObject { put("blob", KmJson.toObj(BlobInfo(chan, data.size.toLong(), Crc.crc32(data), ctype))) }
    }

    @Suppress("CyclomaticComplexMethod")
    private suspend fun handle(cmd: String, req: JsonObject, ctx: RequestContext): JsonObject {
        when (cmd) {
            "hello" -> {
                val p = req.int("p") ?: bad("p")
                val pm = req.int("pm") ?: bad("pm")
                if (minOf(p, Proto.VERSION) < maxOf(pm, Proto.VERSION_MIN)) {
                    throw RpcException("E_PROTO", body = buildJsonObject { put("detail", "version") })
                }
                if ((req.int("mtu") ?: 0) < Proto.MIN_MTU) throw RpcException("E_PROTO", body = buildJsonObject { put("detail", "mtu") })
                phoneOnline = req.obj("net")?.bool("online") == true
                req.str("phone")?.let { n -> bonds.replaceAll { if (it.id == selfBondId) it.copy(name = n.take(24), lastSeen = req.long("time") ?: 0) else it } }
                locked = true
                return buildJsonObject {
                    put("p", Proto.VERSION); put("pm", Proto.VERSION_MIN); put("fw", fw); put("dev", deviceId)
                    put("name", "KalkMate-${deviceId.takeLast(4)}"); put("hw", "s3")
                    put("caps", buildJsonArray { listOf("tun", "ota", "notes.w", "hist", "tests", "wifi", "queue", "diag").forEach { add(JsonPrimitive(it)) } })
                    put("maxMsg", Proto.DEFAULT_MAX_MSG); put("block", Proto.DEFAULT_BLOCK); put("rxWindow", 16384)
                    put("locked", locked); put("state", state); put("bondId", selfBondId)
                }
            }
            "ping" -> return buildJsonObject { put("time", clock() / 1000); put("upS", upS()) }
            "auth.unlock" -> { checkCode(req.str("code")); locked = false; return buildJsonObject { put("locked", false) } }
            "auth.lock" -> { locked = true; return buildJsonObject { put("locked", true) } }
            "bye" -> return JsonObject(emptyMap())
            "status.get" -> return statusObj()
            "ota.status" -> {
                needUnlock()
                return buildJsonObject { put("state", otaState); put("written", otaWritten); put("size", otaSize); put("version", otaVersion) }
            }
        }
        needUnlock()
        when (cmd) {
            "account.refresh" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                if (!phoneOnline) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                delay(400)
                account = account?.copy(at = upS())
                return buildJsonObject { put("account", account?.let { KmJson.toObj(it) } ?: JsonPrimitive(null as String?)) }
            }
            "fw.info" -> return buildJsonObject {
                put("version", fw); put("otaChannel", if (settings.otaBeta == 1) "beta" else "stable")
                put("partition", "app0"); put("pendingValidation", false); put("idf", "5.5.0")
            }
            "settings.get" -> return buildJsonObject {
                put("values", KmJson.toObj(settings))
                put("langs", KmJson.json.encodeToJsonElement(kotlinx.serialization.builtins.ListSerializer(Lang.serializer()), LANGS))
            }
            "settings.set" -> {
                notIn(CalcState.SETTINGS, CalcState.CAMERA, CalcState.SOLVE)
                val v: SettingsValues = runCatching { KmJson.decode<SettingsValues>(req.obj("values") ?: bad("values")) }.getOrElse { bad("values") }
                v.invalidField()?.let { bad(it) }
                settings = settings.merge(v)
                return buildJsonObject { put("values", KmJson.toObj(settings)) }
            }
            "ble.get" -> return KmJson.toObj(ble)
            "ble.set" -> {
                notIn()
                val m = req.str("mode"); val n = req.str("netPref")
                if (m != null && m !in BleConfig.MODES) bad("mode")
                if (n != null && n !in BleConfig.NET_PREFS) bad("netPref")
                ble = BleConfig(m ?: ble.mode, n ?: ble.netPref)
                return KmJson.toObj(ble)
            }
            "sec.setAiCode" -> {
                needState(CalcState.DIALOG_OK)
                checkCode(req.str("current"))
                val n = req.str("new") ?: bad("new")
                if (!Keys.isValidAiCode(n)) bad("new")
                dialog()
                aiCode = n
                return JsonObject(emptyMap())
            }
            "sec.setPanicKey" -> {
                needState(CalcState.DIALOG_OK)
                checkCode(req.str("current"))
                val k = req.str("key") ?: bad("key")
                if (k !in Keys.PANIC_ALLOWED) bad("key")
                dialog()
                panicKey = k
                return JsonObject(emptyMap())
            }
            "wifi.list" -> return buildJsonObject {
                put("nets", KmJson.json.encodeToJsonElement(kotlinx.serialization.builtins.ListSerializer(WifiNet.serializer()), wifi.mapIndexed { i, n -> n.copy(idx = i) }))
                put("max", 8)
            }
            "wifi.add" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                val ssid = req.str("ssid") ?: bad("ssid"); val pass = req.str("pass") ?: bad("pass")
                WifiRules.invalidField(ssid, pass)?.let { bad(it) }
                wifi.removeAll { it.ssid == ssid }
                wifi.add(0, WifiNet(0, ssid))
                while (wifi.size > 8) wifi.removeAt(wifi.lastIndex)
                return buildJsonObject {
                    put("idx", 0); put("count", wifi.size)
                    if (req.bool("test") == true) { delay(1500); put("connected", true) }
                }
            }
            "wifi.forget" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                val idx = req.int("idx") ?: bad("idx")
                if (idx !in wifi.indices) throw RpcException("E_NOT_FOUND")
                wifi.removeAt(idx)
                return buildJsonObject { put("count", wifi.size) }
            }
            "wifi.scan" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                delay(1200)
                val max = (req.int("max") ?: 20).coerceIn(1, 20)
                val saved = wifi.map { it.ssid }.toSet()
                val aps = scanList.map { it.copy(saved = it.ssid in saved) }.sortedByDescending { it.rssi }.take(max)
                return buildJsonObject { put("aps", KmJson.json.encodeToJsonElement(kotlinx.serialization.builtins.ListSerializer(WifiAp.serializer()), aps)) }
            }
            "bonds.list" -> return buildJsonObject {
                put("bonds", KmJson.json.encodeToJsonElement(kotlinx.serialization.builtins.ListSerializer(Bond.serializer()), bonds.map { it.copy(self = it.id == selfBondId) }))
                put("max", 3)
            }
            "bonds.remove" -> {
                notIn()
                val id = req.str("id") ?: bad("id")
                if (bonds.none { it.id == id }) throw RpcException("E_NOT_FOUND")
                bonds.removeAll { it.id == id }
                if (id == selfBondId) ctx.afterResponse { endpoint.event("bye", buildJsonObject { put("reason", "bond_removed") }) }
                return JsonObject(emptyMap())
            }
            "hist.list" -> return buildJsonObject {
                put("items", buildJsonArray {
                    history.forEachIndexed { i, h ->
                        add(buildJsonObject {
                            put("idx", i); put("q", truncUtf8(h.q, 80)); put("qLen", h.q.encodeToByteArray().size)
                            put("aLen", h.a.encodeToByteArray().size); put("upS", h.upS)
                        })
                    }
                })
                put("max", 5)
            }
            "hist.get" -> {
                val h = history.getOrNull(req.int("idx") ?: bad("idx")) ?: throw RpcException("E_NOT_FOUND")
                return blob(ctx, KmJson.json.encodeToString(HistEntry.serializer(), h).encodeToByteArray(), "application/json")
            }
            "notes.list" -> return buildJsonObject {
                put("notes", buildJsonArray {
                    notes.forEachIndexed { i, n ->
                        add(buildJsonObject { put("idx", i); put("i", n.i?.let { JsonPrimitive(it) } ?: JsonPrimitive(null as String?)); put("t", n.t); put("cLen", n.c.length) })
                    }
                })
                put("bytes", notesBytes()); put("maxBytes", NoteRules.FILE_MAX); put("max", NoteRules.MAX_NOTES)
                put("claimed", claimed?.let { JsonPrimitive(it) } ?: JsonPrimitive(null as String?))
            }
            "notes.get" -> {
                val idx = req.int("idx") ?: bad("idx")
                val n = notes.getOrNull(idx) ?: throw RpcException("E_NOT_FOUND")
                return KmJson.toObj(n.copy(idx = idx))
            }
            "notes.put" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                val t = req.str("t") ?: bad("t"); val c = req.str("c") ?: bad("c")
                NoteRules.invalidField(t, c)?.let { bad(it) }
                if (!phoneOnline && claimed != false) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                delay(300)
                val i = req.str("i")
                val mode = if (claimed == false) "local" else "server"
                val editIdx = req.int("idx")
                if (i == null && editIdx != null) {
                    if (editIdx !in notes.indices) throw RpcException("E_NOT_FOUND")
                    notes[editIdx] = notes[editIdx].copy(t = t, c = c)
                    return buildJsonObject { put("mode", mode) }
                }
                if (i == null) {
                    if (notes.size >= NoteRules.MAX_NOTES) throw RpcException("E_LIMIT", body = buildJsonObject { put("max", NoteRules.MAX_NOTES) })
                    val id = if (mode == "server") "clx%02d".format(notes.size + 10) else null
                    notes.add(Note(notes.size, id, t, c))
                    return buildJsonObject { put("i", id?.let { JsonPrimitive(it) } ?: JsonPrimitive(null as String?)); put("mode", mode) }
                }
                val k = notes.indexOfFirst { it.i == i }
                if (k < 0) throw RpcException("E_NOT_FOUND")
                notes[k] = notes[k].copy(t = t, c = c)
                return buildJsonObject { put("i", i); put("mode", mode) }
            }
            "notes.delete" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                val i = req.str("i"); val idx = req.int("idx")
                val k = when {
                    i != null -> notes.indexOfFirst { it.i == i }
                    idx != null -> idx
                    else -> bad("i")
                }
                if (k !in notes.indices) throw RpcException("E_NOT_FOUND")
                notes.removeAt(k)
                return buildJsonObject { put("mode", if (claimed == false) "local" else "server") }
            }
            "notes.sync" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                if (!phoneOnline) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                delay(500)
                return buildJsonObject { put("count", notes.size); put("claimed", claimed?.let { JsonPrimitive(it) } ?: JsonPrimitive(null as String?)) }
            }
            "tests.list" -> return buildJsonObject {
                put("tests", buildJsonArray { tests.forEachIndexed { i, t -> add(buildJsonObject { put("idx", i); put("t", t.t); put("cLen", t.c.length) }) } })
            }
            "tests.get" -> {
                val t = tests.getOrNull(req.int("idx") ?: bad("idx")) ?: throw RpcException("E_NOT_FOUND")
                return blob(ctx, KmJson.json.encodeToString(TestEntry.serializer(), t).encodeToByteArray(), "application/json")
            }
            "tests.sync" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                if (!phoneOnline) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                delay(500)
                return buildJsonObject { put("count", tests.size) }
            }
            "queue.list" -> return buildJsonObject {
                put("count", queue.size); put("max", 3)
                put("items", buildJsonArray { queue.forEachIndexed { i, q -> add(buildJsonObject { put("idx", i); put("type", q.first); put("attempts", 1); put("size", q.second) }) } })
            }
            "queue.flush" -> {
                needState(CalcState.DIALOG_OK)
                if (!phoneOnline) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                ctx.afterResponse {
                    dialog()
                    while (queue.isNotEmpty()) { queue.removeAt(0); simulateSolve() }
                }
                return buildJsonObject { put("started", true) }
            }
            "diag.evlog" -> return blob(ctx, "1766300000 boot fw=$fw\n1766300012 ble hello\n".encodeToByteArray(), "text/plain")
            "fw.ticket" -> {
                notIn(CalcState.SOLVE, CalcState.CAMERA)
                if (!phoneOnline) throw RpcException("E_NET", body = buildJsonObject { put("detail", "offline") })
                val t = ticketProvider?.invoke(settings.otaBeta == 1)
                    ?: throw RpcException("E_SERVER", "brak wydania", buildJsonObject { put("http", 404) })
                return t
            }
            "ota.prepare" -> return otaPrepare(req)
            "ota.commit" -> {
                needState(setOf(CalcState.OTA))
                if (otaWritten != otaSize) throw RpcException("E_IMAGE", body = buildJsonObject { put("detail", "size") })
                val hex = otaDigest!!.digest().joinToString("") { "%02x".format(it) }
                if (hex != otaSha) { otaReset(); throw RpcException("E_HASH") }
                otaState = "done"
                val newFw = otaVersion
                ctx.afterResponse {
                    endpoint.event("bye", buildJsonObject { put("reason", "reboot") })
                    delay(200)
                    fw = newFw
                    otaReset()
                    state = CalcState.MENU
                    onReboot(newFw)
                }
                return buildJsonObject { put("rebootInMs", 1500) }
            }
            "ota.abort" -> { needState(setOf(CalcState.OTA)); otaReset(); state = CalcState.MENU; return JsonObject(emptyMap()) }
        }
        throw RpcException("E_UNKNOWN_CMD")
    }

    /** Dostawca biletu firmware (w demo — obraz testowy generowany lokalnie). */
    var ticketProvider: ((beta: Boolean) -> JsonObject)? = null

    private suspend fun otaPrepare(req: JsonObject): JsonObject {
        val version = req.str("version") ?: bad("version")
        val size = req.long("size") ?: bad("size")
        val sha = req.str("sha256")?.lowercase() ?: bad("sha256")
        val sig = req.str("sig") ?: ""
        val downgrade = req.bool("downgrade") == true
        if (otaState == "waiting" || otaState == "receiving") {
            if (sha != otaSha || size != otaSize) throw RpcException("E_BUSY", body = buildJsonObject { put("state", state) })
            // Wznowienie (11.4): ten sam obraz, nowa generacja, offset = potwierdzone bajty.
            otaGen++
            startOtaReceiver()
            otaState = "receiving"
            return buildJsonObject { put("chan", otaChan); put("gen", otaGen); put("offset", otaWritten); put("block", Proto.DEFAULT_BLOCK); put("window", 16384) }
        }
        needState(CalcState.DIALOG_OK)
        if (battery.mv < 3700 && !battery.charging && !battery.usb) {
            throw RpcException("E_BATTERY", body = buildJsonObject { put("mv", battery.mv); put("minMv", 3700) })
        }
        if (SemVer.parse(version) == null) bad("version")
        if (size <= 64 * 1024 || size > 0x640000) throw RpcException("E_IMAGE", body = buildJsonObject { put("detail", "size") })
        if (sig.isEmpty()) throw RpcException("E_SIG")
        val cmp = SemVer.compare(version, fw)
        if (cmp == 0 || (cmp < 0 && !downgrade)) throw RpcException("E_VERSION", body = buildJsonObject { put("current", fw) })
        state = CalcState.OTA
        try {
            dialog()
        } catch (e: RpcException) {
            state = CalcState.MENU; throw e
        }
        otaVersion = version; otaSize = size; otaSha = sha; otaGen = 1; otaChan = nextChan++
        otaWritten = 0; otaDigest = MessageDigest.getInstance("SHA-256"); otaHeaderOk = false
        otaState = "receiving"
        startOtaReceiver()
        return buildJsonObject { put("chan", otaChan); put("gen", otaGen); put("offset", 0); put("block", Proto.DEFAULT_BLOCK); put("window", 16384) }
    }

    private fun startOtaReceiver() {
        val s = endpoint.receive(otaChan, otaGen, otaWritten, window = { 16384 }) { off, b ->
            if (off == 0L && b.isNotEmpty()) {
                if (b[0] != 0xE9.toByte()) { throw IllegalStateException("magic") }
                otaHeaderOk = true
            }
            otaDigest!!.update(b)
            otaWritten = off + b.size
        }
        s.completion.invokeOnCompletion { t -> if (t != null && otaState == "receiving") otaState = "waiting" }
    }

    private fun otaReset() {
        otaState = "idle"; otaVersion = ""; otaSize = 0; otaSha = ""; otaWritten = 0; otaDigest = null
    }

    /** Łącze zerwane — strumienie przerwane; OTA czeka na wznowienie (11.4). */
    fun onDisconnected() {
        if (otaState == "receiving") otaState = "waiting"
        locked = true
    }

    /**
     * Symulacja wysyłki zadania przez telefon: `evt solve` (bez treści). Gdy [tunnelHost] != null,
     * kalkulator otwiera tunel do telefonu i wymienia [payload] (test tunelu); inaczej tylko zdarzenia.
     */
    suspend fun simulateSolve(tunnelHost: String? = null, payload: ByteArray? = null): ByteArray? {
        val rid = "%016x".format(clock())
        val prev = state
        state = CalcState.SOLVE
        try {
            endpoint.event("state", buildJsonObject { put("state", state) })
            endpoint.event("solve", buildJsonObject { put("phase", "connecting"); put("transport", "ble"); put("rid", rid) })
            var reply: ByteArray? = null
            if (tunnelHost != null) {
                reply = tunnelExchange(tunnelHost, 443, payload ?: ByteArray(0))
            } else {
                delay(600)
            }
            endpoint.event("solve", buildJsonObject { put("phase", "sending"); put("transport", "ble"); put("rid", rid); put("bytes", payload?.size ?: 182_400) })
            if (tunnelHost == null) delay(900)
            endpoint.event("solve", buildJsonObject { put("phase", "waiting"); put("transport", "ble"); put("rid", rid) })
            if (tunnelHost == null) delay(1500)
            endpoint.event("solve", buildJsonObject { put("phase", "done"); put("transport", "ble"); put("rid", rid); put("http", 200) })
            return reply
        } finally {
            state = prev
            endpoint.event("state", buildJsonObject { put("state", state) })
        }
    }

    /** Otwiera tunel (`tun.open`), wysyła [request] z LAST i zbiera odpowiedź do LAST od telefonu. */
    suspend fun tunnelExchange(host: String, port: Int, request: ByteArray): ByteArray {
        val chan = nextChan++
        val out = java.io.ByteArrayOutputStream()
        val rx = endpoint.receive(chan, window = { 16384 }) { _, b -> out.write(b) }
        val resp = endpoint.request(
            "tun.open",
            buildJsonObject { put("chan", chan); put("host", host); put("port", port); put("window", 16384); put("connectMs", 12000) },
            15_000,
        )
        val win = resp.int("window") ?: Proto.PHONE_WINDOW
        val src = BufferSource().apply { offer(request); finish() }
        val tx = endpoint.send(chan, src, window = win)
        tx.completion.await()
        rx.completion.await()
        return out.toByteArray()
    }

    private fun notesBytes() = KmJson.json.encodeToString(
        kotlinx.serialization.builtins.ListSerializer(Note.serializer()), notes,
    ).encodeToByteArray().size

    companion object {
        val LANGS = listOf(
            Lang(0, "pl", "Polski"), Lang(1, "en", "English"), Lang(2, "de", "Deutsch"), Lang(3, "cs", "Čeština"),
            Lang(4, "sk", "Slovenčina"), Lang(5, "lt", "Lietuvių"), Lang(6, "be", "Беларуская"), Lang(7, "es", "Español"),
            Lang(8, "pt", "Português"), Lang(9, "fr", "Français"), Lang(10, "it", "Italiano"), Lang(11, "ko", "한국어"),
        )

        /** Ucięcie napisu do [max] bajtów UTF-8 na granicy znaku. */
        fun truncUtf8(s: String, max: Int): String {
            val b = s.encodeToByteArray()
            if (b.size <= max) return s
            var n = max
            while (n > 0 && (b[n].toInt() and 0xC0) == 0x80) n--
            return b.copyOf(n).decodeToString()
        }

        /** Generator obrazu testowego: nagłówek 0xE9, chip 0x0009, `esp_app_desc` z wersją (11.3). */
        fun fakeImage(version: String, size: Int = 200 * 1024, seed: Long = 42): ByteArray {
            val r = java.util.Random(seed)
            val b = ByteArray(size).also { r.nextBytes(it) }
            b[0] = 0xE9.toByte()
            b[12] = 0x09; b[13] = 0x00 // chip_id (rozszerzony nagłówek)
            val descOff = 24 + 8 + 32 // nagłówek obrazu + nagłówek segmentu + offset 32 → uproszczenie dla demo
            val magic = byteArrayOf(0x32, 0x54, 0xCD.toByte(), 0xAB.toByte())
            magic.copyInto(b, descOff)
            val v = version.encodeToByteArray().copyOf(32)
            v.copyInto(b, descOff + 16)
            return b
        }

        fun sha256Hex(b: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
    }
}
