package pl.kalkmate.app.push

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PushPayloadTest {
    private fun data(vararg p: Pair<String, String>) = mapOf("title" to "Tytuł", "body" to "Treść") + p

    @Test fun orderPayload() {
        val m = PushMessage.parse(data("type" to "order_shipped", "category" to "orders", "screen" to "order", "orderId" to "cm4abc_DEF-9"))!!
        assertEquals(PushType.OrderShipped, m.type)
        assertEquals(PushCategory.Orders, m.category)
        assertEquals(PushTarget.Order("cm4abc_DEF-9"), m.target)
        assertEquals("push:order_shipped:cm4abc_DEF-9", m.tag)
    }

    @Test fun everyServerTypeHasTarget() {
        assertEquals(PushTarget.Orders, PushTarget.from("order_paid", null))
        assertEquals(PushTarget.Order("a1"), PushTarget.from("order_pickup_ready", "a1"))
        assertEquals(PushTarget.Order("a1"), PushTarget.from("order_delivered", "a1"))
        assertEquals(PushTarget.Tokens, PushTarget.from("tokens_credited", null))
        assertEquals(PushTarget.Tokens, PushTarget.from("tokens_low", "ignorowane"))
        assertEquals(PushTarget.Firmware, PushTarget.from("firmware_available", null))
        assertNull(PushTarget.from("test", "a1"))
    }

    @Test fun malformedIdsNeverNavigate() {
        for (bad in listOf("../admin", "a b", "https://zlo.example", "x".repeat(65), "a\n", "ą", "a/b", "%2e")) {
            assertNull(bad, PushTarget.from("order_paid", bad))
        }
    }

    @Test fun unknownTypeShowsButDoesNotNavigate() {
        val m = PushMessage.parse(data("type" to "promo", "category" to "tokens", "screen" to "tokens", "orderId" to "a1"))!!
        assertNull(m.type)
        assertNull(m.target)
        assertEquals(PushCategory.Tokens, m.category)
    }

    @Test fun rejectsUnusableMessages() {
        assertNull(PushMessage.parse(emptyMap()))
        assertNull(PushMessage.parse(data("type" to "promo", "category" to "marketing")))
        assertNull(PushMessage.parse(mapOf("type" to "order_paid", "title" to " \u202E ")))
    }

    @Test fun knownTypeDecidesAboutChannel() =
        assertEquals(PushCategory.Orders, PushMessage.parse(data("type" to "order_paid", "category" to "firmware"))!!.category)

    @Test fun textIsCleanedAndTrimmed() {
        val m = PushMessage.parse(mapOf("type" to "test", "title" to "A\u0000\u202Eb\nc " + "x".repeat(300), "body" to "w1\nw2" + "😀".repeat(400)))!!
        assertTrue(m.title.startsWith("Ab c x"))
        assertEquals(PushMessage.MAX_TITLE, m.title.length)
        assertTrue(m.body.startsWith("w1\nw2"))
        assertTrue(m.body.length <= PushMessage.MAX_BODY)
        assertFalse(m.body.dropLast(1).last().isHighSurrogate())
    }
}
