package pl.kalkmate.proto

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject

/** Konfiguracja JSON zgodna z 8.2: nieznane pola ignorowane, surowy UTF-8, bez `null` przy pustych polach. */
object KmJson {
    val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = true
        isLenient = false
        coerceInputValues = true
    }

    fun encode(o: JsonObject): ByteArray = json.encodeToString(JsonObject.serializer(), o).encodeToByteArray()
    fun parse(b: ByteArray): JsonObject = json.parseToJsonElement(b.decodeToString()).jsonObject

    inline fun <reified T> decode(e: JsonElement): T = json.decodeFromJsonElement(e)
    inline fun <reified T> toObj(v: T): JsonObject = json.encodeToJsonElement(v).jsonObject
}

// ---------- 5. INFO ----------

@Serializable
data class InfoChar(val p: Int = 0, val pm: Int = 0, val fw: String = "")

// ---------- 9.1 sesja ----------

@Serializable
data class NetState(val online: Boolean, val kind: String) {
    companion object {
        const val WIFI = "wifi"; const val CELL = "cell"; const val OTHER = "other"; const val NONE = "none"
        val OFFLINE = NetState(false, NONE)
    }
}

@Serializable
data class HelloReq(
    val p: Int = Proto.VERSION,
    val pm: Int = Proto.VERSION_MIN,
    val app: String,
    val phone: String,
    val os: String,
    val mtu: Int,
    val time: Long,
    val net: NetState,
    val caps: List<String>,
)

@Serializable
data class HelloResp(
    val p: Int = 1,
    val pm: Int = 1,
    val fw: String = "",
    val dev: String = "",
    val name: String = "",
    val hw: String = "",
    val caps: List<String> = emptyList(),
    val maxMsg: Int = Proto.DEFAULT_MAX_MSG,
    val block: Int = Proto.DEFAULT_BLOCK,
    val rxWindow: Int = 16384,
    val locked: Boolean = true,
    val state: String = "menu",
    val bondId: String = "",
)

/** Funkcje opcjonalne (7.4). */
object Caps {
    const val TUN = "tun"; const val OTA = "ota"; const val NOTES_W = "notes.w"; const val HIST = "hist"
    const val TESTS = "tests"; const val WIFI = "wifi"; const val QUEUE = "queue"; const val DIAG = "diag"
    val PHONE = listOf(TUN, OTA, NOTES_W, HIST, TESTS, WIFI, QUEUE, DIAG)
}

/** Stany kalkulatora (7.2). */
object CalcState {
    const val CALC = "calc"; const val MENU = "menu"; const val PHONE = "phone"; const val SETTINGS = "settings"
    const val SOLVE = "solve"; const val CAMERA = "camera"; const val OTA = "ota"; const val PAIRING = "pairing"; const val BUSY = "busy"
    /** Stany, w których działają komendy z dialogiem na OLED. */
    val DIALOG_OK = setOf(MENU, PHONE)
}

/** Wynik negocjacji wersji (7.4). */
sealed interface VersionCheck {
    data class Ok(val p: Int) : VersionCheck
    /** Kalkulator nowszy — zaktualizuj aplikację. */
    data object UpdateApp : VersionCheck
    /** Kalkulator starszy — zaktualizuj kalkulator przez Wi-Fi. */
    data object UpdateCalculator : VersionCheck

    companion object {
        fun negotiate(pPhone: Int, pmPhone: Int, pCalc: Int, pmCalc: Int): VersionCheck {
            val chosen = minOf(pPhone, pCalc)
            if (chosen >= maxOf(pmPhone, pmCalc)) return Ok(chosen)
            return if (pCalc > pPhone) UpdateApp else UpdateCalculator
        }
    }
}

// ---------- 9.2 status ----------

@Serializable
data class Battery(
    val mv: Int = 0,
    val pct: Int = -1,
    val charging: Boolean = false,
    val usb: Boolean = false,
    val src: String = "none",
)

@Serializable
data class QueueInfo(val count: Int = 0, val max: Int = 3)

@Serializable
data class WifiStatus(val saved: Int = 0, val connected: Boolean = false, val ssid: String? = null, val rssi: Int? = null)

@Serializable
data class Account(
    val paired: Boolean = false,
    val email: String? = null,
    val licenseStatus: String? = null,
    val daysLeft: Int? = null,
    val aiModel: String? = null,
    val at: Long? = null,
)

