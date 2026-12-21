package pl.kalkmate.proto

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import java.util.zip.CRC32

/**
 * Strumienie DATA/ACK/NAK/RST — rozdz. 6.5.
 *
 * [StreamSender] i [StreamReceiver] to czyste maszyny stanów (czas podawany z zewnątrz),
 * dzięki czemu są w pełni testowalne bez BLE i bez korutyn.
 */

/** Źródło bajtów strumienia wychodzącego (adresowane offsetem absolutnym). */
interface StreamSource {
    /** Kopiuje do [max] bajtów od [off] do [dst]; 0 = chwilowo brak danych. */
    fun read(off: Long, dst: ByteArray, max: Int): Int

    /** Liczba bajtów dostępnych od [off] (bez blokowania). */
    fun available(off: Long): Long

    /** Offset końca strumienia, gdy znany (nadawca skończył), inaczej −1. */
    val endOffset: Long

    /** Bajty poniżej [off] zostały potwierdzone — można je zwolnić. */
    fun release(off: Long) {}
}

/** Źródło z pamięci (bloby w emulatorze, testy). */
class ByteArraySource(private val data: ByteArray) : StreamSource {
    override fun read(off: Long, dst: ByteArray, max: Int): Int {
        val n = minOf(max.toLong(), data.size - off).toInt().coerceAtLeast(0)
        data.copyInto(dst, 0, off.toInt(), off.toInt() + n)
        return n
    }
    override fun available(off: Long) = (data.size - off).coerceAtLeast(0)
    override val endOffset: Long get() = data.size.toLong()
}

/** Źródło z pliku (obraz firmware). */
class FileSource(file: File) : StreamSource, AutoCloseable {
    private val raf = RandomAccessFile(file, "r")
    private val size = raf.length()
    @Synchronized
    override fun read(off: Long, dst: ByteArray, max: Int): Int {
        val n = minOf(max.toLong(), size - off).toInt().coerceAtLeast(0)
        if (n == 0) return 0
        raf.seek(off)
        raf.readFully(dst, 0, n)
        return n
    }
    override fun available(off: Long) = (size - off).coerceAtLeast(0)
    override val endOffset: Long get() = size
    override fun close() = raf.close()
}

/**
 * Bufor rosnący (tunel: bajty z gniazda TCP). Trzyma dane od ostatniego potwierdzonego
 * offsetu — potrzebne do retransmisji. Bezpieczny wątkowo.
 */
class BufferSource : StreamSource {
    private var base = 0L
    private var buf = ByteArray(8192)
    private var len = 0
    private var end = -1L

    val buffered: Int @Synchronized get() = len

    @Synchronized
    fun offer(b: ByteArray, off: Int = 0, n: Int = b.size) {
        check(end < 0) { "strumień zakończony" }
        if (len + n > buf.size) buf = buf.copyOf(maxOf(buf.size * 2, len + n))
        b.copyInto(buf, len, off, off + n)
        len += n
    }

    @Synchronized
    fun finish() { if (end < 0) end = base + len }

    @Synchronized
    override fun read(off: Long, dst: ByteArray, max: Int): Int {
        val rel = (off - base).toInt()
        if (rel < 0 || rel >= len) return 0
        val n = minOf(max, len - rel)
        buf.copyInto(dst, 0, rel, rel + n)
        return n
    }

    @Synchronized
    override fun available(off: Long): Long = (base + len - off).coerceAtLeast(0)

    override val endOffset: Long @Synchronized get() = end

    @Synchronized
    override fun release(off: Long) {
        val drop = (off - base).toInt()
        if (drop <= 0) return
        val d = minOf(drop, len)
        buf.copyInto(buf, 0, d, len)
        len -= d
        base += d
    }
}

