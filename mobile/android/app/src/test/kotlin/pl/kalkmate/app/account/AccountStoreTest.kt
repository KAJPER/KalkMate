package pl.kalkmate.app.account

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test

/** Sesja konta: logowanie, jednorazowe odświeżanie, 401, brak sieci, zaczepy dla powiadomień. */
@OptIn(ExperimentalCoroutinesApi::class)
class AccountStoreTest {
    private class Memory(var t: AuthTokens? = null) : SessionStorage {
        override fun load() = t
        override fun save(t: AuthTokens) { this.t = t }
        override fun clear() { t = null }
    }

    /** Udawany serwer: ważny jest dokładnie jeden access i jeden refresh token (rotacja). */
    private class Server : AccountTransport {
        val log = mutableListOf<String>()
        var n = 1
        var offline = false
        var refreshStatus = 200
        /** Odrzucaj każdy access token. */
        var rejectAll = false
        var gate: suspend () -> Unit = { delay(10) }

        override suspend fun send(r: AccountRequest): AccountHttpResponse {
            log += r.toString()
            if (offline) throw AccountException.Offline()
            gate()
            return when (r.path) {
                "/api/mobile/auth/login" ->
                    if (r.body.toString().contains("\"dobre\"")) auth() else AccountHttpResponse(401, """{"error":"Nieprawidłowy email lub hasło","code":"invalid"}""")
                "/api/mobile/auth/refresh" -> {
                    if (refreshStatus != 200) return AccountHttpResponse(refreshStatus, "{}")
                    // Stary refresh token = kradzież: cała sesja odwołana.
                    if (!r.body.toString().contains("\"r$n\"")) return AccountHttpResponse(401, "{}")
                    n++
                    auth()
                }
                "/api/mobile/auth/logout" -> AccountHttpResponse(200, "{}")
                else -> if (rejectAll || r.token != "a$n") AccountHttpResponse(401, "{}") else when (r.path) {
                    "/api/mobile/me" -> AccountHttpResponse(200, """{"user":$USER,"nowePole":1}""")
                    "/api/mobile/devices" -> AccountHttpResponse(200, """{"devices":[{"id":"d","deviceId":"68:fe:71:e4:3b:94"}]}""")
                    "/api/mobile/orders" -> AccountHttpResponse(200, """{"orders":[]}""")
                    "/api/mobile/html" -> AccountHttpResponse(200, "<html>")
                    else -> AccountHttpResponse(500, "ups")
                }
            }
        }

        private fun auth() = AccountHttpResponse(200, """{"accessToken":"a$n","refreshToken":"r$n","expiresIn":3600,"user":$USER}""")
        fun count(s: String) = log.count { it == s }
    }

    private class Recorder(private val server: Server) : SessionListener {
        val events = mutableListOf<String>()
        override suspend fun onSignedIn(account: AccountStore) { events += "in" }
        override suspend fun onSigningOut(account: AccountStore) {
            // Token musi jeszcze działać.
            account.send("GET", "/api/mobile/orders")
            events += "out(logout=${server.count("POST /api/mobile/auth/logout")})"
        }
        override fun onSessionInvalid() { events += "invalid" }
    }

    private var now = 1_000_000L
    private fun TestScope.store(server: Server, mem: Memory) = AccountStore(AccountApi(server), mem, CoroutineScope(coroutineContext), clock = { now })

