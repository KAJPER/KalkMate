package pl.kalkmate.app.account

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import pl.kalkmate.app.ui.account.accountError
import androidx.compose.material3.Text
import java.time.ZoneId
import java.util.Locale

/** 409 `device_switch_locked`: własny tekst aplikacji (PL/EN) z datą z `availableAt`. */
@RunWith(AndroidJUnit4::class)
class DeviceSwitchLockedTest {
    @get:Rule val c = createComposeRule()

    private fun error(extra: String): AccountException.Server = runBlocking {
        val api = AccountApi { AccountHttpResponse(409, """{"ok":false,"code":"device_switch_locked","error":"Tekst serwera"$extra}""") }
        try {
            api.send("POST", "/api/mobile/devices", token = "t")
            throw AssertionError("brak błędu")
        } catch (e: AccountException.Server) { e }
    }

    private fun shown(e: AccountException, start: String, end: String) {
        val date = AccountFormat.availableFrom((e as AccountException.Server).availableAt)
        c.setContent { Text(accountError(e)) }
        c.onNodeWithText("$start$date$end", substring = true).assertIsDisplayed()
        c.onNodeWithText("2027", substring = true).assertIsDisplayed()
    }

    @Test @Config(qualifiers = "pl", sdk = [35])
    fun polish() = shown(error(""","availableAt":"2027-01-21T12:00:30.000Z""""), "przypisać od: ", ". Kupiony")

    @Test @Config(qualifiers = "en", sdk = [35])
    fun english() = shown(error(""","availableAt":"2027-01-21T12:00:30.000Z""""), "account from: ", ". Bought")

    @Test @Config(qualifiers = "en", sdk = [35])
    fun missingDate() {
        val e = error("")
        assertNull(e.availableAt)
        c.setContent { Text(accountError(e)) }
        c.onNodeWithText("once every 30 days", substring = true).assertIsDisplayed()
    }

    @Test @Config(sdk = [35])
    fun roundsUpToMinute() {
        val zone = ZoneId.of("Europe/Warsaw")
        val pl = Locale.forLanguageTag("pl")
        assertEquals("21 sty 2027, 13:01", AccountFormat.availableFrom(FlexDate.parse("2027-01-21T12:00:30.000Z"), pl, zone))
        assertEquals("21 sty 2027, 13:00", AccountFormat.availableFrom(FlexDate.parse("2027-01-21T12:00:00.000Z"), pl, zone))
    }
}
