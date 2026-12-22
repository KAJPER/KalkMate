package pl.kalkmate.app.ui

import android.app.Application
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.launch
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountNote
import pl.kalkmate.app.account.AccountSolve
import pl.kalkmate.app.account.AccountStore
import pl.kalkmate.app.core.ConnectionManager
import pl.kalkmate.app.core.LinkState
import pl.kalkmate.app.core.isLocked
import pl.kalkmate.app.push.PushCenter
import pl.kalkmate.app.push.demoPushCenter
import pl.kalkmate.proto.KalkClient
import pl.kalkmate.proto.RpcException

/** Ekrany aplikacji (prosty stos nawigacji — bez dodatkowych bibliotek). */
sealed interface Screen {
    /** Klucz zapamiętanego stanu ekranu (przewinięcie, pola). */
    val key: String get() = toString()
    /** Ekran działa tylko z połączonym kalkulatorem. */
    val needsSession: Boolean get() = false

    // Korzenie zakładek
    data object Home : Screen
    data object Notebook : Screen
    data object Account : Screen
    data object SettingsHome : Screen

    // Kalkulator
    data object Pair : Screen
    data object Settings : Screen { override val needsSession get() = true }
    data object Wifi : Screen { override val needsSession get() = true }
    data object Security : Screen { override val needsSession get() = true }
    data object Phones : Screen { override val needsSession get() = true }
    data class HistoryDetail(val idx: Int) : Screen { override val needsSession get() = true }
    data class NoteEdit(val idx: Int?) : Screen { override val needsSession get() = true }
    data class TestDetail(val idx: Int) : Screen { override val needsSession get() = true }
    data object Update : Screen { override val needsSession get() = true }
    data object About : Screen

    // Konto KalkMate
    data object Profile : Screen
    data object Orders : Screen
    data class Order(val id: String) : Screen
    data object AccountDevices : Screen
    data object Tokens : Screen
    data object Solves : Screen
    data class Solve(val solve: AccountSolve) : Screen { override val key get() = "Solve/${solve.id}" }
    data object AccountNotes : Screen
    data class AccountNoteDetail(val note: AccountNote) : Screen { override val key get() = "Note/${note.id}" }
    data object Referral : Screen
    data object Affiliate : Screen
    data object PushPrefs : Screen
    data object EmailPrefs : Screen
}

/** Zakładki dolnego paska (jak w iOS). */
enum class Tab(@param:StringRes val title: Int, @param:DrawableRes val icon: Int, val root: Screen) {
    Calculator(R.string.tab_calculator, R.drawable.ic_calculate, Screen.Home),
    Notebook(R.string.tab_notebook, R.drawable.ic_menu_book, Screen.Notebook),
    Account(R.string.tab_account, R.drawable.ic_person, Screen.Account),
    Settings(R.string.tab_settings, R.drawable.ic_settings, Screen.SettingsHome),
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val graph = (app as KalkMateApp).graph
    val conn: ConnectionManager = graph.conn

    // ---------- nawigacja: osobny stos na zakładkę ----------

    var tab by mutableStateOf(Tab.Calculator)
        private set
    private val stacks: Map<Tab, SnapshotStateList<Screen>> = Tab.entries.associateWith { mutableStateListOf(it.root) }
    val stack: SnapshotStateList<Screen> get() = stacks.getValue(tab)
    val top: Screen get() = stack.last()
    val atRoot: Boolean get() = stack.size == 1

    fun push(s: Screen) { stack.add(s) }

    fun back(): Boolean {
        if (stack.size > 1) { stack.removeAt(stack.lastIndex); return true }
        if (tab != Tab.Calculator) { tab = Tab.Calculator; return true }
        return false
    }

    /** Wybór zakładki; ponowne stuknięcie aktywnej wraca do jej początku. */
    fun select(t: Tab) { if (t == tab) popToRoot(t) else tab = t }

    /** Przejście do ekranu w innej zakładce. */
    fun open(t: Tab, vararg screens: Screen) {
        popToRoot(t)
        stacks.getValue(t).addAll(screens)
        tab = t
    }

    private fun popToRoot(t: Tab) {
        val s = stacks.getValue(t)
        while (s.size > 1) s.removeAt(s.lastIndex)
    }

    // ---------- konto ----------

    /** Konto bieżące: prawdziwe albo przykładowe (tryb demo). */
    var account: AccountStore by mutableStateOf(graph.account)
        private set
    private var accountJob: Job? = null

    /** Powiadomienia push bieżącego konta (w demo — atrapa bez FCM). */
    var push: PushCenter by mutableStateOf(graph.push)
        private set

    /** Ostatnio pobrane dane ekranów — powrót do listy nie zaczyna od pustego ekranu. */
    val cache = HashMap<String, Any>()

