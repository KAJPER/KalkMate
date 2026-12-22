package pl.kalkmate.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.fragment.app.FragmentActivity
import pl.kalkmate.app.ui.AppViewModel
import pl.kalkmate.app.ui.KalkMateRoot
import pl.kalkmate.app.ui.theme.KalkMateTheme

/**
 * Jedyna aktywność. FragmentActivity — wymagane przez BiometricPrompt (kod AI w Keystore).
 * Tryb demo można też uruchomić z adb, tylko w buildzie debug (aktywność jest eksportowana, więc w wydaniu
 * dowolna aplikacja na telefonie mogłaby przełączyć w demo):
 * `adb shell am start -n pl.kalkmate.app/.MainActivity --ez demo true`.
 */
class MainActivity : FragmentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) handle(intent)
        setContent { KalkMateTheme { KalkMateRoot(vm, this) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    private fun handle(i: Intent) {
        if (BuildConfig.DEBUG && i.getBooleanExtra("demo", false)) vm.conn.connectDemo()
        i.getStringExtra(EXTRA_SCREEN)?.let { vm.openLink(it, i.getStringExtra(EXTRA_ORDER_ID)) }
    }

    companion object {
        /** Ekran do otwarcia: `order` (+ [EXTRA_ORDER_ID]), `tokens`, `firmware` — jak `data` w powiadomieniach serwera. */
        const val EXTRA_SCREEN = "screen"
        const val EXTRA_ORDER_ID = "orderId"

        /** Intencja otwierająca konkretny ekran (np. z powiadomienia). */
        fun openIntent(context: Context, screen: String, orderId: String? = null): Intent =
            Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(EXTRA_SCREEN, screen).putExtra(EXTRA_ORDER_ID, orderId)
    }
}
