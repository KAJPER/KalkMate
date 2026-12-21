package pl.kalkmate.proto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream

/** Reasemblacja CTRL i strumienie: błędy CRC, luki, NAK, okno 0, generacje, timeouty. */
class FramingTest {
    private val r = java.util.Random(7)
    private fun bytes(n: Int) = ByteArray(n).also { r.nextBytes(it) }

    @Test fun ctrlCrcError() {
        val f = CtrlFragmenter.fragment(FrameType.REQ, 5, "{\"cmd\":\"x\"}".encodeToByteArray(), 100)[0]
        val broken = Frame(f.type, f.flags, f.chan, f.seq, f.off, f.payload, f.crc!! xor 1)
        val res = CtrlReassembler().accept(broken, 0)
        assertTrue(res is CtrlResult.Error && res.code == "E_CRC" && res.seq == 5)
    }

    @Test fun ctrlGapIsProtoError() {
        val msg = bytes(100)
        val fr = CtrlFragmenter.fragment(FrameType.REQ, 9, msg, 30)
        val a = CtrlReassembler()
        a.accept(fr[0], 0)
        val res = a.accept(fr[2], 0)
        assertTrue(res is CtrlResult.Error && res.code == "E_PROTO")
    }

    @Test fun ctrlTooBig() {
        val a = CtrlReassembler(maxMsg = 50)
        val fr = CtrlFragmenter.fragment(FrameType.REQ, 1, bytes(80), 30)
        a.accept(fr[0], 0)
        val res = a.accept(fr[1], 0)
        assertTrue(res is CtrlResult.Error && res.code == "E_TOO_BIG")
    }

    @Test fun ctrlReassemblyTimeout() {
        val a = CtrlReassembler()
        val fr = CtrlFragmenter.fragment(FrameType.REQ, 3, bytes(100), 30)
        a.accept(fr[0], 1000)
        assertNull(a.checkTimeout(2500))
        val t = a.checkTimeout(3001)!!
        assertEquals("E_REASM_TIMEOUT", t.code)
        assertTrue(a.accept(fr[1], 3002) is CtrlResult.Ignored)
    }

    @Test fun ctrlLargeMessageRoundTrip() {
        val msg = bytes(30000)
        val a = CtrlReassembler()
        var done: CtrlResult.Complete? = null
        for (f in CtrlFragmenter.fragment(FrameType.RESP, 0x8001, msg, Proto.maxPayload(185))) {
            val res = a.accept(Frame.decode(f.encode()), 0)
            if (res is CtrlResult.Complete) done = res
        }
        assertArrayEquals(msg, done!!.message)
        assertEquals(0x8001, done.seq)
    }

    @Test fun seqSpaces() {
        val p = SeqCounter(phone = true)
        assertEquals(1, p.next())
        repeat(0x7FFE - 1) { p.next() }
        assertEquals(0x7FFF, p.next())
        assertEquals(1, p.next()) // zawijanie w obrębie przestrzeni
        val c = SeqCounter(phone = false)
        assertEquals(0x8000, c.next())
    }

    /** Symulacja: nadawca ↔ odbiorca z opcjonalnym psuciem ramek. */
    private fun transfer(
        data: ByteArray,
        maxPayload: Int = 498,
        block: Int = 4096,
        window: Int = 16384,
        corrupt: (Int, Frame) -> Boolean = { _, _ -> false },
        start: Long = 0,
        gen: Int = 1,
    ): ByteArray {
        val src = ByteArraySource(data)
        val tx = StreamSender(1, gen, block, start, window, src)
        val out = ByteArrayOutputStream()
        val rx = StreamReceiver(1, gen, start, { window }, { off, b -> assertEquals(start + out.size(), off); out.write(b) })
        var now = 0L
        var n = 0
        var guard = 0
        while (!tx.done) {
            check(guard++ < 200_000) { "brak postępu" }
            val f = tx.poll(now, maxPayload)
            if (f == null) {
                now += 100
                if (tx.tick(now)) error("RST E_TIMEOUT")
                continue
            }
            val wire = if (corrupt(n++, f)) Frame(f.type, f.flags, f.chan, f.seq, f.off, f.payload.copyOf().also { if (it.isNotEmpty()) it[0] = (it[0] + 1).toByte() }, f.crc) else f
            val res = rx.onData(Frame.decode(wire.encode()), now)
            res.reply?.let { reply ->
                if (reply.type == FrameType.ACK) tx.onAck(reply.off, reply.ackWindow()) else tx.onNak(reply.off)?.let { error("RST $it") }
            }
        }
        assertTrue(rx.finished)
        return out.toByteArray()
    }

    @Test fun streamClean() {
        val d = bytes(100_000)
        assertArrayEquals(d, transfer(d))
    }

    @Test fun streamSmallMtu() {
        val d = bytes(20_000)
        assertArrayEquals(d, transfer(d, maxPayload = Proto.maxPayload(104)))
    }

    @Test fun streamCrcErrorsAreNakedAndResent() {
        val d = bytes(50_000)
        assertArrayEquals(d, transfer(d, corrupt = { i, f -> i % 17 == 5 && f.has(Flags.BLOCK_END) }))
    }

    @Test fun streamCorruptMidBlock() {
        val d = bytes(40_000)
        assertArrayEquals(d, transfer(d, corrupt = { i, _ -> i % 23 == 3 }))
    }

    @Test fun streamExactBlockMultiple() {
        val d = bytes(4096 * 3)
        assertArrayEquals(d, transfer(d))
    }

    /** Errata 2: okno niebędące wielokrotnością bloku nie może blokować transferu. */
    @Test fun windowNotMultipleOfBlock() {
        val d = bytes(50_000)
        assertArrayEquals(d, transfer(d, window = 6000))
        assertArrayEquals(d, transfer(d, window = 4096 + 17, maxPayload = 166))
    }

