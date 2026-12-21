package pl.kalkmate.app.ui

import android.app.Application
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.launch
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.core.ConnectionManager
import pl.kalkmate.app.core.LinkState
import pl.kalkmate.app.core.isLocked
import pl.kalkmate.proto.KalkClient
import pl.kalkmate.proto.RpcException

/** Ekrany aplikacji (prosty stos nawigacji — bez dodatkowych bibliotek). */
sealed interface Screen {
    data object Devices : Screen
    data object Pair : Screen
    data object Dashboard : Screen
    data object Settings : Screen
    data object Wifi : Screen
    data object Security : Screen
    data object Phones : Screen
    data object History : Screen
    data class HistoryDetail(val idx: Int) : Screen
    data object Notes : Screen
    data class NoteEdit(val idx: Int?) : Screen
    data object Tests : Screen
    data class TestDetail(val idx: Int) : Screen
    data object Update : Screen
    data object About : Screen
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val graph = (app as KalkMateApp).graph
    val conn: ConnectionManager = graph.conn

    val stack = mutableStateListOf<Screen>(Screen.Devices)
    val busy = mutableStateOf(false)

    // Stan aktualizacji — przeżywa nawigację między ekranami.
    val ticket = mutableStateOf<pl.kalkmate.proto.FwTicket?>(null)
    val otaProgress = mutableStateOf<pl.kalkmate.proto.OtaProgress?>(null)
    val otaDone = mutableStateOf<String?>(null)

    private val _messages = MutableSharedFlow<UiMessage>(extraBufferCapacity = 8)
    val messages: SharedFlow<UiMessage> = _messages

    val top: Screen get() = stack.last()

    fun push(s: Screen) { stack.add(s) }
    fun back(): Boolean {
        if (stack.size <= 1) return false
        stack.removeAt(stack.lastIndex); return true
    }
    fun resetTo(s: Screen) { stack.clear(); stack.add(s) }

    /** Synchronizacja korzenia stosu ze stanem połączenia. */
    fun onLinkState(s: LinkState) {
        when (s) {
            is LinkState.Connected -> if (stack.first() != Screen.Dashboard) resetTo(Screen.Dashboard)
            is LinkState.Idle, is LinkState.Failed -> if (stack.first() == Screen.Dashboard) resetTo(Screen.Devices)
            else -> Unit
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
            } catch (e: Exception) {
                message(UiMessage.Error(ConnectionManager.code(e), e.message, null))
            } finally {
                busy.value = false
            }
        }
    }

    fun launch(block: suspend () -> Unit) = viewModelScope.launch { block() }
}

sealed interface UiMessage {
    data class Error(val code: String, val msg: String?, val detail: String?) : UiMessage
    data class Info(val res: Int) : UiMessage
}