@Serializable
data class Status(
    val fw: String = "",
    val otaChannel: String = "stable",
    val state: String = "menu",
    val upS: Long = 0,
    val bat: Battery = Battery(),
    val queue: QueueInfo = QueueInfo(),
    val wifi: WifiStatus? = null,
    val account: Account? = null,
)

@Serializable
data class FwInfo(
    val version: String = "",
    val otaChannel: String = "stable",
    val partition: String = "",
    val pendingValidation: Boolean = false,
    val idf: String = "",
)

// ---------- 9.3 ustawienia ----------

/** Pola `KalkMateSettings` wystawione przez BLE (9.3). Wszystkie opcjonalne — `settings.set` przyjmuje podzbiór. */
@Serializable
data class SettingsValues(
    val brightness: Int? = null,
    val language: Int? = null,
    val solveMode: Int? = null,
    val autoSleep: Boolean? = null,
    val sleepMinutes: Int? = null,
    val rotate180: Boolean? = null,
    val camWbMode: Int? = null,
    val camBrightness: Int? = null,
    val camModel: Int? = null,
    val wifiKeep: Int? = null,
    val aiEffort: Int? = null,
    val otaBeta: Int? = null,
) {
    /** Walidacja zakresów z tabeli 9.3; zwraca nazwę pierwszego złego pola albo null. */
    fun invalidField(): String? = when {
        brightness != null && brightness !in 0..15 -> "brightness"
        language != null && language !in 0..11 -> "language"
        solveMode != null && solveMode !in 0..2 -> "solveMode"
        sleepMinutes != null && sleepMinutes !in 0..10 -> "sleepMinutes"
        camWbMode != null && camWbMode !in 0..4 -> "camWbMode"
        camBrightness != null && camBrightness !in -2..2 -> "camBrightness"
        camModel != null && camModel !in 0..2 -> "camModel"
        wifiKeep != null && wifiKeep !in 0..3 -> "wifiKeep"
        aiEffort != null && aiEffort !in 0..4 -> "aiEffort"
        otaBeta != null && otaBeta !in 0..1 -> "otaBeta"
        else -> null
    }

    /** Scalenie: pola z [o] nadpisują bieżące. */
    fun merge(o: SettingsValues) = SettingsValues(
        o.brightness ?: brightness, o.language ?: language, o.solveMode ?: solveMode, o.autoSleep ?: autoSleep,
        o.sleepMinutes ?: sleepMinutes, o.rotate180 ?: rotate180, o.camWbMode ?: camWbMode,
        o.camBrightness ?: camBrightness, o.camModel ?: camModel, o.wifiKeep ?: wifiKeep, o.aiEffort ?: aiEffort,
        o.otaBeta ?: otaBeta,
    )

    companion object {
        /** Indeks `sleepMinutes` → sekundy (9.3). */
        val SLEEP_SECONDS = intArrayOf(30, 60, 120, 180, 240, 300, 600, 900, 1200, 1500, 1800)
    }
}

@Serializable
data class Lang(val i: Int, val code: String, val name: String)

@Serializable
data class SettingsResp(val values: SettingsValues = SettingsValues(), val langs: List<Lang> = emptyList())

@Serializable
data class BleConfig(val mode: String = "ai", val netPref: String = "ask") {
    companion object {
        val MODES = listOf("off", "ai", "always")
        val NET_PREFS = listOf("ask", "auto", "wifi", "phone")
    }
}

// ---------- 9.4 bezpieczeństwo ----------

object Keys {
    /** Klawisze dozwolone jako panic (8.2, `kalkPanicKeyAllowed`). */
    val PANIC_ALLOWED = listOf("MUL", "DIV", "MPLUS", "MMINUS", "MR", "MC", "SQRT", "PERCENT", "MU")
    private val CODE_RE = Regex("^[0-9]{1,11}$")
    fun isValidAiCode(code: String) = CODE_RE.matches(code)
}

// ---------- 9.5 Wi-Fi ----------

@Serializable
data class WifiNet(val idx: Int, val ssid: String)

@Serializable
data class WifiList(val nets: List<WifiNet> = emptyList(), val max: Int = 8)

@Serializable
data class WifiAp(val ssid: String, val rssi: Int, val auth: String = "other", val ch: Int = 0, val saved: Boolean = false)

@Serializable
data class WifiScan(val aps: List<WifiAp> = emptyList())

@Serializable
data class WifiAddResp(val idx: Int = 0, val count: Int = 0, val connected: Boolean? = null, val reason: Int? = null)

object WifiRules {
    private val HEX64 = Regex("^[0-9a-fA-F]{64}$")