    @Test fun signInSavesSessionAndNotifies() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem); val rec = Recorder(srv)
        s.addListener(rec)
        assertFalse(s.isSignedIn)
        s.signIn(" uczen@example.com ", "dobre")
        assertEquals("uczen@example.com", s.user.value?.email)
        assertEquals("a1", mem.t?.accessToken)
        assertEquals(true, s.owns("68FE71E43B94"))
        assertEquals(false, s.owns("000000000000"))
        assertEquals(listOf("in"), rec.events)
    }

    @Test fun wrongPasswordIsServerErrorNotExpiredSession() = runTest {
        val s = store(Server(), Memory())
        val e = runCatching { s.signIn("uczen@example.com", "zle") }.exceptionOrNull()
        assertEquals("invalid", (e as AccountException.Server).code)
        assertFalse(s.expired.value)
    }

    @Test fun parallelCallsRefreshOnce() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem)
        s.signIn("uczen@example.com", "dobre")
        now += 4_000_000
        List(5) { async { s.orders() } }.awaitAll()
        assertEquals(1, srv.count("POST /api/mobile/auth/refresh"))
        assertEquals("r2", mem.t?.refreshToken)
        assertTrue(s.isSignedIn)
    }

    @Test fun refreshSurvivesCancelledScreen() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem)
        s.signIn("uczen@example.com", "dobre")
        now += 4_000_000
        val screen = async { s.orders() }
        runCurrent()
        screen.cancel()
        testScheduler.advanceUntilIdle()
        // Serwer już obrócił tokeny — nowa para musi być zapisana mimo zamknięcia ekranu.
        assertEquals("r2", mem.t?.refreshToken)
        s.orders()
    }

    @Test fun rejectedAccessTokenRefreshesAndRetries() = runTest {
        val srv = Server(); val s = store(srv, Memory())
        s.signIn("uczen@example.com", "dobre")
        srv.gate = {}
        // Serwer unieważnił access token (np. restart), refresh nadal działa.
        val before = srv.log.size
        srv.rejectAll = true
        var calls = 0
        srv.gate = { if (++calls == 2) srv.rejectAll = false }
        s.orders()
        assertEquals(listOf("GET /api/mobile/orders", "POST /api/mobile/auth/refresh", "GET /api/mobile/orders"), srv.log.drop(before))
    }

    /** Odświeżenie starej sesji kończy się dopiero po wylogowaniu i zalogowaniu na nowo. */
    private fun lateRefresh(answer: AccountHttpResponse) = runTest {
        val gate = CompletableDeferred<Unit>()
        val log = mutableListOf<String>()
        var logins = 0
        val transport = object : AccountTransport {
            override suspend fun send(r: AccountRequest): AccountHttpResponse {
                log += "${r.path} ${r.token}"
                return when (r.path) {
                    "/api/mobile/auth/login" -> { logins++; AccountHttpResponse(200, """{"accessToken":"s$logins","refreshToken":"q$logins","expiresIn":3600,"user":$USER}""") }
                    "/api/mobile/auth/refresh" -> { gate.await(); answer }
                    "/api/mobile/orders" -> AccountHttpResponse(if (r.token == "s1") 401 else 200, """{"orders":[]}""")
                    "/api/mobile/devices" -> AccountHttpResponse(200, """{"devices":[]}""")
                    else -> AccountHttpResponse(200, "{}")
                }
            }
        }
        val mem = Memory()
        val s = AccountStore(AccountApi(transport), mem, CoroutineScope(coroutineContext), clock = { now })
        var invalid = 0
        s.addListener(object : SessionListener { override fun onSessionInvalid() { invalid++ } })
        s.signIn("uczen@example.com", "dobre")
        val old = async { runCatching { s.orders() } }
        runCurrent()
        assertTrue(log.any { it.startsWith("/api/mobile/auth/refresh") })
        s.signOut()
        s.signIn("inny@example.com", "dobre")
        gate.complete(Unit)
        assertTrue(old.await().exceptionOrNull() is AccountException.Unauthorized)
        assertEquals("s2", mem.t?.accessToken)
        assertEquals("q2", mem.t?.refreshToken)
        assertTrue(s.isSignedIn)
        assertFalse(s.expired.value)
        assertEquals(0, invalid)
        // Żądanie starego konta nie zostało ponowione na nowym.
        assertFalse(log.contains("/api/mobile/orders s2"))
        s.orders()
    }

    @Test fun lateRefreshDoesNotReplaceNewSession() =
        lateRefresh(AccountHttpResponse(200, """{"accessToken":"s1b","refreshToken":"q1b","expiresIn":3600}"""))

    @Test fun lateRejectedRefreshDoesNotSignOutNewSession() = lateRefresh(AccountHttpResponse(401, "{}"))

    @Test fun revokedSessionSignsOut() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem); val rec = Recorder(srv)
        s.addListener(rec)
        s.signIn("uczen@example.com", "dobre")
        srv.refreshStatus = 401
        srv.rejectAll = true
        assertTrue(runCatching { s.orders() }.exceptionOrNull() is AccountException.Unauthorized)
        assertNull(s.user.value)
        assertNull(mem.t)
        assertTrue(s.expired.value)
        assertEquals(listOf("in", "invalid"), rec.events)
    }

    @Test fun offlineAndServerErrorsKeepSession() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem)
        s.signIn("uczen@example.com", "dobre")
        now += 4_000_000
        srv.offline = true
        assertTrue(runCatching { s.orders() }.exceptionOrNull() is AccountException.Offline)
        srv.offline = false
        srv.refreshStatus = 503
        assertEquals(503, (runCatching { s.orders() }.exceptionOrNull() as AccountException.Server).status)
        assertTrue(s.isSignedIn)
        assertNotNull(mem.t)
        assertFalse(s.expired.value)
    }

    @Test fun restoreOfflineKeepsCachedProfile() = runTest {
        val srv = Server(); val mem = Memory()
        store(srv, mem).signIn("uczen@example.com", "dobre")
        srv.offline = true
        val s = store(srv, mem); val rec = Recorder(srv)
        s.addListener(rec)
        s.restore()
        assertEquals("uczen@example.com", s.user.value?.email)
        assertTrue(rec.events.isEmpty())
        srv.offline = false
        s.restore()
        assertEquals(listOf("in"), rec.events)
    }

    @Test fun signOutNotifiesBeforeTokenIsDropped() = runTest {
        val srv = Server(); val mem = Memory(); val s = store(srv, mem); val rec = Recorder(srv)
        s.addListener(rec)
        s.signIn("uczen@example.com", "dobre")
        s.signOut()
        testScheduler.advanceUntilIdle()
        assertEquals(listOf("in", "out(logout=0)"), rec.events)
        assertEquals(1, srv.count("POST /api/mobile/auth/logout"))
        assertNull(mem.t)
        assertNull(s.user.value)
        assertFalse(s.expired.value)
    }

    @Test fun stuckListenerDoesNotBlockSignOut() = runTest {
        val s = store(Server(), Memory())
        s.addListener(object : SessionListener { override suspend fun onSigningOut(account: AccountStore) = delay(Long.MAX_VALUE) })
        s.signIn("uczen@example.com", "dobre")
        val t0 = testScheduler.currentTime
        s.signOut()
        assertNull(s.user.value)
        assertTrue(testScheduler.currentTime - t0 <= 6_000)
    }

    @Test fun badResponses() = runTest {
        val srv = Server(); val s = store(srv, Memory())
        s.signIn("uczen@example.com", "dobre")
        assertTrue(runCatching { s.get(AccountUser.serializer(), "/api/mobile/html") }.exceptionOrNull() is AccountException.InvalidResponse)
        assertEquals(500, (runCatching { s.send("GET", "/api/mobile/cos") }.exceptionOrNull() as AccountException.Server).status)
    }

    @Test fun secretsNeverInToString() {
        val t = AuthTokens("tajny-access", "tajny-refresh", 0, null)
        assertFalse(t.toString().contains("tajny"))
        assertEquals("GET /api/mobile/solves", AccountRequest("GET", "/api/mobile/solves?before=x", null, "tajny").toString())
    }

    @Test fun demoAccountAnswersEveryScreen() = runTest {
        val s = AccountStore(AccountApi(DemoAccountTransport(0)), DemoAccountTransport.storage, CoroutineScope(coroutineContext), demo = true)
        s.reloadProfile()
        assertTrue(s.user.value!!.email.endsWith("@example.com"))
        assertTrue(s.orders().isNotEmpty())
        assertTrue(s.orders().all { it.orderNumber.startsWith("KM-DEMO") })
        s.assignDevice("AABBCCDDEEFF", "1234")
        assertEquals(true, s.owns("aa:bb:cc:dd:ee:ff"))
        s.unassignDevice("AABBCCDDEEFF")
        assertEquals(false, s.owns("AABBCCDDEEFF"))
        s.tokensInfo(); s.solves(); s.notes(); s.tests(); s.referral(); s.affiliate()
        assertEquals(false, s.setNotificationPrefs(marketing = false).marketing)
        s.deleteAccount("x")
        assertNull(s.user.value)
    }

    private companion object {
        const val USER = """{"id":"u1","email":"uczen@example.com","name":"Uczeń","providers":["password"],"hasPassword":true,"tokenBalance":100}"""
    }
}
