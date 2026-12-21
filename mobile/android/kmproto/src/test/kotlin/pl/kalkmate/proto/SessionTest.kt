package pl.kalkmate.proto

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import pl.kalkmate.proto.sim.DemoCalculator
import pl.kalkmate.proto.sim.MemoryLinkPair
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread

/** Scenariusze T2 na emulowanym kalkulatorze (telefon i kalkulator na tym samym [KmEndpoint]). */
class SessionTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @After fun tearDown() = scope.cancel()

    private fun pair(mtu: Int = 517): MemoryLinkPair = MemoryLinkPair(scope, mtu).also { it.calculator.dialogDelayMs = 50 }

    private fun helloReq(mtu: Int = 517) = HelloReq(
        app = "android/1.0.0", phone = "Pixel testowy", os = "Android 16", mtu = mtu, time = 1766300000,
        net = NetState(true, NetState.CELL), caps = Caps.PHONE,
    )

    private inline fun expectErr(code: String, block: () -> Unit): RpcException {
        try {
            block()
        } catch (e: RpcException) {
            assertEquals(code, e.err); return e
        }
        fail("oczekiwano $code"); throw IllegalStateException()
    }

    @Test fun helloLockedUnlockAndLockout() = runBlocking<Unit> {
        val p = pair()
        val h = p.client.hello(helloReq())
        assertTrue(h.locked)
        assertEquals("KalkMate-3B94", h.name)
        // Przed odblokowaniem: status ograniczony, reszta E_LOCKED.
        val st = p.client.status()
        assertEquals(null, st.wifi)
        expectErr("E_LOCKED") { p.client.settings() }
        val e = expectErr("E_AUTH") { p.client.unlock("9999") }
        assertEquals(4, e.int("left"))
        p.client.unlock("1234")
        assertEquals(12, p.client.settings().langs.size)
        assertTrue(p.client.status().wifi != null)
        // Blokada po 5 błędnych próbach.
        p.client.lock()
        repeat(4) { expectErr("E_AUTH") { p.client.unlock("0000") } }
        val lo = expectErr("E_AUTH_LOCKOUT") { p.client.unlock("0000") }
        assertTrue((lo.body.long("retryAfterMs") ?: 0) > 0)
        expectErr("E_AUTH_LOCKOUT") { p.client.unlock("1234") }
    }

    @Test fun smallMtuRejected() = runBlocking<Unit> {
        val p = pair(mtu = 104)
        val e = expectErr("E_PROTO") { p.client.hello(helloReq(mtu = 100)) }
        assertEquals("mtu", e.str("detail"))
    }

    @Test fun settingsAndValidation() = runBlocking<Unit> {
        val p = pair(mtu = 185) // fragmentacja odpowiedzi settings.get
        p.client.hello(helloReq(185)); p.client.unlock("1234")
        val v = p.client.setSettings(SettingsValues(brightness = 3, otaBeta = 1))
        assertEquals(3, v.brightness); assertEquals(1, v.otaBeta); assertEquals(0, v.language)
        expectErr("E_BAD_REQ") { p.client.setSettings(SettingsValues(language = 12)) }
        // Serwerowa walidacja całości (wysyłamy z pominięciem walidacji klienta).
        val e = expectErr("E_BAD_REQ") {
            p.phone.request("settings.set", buildJsonObject { put("values", buildJsonObject { put("brightness", 1); put("aiEffort", 9) }) })
        }
        assertEquals("aiEffort", e.str("field"))
        assertEquals(3, p.client.settings().values.brightness) // nic nie zapisano
        assertEquals("phone", p.client.bleSet(netPref = "phone").netPref)
        assertEquals("beta", p.client.status().otaChannel)
    }

    @Test fun aiCodeChangeRequiresStateAndCurrent() = runBlocking<Unit> {
        val p = pair()
        p.client.hello(helloReq()); p.client.unlock("1234")
        expectErr("E_AUTH") { p.client.setAiCode("1111", "5678") }
        p.calculator.state = CalcState.SOLVE
        expectErr("E_BUSY") { p.client.setAiCode("1234", "5678") }
        p.calculator.state = CalcState.MENU
        p.calculator.dialogAnswer = { false }
        expectErr("E_CANCELLED") { p.client.setAiCode("1234", "5678") }
        p.calculator.dialogAnswer = { true }
        p.client.setAiCode("1234", "5678")
        assertEquals("5678", p.calculator.aiCode)
        expectErr("E_BAD_REQ") { p.client.setPanicKey("5678", "PLUS") }
        p.client.setPanicKey("5678", "SQRT")
        assertEquals("SQRT", p.calculator.panicKey)
    }

    @Test fun wifiNotesBondsHistory() = runBlocking<Unit> {
        val p = pair()
        p.client.hello(helloReq()); p.client.unlock("1234")
        val add = p.client.wifiAdd("Nowa sieć", "tajnehaslo")
        assertEquals(3, add.count)
        assertEquals("Nowa sieć", p.client.wifiList().nets[0].ssid)
        assertTrue(p.client.wifiScan().aps.zipWithNext().all { (a, b) -> a.rssi >= b.rssi })
        assertEquals(2, p.client.wifiForget(0))
        // Notatki.
        val put = p.client.notesPut(null, "Nowa notatka — zażółć", "Treść ✓")
        assertEquals("server", put.mode)
        val list = p.client.notesList()
        val n = list.notes.last()
        assertEquals("Nowa notatka — zażółć", n.t)
        assertEquals("Treść ✓", p.client.notesGet(n.idx).c)
        // Notatka lokalna (urządzenie bez konta): edycja po idx (errata 5).
        p.calculator.claimed = false
        p.client.notesPut(null, "Lokalna", "zmieniona", idx = 0)
        assertEquals("Lokalna", p.client.notesGet(0).t)
        p.calculator.claimed = true
        p.client.notesDelete(n.i, n.idx)
        assertEquals(3, p.client.notesList().notes.size)
        // Historia przez blob (strumień DATA z CRC i końcowym crc32).
        val items = p.client.histList().items
        assertEquals(4, items.size)
        assertTrue(p.client.histGet(0).a.contains("Maksimum"))
        assertTrue(p.client.testsGet(1).t.contains("kinematyka"))
        assertTrue(p.client.diagEvlog().contains("boot"))
        // Telefony.
        val b = p.client.bonds()
        assertTrue(b.bonds.single { it.self }.name == "Pixel testowy")
        val bye = scope.launch { p.phone.events.first { it.evtName == "bye" } }
        p.client.removeBond(b.bonds.single { it.self }.id)
        withTimeout(2000) { bye.join() }
    }

    @Test fun otaInstallWithResume() = runBlocking<Unit> {
        val p = pair()
        val img = DemoCalculator.fakeImage("3.0.1", 300 * 1024)
        val f = File.createTempFile("kmfw", ".bin").apply { writeBytes(img); deleteOnExit() }
        val meta = FirmwareMeta("3.0.1", "stable", false, img.size.toLong(), DemoCalculator.sha256Hex(img), "TUVZQ0lRRA==")
        p.client.hello(helloReq()); p.client.unlock("1234")
        // Zbyt słaba bateria.
        p.calculator.battery = Battery(3600, 20, false, false, "max17048")
        expectErr("E_BATTERY") { p.client.otaPrepare("3.0.1", meta.size, meta.sha256, meta.sig, "stable", false) }
        p.calculator.battery = Battery(3900, 70, false, false, "max17048")
        // Ta sama wersja / downgrade bez zgody.
        expectErr("E_VERSION") { p.client.otaPrepare("3.0.0", meta.size, meta.sha256, meta.sig, "stable", false) }
        expectErr("E_VERSION") { p.client.otaPrepare("2.9.0", meta.size, meta.sha256, meta.sig, "stable", false) }

        // Pierwsza próba: przerwanie w połowie (RST), kalkulator przechodzi w „waiting”.
        val prep = p.client.otaPrepare(meta.version, meta.size, meta.sha256, meta.sig, "stable", false)
        assertEquals(0L, prep.offset)
        val tx = p.phone.send(prep.chan, FileSource(f), prep.gen, 0, prep.block, prep.window)
        // Po połowie: „zerwanie” — dalsze ramki DATA telefonu giną, potem RST (niejawny przy rozłączeniu).
        var cut = false
        p.tamper = { fromPhone, ctrl, f -> if (cut && fromPhone && !ctrl && f[0] == FrameType.DATA.toByte()) null else f }
        withTimeout(10_000) { tx.acked.first { it >= img.size / 2 }.also { cut = true } }
        p.phone.reset(prep.chan, "E_CANCELLED")
        withTimeout(2000) { while (p.client.otaStatus().state != "waiting") kotlinx.coroutines.delay(20) }
        val written = p.client.otaStatus().written
        assertTrue(written > 0)

        p.tamper = { _, _, f -> f }
        // Wznowienie przez OtaInstaller: ten sam obraz → offset > 0, gen 2.
        val progress = mutableListOf<OtaProgress>()
        val rebooted = kotlinx.coroutines.CompletableDeferred<String>()
        p.calculator.onReboot = { rebooted.complete(it) }
        OtaInstaller(p.client).install(f, meta) { progress += it }
        val firstSend = progress.filterIsInstance<OtaProgress.Sending>().first()
        assertEquals(written, firstSend.resumedFrom)
        assertFalse(progress.contains(OtaProgress.Confirm))
        assertEquals("3.0.1", withTimeout(3000) { rebooted.await() })
    }

    @Test fun otaHashMismatchRejected() = runBlocking<Unit> {
        val p = pair()
        val img = DemoCalculator.fakeImage("3.1.0", 100 * 1024)
        p.client.hello(helloReq()); p.client.unlock("1234")
        val prep = p.client.otaPrepare("3.1.0", img.size.toLong(), "00".repeat(32), "c2ln", "beta", false)
        p.phone.send(prep.chan, ByteArraySource(img), prep.gen, 0, prep.block, prep.window).completion.await()
        expectErr("E_HASH") { p.client.otaCommit() }
    }

    @Test fun streamsSurviveCorruptedFrames() = runBlocking<Unit> {
        val p = pair()
        var n = 0
        p.tamper = { _, ctrl, f -> if (!ctrl && f[0] == FrameType.DATA.toByte() && f.size > 100 && n++ % 37 == 2) f.copyOf().also { it[20] = (it[20] + 1).toByte() } else f }
        p.client.hello(helloReq()); p.client.unlock("1234")
        p.calculator.history[0] = HistEntry("q", "x".repeat(60_000), 1)
        assertEquals(60_000, p.client.histGet(0).a.length)
    }

    @Test fun ctrlCrcErrorRetriedOnce() = runBlocking<Unit> {
        val p = pair()
        var broken = 0
        p.tamper = { fromPhone, ctrl, f ->
            if (fromPhone && ctrl && f[0] == FrameType.REQ.toByte() && broken++ == 1) f.copyOf().also { it[f.size - 1] = (it[f.size - 1] + 1).toByte() } else f
        }
        p.client.hello(helloReq())
        assertTrue(p.client.ping().containsKey("upS")) // druga REQ zepsuta → ERR E_CRC → ponowienie
    }

    @Test fun tunnelRelaysBytesToAllowedHostOnly() = runBlocking<Unit> {
        // Lokalny serwer „echo z prefiksem” udaje api.kalkmate.pl:443.
        val server = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
        thread(isDaemon = true) {
            server.accept().use { s ->
                val req = s.getInputStream().readBytes() // do FIN od telefonu
                s.getOutputStream().write("HTTP/1.0 200 OK\r\n\r\n".encodeToByteArray() + req)
                s.shutdownOutput()
            }
        }
        val p = pair()
        val connector = TcpConnector { host, _, timeout ->
            assertEquals("api.kalkmate.pl", host)
            SocketConnector().connect("127.0.0.1", server.localPort, timeout)
        }
        val host = TunnelHost(p.phone, scope, connector)
        p.phone.handler = { cmd, req, ctx ->
            if (cmd == "tun.open") host.handleOpen(req, ctx) else throw RpcException("E_UNKNOWN_CMD")
        }
        p.client.hello(helloReq())
        val payload = ByteArray(150_000) { (it % 251).toByte() }
        val reply = withTimeout(20_000) { p.calculator.tunnelExchange("api.kalkmate.pl", 443, payload) }
        assertArrayEquals("HTTP/1.0 200 OK\r\n\r\n".encodeToByteArray() + payload, reply)
        assertEquals(payload.size.toLong(), host.stats.value.bytesUp)
        withTimeout(2000) { host.stats.first { it.open == 0 } }
        // Host spoza listy.
        val e = expectErr("E_FORBIDDEN") {
            p.calculator.endpoint.request("tun.open", buildJsonObject { put("chan", 99); put("host", "evil.example"); put("port", 443); put("window", 16384) })
        }
        assertEquals("E_FORBIDDEN", e.err)
        server.close()
    }

    @Test fun eventsDelivered() = runBlocking<Unit> {
        val p = pair()
        p.client.hello(helloReq())
        val got = mutableListOf<JsonObject>()
        val j = scope.launch { p.phone.events.collect { if (it.evtName == "solve") got += it } }
        p.calculator.simulateSolve()
        withTimeout(2000) { while (got.size < 4) kotlinx.coroutines.delay(20) }
        j.cancel()
        assertEquals(listOf("connecting", "sending", "waiting", "done"), got.map { it.str("phase") })
        assertTrue(got.all { it.str("transport") == "ble" })
    }

    @Test fun disconnectFailsPending() = runBlocking<Unit> {
        val p = pair()
        p.client.hello(helloReq()); p.client.unlock("1234")
        p.calculator.dialogDelayMs = 5000
        val j = scope.launch { expectErr("E_NET") { p.client.setAiCode("1234", "1") } }
        kotlinx.coroutines.delay(200)
        p.close()
        withTimeout(2000) { j.join() }
    }
}
