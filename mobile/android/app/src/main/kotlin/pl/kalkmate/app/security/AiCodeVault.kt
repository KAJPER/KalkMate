package pl.kalkmate.app.security

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.suspendCancellableCoroutine
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.coroutines.resume

/**
 * Opcjonalne zapamiętanie kodu AI (7.3, A7): wyłącznie za zgodą użytkownika, szyfrowane kluczem
 * AES-GCM z Android Keystore, który wymaga uwierzytelnienia biometrycznego przy KAŻDYM użyciu
 * (`setUserAuthenticationRequired(true)` + CryptoObject). Szyfrogram w prywatnych preferencjach
 * wyłączonych z kopii zapasowej. Nigdy w zwykłych preferencjach jawnym tekstem.
 */
class AiCodeVault(private val context: Context) {
    private val prefs = context.getSharedPreferences("vault", Context.MODE_PRIVATE)

    fun canUseBiometrics(): Boolean =
        BiometricManager.from(context).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS

    fun hasCode(deviceId: String): Boolean = prefs.contains("c_$deviceId")

    fun forget(deviceId: String) { prefs.edit().remove("c_$deviceId").remove("iv_$deviceId").apply() }

    fun forgetAll() {
        prefs.edit().clear().apply()
        runCatching { keyStore().deleteEntry(ALIAS) }
    }

    /** Zapisuje kod po potwierdzeniu biometrią. */
    suspend fun store(activity: FragmentActivity, deviceId: String, code: String, title: String, negative: String): Boolean {
        val cipher = Cipher.getInstance(TRANSFORM)
        try {
            cipher.init(Cipher.ENCRYPT_MODE, key())
        } catch (e: KeyPermanentlyInvalidatedException) {
            forgetAll(); cipher.init(Cipher.ENCRYPT_MODE, key())
        }
        val c = authenticate(activity, cipher, title, negative) ?: return false
        val ct = c.doFinal(code.encodeToByteArray())
        prefs.edit()
            .putString("c_$deviceId", Base64.encodeToString(ct, Base64.NO_WRAP))
            .putString("iv_$deviceId", Base64.encodeToString(c.iv, Base64.NO_WRAP))
            .apply()
        return true
    }

    /** Odczytuje kod po potwierdzeniu biometrią; null = anulowano / brak / klucz unieważniony. */
    suspend fun load(activity: FragmentActivity, deviceId: String, title: String, negative: String): String? {
        val ct = prefs.getString("c_$deviceId", null) ?: return null
        val iv = prefs.getString("iv_$deviceId", null) ?: return null
        val cipher = Cipher.getInstance(TRANSFORM)
        try {
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
        } catch (e: KeyPermanentlyInvalidatedException) {
            // Nowy odcisk palca / twarz w systemie → klucz unieważniony; kod trzeba wpisać ponownie.
            forgetAll(); return null
        }
        val c = authenticate(activity, cipher, title, negative) ?: return null
        return runCatching { c.doFinal(Base64.decode(ct, Base64.NO_WRAP)).decodeToString() }.getOrNull()
    }

    private suspend fun authenticate(activity: FragmentActivity, cipher: Cipher, title: String, negative: String): Cipher? =
        suspendCancellableCoroutine { cont ->
            val prompt = BiometricPrompt(
                activity, ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        if (cont.isActive) cont.resume(result.cryptoObject?.cipher)
                    }
                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        if (cont.isActive) cont.resume(null)
                    }
                },
            )
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setNegativeButtonText(negative)
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .build()
            prompt.authenticate(info, BiometricPrompt.CryptoObject(cipher))
            cont.invokeOnCancellation { prompt.cancelAuthentication() }
        }

    private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun key(): SecretKey {
        (keyStore().getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .apply {
                if (Build.VERSION.SDK_INT >= 24) setInvalidatedByBiometricEnrollment(true)
                if (Build.VERSION.SDK_INT >= 30) setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            }
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
    }

    private companion object {
        const val ALIAS = "kalkmate_ai_code"
        const val TRANSFORM = "AES/GCM/NoPadding"
    }
}
