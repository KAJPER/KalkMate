package pl.kalkmate.proto

import java.util.zip.CRC32

/**
 * Ramka protokołu KalkMate (docs/ble-protocol.md, rozdz. 6.1).
 *
 * Nagłówek 12 B little-endian: type u8, flags u8, chan u16, seq u16, off u32, len u16,
 * potem payload i opcjonalny CRC32 (gdy flags & CRC).
 */
object FrameType {
    const val REQ = 0x01
    const val RESP = 0x02
    const val EVT = 0x03
    const val ERR = 0x04
    const val DATA = 0x10
    const val ACK = 0x11
    const val NAK = 0x12
    const val RST = 0x13

    fun isCtrl(t: Int) = t in REQ..ERR
    fun isData(t: Int) = t in DATA..RST
}

object Flags {
    const val FIRST = 0x01
    const val LAST = 0x02
    const val CRC = 0x04
    const val BLOCK_END = 0x08
}

/** Stałe protokołu. */
object Proto {
    const val VERSION = 1
    const val VERSION_MIN = 1
    const val HEADER = 12
    const val CRC_LEN = 4
    const val MIN_MTU = 104
    const val DEFAULT_BLOCK = 4096
    const val DEFAULT_MAX_MSG = 32768
    /** Okno telefonu dla strumieni kalkulator → telefon (bloby, tunel). */
    const val PHONE_WINDOW = 65536
    const val MAX_PENDING_REQUESTS = 4
    const val CTRL_REASM_TIMEOUT_MS = 2000L
    const val STREAM_ACK_TIMEOUT_MS = 2000L
    const val STREAM_MAX_TIMEOUTS = 5
    const val NAK_MIN_INTERVAL_MS = 500L
    /** Errata p.10: tyle kolejnych NAK bez postępu → RST E_TIMEOUT {detail:"nak_limit"}. */
    const val STREAM_MAX_NAKS = 16
    const val ZERO_WINDOW_PROBE_MS = 2000L
    const val CHAN_CTRL = 0

    /** Maksymalny payload ramki dla danego ATT MTU: MTU − 3 − 12 − 4. */
    fun maxPayload(mtu: Int): Int = mtu - 3 - HEADER - CRC_LEN
}

class ProtoException(val code: String, message: String) : Exception(message)

/** CRC32 IEEE 802.3 (jak zlib.crc32). CRC32("123456789") = 0xCBF43926. */
object Crc {
    fun crc32(data: ByteArray, off: Int = 0, len: Int = data.size - off): Long {
        val c = CRC32()
        c.update(data, off, len)
        return c.value
    }
}

class Frame(
    val type: Int,
    val flags: Int,
    val chan: Int,
    /** CTRL: id wiadomości; strumień: generacja. */
    val seq: Int,
    /** CTRL: offset fragmentu; DATA: offset w strumieniu; ACK: potwierdzone bajty; NAK: offset do ponowienia. */
    val off: Long,
    val payload: ByteArray,
    /** Wartość CRC32 z ramki (gdy flags & CRC), inaczej null. */
    val crc: Long? = null,
) {
    fun has(flag: Int) = flags and flag != 0

    fun encode(): ByteArray {
        val withCrc = has(Flags.CRC)
        val out = ByteArray(Proto.HEADER + payload.size + if (withCrc) Proto.CRC_LEN else 0)
        out[0] = type.toByte()
        out[1] = flags.toByte()
        putU16(out, 2, chan)
        putU16(out, 4, seq)
        putU32(out, 6, off)
        putU16(out, 10, payload.size)
        payload.copyInto(out, Proto.HEADER)
        if (withCrc) putU32(out, Proto.HEADER + payload.size, requireNotNull(crc) { "brak CRC przy fladze CRC" })
        return out
    }

    override fun toString(): String =
        "Frame(type=0x%02x flags=0x%02x chan=%d seq=%d off=%d len=%d%s)".format(
            type, flags, chan, seq, off, payload.size, if (crc != null) " crc=%08x".format(crc) else "",
        )

    companion object {
        fun decode(b: ByteArray): Frame {
            if (b.size < Proto.HEADER) throw ProtoException("E_PROTO", "ramka krótsza niż nagłówek (${b.size} B)")
            val type = b[0].toInt() and 0xFF
            val flags = b[1].toInt() and 0xFF
            val chan = u16(b, 2)
            val seq = u16(b, 4)
            val off = u32(b, 6)
            val len = u16(b, 10)
            val withCrc = flags and Flags.CRC != 0
            val expected = Proto.HEADER + len + if (withCrc) Proto.CRC_LEN else 0
            if (b.size != expected) throw ProtoException("E_PROTO", "zła długość ramki: ${b.size} ≠ $expected")
            val payload = b.copyOfRange(Proto.HEADER, Proto.HEADER + len)
            val crc = if (withCrc) u32(b, Proto.HEADER + len) else null
            return Frame(type, flags, chan, seq, off, payload, crc)
        }

        fun ack(chan: Int, gen: Int, acked: Long, window: Int): Frame {
            val p = ByteArray(4)
            putU32(p, 0, window.toLong())
            return Frame(FrameType.ACK, 0, chan, gen, acked, p)
        }

        fun nak(chan: Int, gen: Int, from: Long) = Frame(FrameType.NAK, 0, chan, gen, from, ByteArray(0))

        fun rst(chan: Int, gen: Int, err: String, msg: String? = null, detail: String? = null): Frame {
            val json = buildString {
                append("{\"err\":\"").append(err).append('"')
                if (msg != null) append(",\"msg\":").append(Json.quote(msg))
                if (detail != null) append(",\"detail\":").append(Json.quote(detail))
                append('}')
            }
            return Frame(FrameType.RST, 0, chan, gen, 0, json.encodeToByteArray())
        }

        internal fun u16(b: ByteArray, o: Int) = (b[o].toInt() and 0xFF) or ((b[o + 1].toInt() and 0xFF) shl 8)
        internal fun u32(b: ByteArray, o: Int): Long =
            (b[o].toLong() and 0xFF) or ((b[o + 1].toLong() and 0xFF) shl 8) or
                ((b[o + 2].toLong() and 0xFF) shl 16) or ((b[o + 3].toLong() and 0xFF) shl 24)

        internal fun putU16(b: ByteArray, o: Int, v: Int) {
            b[o] = v.toByte(); b[o + 1] = (v shr 8).toByte()
        }

        internal fun putU32(b: ByteArray, o: Int, v: Long) {
            b[o] = v.toByte(); b[o + 1] = (v shr 8).toByte(); b[o + 2] = (v shr 16).toByte(); b[o + 3] = (v shr 24).toByte()
        }
    }
}

/** ACK: okno odbiorcy z payloadu. */
fun Frame.ackWindow(): Int = if (payload.size >= 4) Frame.u32(payload, 0).toInt() else 0

/** Minimalne pomocnicze escapowanie JSON (do ramek RST). */
internal object Json {
    fun quote(s: String): String = kotlinx.serialization.json.JsonPrimitive(s).toString()
}
