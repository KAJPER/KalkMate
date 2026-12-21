package pl.kalkmate.app.ui

import android.content.res.Resources
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.theme.Km

/** Wspólny układ ekranu: górny pasek z tytułem i powrotem, lista przewijana. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KmScaffold(
    title: String,
    onBack: (() -> Unit)?,
    snackbar: SnackbarHostState? = null,
    busy: Boolean = false,
    actions: @Composable () -> Unit = {},
    content: LazyListScope.() -> Unit,
) {
    Scaffold(
        containerColor = Km.Bg,
        topBar = {
            TopAppBar(
                title = { Text(title, style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) }
                    }
                },
                actions = {
                    if (busy) CircularProgressIndicator(Modifier.size(20.dp).padding(end = 4.dp), strokeWidth = 2.dp)
                    actions()
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Km.Bg, titleContentColor = Km.Text, navigationIconContentColor = Km.Text),
            )
        },
        snackbarHost = { if (snackbar != null) SnackbarHost(snackbar) },
    ) { pad ->
        LazyColumn(
            Modifier.fillMaxSize().padding(pad),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), enabled: Boolean = true) {
    Button(
        onClick, modifier = modifier.padding(vertical = 2.dp), enabled = enabled,
        colors = ButtonDefaults.buttonColors(containerColor = Km.Accent, contentColor = Km.OnAccent),
        contentPadding = PaddingValues(vertical = 14.dp, horizontal = 18.dp),
    ) { Text(text, style = MaterialTheme.typography.labelLarge) }
}

@Composable
fun SecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), enabled: Boolean = true) {
    OutlinedButton(onClick, modifier = modifier.padding(vertical = 2.dp), enabled = enabled, contentPadding = PaddingValues(vertical = 14.dp, horizontal = 18.dp)) {
        Text(text, style = MaterialTheme.typography.labelLarge, color = Km.Text)
    }
}

@Composable
fun EmptyHint(text: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
        Text(text, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun Loading() {
    Row(Modifier.fillMaxWidth().padding(24.dp), horizontalArrangement = Arrangement.Center) { CircularProgressIndicator() }
}

/** Tekst komunikatu dla kodu błędu protokołu (8.3) i błędów łącza. */
@Composable
fun errorText(code: String, detail: String? = null): String = errorString(LocalResources.current, code, detail)

fun errorString(ctx: Resources, code: String, detail: String?): String {
    val res = when (code) {
        "E_LOCKED" -> R.string.err_locked
        "E_AUTH" -> R.string.err_auth
        "E_AUTH_LOCKOUT" -> R.string.err_lockout
        "E_BUSY" -> R.string.err_busy
        "E_CANCELLED" -> R.string.err_cancelled
        "E_TIMEOUT" -> R.string.err_timeout
        "E_NOT_FOUND" -> R.string.err_not_found
        "E_LIMIT" -> R.string.err_limit
        "E_STORAGE" -> R.string.err_storage
        "E_NET" -> if (detail == "offline") R.string.err_net_offline else R.string.err_net
        "E_SERVER" -> R.string.err_server
        "E_NOT_CLAIMED" -> R.string.err_not_claimed
        "E_BATTERY" -> R.string.err_battery
        "E_VERSION" -> R.string.err_version
        "E_IMAGE", "E_HASH", "E_SIG" -> R.string.err_image
        "E_BAD_REQ" -> return ctx.getString(R.string.err_bad_req, detail ?: "?")
        "E_PROTO", "E_UPDATE_APP" -> R.string.err_update_app
        "E_UPDATE_CALC" -> R.string.err_update_calc
        "E_BOND" -> R.string.err_bond
        "E_AUTH_PAIR" -> R.string.err_bond_lost
        "E_CONNECT", "E_GATT", "E_MTU" -> R.string.err_connect
        "E_NO_SERVICE" -> R.string.err_no_service
        "E_FORBIDDEN" -> R.string.err_forbidden
        else -> return ctx.getString(R.string.err_generic, code)
    }
    return ctx.getString(res)
}

@Composable
fun Para(text: String, muted: Boolean = true) {
    Text(text, color = if (muted) Km.Muted else Km.Text, style = MaterialTheme.typography.bodyMedium)
}

@Composable
fun Steps(items: List<String>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        items.forEachIndexed { i, s ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("${i + 1}.", color = Km.Accent, style = MaterialTheme.typography.bodyMedium)
                Text(s, color = Km.Text, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}
