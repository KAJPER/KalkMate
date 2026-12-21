package pl.kalkmate.app

import android.app.Application
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import pl.kalkmate.app.core.ConnectionManager
import pl.kalkmate.app.core.DeviceStore
import pl.kalkmate.app.core.NetMonitor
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
}

class KalkMateApp : Application() {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
        // Pobrane obrazy firmware najpóźniej po 7 dniach znikają (polityka prywatności 3.21).
        graph.firmware.cleanup()
    }
}
