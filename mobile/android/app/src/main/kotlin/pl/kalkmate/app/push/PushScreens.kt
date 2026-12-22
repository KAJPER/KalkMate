package pl.kalkmate.app.push

import android.Manifest
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.Footnote
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.LinkButton
import pl.kalkmate.app.ui.PrimaryButton
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.ToggleRow
import pl.kalkmate.app.ui.theme.Banner
import pl.kalkmate.app.ui.theme.EmptyState
import pl.kalkmate.app.ui.theme.IconBadge
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.KmGroup
import pl.kalkmate.app.ui.theme.KmIcon
import pl.kalkmate.app.ui.theme.RowDivider
import pl.kalkmate.app.ui.theme.SectionLabel

/** Zgoda w aplikacji + systemowe pytanie o powiadomienia (Android 13+). */
@Composable
fun rememberPushEnabler(center: PushCenter): () -> Unit {
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { center.onPermissionResult() }
    return {
        center.optIn()
        if (Build.VERSION.SDK_INT >= 33 && !center.state.value.allowed) launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}

private fun openNotificationSettings(ctx: Context) {
    runCatching {
        ctx.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
    }
}

/** Ustawienia → stan powiązany z [PushCenter]. */
@Composable
fun PushSettingsRoute(center: PushCenter, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val activity = LocalActivity.current
    val scope = rememberCoroutineScope()
    val state by center.state.collectAsStateWithLifecycle()
    val enable = rememberPushEnabler(center)
    var testing by remember { mutableStateOf(false) }
    var test by remember { mutableStateOf<PushCenter.TestResult?>(null) }
    LaunchedEffect(center) { center.load() }
    // Powrót z ustawień Androida — uprawnienie mogło się zmienić.
    LifecycleResumeEffect(center) {
        center.onResume()
        onPauseOrDispose { }
    }
    // Trwała odmowa: system nie pokaże już okna, zostają ustawienia Androida. Na Androidzie ≤ 12 okna nie ma wcale.
    val blocked = state.optedIn && !state.allowed && (
        Build.VERSION.SDK_INT < 33 || activity == null ||
            (center.permissionAsked && !ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS))
        )
    PushSettingsScreen(
        state, blocked, testing, test, onBack,
        onEnable = enable,
        onOpenSettings = { openNotificationSettings(ctx) },
        onRetry = { scope.launch { center.load() } },
        onToggle = { c, on -> scope.launch { center.setEnabled(c, on) } },
        onTest = {
            scope.launch {
                testing = true
                test = null
                try { test = center.sendTest() } finally { testing = false }
            }
        },
        onDisable = { test = null; center.optOut() },
    )
}

@Composable
fun PushSettingsScreen(
    state: PushState,
    blocked: Boolean,
    testing: Boolean = false,
    test: PushCenter.TestResult? = null,
    onBack: () -> Unit = {},
    onEnable: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onRetry: () -> Unit = {},
    onToggle: (PushCategory, Boolean) -> Unit = { _, _ -> },
    onTest: () -> Unit = {},
    onDisable: () -> Unit = {},
) {
    KmScaffold(stringResource(R.string.push_title), onBack) {
        if (!state.available) {
            item { EmptyState(R.drawable.ic_notifications, stringResource(R.string.push_unavailable_title), stringResource(R.string.push_unavailable)) }
            return@KmScaffold
        }
        if (state.error != null && state.optedIn) item {
            Banner(stringResource(state.error.textRes)) {
                if (state.error != PushError.Session) LinkButton(stringResource(R.string.push_retry), onRetry, icon = R.drawable.ic_refresh)
            }
        }
        item { StatusCard(state, blocked, onEnable, onOpenSettings) }
        item { SectionLabel(stringResource(R.string.push_section_categories)) }
        item {
            KmGroup {
                PushCategory.entries.forEachIndexed { i, c ->
                    if (i > 0) RowDivider()
                    ToggleRow(
                        stringResource(c.titleRes), state.enabled(c), { onToggle(c, it) },
                        subtitle = stringResource(c.textRes), icon = c.icon, enabled = state.active,
                    )
                }
            }
        }
        if (state.active) {
            if (state.serverConfigured == false) item { Footnote(stringResource(R.string.push_server_off)) }
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SecondaryButton(stringResource(R.string.push_test), onTest, enabled = !testing, icon = R.drawable.ic_notifications)
                    when (test) {
                        PushCenter.TestResult.Sent -> Banner(stringResource(R.string.push_test_sent), Km.Ok, R.drawable.ic_check_circle)
                        PushCenter.TestResult.NotSent -> Banner(stringResource(R.string.push_test_not_sent))
                        PushCenter.TestResult.Failed -> if (state.error == null) Banner(stringResource(R.string.push_test_not_sent))
                        null -> Unit
                    }
                }
            }
        }
        item { Footnote(stringResource(R.string.push_privacy)) }
        if (state.optedIn) item { LinkButton(stringResource(R.string.push_disable), onDisable, color = Km.Danger) }
    }
}

