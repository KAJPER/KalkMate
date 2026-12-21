package pl.kalkmate.proto.sim

import kotlinx.coroutines.CoroutineScope
import pl.kalkmate.proto.FrameLink
import pl.kalkmate.proto.KalkClient
import pl.kalkmate.proto.KmEndpoint
import pl.kalkmate.proto.Proto

/**
 * Para łączy w pamięci: telefon ↔ emulowany kalkulator (tryb demo, testy).
 * [mtu] symuluje wynegocjowany ATT MTU; [tamper] pozwala wstrzykiwać błędy (np. psuć bajty ramek DATA).
 */
class MemoryLinkPair(
    scope: CoroutineScope,
    val mtu: Int = 517,
    clock: () -> Long = System::currentTimeMillis,
    /** (od telefonu?, ctrl?, ramka) → ramka do dostarczenia albo null (zgubiona). */
    var tamper: (fromPhone: Boolean, ctrl: Boolean, frame: ByteArray) -> ByteArray? = { _, _, f -> f },
) {
    @Volatile var connected = true

    private val phoneLink = object : FrameLink {
        override suspend fun sendCtrl(frame: ByteArray) { if (connected) tamper(true, true, frame)?.let { calculator.endpoint.onCtrlFrame(it) } }
        override suspend fun sendData(frame: ByteArray) { if (connected) tamper(true, false, frame)?.let { calculator.endpoint.onDataFrame(it) } }
        override val maxPayload: Int get() = Proto.maxPayload(mtu)
    }
    private val calcLink = object : FrameLink {
        override suspend fun sendCtrl(frame: ByteArray) { if (connected) tamper(false, true, frame)?.let { phone.onCtrlFrame(it) } }
        override suspend fun sendData(frame: ByteArray) { if (connected) tamper(false, false, frame)?.let { phone.onDataFrame(it) } }
        override val maxPayload: Int get() = Proto.maxPayload(mtu)
    }

    val phone: KmEndpoint = KmEndpoint(phone = true, link = phoneLink, parentScope = scope, clock = clock)
    val calculator: DemoCalculator = DemoCalculator(calcLink, scope, clock)
    val client: KalkClient = KalkClient(phone)

    fun close() {
        connected = false
        phone.close()
        calculator.endpoint.close()
    }
}
