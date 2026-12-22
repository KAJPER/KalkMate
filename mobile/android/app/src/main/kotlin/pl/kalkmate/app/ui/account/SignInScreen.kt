package pl.kalkmate.app.ui.account

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.foundation.BorderStroke
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountException
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

enum class SignInMode { SignIn, Register, Forgot }

data class SignInState(
    val mode: SignInMode = SignInMode.SignIn,
    val busy: Boolean = false,
    val error: AccountException? = null,
    /** Komunikat po udanej akcji (np. „sprawdź skrzynkę”). */
    val info: String? = null,
    val googleFailed: Boolean = false,
    val google: Boolean = false,
    val expired: Boolean = false,
)

class SignInActions(
    val mode: (SignInMode) -> Unit = {},
    val signIn: (email: String, password: String) -> Unit = { _, _ -> },
    val register: (email: String, password: String, name: String, marketing: Boolean) -> Unit = { _, _, _, _ -> },
    val forgot: (email: String) -> Unit = {},
    val resend: (email: String) -> Unit = {},
    val google: () -> Unit = {},
    val privacy: () -> Unit = {},
)

/** Logowanie do konta KalkMate, zakładanie konta i reset hasła. Konto jest dobrowolne. */
@Composable
fun SignInScreen(s: SignInState, a: SignInActions, initialEmail: String = "") {
    var email by rememberSaveable { mutableStateOf(initialEmail) }
    var name by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") } // hasło nigdy nie trafia do zapisanego stanu
    var marketing by rememberSaveable { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val valid = email.trim().let { it.contains('@') && it.contains('.') } && when (s.mode) {
        SignInMode.SignIn -> password.isNotEmpty()
        SignInMode.Register -> password.length >= 8
        SignInMode.Forgot -> true
    }
    val submit = {
        if (valid && !s.busy) {
            focus.clearFocus()
            when (s.mode) {
                SignInMode.SignIn -> a.signIn(email, password)
                SignInMode.Register -> a.register(email, password, name, marketing)
                SignInMode.Forgot -> a.forgot(email)
            }
        }
    }
    KmScaffold(null, null, spacing = 12.dp) {
        item {
            Column(Modifier.statusBarsPadding().padding(top = 20.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                KalkMateMark(56.dp)
                Text(
                    stringResource(when (s.mode) { SignInMode.SignIn -> R.string.acc_title; SignInMode.Register -> R.string.acc_register; SignInMode.Forgot -> R.string.acc_reset_title }),
                    Modifier.padding(top = 8.dp).semantics { heading() }, color = Km.Text, style = MaterialTheme.typography.displaySmall,
                )
                Text(
                    stringResource(when (s.mode) { SignInMode.SignIn -> R.string.acc_intro; SignInMode.Register -> R.string.acc_register_intro; SignInMode.Forgot -> R.string.acc_reset_intro }),
                    color = Km.Muted, style = MaterialTheme.typography.bodyLarge,
                )
            }
        }
        if (s.expired && s.info == null && s.error == null) item { Banner(stringResource(R.string.acc_err_expired), icon = R.drawable.ic_lock) }
        s.info?.let { item { Banner(it, Km.Ok, R.drawable.ic_mail) } }
        if (s.googleFailed) item { Banner(stringResource(R.string.acc_err_google)) }
        s.error?.let { e ->
            item {
                Banner(accountError(e)) {
                    if ((e as? AccountException.Server)?.code == "email_not_verified") LinkButton(stringResource(R.string.acc_resend), { a.resend(email) })
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (s.mode == SignInMode.Register) {
                    KmField(name, { name = it.take(80) }, stringResource(R.string.acc_name_optional), contentType = ContentType.PersonFirstName, caps = KeyboardCapitalization.Words)
                }
                KmField(
                    email, { email = it }, stringResource(R.string.acc_email), keyboard = KeyboardType.Email,
                    ime = if (s.mode == SignInMode.Forgot) ImeAction.Send else ImeAction.Next, onIme = if (s.mode == SignInMode.Forgot) submit else null,
                    contentType = if (s.mode == SignInMode.Register) ContentType.NewUsername else ContentType.Username,
                )
                if (s.mode != SignInMode.Forgot) {
                    KmField(
                        password, { password = it }, stringResource(if (s.mode == SignInMode.Register) R.string.acc_password_new else R.string.acc_password),
                        secret = true, keyboard = KeyboardType.Password, ime = ImeAction.Go, onIme = submit,
                        contentType = if (s.mode == SignInMode.Register) ContentType.NewPassword else ContentType.Password,
                    )
                }
            }
        }
        if (s.mode == SignInMode.Register) item { KmGroup { ToggleRow(stringResource(R.string.acc_marketing), marketing, { marketing = it }) } }
        item {
            PrimaryButton(
                stringResource(when (s.mode) { SignInMode.SignIn -> R.string.acc_sign_in; SignInMode.Register -> R.string.acc_register; SignInMode.Forgot -> R.string.acc_send_link }),
                submit, enabled = valid, busy = s.busy,
            )
        }
        item {
            if (s.mode == SignInMode.SignIn) {
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    LinkButton(stringResource(R.string.acc_forgot), { a.mode(SignInMode.Forgot) })
                    LinkButton(stringResource(R.string.acc_register), { a.mode(SignInMode.Register) })
                }
            } else {
                LinkButton(stringResource(R.string.acc_have_account), { a.mode(SignInMode.SignIn) })
            }
        }
        if (s.google && s.mode != SignInMode.Forgot) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    HorizontalDivider(Modifier.weight(1f), color = Km.Line)
                    Text(stringResource(R.string.acc_or), color = Km.Muted, style = MaterialTheme.typography.bodySmall)
                    HorizontalDivider(Modifier.weight(1f), color = Km.Line)
                }
            }
            item { GoogleButton(a.google, !s.busy) }
        }
        item {
            Column(Modifier.padding(top = 8.dp)) {
                Text(stringResource(R.string.acc_optional), color = Km.Muted, style = MaterialTheme.typography.bodySmall)
                LinkButton(stringResource(R.string.about_privacy_link), a.privacy, icon = R.drawable.ic_description)
            }
        }
    }
}

/** Przycisk Google wg wytycznych marki: neutralny, z wielobarwnym „G”. */
@Composable
private fun GoogleButton(onClick: () -> Unit, enabled: Boolean) {
    val dark = Km.colors.dark
    OutlinedButton(
        onClick, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled, RoundedCornerShape(KmRadius.Control),
        ButtonDefaults.outlinedButtonColors(containerColor = if (dark) Color(0xFF131314) else Color.White, contentColor = if (dark) Color(0xFFE3E3E3) else Color(0xFF1F1F1F)),
        border = BorderStroke(1.dp, if (dark) Color(0xFF8E918F) else Color(0xFF747775)),
    ) {
        Image(painterResource(R.drawable.ic_google), null, Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        Text(stringResource(R.string.acc_google), style = MaterialTheme.typography.labelLarge)
    }
}