    /** Walidacja jak w 9.5: SSID 1–32 B UTF-8; hasło puste albo 8–63 ASCII albo 64 hex. Zwraca pole z błędem albo null. */
    fun invalidField(ssid: String, pass: String): String? {
        val ssidBytes = ssid.encodeToByteArray().size
        if (ssidBytes !in 1..32) return "ssid"
        if (pass.isEmpty()) return null
        if (pass.length == 64) return if (HEX64.matches(pass)) null else "pass"
        if (pass.length !in 8..63) return "pass"
        if (pass.any { it.code !in 0x20..0x7E }) return "pass"
        return null
    }
}

// ---------- 9.6 telefony ----------

@Serializable
data class Bond(val id: String, val name: String = "", val self: Boolean = false, val lastSeen: Long = 0)

@Serializable
data class BondList(val bonds: List<Bond> = emptyList(), val max: Int = 3)

// ---------- 9.7 historia, notatki, sprawdziany, kolejka ----------

@Serializable
data class BlobInfo(val chan: Int, val size: Long, val crc32: Long, val ctype: String = "application/json")

@Serializable
data class HistItem(val idx: Int, val q: String = "", val qLen: Int = 0, val aLen: Int = 0, val upS: Long = 0)

@Serializable
data class HistList(val items: List<HistItem> = emptyList(), val max: Int = 5)

@Serializable
data class HistEntry(val q: String = "", val a: String = "", val upS: Long = 0)

@Serializable
data class NoteItem(val idx: Int, val i: String? = null, val t: String = "", val cLen: Int = 0)

@Serializable
data class NoteList(
    val notes: List<NoteItem> = emptyList(),
    val bytes: Int = 0,
    val maxBytes: Int = 61440,
    val max: Int = 50,
    val claimed: Boolean? = null,
)

@Serializable
data class Note(val idx: Int = 0, val i: String? = null, val t: String = "", val c: String = "")

@Serializable
data class NotePutResp(val i: String? = null, val mode: String = "server")

object NoteRules {
    const val TITLE_MAX = 60
    const val CONTENT_MAX = 4000
    const val MAX_NOTES = 50
    const val FILE_MAX = 61440

    /** Długość w jednostkach UTF-16 (jak JS `String.length`) — w Kotlinie to po prostu `length`. */
    fun utf16(s: String) = s.length

    fun invalidField(t: String, c: String): String? = when {
        utf16(t) > TITLE_MAX -> "t"
        utf16(c) > CONTENT_MAX -> "c"
        else -> null
    }
}

@Serializable
data class TestItem(val idx: Int, val t: String = "", val cLen: Int = 0)

@Serializable
data class TestList(val tests: List<TestItem> = emptyList())

@Serializable
data class TestEntry(val t: String = "", val c: String = "")

@Serializable
data class QueueItem(val idx: Int, val type: String = "text", val attempts: Int = 0, val size: Int = 0)

@Serializable
data class QueueList(val count: Int = 0, val max: Int = 3, val items: List<QueueItem> = emptyList())

// ---------- 9.8 firmware ----------

@Serializable
data class FwTicket(
    val version: String,
    val channel: String = "stable",
    val downgrade: Boolean = false,
    val notes: String = "",
    val size: Long,
    val sha256: String,
    val sig: String,
    val url: String,
    val expiresAt: Long = 0,
    val newer: Boolean = false,
)

@Serializable
data class OtaPrepareResp(val chan: Int, val gen: Int = 1, val offset: Long = 0, val block: Int = Proto.DEFAULT_BLOCK, val window: Int = 16384)

@Serializable
data class OtaStatus(val state: String = "idle", val written: Long = 0, val size: Long = 0, val version: String = "")

/** Porównanie wersji `X.Y.Z`. */
object SemVer {
    private val RE = Regex("^(\\d+)\\.(\\d+)\\.(\\d+)$")
    fun parse(v: String): IntArray? = RE.matchEntire(v.trim())?.groupValues?.drop(1)?.map { it.toInt() }?.toIntArray()
    fun compare(a: String, b: String): Int {
        val x = parse(a) ?: return 0
        val y = parse(b) ?: return 0
        for (i in 0..2) if (x[i] != y[i]) return x[i].compareTo(y[i])
        return 0
    }
}

// ---------- 9.10 zdarzenia ----------

@Serializable
data class SolveEvt(
    val phase: String,
    val transport: String = "wifi",
    val rid: String = "",
    val http: Int? = null,
    val bytes: Long? = null,
)

/** Pole `evt` zdarzenia. */
val JsonObject.evtName: String? get() = str("evt")
