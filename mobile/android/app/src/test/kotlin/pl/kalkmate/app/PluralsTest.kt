package pl.kalkmate.app

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** Odmiana liczebników (`plurals`): PL one/few/many, EN one/other. */
@RunWith(AndroidJUnit4::class)
class PluralsTest {
    private val res get() = ApplicationProvider.getApplicationContext<Context>().resources
    private fun days(n: Int) = res.getQuantityString(R.plurals.days_left, n, n)

    @Test @Config(qualifiers = "pl", sdk = [35])
    fun polish() {
        assertEquals("1 dzień", days(1))
        assertEquals("2 dni", days(2))
        assertEquals("30 dni", days(30))
    }

    @Test @Config(qualifiers = "en", sdk = [35])
    fun english() {
        assertEquals("1 day", days(1))
        assertEquals("30 days", days(30))
    }
}
