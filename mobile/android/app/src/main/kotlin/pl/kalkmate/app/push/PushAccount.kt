package pl.kalkmate.app.push

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.serialization.json.JsonObject
import pl.kalkmate.app.account.AccountException
import pl.kalkmate.app.account.AccountStore

/** Zapytania push z sesją konta (Bearer i odświeżanie tokenu w [AccountStore]). */
class AccountPushHttp(private val account: AccountStore) : PushHttp {
    override suspend fun request(method: String, path: String, body: JsonObject?): PushHttp.Response = try {
        PushHttp.Response(200, account.get(JsonObject.serializer(), path, method, body))
    } catch (_: AccountException.Unauthorized) {
        PushHttp.Response(401)
    } catch (e: AccountException.Server) {
        PushHttp.Response(e.status, code = e.code)
    }
}

/** Sama obecność sesji — uzupełnienie profilu (id, saldo) nie może uruchamiać rejestracji od nowa. */
fun accountPushSession(account: AccountStore, scope: CoroutineScope): PushSession {
    val flow = account.user.map { if (it == null) null else SIGNED_IN }
        .stateIn(scope, SharingStarted.Eagerly, if (account.isSignedIn) SIGNED_IN else null)
    return PushSession { flow }
}

private const val SIGNED_IN = "signed-in"

/** Tryb demo: ekran ustawień działa na przykładowym koncie, bez FCM, sieci i zapisu na telefonie. */
fun demoPushCenter(account: AccountStore, scope: CoroutineScope) = PushCenter(
    messaging = object : PushMessaging {
        override val available = true
        override suspend fun token() = "demo"
        override suspend fun deleteToken() = Unit
        override fun setAutoInit(enabled: Boolean) = Unit
    },
    api = PushApi(AccountPushHttp(account)),
    session = accountPushSession(account, scope),
    store = object : PushStore {
        override var optedIn = true
        override var prompted = true
        override var permissionAsked = true
        override var tokenIssued = false
        override var token: String? = null
        override var prefs: Map<PushCategory, Boolean> = emptyMap()
    },
    scope = scope, lang = { "pl" }, notificationsAllowed = { true }, scheduleRetry = {},
).also { it.start() }
