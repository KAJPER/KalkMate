package pl.kalkmate.app.ui.account

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.toClipEntry
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import pl.kalkmate.app.KalkMateApp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.*
import pl.kalkmate.app.core.LinkState
import pl.kalkmate.app.push.PushSettingsRoute
import pl.kalkmate.app.ui.AppViewModel
import pl.kalkmate.app.ui.Screen
import pl.kalkmate.app.ui.UiMessage

/** Powiązanie ekranów konta (bezstanowych) z [AccountStore]. Zwraca false, gdy to nie ekran konta. */
@Suppress("ComposableNaming")
@Composable
fun AccountRoute(vm: AppViewModel, screen: Screen, back: () -> Unit): Boolean {
    val acc = vm.account
    val user by acc.user.collectAsStateWithLifecycle()
    val u = user
    if (screen == Screen.Account && u == null) { SignInRoute(vm); return true }
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    when (screen) {
        Screen.Account -> {
            val l = rememberLoader(vm, "home") { acc.reloadProfile(); acc.deviceList() }
            if (u != null) AccountHomeScreen(u, l.state, l::reload, vm::push)
        }
        Screen.Profile -> {
            var st by remember { mutableStateOf(Triple<AccountException?, Boolean, Boolean>(null, false, false)) }
            if (u != null) ProfileScreen(
                ProfileState(u, st.first, st.second, st.third), back,
                onSaveName = { n ->
                    scope.launch {
                        st = Triple(null, true, false)
                        st = Triple(attempt { acc.updateName(n) }, false, false)
                    }
                },
                // W zakresie ViewModelu — wylogowanie musi się dokończyć, choć ekran zniknie.
                onSignOut = { vm.launch { acc.signOut(); if (!acc.demo) GoogleSignIn.forget(ctx.applicationContext) } },
                onDelete = { pass ->
                    vm.launch {
                        st = Triple(null, false, true)
                        val e = attempt { acc.deleteAccount(pass) }
                        st = Triple(e, false, false)
                        if (e == null) { vm.message(UiMessage.Info(R.string.acc_deleted)); if (!acc.demo) GoogleSignIn.forget(ctx.applicationContext) }
                    }
                },
            )
        }
        Screen.Orders -> {
            val l = rememberLoader(vm, "orders") { acc.orders() }
            OrdersScreen(l.state, back, l::reload) { vm.push(Screen.Order(it.id)) }
        }
        is Screen.Order -> {
            val l = rememberLoader(vm, "orders") { acc.orders() }
            OrderDetailScreen(l.state, screen.id, back, l::reload) { ctx.openUrl(it) }
        }
        Screen.AccountDevices -> AccountDevicesRoute(vm, acc, u, back)
        Screen.Tokens -> {
            val l = rememberLoader(vm, "tokens") { acc.tokensInfo() }
            TokensScreen(l.state, u?.tokenBalance ?: 0, back, l::reload)
        }
        Screen.Solves -> {
            val l = rememberLoader(vm, "solves") { acc.solves() }
            var more by remember { mutableStateOf(false) }
            SolvesScreen(l.state, more, back, l::reload, onMore = {
                val cur = l.state.value
                val next = cur?.nextBefore
                if (next != null && !more) scope.launch {
                    more = true
                    val e = attempt {
                        val p = acc.solves(next)
                        l.set(SolvesPage((cur.items + p.items).distinctBy { it.id }, p.nextBefore))
                    }
                    if (e != null) l.fail(e)
                    more = false
                }
            }) { vm.push(Screen.Solve(it)) }
        }
        is Screen.Solve -> screen.solve.let { SolveDetailScreen(it.question, it.answer, it.isPhoto, AccountFormat.date(it.createdAt, time = true), back) }
        Screen.AccountNotes -> {
            val l = rememberLoader(vm, "notes") { AccountNotesData(acc.notes(), acc.tests()) }
            AccountNotesScreen(l.state, back, l::reload) { vm.push(Screen.AccountNoteDetail(it)) }
        }
        is Screen.AccountNoteDetail -> screen.note.let { TextDetailScreen(it.title, it.content, it.updatedAt?.ms?.let { _ -> AccountFormat.date(it.updatedAt) }, back) }
        Screen.Referral -> {
            val l = rememberLoader(vm, "referral") { acc.referral() }
            val clip = LocalClipboard.current
            val res = LocalResources.current
            ReferralScreen(l.state, back, l::reload, onCopy = { code ->
                scope.launch {
                    clip.setClipEntry(ClipData.newPlainText("KalkMate", code).toClipEntry())
                    // Od Androida 13 system sam pokazuje potwierdzenie skopiowania.
                    if (Build.VERSION.SDK_INT < 33) vm.message(UiMessage.Info(R.string.copied))
                }
            }, onShare = { code, url, pct -> ctx.shareText(res.getString(R.string.ref_message, code, pct) + "\n" + url) })
        }
        Screen.Affiliate -> {
            val l = rememberLoader(vm, "affiliate") { acc.affiliate() }
            var st by remember { mutableStateOf(AffiliateState(l.state)) }
            AffiliateScreen(st.copy(load = l.state), back, l::reload, onShare = { _, url -> ctx.shareText(url) }, onRedeemOpen = { st = st.copy(redeem = it, error = null) }) { kind, cents, iban, holder, adult ->
                scope.launch {
                    st = st.copy(busy = true, error = null)
                    val e = attempt { acc.redeemAffiliate(kind, cents, iban, holder, adult) }
                    st = st.copy(busy = false, error = e, redeem = if (e == null) null else kind)
                    if (e == null) { vm.message(UiMessage.Info(R.string.aff_submitted)); l.reload() }
                }
            }
        }
        Screen.PushPrefs -> PushSettingsRoute(vm.push, back)
        Screen.EmailPrefs -> {
            val l = rememberLoader(vm, "prefs") { acc.notificationPrefs() }
            var saving by remember { mutableStateOf(false) }
            val save = { m: Boolean?, a: Boolean? ->
                scope.launch {
                    saving = true
                    attempt { l.set(acc.setNotificationPrefs(m, a)) }?.let(l::fail)
                    saving = false
                }
                Unit
            }
            EmailPrefsScreen(l.state, saving, back, l::reload, { save(it, null) }, { save(null, it) })
        }
        else -> return false
    }
    return true
}

