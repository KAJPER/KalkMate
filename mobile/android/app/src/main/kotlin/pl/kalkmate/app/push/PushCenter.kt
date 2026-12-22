package pl.kalkmate.app.push

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

data class PushState(
    /** Wersja aplikacji zbudowana z projektem Firebase. */
    val available: Boolean = false,
    val signedIn: Boolean = false,
    /** Zgoda w aplikacji. */
    val optedIn: Boolean = false,
    /** System pozwala pokazywać powiadomienia. */
    val allowed: Boolean = false,
    val registered: Boolean = false,
    /** Wysyłka skonfigurowana na serwerze (`null` = jeszcze nie wiadomo). */
    val serverConfigured: Boolean? = null,
    val prefs: Map<PushCategory, Boolean> = DEFAULT_PREFS,
    val error: PushError? = null,
    /** Pokazać po zalogowaniu wyjaśnienie z pytaniem o powiadomienia. */
    val offerPrompt: Boolean = false,
) {
    val active: Boolean get() = available && signedIn && optedIn && allowed
    fun enabled(c: PushCategory): Boolean = prefs[c] ?: true
}

val DEFAULT_PREFS: Map<PushCategory, Boolean> = PushCategory.entries.associateWith { true }

/**
 * Powiadomienia push klienta: zgoda, rejestracja telefonu na serwerze po zalogowaniu i przy każdym starcie,
 * ustawienia kategorii, sprzątanie po wylogowaniu. Do czasu zalogowania I zgody FCM jest wyłączone
 * (bez tokenu i bez identyfikatora instalacji Firebase).
 */
