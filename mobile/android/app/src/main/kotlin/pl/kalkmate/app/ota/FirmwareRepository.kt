package pl.kalkmate.app.ota

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import pl.kalkmate.proto.FirmwareFile
import pl.kalkmate.proto.FirmwareMeta
import pl.kalkmate.proto.FwTicket
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.sim.DemoCalculator
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Pobrany obraz firmware (11.2): katalog `noBackupFilesDir/fw` (bez kopii zapasowej), plik usuwany po
 * instalacji i najpóźniej po 7 dniach. Obok pliku — metadane biletu (sha256, sig), by zainstalować
 * później bez internetu. Pobieranie wznawiane nagłówkami `Range` + `If-Range` (ETag z serwera).
 */
class FirmwareRepository(private val context: Context) {
    private val dir = File(context.noBackupFilesDir, "fw").apply { mkdirs() }

    fun binFile(version: String) = File(dir, "v$version.bin")
    private fun partFile(version: String) = File(dir, "v$version.bin.part")
    private fun etagFile(version: String) = File(dir, "v$version.etag")
    private fun metaFile(version: String) = File(dir, "v$version.json")

    /** Gotowy do instalacji obraz (zweryfikowany rozmiar), jeśli jest. */
    fun ready(): Pair<File, FirmwareMeta>? {
        cleanup()
        return dir.listFiles { f -> f.name.endsWith(".json") }?.mapNotNull { m ->
            val meta = runCatching { KmJson.json.decodeFromString(FirmwareMeta.serializer(), m.readText()) }.getOrNull() ?: return@mapNotNull null
            val bin = binFile(meta.version)
            if (bin.exists() && bin.length() == meta.size) bin to meta else null
        }?.maxByOrNull { it.second.downloadedAt }
    }

    fun bytesDownloaded(version: String): Long = partFile(version).takeIf { it.exists() }?.length() ?: binFile(version).takeIf { it.exists() }?.length() ?: 0

    /** Usuwa pliki starsze niż 7 dni (polityka prywatności 3.21). */
    fun cleanup(now: Long = System.currentTimeMillis()) {
        val limit = now - TimeUnit.DAYS.toMillis(MAX_AGE_DAYS)
        dir.listFiles()?.forEach { if (it.lastModified() < limit) it.delete() }
    }

    /** Usuwa obraz po instalacji (albo na żądanie). */
    fun delete(version: String) {
        listOf(binFile(version), partFile(version), etagFile(version), metaFile(version)).forEach { it.delete() }
    }

    fun deleteAll() { dir.listFiles()?.forEach { it.delete() } }

    /**
     * Pobiera obraz z `ticket.url` (HTTPS, bez żadnych sekretów aplikacji — bilet w URL).
     * [onProgress] (pobrane, rozmiar).
     */
    suspend fun download(ticket: FwTicket, onProgress: suspend (Long, Long) -> Unit): File = withContext(Dispatchers.IO) {
        val meta = FirmwareMeta.of(ticket, System.currentTimeMillis())
        val bin = binFile(meta.version)
        if (bin.exists() && FirmwareFile.verify(bin, meta) == null) {
            metaFile(meta.version).writeText(KmJson.json.encodeToString(FirmwareMeta.serializer(), meta))
            return@withContext bin
        }
        val part = partFile(meta.version)
        if (ticket.url.startsWith("demo://")) {
            // Tryb demo: obraz testowy generowany lokalnie (bez sieci).
            val img = DemoCalculator.fakeImage(meta.version, meta.size.toInt())
            var off = 0
            FileOutputStream(part).use { o ->
                while (off < img.size) {
                    val n = minOf(32 * 1024, img.size - off); o.write(img, off, n); off += n
                    onProgress(off.toLong(), meta.size); kotlinx.coroutines.delay(25)
                }
            }
        } else {
            httpDownload(ticket.url, meta, part, onProgress)
        }
        if (!part.renameTo(bin)) throw IOException("rename")
        etagFile(meta.version).delete()
        FirmwareFile.verify(bin, meta)?.let { bin.delete(); throw IOException("Plik uszkodzony: $it") }
        metaFile(meta.version).writeText(KmJson.json.encodeToString(FirmwareMeta.serializer(), meta))
        bin
    }

