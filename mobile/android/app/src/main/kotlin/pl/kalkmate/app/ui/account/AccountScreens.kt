package pl.kalkmate.app.ui.account

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountException
import pl.kalkmate.app.account.AccountFormat
import pl.kalkmate.app.account.AccountUser
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

/** Zakładka „Konto”: profil, saldo tokenów i sekcje danych konta. */
@Composable
fun AccountHomeScreen(u: AccountUser, load: Load<*>, onRefresh: () -> Unit, onOpen: (Screen) -> Unit) {
    KmScaffold(stringResource(R.string.tab_account), null, refreshing = load.loading && load.value != null, onRefresh = onRefresh) {
        load.error?.let { if (it !is AccountException.Unauthorized) item { Banner(accountError(it)) { LinkButton(stringResource(R.string.retry), onRefresh) } } }
        item {
            KmCard(onClick = { onOpen(Screen.Profile) }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Avatar(u.name ?: u.email)
                    Column(Modifier.weight(1f)) {
                        Text(u.name ?: u.email.ifEmpty { stringResource(R.string.acc_title) }, color = Km.Text, style = MaterialTheme.typography.titleLarge)
                        if (u.name != null) Text(u.email, color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                    }
                    Chevron()
                }
            }
        }
        item { TokenBalanceCard(u.tokenBalance, onClick = { onOpen(Screen.Tokens) }) }
        item {
            Section(R.string.acc_sec_shop) {
                KmRow(stringResource(R.string.acc_orders), R.drawable.ic_inventory_2, onClick = { onOpen(Screen.Orders) })
                RowDivider()
                KmRow(stringResource(R.string.acc_devices), R.drawable.ic_calculate, onClick = { onOpen(Screen.AccountDevices) })
            }
        }
        item {
            Section(R.string.acc_sec_learn) {
                KmRow(stringResource(R.string.acc_solves), R.drawable.ic_history, onClick = { onOpen(Screen.Solves) })
                RowDivider()
                KmRow(stringResource(R.string.acc_notes), R.drawable.ic_description, onClick = { onOpen(Screen.AccountNotes) })
            }
        }
        item {
            Section(R.string.acc_sec_refer) {
                KmRow(stringResource(R.string.acc_referral), R.drawable.ic_card_giftcard, onClick = { onOpen(Screen.Referral) })
                if (u.isAffiliate) {
                    RowDivider()
                    KmRow(stringResource(R.string.acc_affiliate), R.drawable.ic_groups, onClick = { onOpen(Screen.Affiliate) })
                }
            }
        }
        item {
            Section(R.string.acc_sec_settings) {
                KmRow(stringResource(R.string.push_title), R.drawable.ic_notifications, onClick = { onOpen(Screen.PushPrefs) })
                RowDivider()
                KmRow(stringResource(R.string.acc_email_prefs), R.drawable.ic_mail, onClick = { onOpen(Screen.EmailPrefs) })
                RowDivider()
                KmRow(stringResource(R.string.acc_profile), R.drawable.ic_badge, onClick = { onOpen(Screen.Profile) })
            }
        }
    }
}

/** Nagłówek sekcji i karta z wierszami. */
@Composable
fun Section(title: Int, content: @Composable ColumnScope.() -> Unit) =
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionLabel(stringResource(title))
        KmGroup(content = content)
    }

/** Inicjały na limonkowym kółku. */
@Composable
fun Avatar(name: String, side: Dp = 52.dp) {
    val words = name.substringBefore('@').split(' ', '.').filter { it.isNotBlank() }
    val initials = words.take(if (name.contains(' ')) 2 else 1).joinToString("") { it.first().uppercase() }.ifEmpty { "K" }
    Box(Modifier.size(side).clip(CircleShape).background(Km.Signal).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1f)) {
            Text(initials, color = Km.Ink, style = MaterialTheme.typography.headlineSmall)
        }
    }
}

/** Saldo tokenów AI — ciemna karta-bohater z limonkową poświatą. Bez zakupu ani odnośników do sklepu. */
@Composable
fun TokenBalanceCard(balance: Long, estimatedTasks: Long? = null, low: Boolean = false, onClick: (() -> Unit)? = null) {
    HeroCard(onClick = onClick) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Eyebrow(stringResource(R.string.acc_balance), Modifier.weight(1f))
                KmIcon(R.drawable.ic_auto_awesome, null, tint = Km.Accent, size = 22.dp)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(AccountFormat.tokens(balance), Modifier.weight(1f), color = Km.Text, style = heroNumber())
                if (onClick != null) Chevron()
            }
            if (estimatedTasks != null) Para(stringResource(R.string.acc_estimated, AccountFormat.tokens(estimatedTasks)))
            if (low) Pill(stringResource(R.string.acc_low_tokens), Km.Warn, icon = R.drawable.ic_warning)
        }
    }
}

