package pl.kalkmate.app.ui.account

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountException
import pl.kalkmate.app.account.AccountFormat
import pl.kalkmate.app.ui.AppViewModel
import pl.kalkmate.app.ui.LinkButton
import pl.kalkmate.app.ui.Loading
import pl.kalkmate.app.ui.theme.Banner


/** Dane ekranu konta: wartość (także poprzednia, przy odświeżaniu), błąd, trwające pobieranie. */
data class Load<out T>(val value: T? = null, val error: AccountException? = null, val loading: Boolean = false)

/** Pobieranie danych ekranu z pamięcią ostatniej wartości w [AppViewModel.cache]. */
@Stable
class Loader<T : Any>(private val vm: AppViewModel, private val key: String, private val scope: CoroutineScope, private val fetch: suspend () -> T) {
    @Suppress("UNCHECKED_CAST")
    var state by mutableStateOf(Load(vm.cache[key] as T?, loading = true))
        private set
    private var job: Job? = null

    fun reload() {
        job?.cancel()
        job = scope.launch {
            state = state.copy(loading = true, error = null)
            state = try {
                Load(fetch().also { vm.cache[key] = it })
            } catch (e: AccountException) {
                state.copy(error = e, loading = false)
            }
        }
    }

    fun set(v: T) { vm.cache[key] = v; state = Load(v) }
    fun fail(e: AccountException) { state = state.copy(error = e) }
}

@Composable
fun <T : Any> rememberLoader(vm: AppViewModel, key: String, fetch: suspend () -> T): Loader<T> {
    val scope = rememberCoroutineScope()
    val l = remember(vm.account, key) { Loader(vm, AppViewModel.ACCOUNT_CACHE + key, scope, fetch) }
    LaunchedEffect(l) { l.reload() }
    return l
}

/** Baner błędu z „Ponów” i wskaźnik pierwszego wczytywania — wspólne dla list konta. */
fun LazyListScope.loadHeader(l: Load<*>, onRetry: (() -> Unit)?) {
    l.error?.let { e ->
        if (e !is AccountException.Unauthorized) item(key = "error") {
            Banner(accountError(e)) { if (onRetry != null) LinkButton(stringResource(R.string.retry), onRetry) }
        }
    }
    if (l.value == null && l.error == null) item(key = "loading") { Loading() }
}

/** Komunikat błędu konta w języku aplikacji; nieznane komunikaty serwera (po polsku) tylko w polskiej wersji. */
@Composable
fun accountError(e: AccountException): String = when (e) {
    is AccountException.Offline -> stringResource(R.string.acc_err_offline)
    is AccountException.Unauthorized -> stringResource(R.string.acc_err_expired)
    is AccountException.InvalidResponse -> stringResource(R.string.acc_err_response)
    is AccountException.Server -> when (e.code) {
        "email_not_verified" -> stringResource(R.string.acc_err_unverified)
        "invalid" -> stringResource(R.string.acc_err_invalid)
        "wrong_password" -> stringResource(R.string.acc_err_password)
        "rate_limited" -> stringResource(R.string.acc_err_rate)
        "device_switch_locked" ->
            if (e.availableAt?.ms != null) stringResource(R.string.acc_err_switch_locked, AccountFormat.availableFrom(e.availableAt))
            else stringResource(R.string.acc_err_switch_locked_no_date)
        "not_configured" -> stringResource(R.string.acc_err_google)
        else -> when {
            e.status == 429 -> stringResource(R.string.acc_err_rate)
            e.status >= 500 -> stringResource(R.string.acc_err_server)
            e.text.isNotBlank() && LocalConfiguration.current.locales[0].language != "en" -> e.text
            else -> stringResource(R.string.acc_err_generic, e.status)
        }
    }
}
