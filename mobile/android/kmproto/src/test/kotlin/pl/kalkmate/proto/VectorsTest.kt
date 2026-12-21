package pl.kalkmate.proto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Wektory z Załącznika A docs/ble-protocol.md (etap T0). */
class VectorsTest {
    private fun hex(s: String): ByteArray = s.trim().split(Regex("\\s+")).map { it.toInt(16).toByte() }.toByteArray()

    @Test fun a0_crc32() {
        assertEquals(0xCBF43926L, Crc.crc32("123456789".encodeToByteArray()))
    }

    @Test fun a1_pingReq() {
        val expected = hex("01 07 00 00 01 00 00 00 00 00 0e 00 7b 22 63 6d 64 22 3a 22 70 69 6e 67 22 7d f0 0d 01 db")
        val frames = CtrlFragmenter.fragment(FrameType.REQ, 1, """{"cmd":"ping"}""".encodeToByteArray(), Proto.maxPayload(517))
        assertEquals(1, frames.size)
        assertArrayEquals(expected, frames[0].encode())
        val f = Frame.decode(expected)
        assertEquals(0xDB010DF0L, f.crc)
        assertEquals(0x07, f.flags)
    }

    @Test fun a2_resp() {
        val expected = hex("02 07 00 00 01 00 00 00 00 00 0b 00 7b 22 6f 6b 22 3a 74 72 75 65 7d 90 5f d4 a7")
        val frames = CtrlFragmenter.fragment(FrameType.RESP, 1, """{"ok":true}""".encodeToByteArray(), 498)
        assertArrayEquals(expected, frames.single().encode())
    }

    @Test fun a3_fragments() {
        val f1 = hex("01 01 00 00 02 00 00 00 00 00 14 00 7b 22 63 6d 64 22 3a 22 77 69 66 69 2e 73 63 61 6e 22 2c 22")
        // Errata 1: CRC32 całej wiadomości (0x03C827D2) → "d2 27 c8 03".
        val f2 = hex("01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d2 27 c8 03")
        val msg = """{"cmd":"wifi.scan","max":20}""".encodeToByteArray()
        assertEquals(0x03C827D2L, Crc.crc32(msg))
        val frames = CtrlFragmenter.fragment(FrameType.REQ, 2, msg, 20)
        assertEquals(2, frames.size)
        assertArrayEquals(f1, frames[0].encode())
        assertArrayEquals(f2, frames[1].encode())
        // Reasemblacja tych samych bajtów.
        val r = CtrlReassembler()
        assertTrue(r.accept(Frame.decode(f1), 0) is CtrlResult.Pending)
        val done = r.accept(Frame.decode(f2), 10) as CtrlResult.Complete
        assertArrayEquals(msg, done.message)
        assertEquals(2, done.seq)
    }

    @Test fun a4_dataSingleFrameEndOfStream() {
        val expected = hex("10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88")
        val data = ByteArray(8) { it.toByte() }
        val tx = StreamSender(chan = 3, gen = 1, block = 4096, startOffset = 0, window = 16384, source = ByteArraySource(data))
        val f = tx.poll(0, 498)!!
        assertArrayEquals(expected, f.encode())
        assertEquals(0x88AA689FL, f.crc)
        // Odbiorca odpowiada ACK z A.5.
        val rx = StreamReceiver(3, 1, 0, { 16384 }, { _, _ -> })
        val res = rx.onData(Frame.decode(expected), 0)
        assertTrue(res.finished)
        assertArrayEquals(hex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00"), res.reply!!.encode())
    }

    @Test fun a5_ack() {
        val f = Frame.decode(hex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00"))
        assertEquals(FrameType.ACK, f.type)
        assertEquals(3, f.chan)
        assertEquals(1, f.seq)
        assertEquals(8L, f.off)
        assertEquals(16384, f.ackWindow())
    }

    @Test fun a6_helloJson() {
        val req = KmJson.parse(
            """{"cmd":"hello","p":1,"pm":1,"app":"ios/1.0.0","phone":"iPhone Kasi","os":"iOS 18.2",
            "mtu":185,"time":1766300000,"net":{"online":true,"kind":"cell"},"caps":["tun","ota"]}""".encodeToByteArray(),
        )
        val h = KmJson.decode<HelloReq>(req)
        assertEquals(185, h.mtu)
        assertEquals(NetState(true, "cell"), h.net)
        val resp = KmJson.decode<HelloResp>(
            KmJson.parse(
                """{"ok":true,"p":1,"pm":1,"fw":"3.0.0","dev":"68FE71E43B94","name":"KalkMate-3B94","hw":"s3",
                "caps":["tun","ota","notes.w","hist","tests","wifi","queue","diag"],"maxMsg":32768,
                "block":4096,"rxWindow":16384,"locked":true,"state":"menu","bondId":"a1b2c3d4","future":{"x":1}}""".encodeToByteArray(),
            ),
        )
        assertEquals("KalkMate-3B94", resp.name)
        assertTrue(resp.locked)
        assertEquals(8, resp.caps.size)
    }

    @Test fun maxPayload() {
        assertEquals(498, Proto.maxPayload(517))
        assertEquals(166, Proto.maxPayload(185))
    }

    @Test fun utf8IsRawNotEscaped() {
        val b = KmJson.encode(kotlinx.serialization.json.buildJsonObject { put("t", kotlinx.serialization.json.JsonPrimitive("Zażółć")) })
        assertEquals("""{"t":"Zażółć"}""", b.decodeToString())
    }
}
