package pl.kalkmate.proto

/**
 * Fragmentacja i reasemblacja wiadomości CTRL (REQ/RESP/EVT/ERR) — rozdz. 6.4.
 */
object CtrlFragmenter {
    /**
     * Dzieli wiadomość na ramki: FIRST na pierwszej, LAST+CRC na ostatniej,
     * CRC32 liczony z całej wiadomości. Pojedyncza ramka ma flagi 0x07.
     */
    fun fragment(type: Int, seq: Int, message: ByteArray, maxPayload: Int): List<Frame> {
        require(maxPayload > 0) { "maxPayload ≤ 0" }
        val crc = Crc.crc32(message)
        val out = ArrayList<Frame>()
        var off = 0
        do {
            val len = minOf(maxPayload, message.size - off)
            val first = off == 0
            val last = off + len >= message.size
            var flags = 0
            if (first) flags = flags or Flags.FIRST
            if (last) flags = flags or Flags.LAST or Flags.CRC
            out += Frame(type, flags, Proto.CHAN_CTRL, seq, off.toLong(), message.copyOfRange(off, off + len), if (last) crc else null)
            off += len
        } while (off < message.size)
        return out
    }
}

/** Wynik przyjęcia ramki CTRL przez [CtrlReassembler]. */
sealed interface CtrlResult {
    /** Fragment przyjęty, wiadomość jeszcze niekompletna. */
    data object Pending : CtrlResult

    /** Kompletna wiadomość (CRC poprawny). */
    class Complete(val type: Int, val seq: Int, val message: ByteArray) : CtrlResult

    /** Błąd — nadawcy należy wysłać ramkę ERR z kodem [code] dla [seq]. */
    class Error(val type: Int, val seq: Int, val code: String) : CtrlResult

    /** Ramka zignorowana (np. środkowy fragment bez początku). */
    data object Ignored : CtrlResult
}

/**
 * Reasemblacja jednego kierunku CTRL. Fragmenty jednej wiadomości nie są przeplatane
 * innymi wiadomościami (6.4), więc wystarcza jeden bufor.
 */
class CtrlReassembler(private val maxMsg: Int = Proto.DEFAULT_MAX_MSG) {
    private var buf: ByteArray? = null
    private var used = 0
    private var seq = -1
    private var type = 0
    private var lastAt = 0L

    val inProgress get() = buf != null

    fun accept(f: Frame, nowMs: Long): CtrlResult {
        if (!FrameType.isCtrl(f.type)) return CtrlResult.Ignored
        if (f.has(Flags.FIRST)) {
            buf = ByteArray(minOf(maxMsg, maxOf(f.payload.size, 256)))
            used = 0
            seq = f.seq
            type = f.type
            if (f.off != 0L) return fail(f, "E_PROTO")
        } else {
            if (buf == null) return CtrlResult.Ignored
            if (f.seq != seq || f.type != type) return fail(f, "E_PROTO")
        }
        if (f.off != used.toLong()) return fail(f, "E_PROTO")
        if (used + f.payload.size > maxMsg) return fail(f, "E_TOO_BIG")
        var b = buf!!
        if (used + f.payload.size > b.size) {
            b = b.copyOf(minOf(maxMsg, maxOf(b.size * 2, used + f.payload.size)))
            buf = b
        }
        f.payload.copyInto(b, used)
        used += f.payload.size
        lastAt = nowMs
        if (!f.has(Flags.LAST)) return CtrlResult.Pending
        val msg = b.copyOf(used)
        buf = null
        if (!f.has(Flags.CRC) || f.crc != Crc.crc32(msg)) return CtrlResult.Error(f.type, f.seq, "E_CRC")
        return CtrlResult.Complete(f.type, f.seq, msg)
    }

    /** Wywoływać okresowo: brak kolejnego fragmentu przez 2 s → porzuć i zgłoś E_REASM_TIMEOUT. */
    fun checkTimeout(nowMs: Long): CtrlResult.Error? {
        if (buf == null || nowMs - lastAt < Proto.CTRL_REASM_TIMEOUT_MS) return null
        buf = null
        return CtrlResult.Error(type, seq, "E_REASM_TIMEOUT")
    }

    fun reset() { buf = null }

    private fun fail(f: Frame, code: String): CtrlResult {
        buf = null
        return CtrlResult.Error(f.type, f.seq, code)
    }
}

/** Licznik `seq` w przestrzeni strony: telefon 0x0001…0x7FFF, kalkulator 0x8000…0xFFFE. */
class SeqCounter(private val phone: Boolean) {
    private val lo = if (phone) 0x0001 else 0x8000
    private val hi = if (phone) 0x7FFF else 0xFFFE
    private var next = lo

    @Synchronized
    fun next(): Int {
        val v = next
        next = if (v >= hi) lo else v + 1
        return v
    }
}
