package pl.kalkmate.app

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
 * Tryb demo można też uruchomić z adb: `adb shell am start -n pl.kalkmate.app/.MainActivity --ez demo true`.
 */
class MainActivity : FragmentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null && intent.getBooleanExtra("demo", false)) vm.conn.connectDemo()
        setContent { KalkMateTheme { KalkMateRoot(vm, this) } }
    }
}
