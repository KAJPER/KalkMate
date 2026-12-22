package pl.kalkmate.app

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import pl.kalkmate.app.account.*
import pl.kalkmate.app.core.KnownCalculator
import pl.kalkmate.app.push.*
import pl.kalkmate.app.ui.BottomBar
import pl.kalkmate.app.ui.Tab
import pl.kalkmate.app.ui.account.*
import pl.kalkmate.app.ui.screens.*
import pl.kalkmate.app.ui.theme.KalkMateTheme
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.LocalReduceMotion
import pl.kalkmate.proto.*
import pl.kalkmate.proto.sim.DemoCalculator

/**
 * Zrzuty wszystkich ekranów na danych przykładowych: kalkulator z emulatora [DemoCalculator], konto z
 * [DemoAccountTransport]. Każdy ekran w ciemnym i jasnym motywie, wybrane także z dużą czcionką.
 * `./gradlew :app:recordRoborazziDebug` → app/build/outputs/roborazzi (pliki PNG)
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "pl-w411dp-h891dp-night-xxhdpi")
class ScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val demo = DemoCalculator(
        object : FrameLink {
            override suspend fun sendCtrl(frame: ByteArray) = Unit
            override suspend fun sendData(frame: ByteArray) = Unit
            override val maxPayload = 498
        },
        CoroutineScope(Job()),
    )
    private val account = AccountStore(AccountApi(DemoAccountTransport(0)), DemoAccountTransport.storage, CoroutineScope(Job()), demo = true)
    private fun <T> data(block: suspend AccountStore.() -> T): Load<T> = runBlocking { Load(account.block()) }
    private val user get() = runBlocking { account.reloadProfile(); account.user.value!! }

    /**
     * Jeden ekran = plik `nazwa.png` (ciemny) i `nazwa_jasny.png`; [big] dodaje `nazwa_duza_czcionka.png` (×1,6).
     * [dialog] otwiera okno dialogowe — zdjęcie pokazuje samo okno.
     */
    private fun shot(name: String, tab: Tab? = null, big: Boolean = false, light: Boolean = true, dialog: (() -> Unit)? = null, field: Boolean = dialog != null, content: @Composable () -> Unit) {
        var dark by mutableStateOf(true)
        var scale by mutableFloatStateOf(1f)
        // Okna z polem tekstowym: migający kursor nie pozwala czekać na bezczynność — zegar przesuwamy sami.
        if (field) compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            val c = Configuration(LocalConfiguration.current).apply { fontScale = scale }
            CompositionLocalProvider(LocalDensity provides Density(d.density, scale), LocalConfiguration provides c) {
                KalkMateTheme(dark) {
                    CompositionLocalProvider(LocalReduceMotion provides true) {
                        Column(Modifier.fillMaxSize().background(Km.Bg)) {
                            Box(Modifier.weight(1f)) { content() }
                            if (tab != null) BottomBar(tab) {}
                        }
                    }
                }
            }
        }
        dialog?.invoke()
        if (field) compose.mainClock.advanceTimeBy(1_000)
        fun take(suffix: String) {
            if (field) compose.mainClock.advanceTimeBy(1_000) else compose.waitForIdle()
            compose.onAllNodes(isRoot())[if (dialog != null) 1 else 0].captureRoboImage("build/outputs/roborazzi/$name$suffix.png")
        }
        take("")
        if (light) { dark = false; take("_jasny") }
        if (big) { dark = true; scale = 1.6f; take("_duza_czcionka") }
    }

    // ---------- start i parowanie ----------

    @Test fun s01_welcome() = shot("01_powitanie", big = true) { WelcomeScreen(null, {}, {}, {}, {}) }

    @Config(qualifiers = "en-w411dp-h891dp-night-xxhdpi")
    @Test fun s01_welcomeEn() = shot("01_powitanie_en", light = false) { WelcomeScreen(null, {}, {}, {}, {}) }

    private val known = listOf(KnownCalculator("AA:BB", "KalkMate-3B94", "68FE71E43B94"))

    @Test fun s02_devices() = shot("02_kalkulatory", Tab.Calculator) { DevicesScreen(DevicesState(known), {}, {}, {}, {}) }

    @Test fun s02_connecting() = shot("02_laczenie", Tab.Calculator, light = false) { DevicesScreen(DevicesState(known, "KalkMate-3B94" to "services"), {}, {}, {}, {}) }

    private fun pair(name: String, step: PairStep, big: Boolean = false, s: PairState = PairState(true, true, true, listOf(FoundItem("1", "KalkMate-3B94", -52)), step, "KalkMate-3B94", "bond")) =
        shot(name, big = big) { PairScreen(s, {}, {}, {}, {}, {}, {}, {}) }

    @Test fun s03_pair1() = pair("03_parowanie_1_przygotuj", PairStep.Prepare)
    @Test fun s03_pair2() = pair("03_parowanie_2_wybierz", PairStep.Pick)
    @Test fun s03_pair3() = pair("03_parowanie_3_kod", PairStep.Code, big = true)
    @Test fun s03_pair4() = pair("03_parowanie_4_gotowe", PairStep.Done)
    @Test fun s03_pairError() = pair("03_parowanie_blad", PairStep.Pick, s = PairState(true, true, false, emptyList(), PairStep.Pick, error = "E_BOND" to null))
    @Test fun s03_pairPerm() = pair("03_parowanie_uprawnienia", PairStep.Pick, s = PairState(false, true, false, emptyList(), PairStep.Pick))

    // ---------- kalkulator ----------

    private fun dash(locked: Boolean) = DashState(
        name = "KalkMate-3B94", deviceId = demo.deviceId, fw = demo.fw, demo = true, locked = locked,
        status = Status(
            demo.fw, "stable", "menu", 1200, demo.battery, QueueInfo(if (locked) 0 else 1, 3),
            if (locked) null else WifiStatus(2, false), if (locked) null else demo.account,
        ),
        tunnel = TunnelStats(0, 3, 412_000, 38_000),
        solve = SolveEvt("waiting", "ble", "a1b2c3d4e5f60718"),
        phoneOnline = true, caps = Caps.PHONE, canRemember = true, hasStoredCode = false,
        account = AppAccount(true, "kasia@example.com", true), newVersion = "3.0.1",
    )

    @Test fun s04_dashboardLocked() = shot("04_pulpit_zablokowany", Tab.Calculator) { DashboardScreen(dash(true), DashActions()) }
    @Test fun s04_dashboard() = shot("04_pulpit", Tab.Calculator, big = true) { DashboardScreen(dash(false), DashActions()) }

    @Config(qualifiers = "pl-w411dp-h1500dp-night-xxhdpi")
    @Test fun s04_dashboardFull() = shot("04_pulpit_calosc", Tab.Calculator) { DashboardScreen(dash(false), DashActions()) }

    @Config(qualifiers = "en-w411dp-h891dp-night-xxhdpi")
    @Test fun s04_dashboardEn() = shot("04_pulpit_en", Tab.Calculator, light = false) { DashboardScreen(dash(false), DashActions()) }

    @Config(qualifiers = "pl-w411dp-h1500dp-night-xxhdpi")
    @Test fun s05_settings() = shot("05_ustawienia_kalkulatora", big = true) { SettingsScreen(SettingsState(demo.settings, DemoCalculator.LANGS, demo.ble), {}, {}, { _, _ -> }) }

    @Test fun s05_settingsHome() = shot("05_ustawienia", Tab.Settings) { SettingsHomeScreen(true, false, {}, {}) }
    @Test fun s05_settingsHomeOff() = shot("05_ustawienia_bez_polaczenia", Tab.Settings, light = false) { SettingsHomeScreen(false, false, {}, {}) }

    @Test fun s06_wifi() = shot("06_wifi", big = true) { WifiScreen(WifiState(WifiList(demo.wifi, 8), demo.scanList, false), {}, {}, { _, _, _ -> }, {}) }

    private fun notebook(seg: Int) = NotebookState(
        seg,
        HistList(demo.history.mapIndexed { i, h -> HistItem(i, DemoCalculator.truncUtf8(h.q, 80), h.q.length, h.a.length, h.upS) }),
        demo.history.mapIndexed { i, h -> i to h.a.take(240) }.toMap(),
        NoteList(demo.notes.mapIndexed { i, n -> NoteItem(i, n.i, n.t, n.c.length) }, 612, 61440, 50, true),
        TestList(demo.tests.mapIndexed { i, t -> TestItem(i, t.t, t.c.length) }),
        signedIn = true,
    )

    @Test fun s07_history() = shot("07_zeszyt_historia", Tab.Notebook, big = true) { NotebookScreen(notebook(0), NotebookActions()) }
    @Test fun s07_historyNoCalc() = shot("07_zeszyt_bez_polaczenia", Tab.Notebook) { NotebookScreen(NotebookState(ready = false, connected = false), NotebookActions()) }
    @Test fun s08_historyDetail() = shot("08_rozwiazanie", big = true) { demo.history[0].let { SolveDetailScreen(it.q, it.a, it.q == PHOTO_QUESTION, null) {} } }

    @Test fun s08_formulas() = shot("08_wzory") {
        SolveDetailScreen(
            "Oblicz pierwiastki równania \$x^2 - 5x + 6 = 0\$ oraz wartość \$\\frac{a^2-b^2}{a+b}\$.",
            "Wyróżnik: \$\\Delta = b^2 - 4ac = 25 - 24 = 1\$.\n\n\$\$x_{1,2} = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} = \\frac{5 \\pm 1}{2}\$\$\n\nZatem \$x_1 = 2\$, \$x_2 = 3\$.\n\nReakcja: CuSO4 + 2NaOH → Cu(OH)2 + Na2SO4\n\n\$\$E_k = \\frac{mv^2}{2} \\cdot \\sin^2 \\alpha\$\$\n\nPole: P = 12 cm^2, a stała h = 6,63 · 10^-34 J·s.",
            false, "19 grudnia 2026, 18:05",
        ) {}
    }

    @Test fun s09_notes() = shot("09_zeszyt_notatki", Tab.Notebook) { NotebookScreen(notebook(1), NotebookActions()) }
    @Test fun s09_tests() = shot("09_zeszyt_sprawdziany", Tab.Notebook, light = false) { NotebookScreen(notebook(2), NotebookActions()) }
    @Test fun s10_noteEdit() = shot("10_notatka_edycja") { NoteEditScreen(demo.notes[1], false, {}, { _, _ -> }) }

    private fun update(name: String, s: UpdateState, big: Boolean = false) = shot(name, big = big) { UpdateScreen(s, {}, {}, {}, {}, {}, {}) }
    private val ticket = FwTicket("3.0.1", "stable", false, "Poprawki stabilności BLE i Wi-Fi.", 1_712_345, "00", "c2ln", "demo://", 0, true)

    @Test fun s11_update() = update("11_aktualizacja_1_dostepna", UpdateState("3.0.0", false, true, ticket = ticket))
    @Test fun s11_updateDownload() = update("11_aktualizacja_2_pobieranie", UpdateState("3.0.0", false, true, ticket = ticket, download = 1_100_000L to 1_712_345L))
    @Test fun s12_updateConfirm() = update("12_aktualizacja_3_potwierdzenie", UpdateState("3.0.0", false, true, ready = FirmwareMeta("3.0.1", "stable", false, 1_712_345, "00", "c2ln"), install = OtaProgress.Confirm))
    @Test fun s12_updateInstall() = update("12_aktualizacja_4_instalacja", UpdateState("3.0.0", false, false, ready = FirmwareMeta("3.0.1", "stable", false, 1_712_345, "00", "c2ln"), install = OtaProgress.Sending(980_000, 1_712_345, 0)), big = true)
    @Test fun s12_updateDone() = update("12_aktualizacja_5_gotowe", UpdateState("3.0.1", false, true, done = "3.0.1"))

    @Test fun s13_security() = shot("13_kod_ai") { SecurityScreen(SecStep.Form, {}, { _, _ -> }, { _, _ -> }, true, {}) }
    @Test fun s13_securityWait() = shot("13_kod_ai_na_kalkulatorze") { SecurityScreen(SecStep.WaitingAiCode, {}, { _, _ -> }, { _, _ -> }, false, {}) }
    @Test fun s14_phones() = shot("14_telefony") { PhonesScreen(BondList(demo.bonds, 3), {}, { _, _ -> }, {}) }
    @Test fun s15_about() = shot("15_o_aplikacji") { AboutScreen("1.0.0", true, {}, {}, {}, {}) }

    // ---------- konto ----------

    @Test fun s20_signIn() = shot("20_logowanie", Tab.Account, big = true) { SignInScreen(SignInState(google = true), SignInActions()) }
    @Test fun s20_signInError() = shot("20_logowanie_blad", Tab.Account, light = false) {
        SignInScreen(SignInState(google = true, error = AccountException.Server(403, "email_not_verified", "")), SignInActions(), "kasia@example.com")
    }
    @Test fun s21_register() = shot("21_rejestracja", Tab.Account) { SignInScreen(SignInState(SignInMode.Register, google = true), SignInActions()) }
    @Test fun s21_reset() = shot("21_reset_hasla", Tab.Account) { SignInScreen(SignInState(SignInMode.Forgot), SignInActions()) }

    @Test fun s22_account() = shot("22_konto", Tab.Account, big = true) { AccountHomeScreen(user, Load(Unit), {}, {}) }

    @Config(qualifiers = "pl-w411dp-h1300dp-night-xxhdpi")
    @Test fun s22_accountFull() = shot("22_konto_calosc", Tab.Account) { AccountHomeScreen(user, Load(Unit), {}, {}) }

    @Config(qualifiers = "en-w411dp-h891dp-night-xxhdpi")
    @Test fun s22_accountEn() = shot("22_konto_en", Tab.Account, light = false) { AccountHomeScreen(user, Load(Unit), {}, {}) }

    @Test fun s23_orders() = shot("23_zamowienia") { OrdersScreen(data { orders() }, {}, {}, {}) }
    @Test fun s23_ordersOffline() = shot("23_zamowienia_offline", light = false) { OrdersScreen(Load(null, AccountException.Offline()), {}, {}, {}) }
    @Test fun s24_order() = data { orders() }.let { l -> shot("24_zamowienie", big = true) { OrderDetailScreen(l, l.value!!.first { it.tracking != null }.id, {}, {}, {}) } }
    @Test fun s25_tokens() = shot("25_tokeny", big = true) { TokensScreen(data { tokensInfo() }, 0, {}, {}) }
    @Test fun s26_devices() = shot("26_kalkulatory_konta") { AccountDevicesScreen(AccountDevicesState(data { deviceList() }, "AABBCCDDEEFF", "KalkMate-EEFF", "kasia@example.com"), {}, {}, {}, {}, {}) }
    @Test fun s27_solves() = shot("27_historia_konta") { SolvesScreen(data { solves() }, false, {}, {}, {}, {}) }
    @Test fun s27_solve() = shot("27_historia_konta_rozwiazanie") { data { solves() }.value!!.items.first().let { SolveDetailScreen(it.question, it.answer, it.isPhoto, AccountFormat.date(it.createdAt, time = true)) {} } }
    @Test fun s28_notes() = shot("28_notatki_konta") { AccountNotesScreen(data { AccountNotesData(notes(), tests()) }, {}, {}, {}) }
    @Test fun s28_note() = shot("28_notatka_konta") { data { notes() }.value!!.first().let { TextDetailScreen(it.title, it.content, AccountFormat.date(it.updatedAt)) {} } }
    @Test fun s29_referral() = shot("29_polecenia") { ReferralScreen(data { referral() }, {}, {}, {}) { _, _, _ -> } }

    @Config(qualifiers = "pl-w411dp-h1500dp-night-xxhdpi")
    @Test fun s30_affiliate() = shot("30_program_partnerski") { AffiliateScreen(AffiliateState(data { affiliate() }), {}, {}, { _, _ -> }, {}) { _, _, _, _, _ -> } }
    @Test fun s31_mail() = shot("31_powiadomienia_email") { EmailPrefsScreen(data { notificationPrefs() }, false, {}, {}, {}, {}) }
    private val pushOn = PushState(available = true, signedIn = true, optedIn = true, allowed = true, registered = true, serverConfigured = true)

    @Test fun s33_push() = shot("33_powiadomienia_push", big = true) {
        PushSettingsScreen(pushOn.copy(prefs = DEFAULT_PREFS + (PushCategory.Tokens to false)), false, test = PushCenter.TestResult.Sent)
    }
    @Test fun s33_pushAsk() = shot("33_powiadomienia_push_zgoda") { PushSettingsScreen(pushOn.copy(optedIn = false, allowed = false), false) }
    @Test fun s33_pushBlocked() = shot("33_powiadomienia_push_zablokowane") { PushSettingsScreen(pushOn.copy(allowed = false), true) }
    @Test fun s33_pushError() = shot("33_powiadomienia_push_blad") { PushSettingsScreen(pushOn.copy(error = PushError.Network), false) }
    @Test fun s33_pushUnavailable() = shot("33_powiadomienia_push_niedostepne") { PushSettingsScreen(PushState(signedIn = true), false) }

    @Config(qualifiers = "en-w411dp-h891dp-night-xxhdpi")
    @Test fun s33_pushEn() = shot("33_powiadomienia_push_en", light = false) { PushSettingsScreen(pushOn, false) }

    /** Treść arkusza po zalogowaniu na tle ekranu konta. */
    @Test fun s34_pushPrompt() = shot("34_powiadomienia_push_pytanie", big = true) {
        Box(Modifier.fillMaxSize(), contentAlignment = androidx.compose.ui.Alignment.BottomCenter) {
            AccountHomeScreen(user, Load(Unit), {}, {})
            Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.5f)))
            Box(Modifier.background(Km.Card, androidx.compose.foundation.shape.RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).padding(top = 28.dp)) {
                PushPromptContent({}, {})
            }
        }
    }

    @Test fun s32_profile() = shot("32_profil", big = true) { ProfileScreen(ProfileState(user), {}, {}, {}, {}) }

    // ---------- okna dialogowe ----------

    private fun click(text: String): () -> Unit = { compose.onNodeWithText(text).performClick() }

    @Test fun s40_assign() = mutableStateOf(false).let { open -> shot("40_okno_przypisz", dialog = { compose.runOnUiThread { open.value = true; androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications() }; compose.mainClock.advanceTimeByFrame() }) { if (open.value) AssignDialog("KalkMate-EEFF", "kasia@example.com", false, null, {}) {} } }
    @Test fun s41_delete() = shot("41_okno_usun_konto", dialog = click("Usuń konto")) { ProfileScreen(ProfileState(user), {}, {}, {}, {}) }
    @Test fun s42_payout() = shot("42_okno_wyplata", dialog = click("Wypłata na konto bankowe")) {
        var kind by remember { mutableStateOf<String?>(null) }
        AffiliateScreen(AffiliateState(Load(DemoAccountTransport.affiliate(24_970)), kind), {}, {}, { _, _ -> }, { kind = it }) { _, _, _, _, _ -> }
    }
    @Test fun s43_wifiAdd() = shot("43_okno_wifi", dialog = click("Dodaj sieć ręcznie")) { WifiScreen(WifiState(WifiList(demo.wifi, 8), null, false), {}, {}, { _, _, _ -> }, {}) }
    @Test fun s44_choice() = shot("44_okno_wybor", big = true, dialog = click("Uśpij po"), field = false) { SettingsScreen(SettingsState(demo.settings, DemoCalculator.LANGS, demo.ble), {}, {}, { _, _ -> }) }
}
