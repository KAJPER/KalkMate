package pl.kalkmate.app

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import pl.kalkmate.app.ui.AppViewModel
import pl.kalkmate.app.ui.Screen
import pl.kalkmate.app.ui.Tab

/** Zakładki i odnośniki z intencji (powiadomienia). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class NavigationTest {
    private val app: KalkMateApp = ApplicationProvider.getApplicationContext()
    private val vm by lazy { AppViewModel(app) }

    @Test fun tabsKeepTheirOwnStacks() {
        vm.push(Screen.About)
        vm.select(Tab.Settings)
        assertEquals(Screen.SettingsHome, vm.top)
        vm.select(Tab.Calculator)
        assertEquals(Screen.About, vm.top)
        vm.select(Tab.Calculator)
        assertEquals(Screen.Home, vm.top)
        vm.select(Tab.Account)
        assertTrue(vm.back())
        assertEquals(Tab.Calculator, vm.tab)
        assertFalse(vm.back())
    }

    @Test fun firmwareLinkNeedsNoAccount() {
        vm.openLink("firmware")
        assertEquals(Tab.Calculator to Screen.Update, vm.tab to vm.top)
        assertTrue(vm.top.needsSession)
    }

    @Test fun accountLinksAskToSignInFirst() {
        vm.openLink("order", "cmabc123")
        assertEquals(Tab.Account to Screen.Account, vm.tab to vm.top)
    }

    @Test fun linkOpensAfterSignIn() {
        vm.openLink("tokens")
        assertEquals(Screen.Account, vm.top)
        vm.conn.connectDemo() // konto przykładowe = zalogowane
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(vm.account.demo)
        assertEquals(Tab.Account to Screen.Tokens, vm.tab to vm.top)
    }

    @Test fun demoUsesItsOwnPushCenter() {
        assertFalse("build bez kluczy Firebase", vm.push.state.value.available)
        vm.conn.connectDemo()
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(vm.push.state.value.available)
        vm.conn.disconnect()
        shadowOf(Looper.getMainLooper()).idle()
        assertFalse(vm.push.state.value.available)
    }

    @Test fun unknownOrBrokenLinksAreIgnored() {
        vm.openLink("https://zla.example")
        assertEquals(Tab.Calculator to Screen.Home, vm.tab to vm.top)
    }

    @Test fun intentCarriesTheScreen() {
        val i = MainActivity.openIntent(app as Context, "order", "o1")
        assertEquals("order", i.getStringExtra(MainActivity.EXTRA_SCREEN))
        assertEquals("o1", i.getStringExtra(MainActivity.EXTRA_ORDER_ID))
        assertEquals(MainActivity::class.java.name, i.component?.className)
    }
}
