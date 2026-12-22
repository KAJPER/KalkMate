package pl.kalkmate.app

import android.app.Application
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import pl.kalkmate.app.account.AccountApi
import pl.kalkmate.app.account.AccountStore
import pl.kalkmate.app.account.DemoAccountTransport
import pl.kalkmate.app.account.GoogleSignIn
import pl.kalkmate.app.account.LiveAccountTransport
import pl.kalkmate.app.account.SessionVault
import pl.kalkmate.app.core.ConnectionManager
import pl.kalkmate.app.core.DeviceStore
import pl.kalkmate.app.core.NetMonitor
import pl.kalkmate.app.core.PhoneInfo
import pl.kalkmate.app.ota.FirmwareRepository
import pl.kalkmate.app.security.AiCodeVault

/** Zależności aplikacji (ręczny DI — bez dodatkowych bibliotek). */
class AppGraph(app: Application) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val net = NetMonitor(app)
    val devices = DeviceStore(app)
    val conn = ConnectionManager(app, scope, net, devices)
    val firmware = FirmwareRepository(app)
    val vault = AiCodeVault(app)
    val google = GoogleSignIn(BuildConfig.GOOGLE_WEB_CLIENT_ID)

    /**
     * Konto KalkMate. Moduły zależne od logowania (np. powiadomienia push) dopinają się przez
     * `account.addListener(SessionListener)` — najlepiej tutaj, przed [AccountStore.restore].
     */
    val account = AccountStore(AccountApi(LiveAccountTransport(AccountApi.DEFAULT_BASE)), SessionVault(app), scope, { PhoneInfo.name(app) })

    /** Konto przykładowe dla trybu demo — za każdym razem od nowa, bez sieci. */
    fun newDemoAccount() = AccountStore(AccountApi(DemoAccountTransport()), DemoAccountTransport.storage, scope, demo = true)
}

class KalkMateApp : Application() {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
        // Pobrane obrazy firmware najpóźniej po 7 dniach znikają (polityka prywatności 3.21).
        graph.firmware.cleanup()
        graph.scope.launch { graph.account.restore() }
    }
}
