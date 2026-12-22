package pl.kalkmate.app.account

import android.app.Activity
import android.content.Context
import android.util.Base64
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * „Zaloguj się przez Google” (Credential Manager). Identyfikator klienta WWW z konfiguracji
 * (`kmGoogleWebClientId` → BuildConfig); pusty = przycisk ukryty. Do Google idzie SHA-256 z nonce,
 * do serwera — surowy nonce, więc przechwyconego tokenu nie da się użyć drugi raz.
 */
class GoogleSignIn(private val clientId: String) {
    val available: Boolean get() = clientId.isNotBlank()

    class Result(val idToken: String, val nonce: String)
    /** Google nie zwróciło tokenu (brak usług Google Play, zła konfiguracja, błąd sieci). */
    class Failed : Exception()

    /** null = użytkownik zamknął okno. */
    suspend fun request(activity: Activity): Result? {
        val nonce = newNonce()
        val req = GetCredentialRequest.Builder()
            .addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).setNonce(sha256Hex(nonce)).build())
            .build()
        return try {
            val c = CredentialManager.create(activity).getCredential(activity, req).credential
            if (c !is CustomCredential || c.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) throw Failed()
            Result(GoogleIdTokenCredential.createFrom(c.data).idToken, nonce)
        } catch (_: GetCredentialCancellationException) {
            null
        } catch (_: GetCredentialException) {
            throw Failed()
        } catch (_: GoogleIdTokenParsingException) {
            throw Failed()
        }
    }

    companion object {
        fun newNonce(): String = ByteArray(32).also { SecureRandom().nextBytes(it) }
            .let { Base64.encodeToString(it, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP) }

        fun sha256Hex(s: String): String =
            MessageDigest.getInstance("SHA-256").digest(s.encodeToByteArray()).joinToString("") { "%02x".format(it) }

        /** Po wylogowaniu — następnym razem Google znów zapyta, którego konta użyć. */
        suspend fun forget(context: Context) {
            runCatching { CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest()) }
        }
    }
}
