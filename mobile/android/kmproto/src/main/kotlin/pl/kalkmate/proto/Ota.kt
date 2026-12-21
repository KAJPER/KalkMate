package pl.kalkmate.proto

import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import java.io.File
import java.security.MessageDigest

/** Metadane obrazu z biletu (9.8) — zapisywane obok pobranego pliku, by zainstalować go później offline (11.2 p. 3). */
@kotlinx.serialization.Serializable
data class FirmwareMeta(
    val version: String,
    val channel: String,
    val downgrade: Boolean,
    val size: Long,
    val sha256: String,
    val sig: String,
    val notes: String = "",
    val downloadedAt: Long = 0,
) {
    companion object {
        fun of(t: FwTicket, now: Long) = FirmwareMeta(t.version, t.channel, t.downgrade, t.size, t.sha256.lowercase(), t.sig, t.notes, now)
    }
}

object FirmwareFile {
    /** Limity z 11.3: 64 KiB < size ≤ 0x640000. */
    const val MIN_SIZE = 64L * 1024
    const val MAX_SIZE = 0x640000L

    fun sha256Hex(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { ins ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = ins.read(buf); if (n < 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    /** Kontrola integralności po stronie telefonu (nie zastępuje weryfikacji w kalkulatorze). */
    fun verify(file: File, meta: FirmwareMeta): String? = when {
        !file.exists() -> "brak pliku"
        file.length() != meta.size -> "zły rozmiar (${file.length()} ≠ ${meta.size})"
        meta.size !in (MIN_SIZE + 1)..MAX_SIZE -> "rozmiar poza zakresem"
        sha256Hex(file) != meta.sha256.lowercase() -> "zła suma SHA-256"
        else -> null
    }
}

/** Etapy instalacji dla UI. */
sealed interface OtaProgress {
    data object Preparing : OtaProgress
    /** Czeka na potwierdzenie na OLED. */
    data object Confirm : OtaProgress
    data class Sending(val sent: Long, val total: Long, val resumedFrom: Long) : OtaProgress
    data object Verifying : OtaProgress
    data class Rebooting(val inMs: Int) : OtaProgress
}

/**
 * Instalacja obrazu przez BLE (11.3–11.4). Wznawianie: jeśli `ota.status` = `waiting`/`receiving`
 * z tym samym `version`/`size`, `ota.prepare` z tymi samymi danymi zwraca `offset` > 0 i `gen + 1`.
 */
class OtaInstaller(private val client: KalkClient) {
    suspend fun install(file: File, meta: FirmwareMeta, progress: (OtaProgress) -> Unit) {
        FirmwareFile.verify(file, meta)?.let { throw RpcException("E_IMAGE", it) }
        progress(OtaProgress.Preparing)
        val st = runCatching { client.otaStatus() }.getOrNull()
        val resuming = st != null && st.state in setOf("waiting", "receiving") && st.version == meta.version && st.size == meta.size
        if (st != null && st.state in setOf("waiting", "receiving") && !resuming) {
            // Inna sesja aktualizacji — przerwij i zacznij od nowa (11.4).
            runCatching { client.otaAbort() }
        }
        if (!resuming) progress(OtaProgress.Confirm)
        val prep = client.otaPrepare(meta.version, meta.size, meta.sha256, meta.sig, meta.channel, meta.downgrade)
        progress(OtaProgress.Sending(prep.offset, meta.size, prep.offset))
        FileSource(file).use { src ->
            val out = client.endpoint.send(prep.chan, src, prep.gen, prep.offset, prep.block, prep.window)
            coroutineScope {
                val j = launch { out.acked.collect { progress(OtaProgress.Sending(it, meta.size, prep.offset)) } }
                try { out.completion.await() } finally { j.cancel() }
            }
        }
        progress(OtaProgress.Verifying)
        val ms = client.otaCommit()
        progress(OtaProgress.Rebooting(ms))
    }
}
