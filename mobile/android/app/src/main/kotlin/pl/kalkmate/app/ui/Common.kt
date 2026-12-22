package pl.kalkmate.app.ui

import android.content.res.Resources
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.theme.*

/** Wspólny pasek komunikatów (snackbar) — ustawiany w korzeniu UI. */
val LocalSnackbar = staticCompositionLocalOf { SnackbarHostState() }

/**
 * Wspólny układ ekranu: nagłówek z tytułem szeryfowym (zawija się przy dużej czcionce zamiast ucinać)
 * i przewijana lista. `onBack == null` — ekran główny zakładki, z większym tytułem.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KmScaffold(
    title: String?,
    onBack: (() -> Unit)?,
    busy: Boolean = false,
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    spacing: Dp = 14.dp,
    content: LazyListScope.() -> Unit,
) {
    Scaffold(
        modifier = Modifier.imePadding(),
        containerColor = Km.Bg,
        contentWindowInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout),
        topBar = { if (title != null || onBack != null) KmTopBar(title.orEmpty(), onBack, busy, actions) },
        snackbarHost = { SnackbarHost(LocalSnackbar.current) },
    ) { pad ->
        val dir = LocalLayoutDirection.current
        val list = @Composable {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = 16.dp + pad.calculateStartPadding(dir), end = 16.dp + pad.calculateEndPadding(dir),
                    top = 8.dp, bottom = 24.dp + pad.calculateBottomPadding(),
                ),
                verticalArrangement = Arrangement.spacedBy(spacing),
                content = content,
            )
        }
        Box(Modifier.fillMaxSize().padding(top = pad.calculateTopPadding())) {
            if (onRefresh != null) PullToRefreshBox(refreshing, onRefresh, Modifier.fillMaxSize()) { list() } else list()
        }
    }
}

@Composable
private fun KmTopBar(title: String, onBack: (() -> Unit)?, busy: Boolean, actions: @Composable RowScope.() -> Unit) {
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
            .heightIn(min = 60.dp).padding(start = if (onBack != null) 4.dp else 20.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) IconButton(onClick = onBack) { KmIcon(R.drawable.ic_arrow_back, stringResource(R.string.back), tint = Km.Text) }
        Text(
            title, Modifier.weight(1f).padding(start = if (onBack != null) 4.dp else 0.dp).semantics { heading() }, color = Km.Text,
            style = if (onBack == null) MaterialTheme.typography.headlineLarge else MaterialTheme.typography.headlineSmall,
        )
        if (busy) CircularProgressIndicator(Modifier.padding(horizontal = 12.dp).size(20.dp), color = Km.Accent, strokeWidth = 2.dp)
        actions()
    }
}

/** Przycisk główny: limonka z ciemnym tekstem. */
@Composable
fun PrimaryButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), enabled: Boolean = true,
    @DrawableRes icon: Int? = null, busy: Boolean = false,
) {
    Button(
        onClick, modifier = modifier.heightIn(min = 52.dp), enabled = enabled && !busy, shape = RoundedCornerShape(KmRadius.Control),
        colors = ButtonDefaults.buttonColors(
            containerColor = Km.Signal, contentColor = Km.Ink,
            disabledContainerColor = Km.Signal.copy(alpha = 0.40f), disabledContentColor = if (Km.colors.dark) Km.Text.copy(alpha = 0.75f) else Km.Ink.copy(alpha = 0.6f),
        ),
        contentPadding = PaddingValues(vertical = 14.dp, horizontal = 18.dp),
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = Km.Ink, strokeWidth = 2.5.dp)
        else ButtonContent(text, icon)
    }
}

/** Przycisk drugorzędny: wyższa powierzchnia i tekst akcentu. */
@Composable
fun SecondaryButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), enabled: Boolean = true,
    @DrawableRes icon: Int? = null, danger: Boolean = false,
) {
    Button(
        onClick, modifier = modifier.heightIn(min = 52.dp), enabled = enabled, shape = RoundedCornerShape(KmRadius.Control),
        colors = ButtonDefaults.buttonColors(
            containerColor = Km.CardHigh, contentColor = if (danger) Km.Danger else Km.Accent,
            disabledContainerColor = Km.CardHigh.copy(alpha = 0.6f), disabledContentColor = Km.Muted,
        ),
        contentPadding = PaddingValues(vertical = 14.dp, horizontal = 18.dp),
    ) { ButtonContent(text, icon) }
}

@Composable
private fun ButtonContent(text: String, @DrawableRes icon: Int?) {
    if (icon != null) {
        Icon(painterResource(icon), null, Modifier.size(20.dp))
        Spacer(Modifier.width(8.dp))
    }
    Text(text, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
}

/** Link/akcja tekstowa w kolorze akcentu. */
@Composable
fun LinkButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, @DrawableRes icon: Int? = null, color: Color = Km.Accent) {
    TextButton(onClick, modifier.heightIn(min = 48.dp), colors = ButtonDefaults.textButtonColors(contentColor = color), contentPadding = PaddingValues(horizontal = 8.dp)) {
        ButtonContent(text, icon)
    }
}

@Composable
fun Loading() {
    Row(Modifier.fillMaxWidth().padding(32.dp), horizontalArrangement = Arrangement.Center) { CircularProgressIndicator(color = Km.Accent) }
}

