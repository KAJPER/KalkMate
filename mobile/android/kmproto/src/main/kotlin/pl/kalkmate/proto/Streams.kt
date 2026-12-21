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

/** Powód przerwania strumienia przez nadawcę (errata p.10) — wyślij RST `{"err", "detail"}`. */
data class StreamFailure(val err: String, val detail: String? = null)

/** Nadawca strumienia: okno kredytowe, bloki z CRC32, ponowienia (rozdz. 6.5 + errata p.10). */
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
    /** Najwyższy nadany offset (koniec ramki) — walidacja ACK/NAK. */
    private var hi = startOffset
    var window = window; private set
    private var blockStart = startOffset
    private val blockCrc = CRC32()
    private var finSent = false
    var done = false; private set
    private var lastSendAt = -1L
    private var lastProbeAt = 0L
    private var timeouts = 0
    /** Kolejne NAK bez postępu (errata p.10). */
    var naks = 0; private set
    /** Ustawione, gdy strumień trzeba przerwać (RST). */
    var failure: StreamFailure? = null; private set
    private var scratch = ByteArray(0)

    /** Czy są dane albo LAST bez potwierdzenia. */
    val hasUnacked get() = sent > acked || (finSent && !done)

    /** Kolejna ramka do wysłania albo null (czekaj na ACK / dane). */
    fun poll(nowMs: Long, maxPayload: Int): Frame? {
        if (done || failure != null) return null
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
            hi = maxOf(hi, sent)
            return finishBlock(nowMs, payload, isLast)
        }
        sent = newSent
        hi = maxOf(hi, sent)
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
        if (failure != null || off < acked || off > hi) return // spóźniony / niemożliwy — ignoruj
        advance(off)
        window = newWindow
        val end = source.endOffset
        if (finSent && end >= 0 && acked == end) done = true
    }

    /** Potwierdzone bajty do [off] (ACK albo niejawnie NAK). */
    private fun advance(off: Long) {
        if (off > acked) { timeouts = 0; naks = 0 }
        acked = off
        if (blockStart < off) {
            // ACK/NAK dla danych nadanych przed cofnięciem (timeout): odbiorca ma już bajty
            // do off — bieżący blok zaczynamy od nowa od off.
            sent = off; blockStart = off; blockCrc.reset()
        }
        source.release(off)
    }

    /**
     * NAK(x) wg erraty p.10: x < acked → spóźniony, ignoruj; x > najwyższy nadany offset →
     * błąd protokołu (`E_PROTO {detail:"nak"}`); inaczej x = potwierdzone bajty (niejawny ACK,
     * okno bez zmian) i cofnięcie do x. [Proto.STREAM_MAX_NAKS] kolejnych NAK bez postępu →
     * `E_TIMEOUT {detail:"nak_limit"}`. Zwraca powód RST albo null.
     */
    fun onNak(off: Long): StreamFailure? {
        if (done || failure != null) return failure
        if (off < acked) return null
        if (off > hi) return StreamFailure("E_PROTO", "nak").also { failure = it }
        advance(off)
        if (++naks >= Proto.STREAM_MAX_NAKS) return StreamFailure("E_TIMEOUT", "nak_limit").also { failure = it }
        rewind()
        return null
    }

    /**
     * Zegar: brak ACK przez 2 s od ostatniej ramki z niepotwierdzonymi danymi → cofnij do `acked`;
     * po 5 kolejnych timeoutach (albo po wcześniejszym błędzie z [onNak]) zwraca true —
     * należy wysłać RST z [failure].
     */
    fun tick(nowMs: Long): Boolean {
        if (failure != null) return true
        if (!hasUnacked || lastSendAt < 0) return false
        if (nowMs - lastSendAt < Proto.STREAM_ACK_TIMEOUT_MS) return false
        timeouts++
        if (timeouts >= Proto.STREAM_MAX_TIMEOUTS) {
            failure = StreamFailure("E_TIMEOUT")
            return true
        }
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

/** Odbiorca strumienia: bloki z CRC32, ACK po przyjęciu, NAK przy luce/błędzie (errata p.10). */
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
    /** Potwierdzone bajty = początek bieżącego bloku. */
    var committed = startOffset; private set
    var expected = startOffset; private set
    private val blockBuf = ByteArrayOutputStream()
    private var lastNakAt = 0L
    /** NAK wysłany, a nadawca jeszcze nie nadał od [committed]. */
    private var nakPending = false
    var badBlocks = 0; private set
    var finished = false; private set

    fun ackNow(): Frame = Frame.ack(chan, gen, committed, windowProvider())

    fun onData(f: Frame, nowMs: Long): RxResult {
        if (f.seq != gen) return RxResult(null) // stara generacja — bez odpowiedzi
        val blockEnd = f.has(Flags.BLOCK_END)
        if (f.payload.isEmpty() && f.flags == 0) return RxResult(ackNow()) // sonda okna 0
        // Po LAST: zduplikowany koniec bloku (zgubiony końcowy ACK) → ponów ACK; resztę ignoruj.
        if (finished) return RxResult(if (blockEnd) ackNow() else null)
        if (f.off < expected) {
            // Duplikat (np. po cofnięciu nadawcy) — bez NAK. Duplikat końca już zatwierdzonego
            // bloku → ponów ACK (zgubiony ACK).
            return RxResult(if (blockEnd && f.off + f.payload.size <= committed) ackNow() else null)
        }
        if (f.off > expected) return nak(nowMs) // luka
        nakPending = false
        blockBuf.write(f.payload)
        expected += f.payload.size
        if (blockBuf.size() > maxBlock) return nak(nowMs)
        if (f.has(Flags.LAST) && !blockEnd) return nak(nowMs) // LAST wymaga BLOCK_END|CRC
        if (!blockEnd) return RxResult(null)
        val bytes = blockBuf.toByteArray()
        if (!f.has(Flags.CRC) || f.crc != Crc.crc32(bytes)) {
            badBlocks++
            return nak(nowMs)
        }
        blockBuf.reset()
        val start = committed
        if (bytes.isNotEmpty()) sink(start, bytes)
        committed = expected
        if (f.has(Flags.LAST)) finished = true
        return RxResult(ackNow(), finished)
    }

    /**
     * Porzuć niepełny blok i poproś o nadanie od [committed]. Gdy poprzedni NAK jest jeszcze
     * „w toku” (nadawca się nie cofnął) — powtórz najwcześniej po 500 ms.
     */
    private fun nak(nowMs: Long): RxResult {
        blockBuf.reset()
        expected = committed
        if (nakPending && nowMs - lastNakAt < Proto.NAK_MIN_INTERVAL_MS) return RxResult(null)
        nakPending = true
        lastNakAt = nowMs
        return RxResult(Frame.nak(chan, gen, committed))
    }
}
