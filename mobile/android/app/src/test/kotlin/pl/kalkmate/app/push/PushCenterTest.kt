package pl.kalkmate.app.push

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import pl.kalkmate.app.account.AccountApi
import pl.kalkmate.app.account.AccountHttpResponse
import pl.kalkmate.app.account.AccountStore
import pl.kalkmate.app.account.DemoAccountTransport
import java.io.IOException

/** Rejestracja, zgoda, sprzątanie i ustawienia — bez Firebase i bez Androida. */
@OptIn(ExperimentalCoroutinesApi::class)
class PushCenterTest {
    private class FakeMessaging(override val available: Boolean = true) : PushMessaging {
        var token = "tok:A"; var failToken = false; var failDelete = false
        var autoInit: Boolean? = null; var deleted = 0; var tokenCalls = 0
        override suspend fun token(): String { tokenCalls++; if (failToken) throw IOException(); return token }
        override suspend fun deleteToken() { if (failDelete) throw IOException(); deleted++ }
        override fun setAutoInit(enabled: Boolean) { autoInit = enabled }
    }

    private class MemStore : PushStore {
        override var optedIn = false; override var prompted = false; override var permissionAsked = false
        override var tokenIssued = false; override var token: String? = null
        override var prefs: Map<PushCategory, Boolean> = emptyMap()
    }

    private val session = MutableStateFlow<String?>(null)
    private val fcm = FakeMessaging()
    private val store = MemStore()
    private val calls = mutableListOf<Triple<String, String, String?>>()
    private var allowed = true
    private var retries = 0
    private var respond: (String, String) -> PushHttp.Response = { m, p -> ok(m, p) }

    private fun json(s: String) = Json.parseToJsonElement(s).jsonObject

    private fun ok(method: String, path: String) = PushHttp.Response(
        200, json(
        when {
            method == "PUT" -> """{"ok":true,"prefs":{"orders":true,"tokens":false,"firmware":true}}"""
            path.endsWith("/test") -> """{"ok":true,"sent":1}"""
            path.contains("/prefs") -> """{"ok":true,"configured":true,"registered":true,"prefs":{"orders":false,"tokens":true,"firmware":true}}"""
            else -> """{"ok":true,"configured":true,"device":{"prefs":{"orders":true,"tokens":true,"firmware":false}}}"""
        }),
    )

    private fun TestScope.center(m: PushMessaging = fcm) = PushCenter(
        m,
        PushApi { method, path, body -> calls += Triple(method, path, body?.toString()); respond(method, path) },
        { session }, store, backgroundScope, { "pl" }, { allowed }, { retries++ },
    ).also { it.start() }

    private fun test(block: suspend TestScope.() -> Unit) = runTest(UnconfinedTestDispatcher()) { block() }
    private fun methods() = calls.map { it.first + " " + it.second.substringBefore('?').removePrefix("/api/mobile/push/") }

    @Test fun nothingHappensBeforeLoginAndConsent() = test {
        val c = center()
        session.value = "s1"
        assertTrue(calls.isEmpty())
        assertEquals(0, fcm.tokenCalls)
        assertNull("FCM nietknięty", fcm.autoInit)
        assertTrue(c.state.value.offerPrompt)
        c.dismissPrompt()
        assertFalse(c.state.value.offerPrompt)
        assertFalse(c.state.value.active)
    }

    @Test fun optInRegistersWithContractBody() = test {
        val c = center()
        session.value = "s1"
        c.optIn()
        assertEquals(listOf("POST device"), methods())
        val body = Json.parseToJsonElement(calls[0].third!!).jsonObject
        assertEquals(setOf("token", "platform", "lang"), body.keys)
        assertEquals("\"android\"", body["platform"].toString())
        assertTrue(c.state.value.registered)
        assertEquals(true, c.state.value.serverConfigured)
        assertFalse("ustawienia z serwera", c.state.value.enabled(PushCategory.Firmware))
        assertEquals(true, fcm.autoInit)
        assertFalse(c.state.value.offerPrompt)
    }

