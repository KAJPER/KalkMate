package pl.kalkmate.proto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream

/**
 * Errata p.10 (docs/ble-protocol.md): jedna reguła NAK/wznawiania dla FW/IOS/AND/SIM —
 * luka w środku bloku, zły CRC, zgubiony końcowy ACK, uporczywe uszkodzenie, duplikaty.
 */
class NakErrataTest {
    private val r = java.util.Random(11)
    private fun bytes(n: Int) = ByteArray(n).also { r.nextBytes(it) }

    private class Link(val data: ByteArray, window: Int = 16384) {
        val out = ByteArrayOutputStream()
        val tx = StreamSender(1, 1, 4096, 0, window, ByteArraySource(data))
        val rx = StreamReceiver(1, 1, 0, { window }, { _, b -> out.write(b) })

        fun burst(now: Long): List<Frame> = generateSequence { tx.poll(now, 498) }.toList()

        /** Zwraca powód RST albo null. */
        fun apply(reply: Frame?): StreamFailure? = when (reply?.type) {
            FrameType.ACK -> { tx.onAck(reply.off, reply.ackWindow()); null }
            FrameType.NAK -> tx.onNak(reply.off)
            else -> null
        }

        fun finish(t0: Long) {
            var now = t0
            repeat(1000) {
                if (tx.done) return
                now += 10
                assertFalse(tx.tick(now))
                for (f in burst(now)) assertNull(apply(rx.onData(f, now).reply))
            }
        }
    }

    private fun corrupt(f: Frame) = Frame(f.type, f.flags, f.chan, f.seq, f.off,
        f.payload.copyOf().also { it[0] = (it[0].toInt() xor 0x5A).toByte() }, f.crc)

    @Test fun gapMidBlockNaksBlockStartOnce() {
        val l = Link(bytes(10_000))
        val fs = l.burst(0)
        fs.filter { it.off < 4096 }.forEach { l.apply(l.rx.onData(it, 0).reply) }
        assertEquals(4096L, l.tx.acked)
        val b1 = fs.filter { it.off >= 4096 }
        val replies = (listOf(b1[0]) + b1.drop(2)).mapNotNull { l.rx.onData(it, 1).reply }
        assertEquals(1, replies.size)
        assertEquals(FrameType.NAK, replies[0].type)
        assertEquals(4096L, replies[0].off)
        assertEquals(4096L, l.rx.expected) // niepełny blok porzucony
        assertNull(l.apply(replies[0]))
        assertEquals(4096L, l.tx.sent)
        l.finish(2)
        assertTrue(l.tx.done)
        assertEquals(0, l.tx.naks)
        assertArrayEquals(l.data, l.out.toByteArray())
    }

    @Test fun corruptBlockCrcNakAndRecover() {
        val l = Link(bytes(9000))
        var done = false
        for (f in l.burst(0)) {
            val wire = if (!done && f.has(Flags.BLOCK_END) && f.off >= 4096) corrupt(f).also { done = true } else f
            val reply = l.rx.onData(wire, 0).reply
            if (reply?.type == FrameType.NAK) assertEquals(4096L, reply.off)
            assertNull(l.apply(reply))
        }
        assertEquals(1, l.rx.badBlocks)
        assertEquals(4096L, l.tx.sent)
        l.finish(1)
        assertArrayEquals(l.data, l.out.toByteArray())
    }

    @Test fun lostFinalAckIsReAckedOnLastDuplicate() {
        val l = Link(bytes(5000))
        for (f in l.burst(0)) {
            val reply = l.rx.onData(f, 0).reply
            if (reply != null && reply.off == 4096L) l.apply(reply) // ACK(5000) ginie
        }
        assertTrue(l.rx.finished)
        assertFalse(l.tx.done)
        assertFalse(l.tx.tick(2000)) // timeout → cofnięcie do 4096
        val again = l.burst(2000)
        assertEquals(4096L, again.first().off)
        assertTrue(again.last().has(Flags.LAST))
        assertNull(l.rx.onData(again.first(), 2000).reply) // nie-BLOCK_END po zakończeniu: cisza
        val ack = l.rx.onData(again.last(), 2000).reply!!
        assertEquals(FrameType.ACK, ack.type)
        assertEquals(5000L, ack.off)
        l.apply(ack)
        assertTrue(l.tx.done)
    }

