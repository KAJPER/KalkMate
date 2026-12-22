package pl.kalkmate.app.account

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** Zapis sesji: zawsze szyfrogram, a uszkodzony wpis lub inny klucz = brak sesji. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], application = android.app.Application::class)
class SessionVaultTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()
    private val prefs = ctx.getSharedPreferences(SessionVault.PREFS, Context.MODE_PRIVATE)
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val tokens = AuthTokens("access-tajny", "refresh-tajny", 123, AccountUser(id = "u", email = "uczen@example.com"))

    @Test fun roundTripIsEncrypted() {
        val k = key()
        SessionVault(ctx) { k }.save(tokens)
        val raw = prefs.getString(SessionVault.ENTRY, "")!!
        val bytes = android.util.Base64.decode(raw, 0).decodeToString()
        for (secret in listOf("access-tajny", "refresh-tajny", "uczen@")) assertFalse(bytes.contains(secret) || raw.contains(secret))
        val t = SessionVault(ctx) { k }.load()!!
        assertEquals("access-tajny", t.accessToken)
        assertEquals("refresh-tajny", t.refreshToken)
        assertEquals("uczen@example.com", t.cachedUser?.email)
    }

    @Test fun wrongKeyOrCorruptedEntryClearsSession() {
        val k = key()
        SessionVault(ctx) { k }.save(tokens)
        val other = key()
        assertNull(SessionVault(ctx) { other }.load())
        assertFalse(prefs.contains(SessionVault.ENTRY))
        prefs.edit().putString(SessionVault.ENTRY, "%%%").commit()
        assertNull(SessionVault(ctx) { k }.load())
        assertFalse(prefs.contains(SessionVault.ENTRY))
    }

    @Test fun noKeystoreMeansNothingStored() {
        SessionVault(ctx) { throw java.security.KeyStoreException("brak") }.save(tokens)
        assertFalse(prefs.contains(SessionVault.ENTRY))
    }
}