    @Test fun emptyStream() {
        assertArrayEquals(ByteArray(0), transfer(ByteArray(0)))
    }

    @Test fun resumeFromOffsetWithNewGeneration() {
        val d = bytes(30_000)
        val out = transfer(d, start = 12_288, gen = 2)
        assertArrayEquals(d.copyOfRange(12_288, d.size), out)
    }

    @Test fun oldGenerationIgnored() {
        val rx = StreamReceiver(1, 2, 0, { 1000 }, { _, _ -> error("nie powinno dostarczyć") })
        val f = Frame(FrameType.DATA, Flags.BLOCK_END or Flags.CRC, 1, 1, 0, byteArrayOf(1), Crc.crc32(byteArrayOf(1)))
        assertNull(rx.onData(f, 0).reply)
    }

    @Test fun gapTriggersNakRateLimited() {
        val rx = StreamReceiver(1, 1, 0, { 1000 }, { _, _ -> })
        val f = Frame(FrameType.DATA, 0, 1, 1, 100, byteArrayOf(1))
        val r1 = rx.onData(f, 1000).reply!!
        assertEquals(FrameType.NAK, r1.type); assertEquals(0L, r1.off)
        assertNull(rx.onData(f, 1200).reply) // < 500 ms
        assertEquals(FrameType.NAK, rx.onData(f, 1600).reply!!.type)
    }

    @Test fun zeroWindowProbe() {
        val src = ByteArraySource(bytes(10))
        val tx = StreamSender(1, 1, 4096, 0, 0, src)
        val probe = tx.poll(5000, 498)!!
        assertEquals(0, probe.payload.size); assertEquals(0, probe.flags)
        assertNull(tx.poll(5500, 498))
        // Odbiorca odpowiada na sondę bieżącym ACK.
        val rx = StreamReceiver(1, 1, 0, { 4096 }, { _, _ -> })
        val ack = rx.onData(probe, 5000).reply!!
        assertEquals(FrameType.ACK, ack.type); assertEquals(4096, ack.ackWindow())
        tx.onAck(ack.off, ack.ackWindow())
        val f = tx.poll(5600, 498)!!
        assertEquals(10, f.payload.size)
        assertTrue(f.has(Flags.LAST))
    }

    @Test fun ackTimeoutRewindsThenFails() {
        val tx = StreamSender(1, 1, 4096, 0, 16384, ByteArraySource(bytes(100)))
        tx.poll(0, 498)!!
        var now = 0L
        var fails = 0
        while (fails < 1 && now < 60_000) {
            now += 2000
            if (tx.tick(now)) fails++ else assertEquals(0L, tx.sent).also { tx.poll(now, 498) }
        }
        assertEquals(1, fails)
        assertEquals(10_000L, now) // 5 × 2 s
    }

    @Test fun bufferSourceTunnelFlush() {
        val src = BufferSource()
        val tx = StreamSender(7, 1, 4096, 0, 65536, src)
        assertNull(tx.poll(0, 498))
        src.offer(bytes(300))
        val f1 = tx.poll(0, 498)!!
        assertTrue(f1.has(Flags.BLOCK_END)) // flush — koniec dostępnych danych kończy blok
        assertNull(tx.poll(0, 498))
        tx.onAck(300, 65536)
        assertEquals(0, src.buffered)
        src.finish()
        val fin = tx.poll(0, 498)!!
        assertEquals(0, fin.payload.size)
        assertEquals(Flags.LAST or Flags.BLOCK_END or Flags.CRC, fin.flags)
        assertEquals(0L, fin.crc)
    }

    @Test fun versionNegotiation() {
        assertEquals(VersionCheck.Ok(1), VersionCheck.negotiate(1, 1, 1, 1))
        assertEquals(VersionCheck.Ok(1), VersionCheck.negotiate(1, 1, 2, 1))
        assertEquals(VersionCheck.UpdateApp, VersionCheck.negotiate(1, 1, 3, 2))
        assertEquals(VersionCheck.UpdateCalculator, VersionCheck.negotiate(2, 2, 1, 1))
    }

    @Test fun validators() {
        assertNull(WifiRules.invalidField("Dom", ""))
        assertNull(WifiRules.invalidField("Dom", "12345678"))
        assertEquals("pass", WifiRules.invalidField("Dom", "1234567"))
        assertNull(WifiRules.invalidField("Dom", "a".repeat(63)))
        assertEquals("pass", WifiRules.invalidField("Dom", "g".repeat(64)))
        assertNull(WifiRules.invalidField("Dom", "ab".repeat(32)))
        assertEquals("ssid", WifiRules.invalidField("", ""))
        assertEquals("ssid", WifiRules.invalidField("ż".repeat(17), "")) // 34 B
        assertTrue(Keys.isValidAiCode("0123"))
        assertTrue(!Keys.isValidAiCode("12a"))
        assertTrue(!Keys.isValidAiCode("123456789012"))
        assertEquals("t", NoteRules.invalidField("x".repeat(61), ""))
        // Emoji = 2 jednostki UTF-16 (jak JS String.length).
        assertEquals("c", NoteRules.invalidField("", "😀".repeat(2001)))
        assertNull(NoteRules.invalidField("", "😀".repeat(2000)))
        assertEquals("brightness", SettingsValues(brightness = 16).invalidField())
        assertEquals(1, SemVer.compare("3.0.10", "3.0.9"))
        assertTrue(TunnelPolicy.isAllowed("API.kalkmate.pl", 443))
        assertTrue(!TunnelPolicy.isAllowed("api.kalkmate.pl", 80))
        assertTrue(!TunnelPolicy.isAllowed("evil.example", 443))
    }
}