    @Test fun registersOnEveryStartWithSession() = test {
        store.optedIn = true
        session.value = "s1"
        center()
        assertEquals(listOf("POST device"), methods())
    }

    @Test fun waitsForSystemPermission() = test {
        store.optedIn = true; allowed = false; session.value = "s1"
        val c = center()
        assertTrue(calls.isEmpty())
        allowed = true
        c.onPermissionResult()
        assertTrue(store.permissionAsked)
        assertEquals(listOf("POST device"), methods())
    }

    @Test fun networkFailureSchedulesRetryAndWorkerFinishes() = test {
        store.optedIn = true; session.value = "s1"
        respond = { _, _ -> throw IOException() }
        val c = center()
        assertEquals(1, retries)
        assertEquals(PushError.Network, c.state.value.error)
        assertEquals(PushCenter.SyncResult.Retry, c.sync())
        respond = ::ok
        assertEquals(PushCenter.SyncResult.Done, c.sync())
        assertTrue(c.state.value.registered)
        assertNull(c.state.value.error)
    }

    @Test fun tokenFailureRetries() = test {
        store.optedIn = true; session.value = "s1"; fcm.failToken = true
        val c = center()
        assertEquals(PushError.NoToken, c.state.value.error)
        assertEquals(1, retries)
        assertTrue(calls.isEmpty())
    }

    @Test fun invalidSessionStopsWithoutRetry() = test {
        store.optedIn = true; session.value = "s1"
        respond = { _, _ -> PushHttp.Response(401) }
        val c = center()
        assertEquals(0, retries)
        assertEquals(PushError.Session, c.state.value.error)
        session.value = null
        assertEquals(1, fcm.deleted)
        assertEquals(false, fcm.autoInit)
        assertNull(store.token)
        assertFalse(c.state.value.registered)
    }

