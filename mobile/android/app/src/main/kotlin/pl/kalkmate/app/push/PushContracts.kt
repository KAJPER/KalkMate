package pl.kalkmate.app.push

import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonObject

/** Sesja konta KalkMate: identyfikator bieżącej sesji (nie token) albo `null`. Dostępny synchronicznie od startu procesu. */
fun interface PushSession {
    fun current(): StateFlow<String?>
}

/** Zapytanie z Bearer (odświeżanie sesji po stronie klienta konta). Rzuca wyjątek przy braku sieci. */
fun interface PushHttp {
    suspend fun request(method: String, path: String, body: JsonObject?): Response

    /** [json] — treść udanej odpowiedzi, [code] — kod maszynowy błędu z serwera. */
    data class Response(val status: Int, val json: JsonObject? = null, val code: String? = null)
}

/** Usługa dostarczająca wiadomości (FCM; w testach — atrapa). */
interface PushMessaging {
    /** Projekt Firebase podany przy budowaniu. */
    val available: Boolean
    suspend fun token(): String
    suspend fun deleteToken()
    fun setAutoInit(enabled: Boolean)
}

/** Trwały stan powiadomień na telefonie. */
interface PushStore {
    /** Zgoda użytkownika w aplikacji (niezależna od uprawnienia systemowego). */
    var optedIn: Boolean
    /** Pytanie po zalogowaniu już było — nie powtarzamy. */
    var prompted: Boolean
    /** Systemowe okno zgody już było pokazane (rozpoznanie trwałej odmowy). */
    var permissionAsked: Boolean
    /** Token został pobrany i trzeba go usunąć po wylogowaniu / wycofaniu zgody. */
    var tokenIssued: Boolean
    /** Token zapisany na serwerze — do wyrejestrowania. Nigdy nie trafia do logów. */
    var token: String?
    var prefs: Map<PushCategory, Boolean>
}

enum class PushError { Network, Session, Server, NoToken }

class PushApiException(val kind: Kind, cause: Throwable? = null) : Exception(kind.name, cause) {
    enum class Kind { Unauthorized, NotRegistered, Retryable, Rejected }
}
