package pl.kalkmate.app.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import pl.kalkmate.proto.FrameLink
import pl.kalkmate.proto.InfoChar
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.Proto
import java.util.UUID

/** UUID serwisu i charakterystyk (rozdz. 5). */
object KmUuids {
    val SERVICE: UUID = UUID.fromString("306e0100-9a17-448e-9484-63cf92cc0b29")
    val CTRL_RX: UUID = UUID.fromString("306e0101-9a17-448e-9484-63cf92cc0b29")
    val CTRL_TX: UUID = UUID.fromString("306e0102-9a17-448e-9484-63cf92cc0b29")
    val DATA_RX: UUID = UUID.fromString("306e0103-9a17-448e-9484-63cf92cc0b29")
    val DATA_TX: UUID = UUID.fromString("306e0104-9a17-448e-9484-63cf92cc0b29")
    val INFO: UUID = UUID.fromString("306e0105-9a17-448e-9484-63cf92cc0b29")
    val CCCD: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
}

/** Błąd łącza z kodem do komunikatu w UI. */
class LinkException(val code: String, message: String) : Exception(message)

/**
 * Łącze GATT z kalkulatorem (rozdz. 7.1, 15.2): bonding → connectGatt(TRANSPORT_LE) → MTU 517 → 2M PHY →
 * discoverServices → odczyt INFO → CCCD CTRL_TX, DATA_TX. Wszystkie operacje GATT idą przez jedną kolejkę
 * (Mutex + oczekiwanie na callback). Zapis bez odpowiedzi czeka na `onCharacteristicWrite` przed kolejnym.
 *
 * Uprawnienia (BLUETOOTH_CONNECT na API ≥ 31) sprawdza UI przed utworzeniem łącza.
 */