    @Test fun signOutUnregistersThenDeletesToken() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        c.willSignOut()
        session.value = null
        assertEquals(listOf("POST device", "DELETE device"), methods())
        assertTrue(calls[1].third!!.contains("tok:A"))
        assertEquals(1, fcm.deleted)
        assertFalse(store.tokenIssued)
        assertTrue(store.prefs.isEmpty())
        assertFalse(c.accepts(PushMessage.parse(mapOf("type" to "tokens_low", "title" to "x"))!!))
    }

    @Test fun signOutOfflineStillFinishesAndCleansLater() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        respond = { _, _ -> throw IOException() }; fcm.failDelete = true
        c.willSignOut()
        session.value = null
        assertEquals(1, retries)
        assertTrue(store.tokenIssued)
        fcm.failDelete = false
        assertEquals(PushCenter.SyncResult.Done, c.sync())
        assertFalse(store.tokenIssued)
    }

    @Test fun rotatedTokenReplacesOldOne() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        fcm.token = "tok:B"
        c.onNewToken()
        assertEquals(1, retries)
        c.sync()
        assertEquals(listOf("POST device", "DELETE device", "POST device"), methods())
        assertTrue(calls[1].third!!.contains("tok:A"))
        assertTrue(calls[2].third!!.contains("tok:B"))
    }

    @Test fun newTokenIgnoredWithoutSessionOrConsent() = test {
        val c = center()
        c.onNewToken()
        session.value = "s1"
        c.onNewToken()
        assertEquals(0, retries)
    }

    @Test fun optOutRemovesPhone() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        c.optOut()
        assertEquals(listOf("POST device", "DELETE device"), methods())
        assertEquals(1, fcm.deleted)
        assertFalse(c.state.value.active)
    }

    @Test fun toggleSavesOnlyChangedCategory() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        c.setEnabled(PushCategory.Tokens, false)
        assertEquals("PUT prefs", methods().last())
        assertEquals("""{"tokens":false}""", Json.parseToJsonElement(calls.last().third!!).jsonObject["prefs"].toString())
        assertFalse(c.state.value.enabled(PushCategory.Tokens))
        assertFalse(store.prefs.getValue(PushCategory.Tokens))
        assertFalse(c.accepts(PushMessage.parse(mapOf("type" to "tokens_low", "title" to "x"))!!))
        assertTrue(c.accepts(PushMessage.parse(mapOf("type" to "test", "title" to "x"))!!))
    }

    @Test fun toggleRevertsOnFailure() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        respond = { _, _ -> PushHttp.Response(500) }
        c.setEnabled(PushCategory.Orders, false)
        assertTrue(c.state.value.enabled(PushCategory.Orders))
        assertTrue(store.prefs.getValue(PushCategory.Orders))
        assertEquals(PushError.Network, c.state.value.error)
    }

    @Test fun toggleReregistersWhenServerForgotPhone() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        var first = true
        respond = { m, p ->
            if (m == "PUT" && first) { first = false; PushHttp.Response(404, code = "not_registered") } else ok(m, p)
        }
        c.setEnabled(PushCategory.Tokens, false)
        assertEquals(listOf("POST device", "PUT prefs", "POST device", "PUT prefs"), methods())
        assertFalse(c.state.value.enabled(PushCategory.Tokens))
        assertNull(c.state.value.error)
    }

    @Test fun loadReadsServerPrefsWithEncodedToken() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        c.load()
        assertEquals("/api/mobile/push/prefs?token=tok%3AA&platform=android", calls.last().second)
        assertFalse(c.state.value.enabled(PushCategory.Orders))
    }

    @Test fun testPush() = test {
        store.optedIn = true; session.value = "s1"
        val c = center()
        assertEquals(PushCenter.TestResult.Sent, c.sendTest())
        respond = { _, _ -> PushHttp.Response(200, json("""{"ok":true,"sent":0,"skipped":"not_configured"}""")) }
        assertEquals(PushCenter.TestResult.NotSent, c.sendTest())
        respond = { _, _ -> PushHttp.Response(429) }
        assertEquals(PushCenter.TestResult.Failed, c.sendTest())
    }

    @Test fun buildWithoutFirebaseStaysSilent() = test {
        store.optedIn = true; session.value = "s1"
        val c = center(FakeMessaging(available = false))
        assertFalse(c.state.value.available)
        assertFalse(c.state.value.offerPrompt)
        assertEquals(PushCenter.SyncResult.Done, c.sync())
        assertTrue(calls.isEmpty())
    }

    /** Ta sama ścieżka co w aplikacji: AccountStore → /api/mobile/push, na przykładowym koncie. */
    @Test fun demoAccountEndToEnd() = test {
        val acc = AccountStore(AccountApi(DemoAccountTransport(0)), DemoAccountTransport.storage, backgroundScope, demo = true)
        val c = demoPushCenter(acc, backgroundScope)
        assertTrue(c.state.value.registered)
        c.setEnabled(PushCategory.Orders, false)
        c.load()
        assertFalse(c.state.value.enabled(PushCategory.Orders))
        assertTrue(c.state.value.enabled(PushCategory.Tokens))
        assertEquals(PushCenter.TestResult.Sent, c.sendTest())
        acc.signOut()
        assertFalse(c.state.value.signedIn)
    }

    @Test fun accountErrorsMapToPushErrors() = test {
        var status = 503
        val acc = AccountStore(AccountApi { AccountHttpResponse(status, """{"code":"not_registered"}""") }, DemoAccountTransport.storage, backgroundScope, demo = true)
        val api = PushApi(AccountPushHttp(acc))
        suspend fun kind() = try { api.unregister("t"); null } catch (e: PushApiException) { e.kind }
        assertEquals(PushApiException.Kind.Retryable, kind())
        status = 404
        assertEquals(PushApiException.Kind.NotRegistered, kind())
        status = 400
        assertEquals(PushApiException.Kind.Rejected, kind())
        status = 401
        assertEquals(PushApiException.Kind.Unauthorized, kind())
        assertFalse("sesja unieważniona", acc.isSignedIn)
    }
}