/** Nadawca strumienia: okno kredytowe, bloki z CRC32, ponowienia. */
class StreamSender(
    val chan: Int,
    val gen: Int,
    val block: Int,
    startOffset: Long,
    window: Int,
    private val source: StreamSource,
) {
    var acked = startOffset; private set
    var sent = startOffset; private set
    var window = window; private set
    private var blockStart = startOffset
    private val blockCrc = CRC32()
    private var finSent = false
    var done = false; private set
    private var lastSendAt = -1L
    private var lastProbeAt = 0L
    private var timeouts = 0
    private var scratch = ByteArray(0)

    /** Czy są dane albo LAST bez potwierdzenia. */
    val hasUnacked get() = sent > acked || (finSent && !done)

    /** Kolejna ramka do wysłania albo null (czekaj na ACK / dane). */
    fun poll(nowMs: Long, maxPayload: Int): Frame? {
        if (done) return null
        if (finSent) return null
        val end = source.endOffset
        if (window <= 0) {
            // Sonda okna zerowego co 2 s: DATA len = 0 bez flag.
            if (nowMs - lastProbeAt >= Proto.ZERO_WINDOW_PROBE_MS) {
                lastProbeAt = nowMs
                return Frame(FrameType.DATA, 0, chan, gen, sent, ByteArray(0))
            }
            return null
        }
        val allowed = window - (sent - acked)
        val blockRoom = block - (sent - blockStart)
        val want = minOf(maxPayload.toLong(), allowed, blockRoom).toInt()
        if (want <= 0) {
            return null
        }
        if (scratch.size < want) scratch = ByteArray(want)
        val n = source.read(sent, scratch, want)
        if (n == 0) {
            if (end >= 0 && sent == end) return emitEnd(nowMs, ByteArray(0), last = true)
            if (sent > blockStart) return emitEnd(nowMs, ByteArray(0), last = false) // domknięcie bloku (flush)
            return null
        }
        val payload = scratch.copyOf(n)
        blockCrc.update(payload)
        val newSent = sent + n
        val isLast = end >= 0 && newSent == end
        val blockFull = newSent - blockStart >= block
        val flush = source.available(newSent) == 0L
        // Errata 2: blok kończy się także, gdy ramka wyczerpuje okno kredytowe.
        val windowExhausted = n.toLong() == allowed
        if (isLast || blockFull || flush || windowExhausted) {
            sent = newSent
            return finishBlock(nowMs, payload, isLast)
        }
        sent = newSent
        lastSendAt = nowMs
        return Frame(FrameType.DATA, 0, chan, gen, sent - n, payload)
    }

    private fun emitEnd(nowMs: Long, payload: ByteArray, last: Boolean): Frame = finishBlock(nowMs, payload, last)

    private fun finishBlock(nowMs: Long, payload: ByteArray, last: Boolean): Frame {
        var flags = Flags.BLOCK_END or Flags.CRC
        if (last) { flags = flags or Flags.LAST; finSent = true }
        val crc = blockCrc.value
        blockCrc.reset()
        blockStart = sent
        lastSendAt = nowMs
        return Frame(FrameType.DATA, flags, chan, gen, sent - payload.size, payload, crc)
    }

    fun onAck(off: Long, newWindow: Int) {
        if (off < acked || off > sent) return
        if (off > acked) timeouts = 0
        acked = off
        window = newWindow
        source.release(off)
        val end = source.endOffset
        if (finSent && end >= 0 && acked == end) done = true
    }

    /** NAK(x): cofamy do potwierdzonego offsetu (granica bloku) — niezależnie od x (zgodnie z implementacją referencyjną). */
    @Suppress("UNUSED_PARAMETER")
    fun onNak(off: Long) {
        if (!done) rewind()
    }

    /**
     * Zegar: brak ACK przez 2 s od ostatniej ramki z niepotwierdzonymi danymi → cofnij do `acked`;
     * po 5 kolejnych timeoutach zwraca true (należy wysłać RST E_TIMEOUT).
     */
    fun tick(nowMs: Long): Boolean {
        if (!hasUnacked || lastSendAt < 0) return false
        if (nowMs - lastSendAt < Proto.STREAM_ACK_TIMEOUT_MS) return false
        timeouts++
        if (timeouts >= Proto.STREAM_MAX_TIMEOUTS) return true
        rewind()
        lastSendAt = nowMs
        return false
    }

    private fun rewind() {
        sent = acked
        blockStart = acked
        blockCrc.reset()
        finSent = false
    }
}

/** Akcja odbiorcy po przyjęciu ramki DATA. */
class RxResult(
    /** Ramka zwrotna (ACK/NAK) do wysłania albo null. */
    val reply: Frame?,
    /** Strumień zakończony (LAST przyjęty i potwierdzony). */
    val finished: Boolean = false,
)

/** Odbiorca strumienia: bloki z CRC32, ACK po przyjęciu, NAK przy luce/błędzie. */
class StreamReceiver(
    val chan: Int,
    val gen: Int,
    startOffset: Long,
    /** Bieżące okno odbiorcy (wolne miejsce). */
    private val windowProvider: () -> Int,
    /** Wywoływane dla każdego poprawnego bloku (offset początku, bajty) PRZED wysłaniem ACK. */
    private val sink: (Long, ByteArray) -> Unit,
    private val maxBlock: Int = 64 * 1024,
) {
    var committed = startOffset; private set
    private var expected = startOffset
    private val blockBuf = ByteArrayOutputStream()
    private var lastNakAt = -Proto.NAK_MIN_INTERVAL_MS
    var finished = false; private set

    fun ackNow(): Frame = Frame.ack(chan, gen, committed, windowProvider())

    fun onData(f: Frame, nowMs: Long): RxResult {
        if (f.seq != gen) return RxResult(null) // stara generacja — bez odpowiedzi
        if (finished) return RxResult(ackNow())
        if (f.payload.isEmpty() && f.flags == 0) return RxResult(ackNow()) // sonda okna
        if (f.off == committed && expected != committed) {
            // Nadawca cofnął się do potwierdzonego offsetu (timeout/NAK) — zaczynamy blok od nowa.
            blockBuf.reset(); expected = committed
        }
        if (f.off != expected) {
            if (f.off > expected) return nak(nowMs)
            return RxResult(null) // duplikat — odrzuć
        }
        blockBuf.write(f.payload)
        expected += f.payload.size
        if (blockBuf.size() > maxBlock) return nak(nowMs)
        if (!f.has(Flags.BLOCK_END)) return RxResult(null)
        val bytes = blockBuf.toByteArray()
        if (!f.has(Flags.CRC) || f.crc != Crc.crc32(bytes)) return nak(nowMs, force = true)
        blockBuf.reset()
        val start = committed
        if (bytes.isNotEmpty()) sink(start, bytes)
        committed = expected
        if (f.has(Flags.LAST)) finished = true
        return RxResult(ackNow(), finished)
    }

    private fun nak(nowMs: Long, force: Boolean = false): RxResult {
        blockBuf.reset()
        expected = committed
        if (!force && nowMs - lastNakAt < Proto.NAK_MIN_INTERVAL_MS) return RxResult(null)
        lastNakAt = nowMs
        return RxResult(Frame.nak(chan, gen, committed))
    }
}