    private suspend fun httpDownload(url: String, meta: FirmwareMeta, part: File, onProgress: suspend (Long, Long) -> Unit) {
        val etagF = etagFile(meta.version)
        var have = if (part.exists()) part.length() else 0L
        if (have > meta.size) { part.delete(); have = 0 }
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.instanceFollowRedirects = true
        c.setRequestProperty("Accept-Encoding", "identity")
        val etag = etagF.takeIf { it.exists() }?.readText()
        if (have > 0 && etag != null) {
            c.setRequestProperty("Range", "bytes=$have-")
            c.setRequestProperty("If-Range", etag)
        } else {
            have = 0
        }
        try {
            val code = c.responseCode
            val append = when (code) {
                206 -> true
                200 -> false
                else -> throw IOException("HTTP $code")
            }
            if (!append) have = 0
            c.getHeaderField("ETag")?.let { etagF.writeText(it) }
            // Serwer podaje sha256 w nagłówku X-Fw-Sha256 — musi zgadzać się z biletem.
            c.getHeaderField("X-Fw-Sha256")?.let { h ->
                if (!h.equals(meta.sha256, ignoreCase = true)) throw IOException("SHA-256 serwera ≠ bilet")
            }
            c.inputStream.use { ins ->
                FileOutputStream(part, append).use { out ->
                    val buf = ByteArray(64 * 1024)
                    var got = have
                    var lastReport = 0L
                    while (true) {
                        val n = ins.read(buf); if (n < 0) break
                        out.write(buf, 0, n)
                        got += n
                        if (got > meta.size) throw IOException("plik większy niż w bilecie")
                        if (got - lastReport > 32 * 1024 || got == meta.size) { lastReport = got; onProgress(got, meta.size) }
                    }
                    if (got != meta.size) throw IOException("przerwane pobieranie ($got/${meta.size})")
                }
            }
        } finally {
            c.disconnect()
        }
    }

    companion object {
        const val MAX_AGE_DAYS = 7L
        const val WORK_CLEANUP = "fw-cleanup"

        /** Zadanie WorkManager: sprzątanie po 7 dniach, nawet jeśli aplikacja nie zostanie otwarta. */
        fun scheduleCleanup(ctx: Context) {
            val req = OneTimeWorkRequestBuilder<CleanupWorker>().setInitialDelay(MAX_AGE_DAYS, TimeUnit.DAYS).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork(WORK_CLEANUP, ExistingWorkPolicy.REPLACE, req)
        }
    }
}

class CleanupWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        FirmwareRepository(applicationContext).cleanup()
        return Result.success()
    }
}

/**
 * Pobieranie w tle przez WorkManager (ograniczenie: sieć). Bilet przekazywany w danych wejściowych.
 */
class FirmwareDownloadWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val json = inputData.getString(KEY_TICKET) ?: return Result.failure()
        val ticket = runCatching { KmJson.json.decodeFromString(FwTicket.serializer(), json) }.getOrNull() ?: return Result.failure()
        if (ticket.expiresAt > 0 && ticket.expiresAt * 1000 < System.currentTimeMillis()) {
            return Result.failure(workDataOf(KEY_ERROR to "expired"))
        }
        return try {
            FirmwareRepository(applicationContext).download(ticket) { got, total ->
                setProgress(workDataOf(KEY_DONE to got, KEY_TOTAL to total))
            }
            FirmwareRepository.scheduleCleanup(applicationContext)
            Result.success()
        } catch (e: IOException) {
            if (runAttemptCount < 5) Result.retry() else Result.failure(workDataOf(KEY_ERROR to (e.message ?: "io")))
        }
    }

    companion object {
        const val KEY_TICKET = "ticket"
        const val KEY_DONE = "done"
        const val KEY_TOTAL = "total"
        const val KEY_ERROR = "error"
        const val WORK = "fw-download"

        fun enqueue(ctx: Context, ticket: FwTicket) {
            val req = OneTimeWorkRequestBuilder<FirmwareDownloadWorker>()
                .setInputData(workDataOf(KEY_TICKET to KmJson.json.encodeToString(FwTicket.serializer(), ticket)))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(ctx).enqueueUniqueWork(WORK, ExistingWorkPolicy.REPLACE, req)
        }
    }
}