class PushCenter(
    private val messaging: PushMessaging,
    private val api: PushApi,
    private val session: PushSession,
    private val store: PushStore,
    private val scope: CoroutineScope,
    /** Język napisów aplikacji: „pl” albo „en”. */
    private val lang: () -> String,
    private val notificationsAllowed: () -> Boolean,
    /** Ponowienie [sync] w tle, gdy wróci sieć (WorkManager). */
    private val scheduleRetry: () -> Unit,
) {
    enum class SyncResult { Done, Retry }
    enum class TestResult { Sent, NotSent, Failed }

    private val _state = MutableStateFlow(
        PushState(
            available = messaging.available, signedIn = session.current().value != null, optedIn = store.optedIn,
            allowed = notificationsAllowed(), prefs = DEFAULT_PREFS + store.prefs,
        ),
    )
    val state: StateFlow<PushState> = _state.asStateFlow()

    private val syncLock = Mutex()
    private val prefsLock = Mutex()

    /** Od startu aplikacji: rejestracja przy każdej (przywróconej lub nowej) sesji, sprzątanie bez sesji. */
    fun start() {
        scope.launch {
            session.current().collect { sid ->
                _state.update { it.copy(signedIn = sid != null, registered = false, error = null) }
                refreshPrompt()
                // Osobno — wolna sieć nie może opóźnić informacji o wylogowaniu; kolejność pilnuje syncLock.
                launch { syncOrSchedule() }
            }
        }
    }

    private suspend fun syncOrSchedule() {
        if (sync() == SyncResult.Retry) scheduleRetry()
    }

    private fun refreshPrompt() = _state.update {
        it.copy(offerPrompt = it.available && it.signedIn && !it.optedIn && !store.prompted)
    }

    // --- Zgoda ----------------------------------------------------------------------

    fun dismissPrompt() {
        store.prompted = true
        refreshPrompt()
    }

    /** Użytkownik zgodził się w aplikacji; o uprawnienie systemowe prosi ekran (`rememberPushEnabler`). */
    fun optIn() {
        store.optedIn = true
        store.prompted = true
        _state.update { it.copy(optedIn = true, allowed = notificationsAllowed()) }
        refreshPrompt()
        scope.launch { syncOrSchedule() }
    }

    /** Wycofanie zgody na tym telefonie: wyrejestrowanie i usunięcie tokenu. */
    fun optOut() {
        store.optedIn = false
        _state.update { it.copy(optedIn = false, registered = false, error = null) }
        scope.launch { syncOrSchedule() }
    }

    val permissionAsked: Boolean get() = store.permissionAsked

    fun onPermissionResult() {
        store.permissionAsked = true
        onResume()
    }

    /** Powrót do aplikacji (np. z ustawień systemu) — uprawnienie mogło się zmienić. */
    fun onResume() {
        val before = _state.value.allowed
        val now = notificationsAllowed()
        _state.update { it.copy(allowed = now) }
        if (now && !before) scope.launch { syncOrSchedule() }
    }

    // --- Rejestracja ------------------------------------------------------------------

    /** Doprowadza telefon do stanu wynikającego z sesji i zgody. Idempotentne; woła też [PushSyncWorker]. */
    suspend fun sync(): SyncResult = syncLock.withLock {
        if (!messaging.available) return SyncResult.Done
        val sid = session.current().value
        if (sid == null || !store.optedIn) return cleanUp(sid != null)
        if (!notificationsAllowed()) return SyncResult.Done
        store.tokenIssued = true
        messaging.setAutoInit(true)
        val token = try {
            messaging.token()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            _state.update { it.copy(registered = false, error = PushError.NoToken) }
            return SyncResult.Retry
        }
        store.token?.takeIf { it != token }?.let { old -> quietly { api.unregister(old) } }
        try {
            store.token = token
            val r = api.register(token, lang())
            // W trakcie zapytania ktoś się wylogował — nie zapisujemy ustawień poprzedniego konta.
            if (session.current().value != sid) return SyncResult.Done
            applyPrefs(r.prefs)
            _state.update { it.copy(registered = true, serverConfigured = r.configured, error = null) }
            SyncResult.Done
        } catch (e: PushApiException) {
            _state.update { it.copy(registered = false, error = e.error()) }
            if (e.kind == PushApiException.Kind.Retryable) SyncResult.Retry else SyncResult.Done
        }
    }

    private suspend fun cleanUp(signedIn: Boolean): SyncResult {
        val token = store.token
        if (signedIn && token != null) quietly { api.unregister(token) }
        // Bez wydanego tokenu w ogóle nie dotykamy FCM (domyślnie wyłączony w manifeście).
        if (store.tokenIssued) {
            messaging.setAutoInit(false)
            try {
                messaging.deleteToken()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                return SyncResult.Retry
            }
            store.tokenIssued = false
        }
        store.token = null
        store.prefs = emptyMap()
        _state.update { it.copy(registered = false, prefs = DEFAULT_PREFS, serverConfigured = null) }
        return SyncResult.Done
    }

    /** Przed wylogowaniem, póki sesja działa. Serwer i tak usuwa telefon razem z sesją — nie blokujemy wylogowania. */
    suspend fun willSignOut() {
        val token = store.token ?: return
        withTimeoutOrNull(SIGN_OUT_TIMEOUT_MS) { quietly { api.unregister(token) } }
        _state.update { it.copy(registered = false) }
    }

    private suspend fun quietly(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (_: PushApiException) {
            // Najlepszy wysiłek: serwer przestaje wysyłać po wygaśnięciu sesji, a usunięty token i tak odrzuca FCM.
        }
    }

    // --- Ustawienia -------------------------------------------------------------------

    suspend fun load() {
        onResume()
        if (!_state.value.active) return
        if (!_state.value.registered) { syncOrSchedule(); return }
        val token = store.token ?: return
        prefsLock.withLock {
            try {
                val r = api.prefs(token)
                applyPrefs(r.prefs)
                _state.update { it.copy(serverConfigured = r.configured, registered = r.registered != false, error = null) }
            } catch (e: PushApiException) {
                _state.update { it.copy(error = e.error()) }
            }
        }
        if (!_state.value.registered && _state.value.error == null) syncOrSchedule()
    }

    /** Przełącza kategorię od razu, a gdy serwer nie zapisze zmiany — cofa. */
    suspend fun setEnabled(category: PushCategory, on: Boolean) = prefsLock.withLock {
        val before = _state.value.enabled(category)
        if (before == on) return@withLock
        var known = before // ostatnia wartość potwierdzona przez serwer
        setPref(category, on)
        try {
            if (!_state.value.registered) { registerForPrefs(); known = _state.value.enabled(category) }
            val saved = try {
                putPref(category, on)
            } catch (e: PushApiException) {
                if (e.kind != PushApiException.Kind.NotRegistered) throw e
                registerForPrefs()
                known = _state.value.enabled(category)
                putPref(category, on)
            }
            setPref(category, saved)
            _state.update { it.copy(error = null) }
        } catch (e: PushApiException) {
            setPref(category, known)
            _state.update { it.copy(error = e.error()) }
        } catch (e: CancellationException) {
            setPref(category, known)
            throw e
        }
    }

    private suspend fun putPref(category: PushCategory, on: Boolean): Boolean {
        val token = store.token ?: throw PushApiException(PushApiException.Kind.Retryable)
        return api.setPrefs(token, mapOf(category to on))[category] ?: on
    }

    private suspend fun registerForPrefs() {
        sync()
        if (!_state.value.registered) {
            throw PushApiException(if (_state.value.error == PushError.Session) PushApiException.Kind.Unauthorized else PushApiException.Kind.Retryable)
        }
    }

    private fun setPref(category: PushCategory, on: Boolean) = applyPrefs(mapOf(category to on))

    private fun applyPrefs(patch: Map<PushCategory, Boolean>) {
        _state.update { it.copy(prefs = it.prefs + patch) }
        store.prefs = _state.value.prefs
    }

    suspend fun sendTest(): TestResult {
        if (!_state.value.registered) sync()
        val token = store.token
        if (!_state.value.registered || token == null) return TestResult.Failed
        return try {
            if (api.test(token) > 0) TestResult.Sent else TestResult.NotSent
        } catch (e: PushApiException) {
            _state.update { it.copy(error = e.error()) }
            TestResult.Failed
        }
    }

    private fun PushApiException.error() = when (kind) {
        PushApiException.Kind.Unauthorized -> PushError.Session
        PushApiException.Kind.Retryable -> PushError.Network
        else -> PushError.Server
    }

    /** Nowy token z FCM (rotacja): rejestracja w tle, tylko z sesją i zgodą. */
    fun onNewToken() {
        if (session.current().value != null && store.optedIn) scheduleRetry()
    }

    // --- Wiadomości -------------------------------------------------------------------

    /** Bez sesji albo zgody nic nie pokazujemy (wiadomość mogła wyjść tuż przed wylogowaniem). */
    fun accepts(m: PushMessage): Boolean =
        session.current().value != null && store.optedIn && (m.type == PushType.Test || _state.value.enabled(m.category))

    private companion object {
        const val SIGN_OUT_TIMEOUT_MS = 4_000L
    }
}