    private fun useAccount(a: AccountStore) {
        account = a
        push = if (a.demo) demoPushCenter(a, viewModelScope) else graph.push
        cache.clear()
        accountJob?.cancel()
        accountJob = viewModelScope.launch {
            a.user.distinctUntilChangedBy { it?.id }.collect { u ->
                cache.keys.removeAll { it.startsWith(ACCOUNT_CACHE) }
                if (u == null) popToRoot(Tab.Account) else pendingAccount?.let { s -> pendingAccount = null; open(Tab.Account, *s.toTypedArray()) }
            }
        }
    }

    /** Ekrany konta czekające na zalogowanie (odnośnik z powiadomienia bez sesji). */
    private var pendingAccount: List<Screen>? = null

    /**
     * Odnośnik z zewnątrz (powiadomienie, intencja): `order` + id, `tokens`, `firmware`.
     * Bez sesji konta najpierw pokazuje się logowanie, potem wskazany ekran.
     */
    fun openLink(screen: String, orderId: String? = null) {
        // Powiadomienie dotyczy prawdziwego konta — wychodzimy z trybu demo.
        if (account.demo && graph.account.isSignedIn) { conn.disconnect(); useAccount(graph.account) }
        val target = when (screen) {
            "order" -> if (orderId != null && ORDER_ID.matches(orderId)) listOf(Screen.Orders, Screen.Order(orderId)) else listOf(Screen.Orders)
            "tokens" -> listOf(Screen.Tokens)
            "firmware" -> { open(Tab.Calculator, Screen.Update); return }
            else -> return
        }
        if (account.isSignedIn) open(Tab.Account, *target.toTypedArray()) else { pendingAccount = target; open(Tab.Account) }
    }

    // ---------- stan aktualizacji — przeżywa nawigację między ekranami ----------

    val busy = mutableStateOf(false)
    val ticket = mutableStateOf<pl.kalkmate.proto.FwTicket?>(null)
    val otaProgress = mutableStateOf<pl.kalkmate.proto.OtaProgress?>(null)
    val otaDone = mutableStateOf<String?>(null)

    private val _messages = MutableSharedFlow<UiMessage>(extraBufferCapacity = 8)
    val messages: SharedFlow<UiMessage> = _messages

    init {
        useAccount(graph.account)
        viewModelScope.launch { conn.state.collect(::onLinkState) }
    }

    private var sessionDev: String? = null

    private fun onLinkState(s: LinkState) {
        val session = (s as? LinkState.Connected)?.session
        val demo = session?.demo == true
        if (demo && !account.demo) useAccount(graph.newDemoAccount())
        if (s is LinkState.Idle || s is LinkState.Failed || (session != null && !demo)) {
            if (account.demo) useAccount(graph.account)
        }
        if (session != null && session.hello.dev != sessionDev) {
            sessionDev = session.hello.dev
            cache.keys.removeAll { !it.startsWith(ACCOUNT_CACHE) }
            ticket.value = null
            otaDone.value = null
        }
        // Rozłączono na dobre: ekrany wymagające kalkulatora wracają do początku zakładki.
        if (s is LinkState.Idle || s is LinkState.Failed) {
            sessionDev = null
            for ((t, st) in stacks) if (st.any { it.needsSession }) popToRoot(t)
        }
    }

    fun message(m: UiMessage) { _messages.tryEmit(m) }

    /** Wywołanie komendy z obsługą błędów (komunikat w UI, E_LOCKED → zablokuj sesję). */
    fun <T> call(onOk: (T) -> Unit = {}, onErr: (RpcException) -> Unit = {}, block: suspend (KalkClient) -> T) {
        val s = conn.session ?: return
        viewModelScope.launch {
            busy.value = true
            try {
                onOk(block(s.client))
            } catch (e: RpcException) {
                if (e.isLocked()) conn.markLocked()
                message(UiMessage.Error(e.err, e.msg, e.str("field") ?: e.str("detail") ?: e.str("state")))
                onErr(e)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                message(UiMessage.Error(ConnectionManager.code(e), e.message, null))
            } finally {
                busy.value = false
            }
        }
    }

    /** Po przypisaniu do konta kalkulator pobiera swój nowy stan licencji. */
    fun afterAssigned() {
        if (!conn.locked.value) call(onOk = { _ -> launch { conn.refreshStatus() } }) { it.accountRefresh() }
        message(UiMessage.Info(R.string.acc_assigned))
    }

    fun launch(block: suspend () -> Unit) = viewModelScope.launch { block() }

    companion object {
        const val ACCOUNT_CACHE = "acc:"
        private val ORDER_ID = Regex("[A-Za-z0-9_-]{1,64}")
    }
}

sealed interface UiMessage {
    data class Error(val code: String, val msg: String?, val detail: String?) : UiMessage
    data class Info(val res: Int) : UiMessage
}