@Composable
fun heroNumber() = MaterialTheme.typography.displaySmall.copy(
    fontFamily = androidx.compose.ui.text.font.FontFamily.SansSerif, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
    fontSize = if (bigFont()) 28.sp else 40.sp, lineHeight = if (bigFont()) 34.sp else 46.sp, fontFeatureSettings = "tnum",
)

data class ProfileState(val user: AccountUser, val error: AccountException? = null, val savingName: Boolean = false, val deleting: Boolean = false)

/** Profil, sposoby logowania, wylogowanie i usunięcie konta. */
@Composable
fun ProfileScreen(s: ProfileState, onBack: () -> Unit, onSaveName: (String) -> Unit, onSignOut: () -> Unit, onDelete: (password: String?) -> Unit) {
    val u = s.user
    var name by remember(u.name) { mutableStateOf(u.name ?: "") }
    var confirm by remember { mutableStateOf(false) }
    var password by remember { mutableStateOf("") }
    KmScaffold(stringResource(R.string.acc_profile), onBack, busy = s.savingName) {
        s.error?.let { item { Banner(accountError(it)) } }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.acc_sec_profile))
                KmCard {
                    KmField(
                        name, { name = it.take(80) }, stringResource(R.string.acc_name), ime = ImeAction.Done, onIme = { onSaveName(name) },
                        contentType = ContentType.PersonFirstName, caps = KeyboardCapitalization.Words,
                    )
                    if (name.trim() != (u.name ?: "")) SecondaryButton(stringResource(R.string.save), { onSaveName(name) }, enabled = !s.savingName)
                    InfoRow(stringResource(R.string.acc_email), u.email)
                    InfoRow(
                        stringResource(R.string.acc_email_status), stringResource(if (u.emailVerified) R.string.acc_verified else R.string.acc_unverified),
                        if (u.emailVerified) Km.Ok else Km.Warn,
                    )
                    if (u.createdAt?.ms != null) InfoRow(stringResource(R.string.acc_since), AccountFormat.date(u.createdAt))
                }
            }
        }
        item {
            Section(R.string.acc_sec_methods) {
                val rows = buildList {
                    if (u.hasPassword) add(R.string.acc_method_password to R.drawable.ic_key)
                    if ("google" in u.providers) add(R.string.acc_method_google to R.drawable.ic_language)
                    if ("apple" in u.providers) add(R.string.acc_method_apple to R.drawable.ic_smartphone)
                }
                rows.forEachIndexed { i, (t, ic) -> if (i > 0) RowDivider(); KmRow(stringResource(t), ic) }
            }
        }
        if (u.privateRelayEmail) item { Footnote(stringResource(R.string.acc_relay_hint)) }
        item { SecondaryButton(stringResource(R.string.acc_sign_out), onSignOut, icon = R.drawable.ic_logout) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(stringResource(R.string.acc_delete), { password = ""; confirm = true }, enabled = !s.deleting, icon = R.drawable.ic_delete, danger = true)
                Footnote(stringResource(R.string.acc_delete_info))
            }
        }
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false }, containerColor = Km.Card,
            icon = { KmIcon(R.drawable.ic_warning, null, tint = Km.Danger) },
            title = { Text(stringResource(R.string.acc_delete_q)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(if (u.hasPassword) R.string.acc_delete_password else R.string.acc_delete_irreversible))
                    if (u.hasPassword) KmField(password, { password = it }, stringResource(R.string.acc_password), secret = true, keyboard = KeyboardType.Password, ime = ImeAction.Done, onIme = {})
                }
            },
            confirmButton = {
                TextButton({ confirm = false; onDelete(if (u.hasPassword) password else null) }, enabled = !u.hasPassword || password.isNotEmpty()) {
                    Text(stringResource(R.string.acc_delete_forever), color = if (u.hasPassword && password.isEmpty()) Km.Muted else Km.Danger)
                }
            },
            dismissButton = { TextButton({ confirm = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}
