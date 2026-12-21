package pl.kalkmate.app

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import pl.kalkmate.app.core.KnownCalculator
import pl.kalkmate.app.ui.screens.DashState
import pl.kalkmate.app.ui.screens.DashboardScreen
import pl.kalkmate.app.ui.screens.DevicesScreen
import pl.kalkmate.app.ui.screens.DevicesState
import pl.kalkmate.app.ui.screens.FoundItem
import pl.kalkmate.app.ui.screens.HistoryDetailScreen
import pl.kalkmate.app.ui.screens.HistoryScreen
import pl.kalkmate.app.ui.screens.NoteEditScreen
import pl.kalkmate.app.ui.screens.NotesScreen
import pl.kalkmate.app.ui.screens.PairScreen
import pl.kalkmate.app.ui.screens.PairState
import pl.kalkmate.app.ui.screens.PhonesScreen
import pl.kalkmate.app.ui.screens.SecStep
import pl.kalkmate.app.ui.screens.SecurityScreen
import pl.kalkmate.app.ui.screens.SettingsScreen
import pl.kalkmate.app.ui.screens.SettingsState
import pl.kalkmate.app.ui.screens.UpdateScreen
import pl.kalkmate.app.ui.screens.UpdateState
import pl.kalkmate.app.ui.screens.WifiScreen
import pl.kalkmate.app.ui.screens.WifiState
import pl.kalkmate.app.ui.theme.KalkMateTheme
import pl.kalkmate.proto.BondList
import pl.kalkmate.proto.Caps
import pl.kalkmate.proto.FirmwareMeta
import pl.kalkmate.proto.FrameLink
import pl.kalkmate.proto.FwTicket
import pl.kalkmate.proto.HistItem
import pl.kalkmate.proto.HistList
import pl.kalkmate.proto.NoteItem
import pl.kalkmate.proto.NoteList
import pl.kalkmate.proto.OtaProgress
import pl.kalkmate.proto.QueueInfo
import pl.kalkmate.proto.SolveEvt
import pl.kalkmate.proto.Status
import pl.kalkmate.proto.TunnelStats
import pl.kalkmate.proto.WifiList
import pl.kalkmate.proto.WifiStatus
import pl.kalkmate.proto.sim.DemoCalculator

/**
 * Zrzuty ekranu kluczowych ekranów w trybie demo (dane z emulowanego kalkulatora [DemoCalculator]).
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

    private fun shot(name: String, content: @Composable () -> Unit) {
        compose.setContent { KalkMateTheme { content() } }
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/$name.png")
    }

    private fun dash(locked: Boolean) = DashState(
        name = "KalkMate-3B94", deviceId = demo.deviceId, fw = demo.fw, demo = true, locked = locked,
        status = Status(
            demo.fw, "stable", "menu", 1200, demo.battery, QueueInfo(0, 3),
            if (locked) null else WifiStatus(2, false), if (locked) null else demo.account,
        ),
        tunnel = TunnelStats(0, 3, 412_000, 38_000),
        solve = SolveEvt("waiting", "ble", "a1b2c3d4e5f60718"),
        phoneOnline = true, caps = Caps.PHONE, canRemember = true, hasStoredCode = false,
    )

    @Test fun s01_devices() = shot("01_start") {
        DevicesScreen(
            DevicesState(listOf(KnownCalculator("AA:BB", "KalkMate-3B94", "68FE71E43B94"))),
            {}, {}, {}, {}, {},
        )
    }

    @Test fun s02_pair() = shot("02_parowanie") {
        PairScreen(PairState(true, true, true, listOf(FoundItem("1", "KalkMate-3B94", -52))), {}, {}, {}, {}, {})
    }

    @Test fun s03_dashboardLocked() = shot("03_pulpit_zablokowany") { DashboardScreen(dash(true), { _, _ -> }, {}, {}, {}, {}) }

    @Test fun s04_dashboard() = shot("04_pulpit") { DashboardScreen(dash(false), { _, _ -> }, {}, {}, {}, {}) }

    @Config(qualifiers = "en-w411dp-h891dp-night-xxhdpi")
    @Test fun s04_dashboardEn() = shot("04_pulpit_en") { DashboardScreen(dash(false), { _, _ -> }, {}, {}, {}, {}) }

    @Test fun s05_settings() = shot("05_ustawienia") {
        SettingsScreen(SettingsState(demo.settings, DemoCalculator.LANGS, demo.ble), {}, {}, { _, _ -> })
    }

    @Test fun s06_wifi() = shot("06_wifi") {
        WifiScreen(WifiState(WifiList(demo.wifi, 8), demo.scanList, false), {}, {}, { _, _, _ -> }, {})
    }

    @Test fun s07_history() = shot("07_historia") {
        HistoryScreen(
            HistList(demo.history.mapIndexed { i, h -> HistItem(i, DemoCalculator.truncUtf8(h.q, 80), h.q.length, h.a.length, h.upS) }),
            {}, {},
        )
    }

    @Test fun s08_historyDetail() = shot("08_rozwiazanie") { HistoryDetailScreen(demo.history[0], {}) }

    @Test fun s09_notes() = shot("09_notatki") {
        NotesScreen(NoteList(demo.notes.mapIndexed { i, n -> NoteItem(i, n.i, n.t, n.c.length) }, 612, 61440, 50, true), {}, {}, {}, {}, {})
    }

    @Test fun s10_noteEdit() = shot("10_notatka_edycja") { NoteEditScreen(demo.notes[1], false, {}, { _, _ -> }) }

    @Test fun s11_update() = shot("11_aktualizacja") {
        UpdateScreen(
            UpdateState(
                current = "3.0.0", beta = false, phoneOnline = true,
                ticket = FwTicket("3.0.1", "stable", false, "Poprawki stabilności BLE i Wi-Fi.", 1_712_345, "00", "c2ln", "demo://", 0, true),
                download = 1_100_000L to 1_712_345L,
            ),
            {}, {}, {}, {}, {}, {},
        )
    }

    @Test fun s12_updateInstall() = shot("12_aktualizacja_instalacja") {
        UpdateScreen(
            UpdateState(
                current = "3.0.0", beta = true, phoneOnline = false,
                ready = FirmwareMeta("3.1.0", "beta", false, 1_712_345, "00", "c2ln"),
                install = OtaProgress.Sending(980_000, 1_712_345, 0),
            ),
            {}, {}, {}, {}, {}, {},
        )
    }

    @Test fun s13_security() = shot("13_kod_ai") { SecurityScreen(SecStep.WaitingAiCode, {}, { _, _ -> }, { _, _ -> }, false, {}) }

    @Test fun s14_phones() = shot("14_telefony") { PhonesScreen(BondList(demo.bonds, 3), {}, { _, _ -> }, {}) }
}