    @Test fun lostMidAckDuplicateBlockEndReAcked() {
        val l = Link(bytes(8192), window = 4096)
        l.burst(0).forEach { l.rx.onData(it, 0) } // ACK(4096) ginie
        assertFalse(l.tx.tick(2000))
        val replies = l.burst(2000).mapNotNull { l.rx.onData(it, 2000).reply }
        assertEquals(1, replies.size)
        assertEquals(FrameType.ACK, replies[0].type)
        assertEquals(4096L, replies[0].off)
    }

    @Test fun persistentCorruptionRstAfterNakLimit() {
        val l = Link(bytes(6000))
        var fail: StreamFailure? = null
        var now = 0L
        loop@ for (round in 0 until 100) {
            now += 10
            if (l.tx.tick(now)) { fail = l.tx.failure; break }
            for (f in l.burst(now)) {
                val wire = if (f.has(Flags.BLOCK_END) && f.off < 4096) corrupt(f) else f
                fail = l.apply(l.rx.onData(wire, now).reply)
                if (fail != null) break@loop
            }
        }
        assertEquals(StreamFailure("E_TIMEOUT", "nak_limit"), fail)
        assertEquals(Proto.STREAM_MAX_NAKS, l.tx.naks)
        assertTrue(l.tx.tick(now + 1)) // dalej zgłasza RST
        assertNull(l.tx.poll(now + 1, 498))
    }

    @Test fun duplicatesIgnoredWithoutNak() {
        val l = Link(bytes(3000))
        val fs = l.burst(0)
        val replies = (listOf(fs[0], fs[0], fs[1], fs[0], fs[1]) + fs.drop(2)).mapNotNull { l.rx.onData(it, 0).reply }
        assertEquals(listOf(FrameType.ACK), replies.map { it.type })
        assertEquals(3000L, replies[0].off)
        assertArrayEquals(l.data, l.out.toByteArray())
    }

    @Test fun senderNakOffsetRules() {
        val tx = StreamSender(1, 1, 4096, 0, 16384, ByteArraySource(bytes(12_000)))
        generateSequence { tx.poll(0, 498) }.count()
        assertEquals(12_000L, tx.sent)
        tx.onAck(4096, 16384)
        assertNull(tx.onNak(0)) // spóźniony
        assertEquals(12_000L, tx.sent)
        assertEquals(0, tx.naks)
        assertNull(tx.onNak(8192)) // niejawny ACK + cofnięcie
        assertEquals(8192L, tx.acked)
        assertEquals(8192L, tx.sent)
        assertEquals(1, tx.naks)
        generateSequence { tx.poll(0, 498) }.count()
        assertEquals(StreamFailure("E_PROTO", "nak"), tx.onNak(12_001))
    }

    @Test fun ackAfterTimeoutRewindAccepted() {
        val tx = StreamSender(1, 1, 4096, 0, 16384, ByteArraySource(bytes(9000)))
        generateSequence { tx.poll(0, 498) }.count()
        assertFalse(tx.tick(2000))
        assertEquals(0L, tx.sent)
        tx.onAck(4096, 16384)
        assertEquals(4096L, tx.acked)
        assertEquals(4096L, tx.sent)
    }

    @Test fun rstCarriesDetail() {
        val f = Frame.rst(3, 1, "E_TIMEOUT", detail = "nak_limit")
        assertEquals("{\"err\":\"E_TIMEOUT\",\"detail\":\"nak_limit\"}", f.payload.decodeToString())
    }
}
