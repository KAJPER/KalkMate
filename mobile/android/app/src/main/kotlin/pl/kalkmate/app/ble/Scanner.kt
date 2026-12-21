package pl.kalkmate.app.ble

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import androidx.core.content.ContextCompat
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow

/** Kalkulator znaleziony w trybie PAIRING (nazwa `KalkMate-XXXX` + UUID serwisu, 4.2). */
data class FoundCalculator(val device: BluetoothDevice, val name: String, val rssi: Int)

object BlePermissions {
    /** Uprawnienia wymagane w czasie działania (15.2). */
    fun required(): Array<String> = buildList {
        if (Build.VERSION.SDK_INT >= 31) {
            add(Manifest.permission.BLUETOOTH_SCAN); add(Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            add(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
    }.toTypedArray()

    /** Bez powiadomień aplikacja działa — wymagane są tylko uprawnienia BLE. */
    fun granted(ctx: Context): Boolean = required()
        .filter { it != Manifest.permission.POST_NOTIFICATIONS }
        .all { ContextCompat.checkSelfPermission(ctx, it) == PackageManager.PERMISSION_GRANTED }

    fun adapterEnabled(ctx: Context): Boolean =
        ctx.getSystemService(BluetoothManager::class.java)?.adapter?.isEnabled == true
}

@SuppressLint("MissingPermission")
class Scanner(private val context: Context) {
    /** Skan z filtrem UUID serwisu — kalkulator ogłasza go tylko w trybie parowania. */
    fun scan(): Flow<FoundCalculator> = callbackFlow {
        val scanner = context.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner
        if (scanner == null) { close(IllegalStateException("Bluetooth wyłączony")); return@callbackFlow }
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val name = result.scanRecord?.deviceName ?: return
                if (!name.startsWith("KalkMate-")) return
                trySend(FoundCalculator(result.device, name, result.rssi))
            }

            override fun onScanFailed(errorCode: Int) { close(IllegalStateException("skan nieudany ($errorCode)")) }
        }
        val filters = listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid(KmUuids.SERVICE)).build())
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scanner.startScan(filters, settings, cb)
        awaitClose { runCatching { scanner.stopScan(cb) } }
    }

    fun remoteDevice(address: String): BluetoothDevice? =
        context.getSystemService(BluetoothManager::class.java)?.adapter?.getRemoteDevice(address)
}