@Composable
private fun StatusCard(state: PushState, blocked: Boolean, onEnable: () -> Unit, onOpenSettings: () -> Unit) = KmCard {
    when {
        state.active -> StatusLine(R.drawable.ic_check_circle, stringResource(R.string.push_on), Km.Ok)
        blocked -> {
            StatusLine(R.drawable.ic_warning, stringResource(R.string.push_blocked), Km.Warn)
            SecondaryButton(stringResource(R.string.push_open_settings), onOpenSettings, icon = R.drawable.ic_open_in_new)
        }
        else -> {
            Text(stringResource(R.string.push_intro), color = Km.Text, style = MaterialTheme.typography.bodyMedium)
            PrimaryButton(stringResource(R.string.push_enable), onEnable, icon = R.drawable.ic_notifications)
        }
    }
}

@Composable
private fun StatusLine(icon: Int, text: String, color: androidx.compose.ui.graphics.Color) =
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        KmIcon(icon, null, tint = color)
        Text(text, Modifier.weight(1f), color = Km.Text, style = MaterialTheme.typography.bodyLarge)
    }

private val PushCategory.icon: Int get() = when (this) {
    PushCategory.Orders -> R.drawable.ic_local_shipping
    PushCategory.Tokens -> R.drawable.ic_auto_awesome
    PushCategory.Firmware -> R.drawable.ic_system_update
}

/** Jednorazowe wyjaśnienie po zalogowaniu — dopiero „Włącz” wywołuje systemowe pytanie. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PushPrompt(center: PushCenter) {
    val state by center.state.collectAsStateWithLifecycle()
    val enable = rememberPushEnabler(center)
    // Launcher uprawnienia musi przeżyć zamknięcie arkusza, dlatego jest poza warunkiem.
    if (!state.offerPrompt) return
    ModalBottomSheet(onDismissRequest = center::dismissPrompt, containerColor = Km.Card) {
        PushPromptContent(enable, center::dismissPrompt)
    }
}

@Composable
fun PushPromptContent(onEnable: () -> Unit, onDismiss: () -> Unit) = Column(
    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(start = 20.dp, end = 20.dp, bottom = 16.dp),
    verticalArrangement = Arrangement.spacedBy(14.dp),
) {
    IconBadge(R.drawable.ic_notifications, filled = true, size = 52.dp)
    Text(stringResource(R.string.push_prompt_title), Modifier.semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.headlineSmall)
    Text(stringResource(R.string.push_intro), color = Km.Text, style = MaterialTheme.typography.bodyLarge)
    Text(stringResource(R.string.push_change_later), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
    PrimaryButton(stringResource(R.string.push_enable), onEnable)
    LinkButton(stringResource(R.string.push_not_now), onDismiss, Modifier.fillMaxWidth())
}
