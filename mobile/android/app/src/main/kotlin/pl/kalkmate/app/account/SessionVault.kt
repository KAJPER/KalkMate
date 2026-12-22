package pl.kalkmate.app.account

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import pl.kalkmate.proto.KmJson
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Trwały zapis sesji konta (w testach — w pamięci). */
interface SessionStorage {
    fun load(): AuthTokens?
    fun save(t: AuthTokens)
    fun clear()
}

/**
 * Sesja konta zaszyfrowana kluczem AES-256-GCM z Android Keystore (klucz nie opuszcza telefonu).
 * Szyfrogram w prywatnych preferencjach wyłączonych z kopii zapasowej (`allowBackup=false`,
 * `data_extraction_rules`). Uszkodzony zapis albo utracony klucz = brak sesji (ponowne logowanie).
 */
class SessionVault(context: Context, private val key: () -> SecretKey = ::keystoreKey) : SessionStorage {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    override fun load(): AuthTokens? {
        val packed = prefs.getString(ENTRY, null) ?: return null
        return runCatching {
            val b = Base64.decode(packed, Base64.NO_WRAP)
            val c = Cipher.getInstance(TRANSFORM)
            c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, IV_LEN))
            c.updateAAD(AAD)
            KmJson.json.decodeFromString(AuthTokens.serializer(), c.doFinal(b, IV_LEN, b.size - IV_LEN).decodeToString())
        }.getOrElse { clear(); null }
    }

    override fun save(t: AuthTokens) {
        val packed = runCatching {
            val c = Cipher.getInstance(TRANSFORM)
            c.init(Cipher.ENCRYPT_MODE, key())
            c.updateAAD(AAD)
            Base64.encodeToString(c.iv + c.doFinal(KmJson.json.encodeToString(AuthTokens.serializer(), t).encodeToByteArray()), Base64.NO_WRAP)
        }.getOrNull()
        // Bez działającego Keystore nie zapisujemy nic (sesja tylko w pamięci), nigdy jawnym tekstem.
        // commit: refresh token jest jednorazowy — zapis musi przetrwać zabicie procesu.
        prefs.edit(commit = true) { if (packed != null) putString(ENTRY, packed) else remove(ENTRY) }
    }

    override fun clear() = prefs.edit(commit = true) { remove(ENTRY) }

    companion object {
        const val PREFS = "session"
        const val ENTRY = "s"
        private const val ALIAS = "kalkmate_session"
        private const val TRANSFORM = "AES/GCM/NoPadding"
        private const val IV_LEN = 12
        private val AAD = "kalkmate-session-v1".encodeToByteArray()

        private fun keystoreKey(): SecretKey {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
            val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
            return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
        }
    }
}