/** Wykonuje akcję konta; zwraca błąd albo null po sukcesie. */
suspend fun attempt(block: suspend () -> Unit): AccountException? = try { block(); null } catch (e: AccountException) { e }

@Composable
private fun AccountDevicesRoute(vm: AppViewModel, acc: AccountStore, u: AccountUser?, back: () -> Unit) {
    val link by vm.conn.state.collectAsStateWithLifecycle()
    val session = (link as? LinkState.Connected)?.session
    val scope = rememberCoroutineScope()
    val l = rememberLoader(vm, "devices") { acc.deviceList() }
    var busy by remember { mutableStateOf(false) }
    var assigning by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<AccountException?>(null) }
    AccountDevicesScreen(
        AccountDevicesState(l.state, session?.hello?.dev, session?.hello?.name, u?.email.orEmpty(), busy, err, assigning), back, l::reload,
        onUnassign = { d -> scope.launch { busy = true; attempt { acc.unassignDevice(d.deviceId) }?.let(l::fail) ?: l.reload(); busy = false } },
        onAssignOpen = { assigning = it; err = null },
        onAssign = { code ->
            scope.launch {
                busy = true
                err = attempt { acc.assignDevice(session?.hello?.dev ?: return@attempt, code) }
                if (err == null) { assigning = false; vm.afterAssigned(); l.reload() }
                busy = false
            }
        },
    )
}

@Composable
private fun SignInRoute(vm: AppViewModel) {
    val acc = vm.account
    val ctx = LocalContext.current
    val res = LocalResources.current
    val activity = LocalActivity.current
    val google = (ctx.applicationContext as KalkMateApp).graph.google
    val expired by acc.expired.collectAsStateWithLifecycle()
    var mode by rememberSaveable { mutableStateOf(SignInMode.SignIn) }
    var info by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<AccountException?>(null) }
    var googleFailed by remember { mutableStateOf(false) }
    val action = { block: suspend () -> Unit ->
        // Zakres ViewModelu: obrót ekranu nie przerywa logowania.
        vm.launch { busy = true; error = null; info = null; googleFailed = false; error = attempt(block); busy = false }
        Unit
    }
    SignInScreen(
        SignInState(mode, busy, error, info, googleFailed, acc.demo || google.available, expired),
        SignInActions(
            mode = { mode = it; error = null; info = null; googleFailed = false },
            signIn = { e, p -> action { acc.signIn(e, p) } },
            register = { e, p, n, m -> action { acc.register(e, p, n, m); info = res.getString(R.string.acc_check_mail, e.trim()); mode = SignInMode.SignIn } },
            forgot = { e -> action { acc.forgotPassword(e); info = res.getString(R.string.acc_reset_sent); mode = SignInMode.SignIn } },
            resend = { e -> action { acc.resendVerification(e); info = res.getString(R.string.acc_resent, e.trim()) } },
            google = {
                action {
                    if (acc.demo) acc.signInWithGoogle("demo", "demo")
                    else try {
                        google.request(activity ?: return@action)?.let { acc.signInWithGoogle(it.idToken, it.nonce) }
                    } catch (_: GoogleSignIn.Failed) { googleFailed = true }
                }
            },
            privacy = { ctx.openUrl(res.getString(R.string.privacy_url)) },
        ),
    )
}

fun Context.openUrl(url: String) {
    try { startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) } catch (_: ActivityNotFoundException) { }
}

private fun Context.shareText(text: String) =
    startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