/** Pole formularza w stylu marki; hasła mają przycisk „pokaż”. */
@Composable
fun KmField(
    value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier,
    secret: Boolean = false, keyboard: KeyboardType = KeyboardType.Text, ime: ImeAction = ImeAction.Next,
    onIme: (() -> Unit)? = null, singleLine: Boolean = true, minLines: Int = 1, error: String? = null, contentType: ContentType? = null,
    caps: KeyboardCapitalization = KeyboardCapitalization.None, mono: Boolean = false,
) {
    var visible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value, onChange, modifier.fillMaxWidth().then(if (contentType != null) Modifier.semantics { this.contentType = contentType } else Modifier),
        label = { Text(label) }, singleLine = singleLine, minLines = minLines, shape = RoundedCornerShape(KmRadius.Control),
        isError = error != null, supportingText = error?.let { { Text(it) } },
        textStyle = MaterialTheme.typography.bodyLarge.let { if (mono) it.copy(fontFamily = KmMono) else it },
        visualTransformation = if (secret && !visible) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(caps, autoCorrectEnabled = if (secret || keyboard != KeyboardType.Text) false else null, keyboardType = keyboard, imeAction = ime),
        keyboardActions = KeyboardActions(onAny = { if (onIme != null) onIme() else defaultKeyboardAction(ime) }),
        trailingIcon = if (secret) {
            {
                IconButton({ visible = !visible }) {
                    KmIcon(if (visible) R.drawable.ic_visibility_off else R.drawable.ic_visibility, stringResource(if (visible) R.string.password_hide else R.string.password_show))
                }
            }
        } else null,
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = Km.Card, unfocusedContainerColor = Km.Card, errorContainerColor = Km.Card, disabledContainerColor = Km.Card,
            focusedBorderColor = Km.Accent, unfocusedBorderColor = Km.Line, focusedLabelColor = Km.Accent, unfocusedLabelColor = Km.Muted,
            focusedTextColor = Km.Text, unfocusedTextColor = Km.Text, cursorColor = Km.Accent,
        ),
    )
}

/** Segmenty (np. Historia / Notatki / Sprawdziany): zaznaczony = limonka z ciemnym tekstem. */
@Composable
fun Segments(items: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    val shape = RoundedCornerShape(KmRadius.Control)
    // Przy dużej czcionce etykiety nie mieszczą się obok siebie — segmenty jeden pod drugim.
    val cell = @Composable { i: Int, m: Modifier ->
        val sel = i == selected
        Box(
            m.clip(RoundedCornerShape(10.dp)).background(if (sel) Km.Signal else Color.Transparent)
                .selectable(sel, role = Role.Tab) { onSelect(i) }.heightIn(min = 44.dp).padding(horizontal = 6.dp, vertical = 8.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(items[i], color = if (sel) Km.Ink else Km.Text, style = MaterialTheme.typography.titleSmall, fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium, textAlign = TextAlign.Center)
        }
    }
    val box = Modifier.fillMaxWidth().clip(shape).background(Km.CardHigh).padding(4.dp).selectableGroup()
    if (bigFont() && items.size > 2) Column(box) { items.indices.forEach { cell(it, Modifier.fillMaxWidth()) } }
    else Row(box, horizontalArrangement = Arrangement.spacedBy(4.dp)) { items.indices.forEach { cell(it, Modifier.weight(1f)) } }
}

/** Przełącznik w kolorach marki. */
@Composable
fun KmSwitch(checked: Boolean, onChange: ((Boolean) -> Unit)?, enabled: Boolean = true) = Switch(
    checked, onChange, enabled = enabled,
    colors = SwitchDefaults.colors(
        checkedTrackColor = Km.Signal, checkedThumbColor = Km.Ink, checkedBorderColor = if (Km.colors.dark) Km.Signal else Km.Accent,
        uncheckedTrackColor = Km.CardHigh, uncheckedThumbColor = Km.Muted, uncheckedBorderColor = Km.Muted,
    ),
)

/** Wiersz z przełącznikiem — klikalny w całości, jeden element dla TalkBack. */
@Composable
fun ToggleRow(title: String, checked: Boolean, onChange: (Boolean) -> Unit, subtitle: String? = null, @DrawableRes icon: Int? = null, enabled: Boolean = true) {
    Row(
        Modifier.fillMaxWidth().toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (icon != null) IconBadge(icon)
        Column(Modifier.weight(1f)) {
            Text(title, color = Km.Text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
            if (subtitle != null) Text(subtitle, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
        }
        KmSwitch(checked, null, enabled)
    }
}

/** Drobny tekst pod kartą. */
@Composable
fun Footnote(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier.padding(horizontal = 4.dp), color = Km.Muted, style = MaterialTheme.typography.bodySmall)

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
fun Para(text: String, muted: Boolean = true, modifier: Modifier = Modifier) {
    Text(text, modifier, color = if (muted) Km.Muted else Km.Text, style = MaterialTheme.typography.bodyMedium)
}

/** Lista kroków z numerami w kółkach signal. */
@Composable
fun Steps(items: List<String>) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        items.forEachIndexed { i, s ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(26.dp).clip(CircleShape).background(Km.Signal), contentAlignment = Alignment.Center) {
                    CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1f)) {
                        Text("${i + 1}", color = Km.Ink, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Text(s, Modifier.weight(1f).padding(top = 2.dp), color = Km.Text, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}