@SuppressLint("MissingPermission")
class KmLink(
    private val context: Context,
    val device: BluetoothDevice,
    private val onCtrl: (ByteArray) -> Unit,
    private val onData: (ByteArray) -> Unit,
) : FrameLink {
    private val tag = "KmLink"
    private var gatt: BluetoothGatt? = null
    private val op = Mutex()
    private var pendingOp: CompletableDeferred<Any?>? = null
    private var connectWait: CompletableDeferred<Int>? = null
    private var mtu = 23
    private var chCtrlRx: BluetoothGattCharacteristic? = null
    private var chDataRx: BluetoothGattCharacteristic? = null

    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected

    /** Wywoływane przy rozłączeniu (status GATT). */
    var onDisconnect: (Int) -> Unit = {}

    override val maxPayload: Int get() = Proto.maxPayload(mtu)
    val attMtu: Int get() = mtu

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            Log.i(tag, "stan połączenia: status=$status state=$newState")
            if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                _connected.value = true
                connectWait?.complete(status)
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                val wasConnected = _connected.value
                _connected.value = false
                connectWait?.complete(if (status == BluetoothGatt.GATT_SUCCESS) GATT_ERROR_133 else status)
                pendingOp?.completeExceptionally(LinkException("E_NET", "rozłączono"))
                if (wasConnected) onDisconnect(status)
            }
        }

        override fun onMtuChanged(g: BluetoothGatt, newMtu: Int, status: Int) {
            if (status == BluetoothGatt.GATT_SUCCESS) mtu = newMtu
            pendingOp?.complete(newMtu)
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) { pendingOp?.complete(status) }

        @Deprecated("API < 33")
        override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
            @Suppress("DEPRECATION")
            pendingOp?.complete(if (status == BluetoothGatt.GATT_SUCCESS) c.value else statusError(status))
        }

        override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray, status: Int) {
            pendingOp?.complete(if (status == BluetoothGatt.GATT_SUCCESS) value else statusError(status))
        }

        override fun onCharacteristicWrite(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
            pendingOp?.complete(status)
        }

        override fun onDescriptorWrite(g: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) {
            pendingOp?.complete(status)
        }

        @Deprecated("API < 33")
        override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic) {
            @Suppress("DEPRECATION")
            dispatch(c.uuid, c.value ?: return)
        }

        override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
            dispatch(c.uuid, value)
        }
    }

    private fun statusError(status: Int) = LinkException(if (status == GATT_INSUFFICIENT_AUTH || status == GATT_INSUFFICIENT_ENC) "E_AUTH_PAIR" else "E_GATT", "GATT status $status")

    private fun dispatch(uuid: UUID, value: ByteArray) {
        // Kopia — stos może ponownie użyć bufora.
        val v = value.copyOf()
        when (uuid) {
            KmUuids.CTRL_TX -> onCtrl(v)
            KmUuids.DATA_TX -> onData(v)
        }
    }

    /** Pełna sekwencja otwarcia łącza. Zwraca zawartość INFO. */
    suspend fun open(autoConnect: Boolean = false, progress: (String) -> Unit = {}): InfoChar {
        if (device.bondState != BluetoothDevice.BOND_BONDED) {
            progress("bond")
            bond()
        }
        progress("connect")
        connectWithRetry(autoConnect)
        progress("mtu")
        val g = gatt!!
        runCatching { gattOp(5000) { g.requestMtu(517) } }
        if (mtu < Proto.MIN_MTU) throw LinkException("E_MTU", "MTU $mtu < ${Proto.MIN_MTU}")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            g.setPreferredPhy(BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_OPTION_NO_PREFERRED)
        }
        progress("services")
        gattOp(10_000) { g.discoverServices() }
        val svc = g.getService(KmUuids.SERVICE) ?: throw LinkException("E_NO_SERVICE", "brak serwisu KalkMate")
        chCtrlRx = svc.getCharacteristic(KmUuids.CTRL_RX)
        chDataRx = svc.getCharacteristic(KmUuids.DATA_RX)
        val info = svc.getCharacteristic(KmUuids.INFO) ?: throw LinkException("E_NO_SERVICE", "brak INFO")
        progress("info")
        // Odczyt INFO wymusza parowanie, jeśli bondu nie ma (5, 7.1 p. 4).
        val raw = gattOp(35_000) { readChar(g, info) } as? ByteArray ?: throw LinkException("E_GATT", "INFO")
        val infoObj = KmJson.decode<InfoChar>(KmJson.parse(raw))
        progress("notify")
        enableNotify(g, svc.getCharacteristic(KmUuids.CTRL_TX))
        enableNotify(g, svc.getCharacteristic(KmUuids.DATA_TX))
        return infoObj
    }

    /** createBond + oczekiwanie na ACTION_BOND_STATE_CHANGED (systemowy dialog wpisania kodu z OLED). */
    private suspend fun bond() {
        val done = CompletableDeferred<Int>()
        val rcv = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                val d: BluetoothDevice? = if (Build.VERSION.SDK_INT >= 33) {
                    i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                } else {
                    @Suppress("DEPRECATION") i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                }
                if (d?.address != device.address) return
                val st = i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.ERROR)
                if (st == BluetoothDevice.BOND_BONDED || st == BluetoothDevice.BOND_NONE) done.complete(st)
            }
        }
        ContextCompat.registerReceiver(context, rcv, IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED), ContextCompat.RECEIVER_EXPORTED)
        try {
            if (!device.createBond()) {
                if (device.bondState == BluetoothDevice.BOND_BONDED) return
                throw LinkException("E_BOND", "createBond odrzucone")
            }
            val st = try {
                withTimeout(60_000) { done.await() }
            } catch (e: TimeoutCancellationException) {
                throw LinkException("E_BOND", "parowanie przekroczyło czas")
            }
            if (st != BluetoothDevice.BOND_BONDED) throw LinkException("E_BOND", "parowanie nieudane")
        } finally {
            runCatching { context.unregisterReceiver(rcv) }
        }
    }

    /** Błąd 133: close(), backoff 0,5–2 s, max 3 próby; nigdy connectGatt na niezamkniętym obiekcie (15.2). */
    suspend fun connectWithRetry(autoConnect: Boolean) {
        var backoff = 500L
        repeat(3) { attempt ->
            gatt?.close(); gatt = null
            val w = CompletableDeferred<Int>()
            connectWait = w
            gatt = device.connectGatt(context, autoConnect, callback, BluetoothDevice.TRANSPORT_LE)
            val status = try {
                withTimeout(if (autoConnect) 120_000 else 20_000) { w.await() }
            } catch (e: TimeoutCancellationException) {
                -1
            }
            if (status == BluetoothGatt.GATT_SUCCESS && _connected.value) return
            Log.w(tag, "connectGatt nieudane (status=$status, próba ${attempt + 1})")
            gatt?.close(); gatt = null
            delay(backoff); backoff = (backoff * 2).coerceAtMost(2000)
        }
        throw LinkException("E_CONNECT", "nie udało się połączyć")
    }

    @Suppress("DEPRECATION")
    private fun readChar(g: BluetoothGatt, c: BluetoothGattCharacteristic): Boolean = g.readCharacteristic(c)

    private suspend fun enableNotify(g: BluetoothGatt, c: BluetoothGattCharacteristic?) {
        c ?: throw LinkException("E_NO_SERVICE", "brak charakterystyki")
        g.setCharacteristicNotification(c, true)
        val d = c.getDescriptor(KmUuids.CCCD) ?: throw LinkException("E_NO_SERVICE", "brak CCCD")
        val st = gattOp(5000) {
            if (Build.VERSION.SDK_INT >= 33) {
                g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothStatusCodes.SUCCESS
            } else {
                @Suppress("DEPRECATION")
                d.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                @Suppress("DEPRECATION")
                g.writeDescriptor(d)
            }
        }
        if (st != BluetoothGatt.GATT_SUCCESS) throw statusError(st as Int)
    }

    /** Jedna operacja GATT naraz: start → czekaj na callback. */
    private suspend fun gattOp(timeoutMs: Long, start: () -> Boolean): Any? = op.withLock {
        val d = CompletableDeferred<Any?>()
        pendingOp = d
        try {
            if (!start()) throw LinkException("E_GATT", "operacja odrzucona przez stos")
            val r = withTimeout(timeoutMs) { d.await() }
            if (r is Exception) throw r
            r
        } catch (e: TimeoutCancellationException) {
            throw LinkException("E_GATT", "timeout operacji GATT")
        } finally {
            pendingOp = null
        }
    }

    override suspend fun sendCtrl(frame: ByteArray) = write(chCtrlRx, frame)
    override suspend fun sendData(frame: ByteArray) = write(chDataRx, frame)

    /** Write Without Response z kontrolą przepływu (API 33: ERROR_GATT_WRITE_REQUEST_BUSY → ponów). */
    private suspend fun write(c: BluetoothGattCharacteristic?, value: ByteArray) {
        val g = gatt ?: throw LinkException("E_NET", "brak połączenia")
        c ?: throw LinkException("E_NET", "brak charakterystyki")
        var tries = 0
        while (true) {
            val accepted = runCatching {
                gattOp(5000) {
                    if (Build.VERSION.SDK_INT >= 33) {
                        val rc = g.writeCharacteristic(c, value, BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE)
                        if (rc == BluetoothStatusCodes.ERROR_GATT_WRITE_REQUEST_BUSY) false else rc == BluetoothStatusCodes.SUCCESS
                    } else {
                        @Suppress("DEPRECATION")
                        c.writeType = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                        @Suppress("DEPRECATION")
                        c.value = value
                        @Suppress("DEPRECATION")
                        g.writeCharacteristic(c)
                    }
                }
            }
            if (accepted.isSuccess) return
            if (!_connected.value || ++tries > 50) throw accepted.exceptionOrNull() ?: LinkException("E_NET", "zapis")
            delay(10)
        }
    }

    /** Priorytet łącza: HIGH przy transferach (tunel, OTA, blob), BALANCED po nich (4.4). */
    fun setHighPriority(high: Boolean) {
        gatt?.requestConnectionPriority(if (high) BluetoothGatt.CONNECTION_PRIORITY_HIGH else BluetoothGatt.CONNECTION_PRIORITY_BALANCED)
    }

    fun close() {
        _connected.value = false
        runCatching { gatt?.disconnect() }
        runCatching { gatt?.close() }
        gatt = null
    }

    companion object {
        const val GATT_ERROR_133 = 133
        const val GATT_INSUFFICIENT_AUTH = 5
        const val GATT_INSUFFICIENT_ENC = 15
    }
}
