package pl.kalkmate.app.account

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.URLEncoder

/**
 * Zdarzenia sesji konta — punkt zaczepienia dla modułów, które potrzebują zalogowanego użytkownika
 * (np. powiadomień push). Wywołania tylko dla prawdziwego konta, nigdy w trybie demo.
 */
interface SessionListener {
    /** Po zalogowaniu i przy starcie aplikacji z zapisaną sesją (gdy serwer ją potwierdzi). */
    suspend fun onSignedIn(account: AccountStore) = Unit

    /** Przed wylogowaniem — token jeszcze działa (np. wyrejestrowanie telefonu). Limit czasu: 5 s. */
    suspend fun onSigningOut(account: AccountStore) = Unit

    /** Sesja przepadła (401 po odświeżeniu, zmiana hasła, usunięte konto) — tokenu już nie ma. */
    fun onSessionInvalid() = Unit
}

/**
 * Konto KalkMate w aplikacji: logowanie, sesja (szyfrowana, automatycznie odświeżana) i dane z
 * `/api/mobile/…`. W trybie demo ten sam kod działa na [DemoAccountTransport], bez sieci i bez zapisu.
 */
class AccountStore(
    private val api: AccountApi,
    private val storage: SessionStorage?,
    /** Zakres życia aplikacji: odświeżenie tokenu musi się dokończyć także po zamknięciu ekranu. */
    private val scope: CoroutineScope,
    private val deviceName: () -> String = { "Android" },
    val demo: Boolean = false,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private var tokens: AuthTokens? = storage?.load()
    /**
     * Numer sesji: rośnie przy każdym logowaniu i wylogowaniu. Odpowiedź na żądanie wysłane w poprzedniej
     * sesji (np. spóźnione odświeżenie) nie może przywrócić jej tokenów ani wylogować następnej.
     */
    private var session = 0
    private val _user = MutableStateFlow(tokens?.let { it.cachedUser ?: AccountUser() })
    /** Zalogowany użytkownik albo null. */
    val user: StateFlow<AccountUser?> = _user

    private val _devices = MutableStateFlow<List<AccountDevice>?>(null)
    /** Kalkulatory na koncie (null = jeszcze nie wczytane). */
    val devices: StateFlow<List<AccountDevice>?> = _devices

    private val _expired = MutableStateFlow(false)
    /** Ostatnia sesja wygasła — ekran logowania wyjaśnia, dlaczego trzeba zalogować się ponownie. */
    val expired: StateFlow<Boolean> = _expired

    private val refreshMutex = Mutex()
    private val listeners = mutableListOf<SessionListener>()

    val isSignedIn: Boolean get() = _user.value != null

    fun addListener(l: SessionListener) { listeners += l }

    /** Przy starcie aplikacji: jeśli jest zapisana sesja, odśwież profil (brak sieci nie wylogowuje). */
    suspend fun restore() {
        if (tokens == null) return
        try {
            reloadProfile()
            notifySignedIn()
            deviceList()
        } catch (_: AccountException) {
        }
    }

    // ---------- logowanie ----------

    suspend fun signIn(email: String, password: String) = authenticate("/api/mobile/auth/login") {
        put("email", email.trim()); put("password", password)
    }

    /** Google (Credential Manager): token ID + surowy nonce (do Google poszedł jego SHA-256). */
    suspend fun signInWithGoogle(idToken: String, nonce: String) = authenticate("/api/mobile/auth/google") {
        put("idToken", idToken); put("nonce", nonce)
    }

    private suspend fun authenticate(path: String, body: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit) {
        val r = api.call(AuthResponse.serializer(), "POST", path, buildJsonObject { body(); put("deviceName", deviceName()) })
        session++
        setTokens(r, r.user)
        _expired.value = false
        if (r.user == null) reloadProfile()
        notifySignedIn()
        runCatching { deviceList() }
    }

    suspend fun register(email: String, password: String, name: String, marketing: Boolean) =
        api.send("POST", "/api/mobile/auth/register", buildJsonObject {
            put("email", email.trim()); put("password", password); put("marketingConsent", marketing)
            if (name.isNotBlank()) put("name", name.trim())
        })

    suspend fun forgotPassword(email: String) =
        api.send("POST", "/api/mobile/auth/forgot-password", buildJsonObject { put("email", email.trim()) })

    suspend fun resendVerification(email: String) =
        api.send("POST", "/api/mobile/auth/resend-verification", buildJsonObject { put("email", email.trim()) })

    suspend fun signOut() {
        if (!demo) for (l in listeners) withTimeoutOrNull(5_000) { runCatching { l.onSigningOut(this@AccountStore) } }
        val t = tokens
        clearLocal()
        // Unieważnienie na serwerze w tle — wylogowanie w telefonie działa też bez internetu.
        if (t != null) scope.launch {
            runCatching { api.send("POST", "/api/mobile/auth/logout", buildJsonObject { put("refreshToken", t.refreshToken) }, t.accessToken) }
        }
    }

    /** Usunięcie konta: z hasłem — [password]; konta bez hasła (Google/Apple) — fraza potwierdzenia. */
    suspend fun deleteAccount(password: String?) {
        send("DELETE", "/api/mobile/account", buildJsonObject { if (password != null) put("password", password) else put("confirm", "USUŃ KONTO") })
        clearLocal()
        if (!demo) listeners.forEach { it.onSessionInvalid() }
    }

    fun clearExpired() { _expired.value = false }

    private fun clearLocal() {
        session++
        tokens = null
        storage?.clear()
        _user.value = null
        _devices.value = null
    }

    private fun invalidate() {
        clearLocal()
        _expired.value = true
        if (!demo) listeners.forEach { it.onSessionInvalid() }
    }

    private suspend fun notifySignedIn() {
        if (!demo) for (l in listeners) runCatching { l.onSignedIn(this) }
    }

    private fun setTokens(r: AuthResponse, u: AccountUser?) {
        val t = AuthTokens(r.accessToken, r.refreshToken, clock() + (r.expiresIn - 60).coerceAtLeast(60) * 1000, u)
        tokens = t
        storage?.save(t)
        _user.value = u ?: _user.value ?: AccountUser()
    }

    private fun setUser(u: AccountUser) {
        val t = (tokens ?: return).withUser(u)
        tokens = t
        storage?.save(t)
        _user.value = u
    }

    // ---------- wywołania z sesją ----------

    /** Żądanie z tokenem: wygasły odświeża raz i ponawia; 401 po odświeżeniu = koniec sesji. */
    suspend fun <T> get(de: DeserializationStrategy<T>, path: String, method: String = "GET", body: JsonObject? = null): T =
        authorized { api.call(de, method, path, body, it) }

    suspend fun send(method: String, path: String, body: JsonObject? = null) =
        authorized { api.send(method, path, body, it) }

    private suspend fun <T> authorized(block: suspend (String) -> T): T {
        var t = tokens ?: throw AccountException.Unauthorized()
        val started = session
        if (t.accessExpiry < clock()) t = refresh(t, started)
        try {
            return block(t.accessToken)
        } catch (_: AccountException.Unauthorized) {
            val fresh = refresh(t, started)
            try {
                return block(fresh.accessToken)
            } catch (e: AccountException.Unauthorized) {
                if (session == started && tokens?.accessToken == fresh.accessToken) invalidate()
                throw e
            }
        }
    }

    /**
     * Jedno odświeżenie naraz. Refresh token jest jednorazowy, a użycie starego odwołuje całą sesję,
     * więc praca idzie w [scope] — zamknięcie ekranu nie zgubi nowej pary tokenów.
     * [started] = sesja żądania; po zmianie sesji (może innego konta) nie wolno go ponawiać.
     */
    private suspend fun refresh(used: AuthTokens, started: Int): AuthTokens = scope.async {
        // Błąd wraca do wywołującego, nie do [scope] — nieudane odświeżenie nie psuje innych zadań.
        runCatching { refreshMutex.withLock {
            val cur = tokens?.takeIf { session == started } ?: throw AccountException.Unauthorized()
            if (cur.accessToken != used.accessToken) return@withLock cur // ktoś już odświeżył
            val r = try {
                api.call(AuthResponse.serializer(), "POST", "/api/mobile/auth/refresh", buildJsonObject { put("refreshToken", cur.refreshToken) })
            } catch (e: AccountException.Server) {
                if (e.status == 401) { if (session == started) invalidate(); throw AccountException.Unauthorized() }
                throw e
            }
            // Wylogowano (i może zalogowano ponownie) w trakcie odświeżania — nie przywracaj starej sesji.
            if (session != started) throw AccountException.Unauthorized()
            setTokens(r, _user.value)
            tokens!!
        } }
    }.await().getOrThrow()

    // ---------- dane konta ----------

    @Serializable private class UserBox(val user: AccountUser)
    @Serializable private class OrdersBox(val orders: List<AccountOrder> = emptyList())
    @Serializable private class NotesBox(val notes: List<AccountNote> = emptyList())
    @Serializable private class TestsBox(val tests: List<AccountNote> = emptyList())

    suspend fun reloadProfile() = setUser(get(UserBox.serializer(), "/api/mobile/me").user)

    suspend fun updateName(name: String) =
        setUser(get(UserBox.serializer(), "/api/mobile/me", "PATCH", buildJsonObject { put("name", name.trim()) }).user)

    suspend fun orders(): List<AccountOrder> = get(OrdersBox.serializer(), "/api/mobile/orders").orders

    suspend fun deviceList(): DevicesResponse =
        get(DevicesResponse.serializer(), "/api/mobile/devices").also { _devices.value = it.devices }

    /** Czy kalkulator (Device ID z Bluetooth) jest na zalogowanym koncie; null = nie wiadomo. */
    fun owns(deviceId: String): Boolean? {
        val list = _devices.value ?: return null
        if (!isSignedIn) return null
        val n = normalizedDeviceId(deviceId)
        return list.any { normalizedDeviceId(it.deviceId) == n }
    }

    suspend fun assignDevice(deviceId: String, aiCode: String) {
        send("POST", "/api/mobile/devices", buildJsonObject { put("deviceId", deviceId); put("unlockCode", aiCode) })
        deviceList()
    }

    suspend fun unassignDevice(deviceId: String) {
        send("DELETE", "/api/mobile/devices?deviceId=${enc(deviceId)}")
        deviceList()
    }

    suspend fun tokensInfo(): TokensInfo = get(TokensInfo.serializer(), "/api/mobile/tokens").also { t ->
        _user.value?.let { if (it.tokenBalance != t.balance) setUser(it.copy(tokenBalance = t.balance)) }
    }

    suspend fun solves(before: String? = null): SolvesPage =
        get(SolvesPage.serializer(), "/api/mobile/solves?limit=30" + (before?.let { "&before=${enc(it)}" } ?: ""))

    suspend fun notes(): List<AccountNote> = get(NotesBox.serializer(), "/api/mobile/notes").notes
    suspend fun tests(): List<AccountNote> = get(TestsBox.serializer(), "/api/mobile/tests").tests
    suspend fun referral(): ReferralInfo = get(ReferralInfo.serializer(), "/api/mobile/referral")
    suspend fun affiliate(): AffiliateInfo = get(AffiliateInfo.serializer(), "/api/mobile/affiliate")

    suspend fun redeemAffiliate(kind: String, amountCents: Long, iban: String, holder: String, adult: Boolean) {
        send("POST", "/api/mobile/affiliate/redeem", buildJsonObject {
            put("kind", kind); put("amountCents", amountCents)
            if (kind == "cash") { put("iban", iban.trim()); put("holder", holder.trim()); put("adult", adult) }
        })
        runCatching { reloadProfile() }
    }

    suspend fun notificationPrefs(): NotificationPrefs = get(NotificationPrefs.serializer(), "/api/mobile/notifications")

    suspend fun setNotificationPrefs(marketing: Boolean? = null, affiliateSummaries: Boolean? = null): NotificationPrefs =
        get(NotificationPrefs.serializer(), "/api/mobile/notifications", "POST", buildJsonObject {
            marketing?.let { put("marketing", it) }
            affiliateSummaries?.let { put("affiliateSummaries", it) }
        })

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
}
