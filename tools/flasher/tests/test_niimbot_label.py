"""Testy protokolu Niimbot (niimbot_label.py) na atrapie drukarki - bez sprzetu.

Uruchom:  python -m unittest discover -s tools/flasher/tests -v
(wymaga pyserial i Pillow)
"""
import io
import json
import os
import shutil
import struct
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
FLASHER_DIR = os.path.dirname(HERE)
sys.path.insert(0, FLASHER_DIR)
sys.path.insert(0, HERE)

try:
    import PIL  # noqa: F401
    import niimbot_label as nl
except ImportError:  # pragma: no cover
    nl = None

from fake_niimbot import FakeDevice, FakeSerial, MultiPort, pkt  # noqa: E402

MAC = "14C19F442A48"


@unittest.skipIf(nl is None, "brak Pillow")
class Base(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(nl, "OPEN_BACKOFF", (0.01, 0.02, 0.03))
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(nl.close_connections)
        self.logs = []

    def img(self):
        return nl.render_id_label(MAC, "2.2.13")

    def assert_printed(self, dev, img, copies=1, job=0):
        self.assertGreater(len(dev.jobs), job, "brak zakonczonego zadania")
        j = dev.jobs[job]
        rows, cols, data = nl.image_rows(img)
        self.assertEqual((j["size"]["rows"], j["size"]["cols"], j["size"]["copies"]), (rows, cols, copies))
        self.assertEqual(j["printed"], copies)
        got = [j["rows"].get(y) for y in range(rows)]
        self.assertEqual(got, data, "obraz odtworzony z pakietow rozni sie od zrodla")
        return j


class PacketTests(Base):
    def test_packet_frame(self):
        # z niimbluelib dumps: 55 55 40 01 08 49 aa aa (PrinterInfo / model)
        self.assertEqual(nl._pkt(0x40, b"\x08").hex(), "5555400108" + "49aaaa")

    def test_reader_resync(self):
        r = nl.PacketReader()
        good = pkt(0x31, b"\x01")
        bad = bytearray(pkt(0x33, b"\x01"))
        bad[5] ^= 0xFF                                   # zla suma kontrolna
        stream = b"\x00\x13\x55" + bytes(bad) + b"\xaa\x55\x55\xff" + good + pkt(0x02, b"\x01")
        for i in range(0, len(stream), 3):               # bajty przychodza kawalkami
            r.feed(stream[i:i + 3])
        out = []
        while (p := r.take()) is not None:
            out.append(p)
        self.assertEqual(out, [(0x31, b"\x01"), (0x02, b"\x01")])
        self.assertGreater(r.garbage, 0)

    def test_encode_compresses_and_roundtrips(self):
        img = self.img()
        rows, cols, packets = nl.encode_image(img)
        self.assertEqual((rows, cols), (nl.LABEL_H, nl.LABEL_W))
        self.assertLess(len(packets), rows // 2, "powtarzajace sie wiersze powinny isc jednym pakietem")
        # 0x85: pozycja, 3 bajty licznikow, repeat, 72 bajty wiersza
        b85 = [p for p in packets if p[2] == 0x85]
        self.assertTrue(b85)
        self.assertTrue(all(p[3] == 2 + 3 + 1 + cols // 8 for p in b85))
        # liczniki "split" (576 px / 8 / 3 = 24 bajty na czesc) sumuja sie do liczby czarnych punktow
        _, _, data = nl.image_rows(img)
        y = struct.unpack(">H", b85[0][4:6])[0]
        black = sum(bin(b).count("1") for b in data[y])
        self.assertEqual(sum(b85[0][6:9]), black)


class PrintTests(Base):
    def test_full_print_b1_pro_sequence(self):
        dev = FakeDevice(model=4097)
        img = self.img()
        used = nl.print_image_auto("COM7", img, 1, serial_factory=dev.factory, log=self.logs.append)
        self.assertEqual(used, "COM7")
        j = self.assert_printed(dev, img)
        # B1 Pro = protokol 5 -> sekwencja "D110M_V4" (niimbluelib): bez PageStart,
        # PrintStart 9 B, SetPageSize 13 B, PrintStatus bez czekania przed rozmiarem strony
        self.assertEqual(len(j["start"]), 9)
        self.assertEqual(len(j["size"]["raw"]), 13)
        self.assertFalse(j["page_start"])
        cmds = dev.commands()
        i_start, i_size = cmds.index(0x01), cmds.index(0x13)
        self.assertIn(0xA3, cmds[i_start:i_size])
        self.assertLess(cmds.index(0x23), cmds.index(0x21))          # typ etykiety przed gestoscia
        self.assertEqual(cmds[cmds.index(0xF3) + 1], 0xDC)           # heartbeat po PrintEnd
        self.assertLess(cmds.index(0xE3), cmds.index(0xF3))
        self.assertIn(0xA3, cmds[cmds.index(0xE3):cmds.index(0xF3)])  # status sprawdzony przed PrintEnd
        self.assertEqual(dev.open_handles, 0, "port musi byc zamkniety")
        self.assertEqual(dev.rows_dropped, 0)

    def test_full_print_b1_sequence(self):
        dev = FakeDevice(model=4096, connect_result=1)
        img = nl.render_back_label("A123")
        nl.print_image_auto("COM7", img, 1, serial_factory=dev.factory)
        j = self.assert_printed(dev, img)
        self.assertEqual(len(j["start"]), 7)
        self.assertEqual(len(j["size"]["raw"]), 6)
        self.assertTrue(j["page_start"])
        self.assertEqual(dev.open_handles, 0)

    def test_multi_copy_one_job(self):
        dev = FakeDevice()
        img = nl.render_back_label("SN-1")
        nl.print_image_on("COM7", img, 3, serial_factory=dev.factory)
        self.assertEqual(len(dev.jobs), 1, "kopie = jedno zadanie, a nie 3 osobne")
        j = self.assert_printed(dev, img, copies=3)
        self.assertEqual(struct.unpack(">H", j["start"][:2])[0], 3)
        n_rows = sum(1 for c in dev.commands() if c in (0x83, 0x84, 0x85))
        self.assertEqual(n_rows, len(nl.encode_image(img)[2]), "obraz wyslany tylko raz")

    def test_feed_extends_label_in_same_job(self):
        dev = FakeDevice()
        img = self.img()
        nl.print_image_auto("COM7", img, 2, serial_factory=dev.factory, feed_after=2)
        self.assertEqual(len(dev.jobs), 1)
        j = dev.jobs[0]
        rows, _, data = nl.image_rows(img)
        self.assertEqual(j["size"]["rows"], rows + 24)            # 2 mm przy 300 dpi
        got = [j["rows"][y] for y in range(rows + 24)]
        self.assertEqual(got[:rows], data, "tresc etykiety bez zmian")
        self.assertEqual(set(got[rows:]), {bytes(72)}, "pas wysuwu musi byc pusty")

    def test_print_waits_until_printer_is_ready(self):
        # B1 Pro fw 2.18: "typ etykiety" odrzucony (00) tuz po poprzednim wydruku
        for model in (4096, 4097):
            dev = FakeDevice(model=model, refuse_after_end=2)
            for _ in range(2):
                nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory, keep_alive=5)
            self.assertEqual(len(dev.jobs), 2)
            nl.close_connections()

    def test_feed_setting_is_clamped(self):
        self.assertEqual([nl.feed_mm(v) for v in (None, "x", -1, 2, "2.5", 99)], [0, 0, 0, 2, 2.5, 5])

    def test_retry_on_failed_open(self):
        dev = FakeDevice(fail_opens=2)
        nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory, log=self.logs.append)
        self.assertEqual(dev.opens, 3)
        self.assertEqual(len(dev.jobs), 1)
        self.assertTrue(any("ponawiam" in m for m in self.logs))
        self.assertEqual(dev.open_handles, 0)

    def test_open_fails_clear_message(self):
        dev = FakeDevice(fail_opens=99)
        with self.assertRaises(nl.NiimbotConnectError) as cm:
            nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory)
        self.assertIn("nie odpowiada", str(cm.exception))
        self.assertEqual(dev.opens, 3)

    def test_missing_port_no_retry(self):
        mp = MultiPort()
        with self.assertRaises(nl.NiimbotConnectError) as cm:
            nl.print_image_auto("COM9", self.img(), serial_factory=mp.factory)
        self.assertIn("Nie ma portu COM9", str(cm.exception))

    def test_busy_port_waits(self):
        dev = FakeDevice(fail_opens=5, open_error="PermissionError(13, 'Access is denied.', None, 5)")
        nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory, port_busy_wait=2.0)
        self.assertEqual(dev.opens, 6)
        self.assertEqual(len(dev.jobs), 1)

    def test_fallback_to_working_port(self):
        incoming = FakeDevice(silent=True)        # port "przychodzacy": otwiera sie, milczy
        printer = FakeDevice()
        mp = MultiPort(COM8=incoming, COM7=printer)
        t0 = time.monotonic()
        used = nl.print_image_auto("COM8", self.img(), candidates=["COM8", "COM7"], serial_factory=mp.factory)
        self.assertEqual(used, "COM7")
        self.assertEqual(len(printer.jobs), 1)
        self.assertEqual(incoming.open_handles + printer.open_handles, 0)
        self.assertLess(time.monotonic() - t0, 8)
        self.assertNotIn(0x01, incoming.commands(), "na martwym porcie nie wolno zaczynac druku")

    def test_resync_on_garbage_and_latency(self):
        dev = FakeDevice(garbage=b"\x00\xff\x55\xaa\x55", latency=0.02)
        img = self.img()
        nl.print_image_auto("COM7", img, serial_factory=dev.factory)
        self.assert_printed(dev, img)

    def test_lost_first_packet_after_connect(self):
        dev = FakeDevice(drop_first=1)
        nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory)
        self.assertEqual(len(dev.jobs), 1)

    def test_stale_response_not_taken_as_answer(self):
        # Spozniona odpowiedz z poprzedniej komendy (np. 0xB3) nie moze zostac uznana
        # za odpowiedz na SetDensity - dopasowanie po kodzie odpowiedzi.
        dev = FakeDevice()
        with nl.NiimbotPrinter("COM7", serial_factory=dev.factory) as p:
            p.s.queue.append((0, pkt(0x31, b"\x00")))        # "odmowa" z poprzedniego zadania
            p.s.queue.append((time.monotonic() + 0.05, pkt(0xB3, b"\x00\x00\x00\x00")))
            p._ok("gestosc", nl.CMD_SET_DENSITY, [3])         # nie rzuca: wlasciwe 0x31/01 przychodzi
        self.assertEqual(dev.open_handles, 0)

    def test_busy_printer_retries_start(self):
        dev = FakeDevice(busy_starts=2)
        nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory)
        self.assertEqual(len(dev.jobs), 1)
        cmds = dev.commands()
        self.assertIn(0xF3, cmds[:cmds.index(0x13)], "zajeta -> PrintEnd i ponowienie")

    def test_lid_open_fails_fast(self):
        dev = FakeDevice(lid_open=True)
        t0 = time.monotonic()
        with self.assertRaises(nl.NiimbotPrintError) as cm:
            nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory)
        self.assertIn("otwarta klapka", str(cm.exception))
        self.assertLess(time.monotonic() - t0, 3)
        self.assertEqual(dev.open_handles, 0)

    def test_status_error_reported(self):
        dev = FakeDevice(status_error=0x02)
        with self.assertRaises(nl.NiimbotPrintError) as cm:
            nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory)
        self.assertIn("brak etykiet", str(cm.exception))
        self.assertIn(0xF3, dev.commands(), "zadanie zamkniete mimo bledu")

    def test_timeout_path_closes_port(self):
        dev = FakeDevice(mute_after=0xE3)       # drukarka milknie po PageEnd
        t0 = time.monotonic()
        with self.assertRaises(nl.NiimbotTimeout):
            nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory, timeout=1.0)
        self.assertLess(time.monotonic() - t0, 10)
        self.assertEqual(dev.open_handles, 0, "port zamkniety takze po timeoucie")
        self.assertIn(0xF3, dev.commands())

    def test_rows_paced(self):
        # Drukarka gubi wiersze przychodzace czesciej niz co 5 ms. Bez odstepow
        # (jak stara wersja) etykieta wychodzi niepelna; z odstepem 10 ms - cala.
        img = self.img()
        dev = FakeDevice(min_row_gap=0.005)
        with nl.NiimbotPrinter("COM7", serial_factory=dev.factory, row_interval=0) as p:
            with self.assertRaises(nl.NiimbotPrintError):
                p.print_image(img, timeout=1.0)
        self.assertGreater(dev.rows_dropped, 0)
        dev = FakeDevice(min_row_gap=0.005)
        nl.print_image_auto("COM7", img, serial_factory=dev.factory)
        self.assertEqual(dev.rows_dropped, 0)
        self.assert_printed(dev, img)

    def test_second_print_after_drop_after_end(self):
        # B1 Pro gubi 1. pakiet po PrintEnd - heartbeat po PrintEnd go "zjada",
        # wiec kolejny druk na tym samym polaczeniu idzie bez czekania.
        dev = FakeDevice(drop_after_end=True)
        img = self.img()
        nl.print_image_auto("COM7", img, serial_factory=dev.factory, keep_alive=5)
        nl.print_image_auto("COM7", img, serial_factory=dev.factory, keep_alive=5)
        self.assertEqual(len(dev.jobs), 2)
        self.assertEqual(dev.opens, 1, "drugi druk na tym samym polaczeniu")
        self.assertEqual(dev.open_handles, 1)
        nl.close_connections()
        self.assertEqual(dev.open_handles, 0)

    def test_keep_alive_expires(self):
        dev = FakeDevice()
        nl.print_image_auto("COM7", self.img(), serial_factory=dev.factory, keep_alive=0.2)
        self.assertEqual(dev.open_handles, 1)
        time.sleep(0.5)
        self.assertEqual(dev.open_handles, 0)

    def test_reconnect_when_link_died(self):
        dev = FakeDevice()
        img = self.img()
        nl.print_image_auto("COM7", img, serial_factory=dev.factory, keep_alive=5)
        dev.handles[-1].broken = True          # Bluetooth zerwany miedzy wydrukami
        nl.print_image_auto("COM7", img, serial_factory=dev.factory, keep_alive=5)
        self.assertEqual(len(dev.jobs), 2)
        self.assertEqual(dev.opens, 2)
        nl.close_connections()
        self.assertEqual(dev.open_handles, 0)

    def test_print_id_label_returns_port(self):
        dev = FakeDevice()
        self.assertEqual(nl.print_id_label("COM7", MAC, "2.2.13", serial_factory=dev.factory), "COM7")
        self.assertEqual(len(dev.jobs), 1)


class DiscoveryTests(Base):
    def _comports(self):
        P = type("P", (), {})

        def mk(dev, desc, hwid):
            p = P()
            p.device, p.description, p.hwid = dev, desc, hwid
            return p
        return [
            mk("COM3", "USB JTAG/serial debug unit", "USB VID:PID=303A:1001"),
            mk("COM8", "Standard Serial over Bluetooth link (COM8)",
               "BTHENUM\\{00001101-0000-1000-8000-00805F9B34FB}_LOCALMFG&0000\\7&1&0&000000000000_00000001"),
            mk("COM7", "Standard Serial over Bluetooth link (COM7)",
               "BTHENUM\\{00001101-0000-1000-8000-00805F9B34FB}_LOCALMFG&0002\\7&1&0&5F360A0A32BB_C00000000"),
        ]

    def test_bluetooth_ports_incoming_last(self):
        with mock.patch("serial.tools.list_ports.comports", self._comports):
            self.assertEqual(nl.bluetooth_ports(), ["COM7", "COM8"])
            info = nl.bluetooth_port_info()
        self.assertTrue(info[1]["incoming"])

    def test_probe_ports_parallel(self):
        mp = MultiPort(COM7=FakeDevice(), COM8=FakeDevice(silent=True))
        t0 = time.monotonic()
        res = nl.probe_ports(["COM8", "COM7"], serial_factory=mp.factory)
        took = time.monotonic() - t0
        by = {r["port"]: r for r in res}
        self.assertTrue(by["COM7"]["ok"])
        self.assertFalse(by["COM8"]["ok"])
        self.assertEqual(by["COM7"]["model"], "B1 Pro")
        self.assertEqual(by["COM7"]["firmware"], "2.12")
        self.assertEqual(by["COM7"]["battery"], 40)
        self.assertTrue(by["COM7"]["lid_closed"])
        self.assertTrue(by["COM7"]["paper"])
        self.assertEqual(by["COM7"]["task"], "v4")
        self.assertEqual(len(by["COM7"]["rtt_ms"]), 3)
        self.assertLess(took, 6)
        line = nl.describe_probe(by["COM7"])
        self.assertIn("B1 Pro", line)
        self.assertIn("ms", line)
        self.assertIn("NIE DZIALA", nl.describe_probe(by["COM8"]))
        self.assertEqual(mp.devices["COM7"].open_handles + mp.devices["COM8"].open_handles, 0)

    def test_diag_output(self):
        mp = MultiPort(COM7=FakeDevice(), COM8=FakeDevice(silent=True))
        out = []
        orig = nl._probe
        with mock.patch("serial.tools.list_ports.comports", self._comports), \
                mock.patch.object(nl, "_probe", lambda pt, **kw: orig(pt, serial_factory=mp.factory, **kw)):
            ok = nl.diag(out=out.append)
        self.assertEqual(ok, ["COM7"])
        text = "\n".join(out)
        self.assertIn("PRZYCHODZACY", text)
        self.assertIn("Dzialajacy port drukarki: COM7", text)


@unittest.skipIf(nl is None, "brak Pillow")
class CliTests(Base):
    """flasher.py --niimbot-back / --niimbot-diag (wolane z aplikacji admina)."""

    def setUp(self):
        super().setUp()
        with mock.patch("os.makedirs"):
            import flasher
        self.flasher = flasher
        self.tmp = tempfile.mkdtemp(prefix="kalkniim-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        for k, v in {"CONFIG_PATH": os.path.join(self.tmp, "config.json"), "KEYS_DIR": self.tmp,
                     "DATA_DIR": self.tmp, "DEFAULT_FW_DIR": self.tmp}.items():
            p = mock.patch.object(flasher, k, v)
            p.start()
            self.addCleanup(p.stop)
        self.printer = FakeDevice()
        self.mp = MultiPort(COM7=self.printer, COM8=FakeDevice(silent=True))
        for target, val in ((nl, "_serial_factory"), ):
            p = mock.patch.object(target, val, lambda: self.mp.factory)
            p.start()
            self.addCleanup(p.stop)
        p = mock.patch.object(nl, "bluetooth_ports", lambda: ["COM8", "COM7"])
        p.start()
        self.addCleanup(p.stop)

    def run_cli(self, fn, argv):
        buf = io.StringIO()
        with redirect_stdout(buf), mock.patch("sys.stderr", io.StringIO()):
            code = fn(argv)
        return code, buf.getvalue().strip().splitlines()

    def cfg(self):
        with open(self.flasher.CONFIG_PATH, encoding="utf-8") as f:
            return json.load(f)

    def test_back_label_copies_and_caches_port(self):
        code, lines = self.run_cli(self.flasher._cli_niimbot_back, ["SN-77", "2"])
        self.assertEqual(code, 0, lines)
        self.assertEqual(lines[-1], "OK COM7 SN SN-77 x2")
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertEqual(self.printer.jobs[0]["size"]["copies"], 2)
        self.assertEqual(self.cfg()["label_printer_port"], "COM7")
        self.assertEqual(self.printer.open_handles, 0)

    def test_back_label_error_last_line(self):
        self.printer.lid_open = True
        code, lines = self.run_cli(self.flasher._cli_niimbot_back, ["SN-1"])
        self.assertEqual(code, 1)
        self.assertTrue(lines[-1].startswith("BLAD: "), lines)
        self.assertIn("klapka", lines[-1])

    def test_worker_probe_and_print(self):
        import flasher_worker as fw
        f = self.flasher
        host = fw.Host(f.load_config, f._tool_cmd, lambda: [], config_path=f.CONFIG_PATH,
                       log_path=os.path.join(self.tmp, "production_log.csv"), keys_dir=self.tmp,
                       data_dir=self.tmp, default_fw_dir=self.tmp, nl=nl)
        lines = []
        w = fw.Worker(host, lines.append)
        orig = nl._probe
        with mock.patch.object(nl, "_probe", lambda pt, **kw: orig(pt, serial_factory=self.mp.factory, **kw)):
            w.handle({"cmd": "label_ports", "id": 1})
            # najpierw wybrany pierwszy port z listy (COM8 - "przychodzacy"), sonda w tle poprawia
            deadline = time.monotonic() + 15
            while w._label_probing and time.monotonic() < deadline:
                time.sleep(0.05)
        evs = [json.loads(x) for x in lines]
        lp = [e for e in evs if e["ev"] == "label_ports"]
        self.assertEqual(lp[0]["selected"], "COM8")
        self.assertEqual(lp[-1]["selected"], "COM7")
        self.assertTrue(any(p["port"] == "COM7" and p["ok"] for p in lp[-1]["probe"]))
        self.assertEqual(self.cfg()["label_printer_port"], "COM7")
        ok, err = w.print_label(MAC, "2.2.13")
        self.assertTrue(ok, err)
        ok, err = w.print_label(MAC, "2.2.13")
        self.assertTrue(ok, err)
        self.assertEqual(len(self.printer.jobs), 2)
        self.assertEqual(self.printer.opens, 2, "sonda + jedno polaczenie na oba wydruki (keep-alive)")
        nl.close_connections()
        self.assertEqual(self.printer.open_handles, 0)

    def test_diag_cli(self):
        orig = nl._probe
        with mock.patch.object(nl, "_probe", lambda pt, **kw: orig(pt, serial_factory=self.mp.factory, **kw)), \
                mock.patch.object(nl, "bluetooth_port_info", lambda: [
                    {"port": "COM7", "description": "BT", "hwid": "BTHENUM", "incoming": False},
                    {"port": "COM8", "description": "BT", "hwid": "BTHENUM&000000000000_", "incoming": True}]), \
                mock.patch("serial.tools.list_ports.comports", lambda: []):
            code, lines = self.run_cli(self.flasher._cli_niimbot_diag, [])
        self.assertEqual(code, 0, lines)
        text = "\n".join(lines)
        self.assertIn("COM7: OK, B1 Pro", text)
        self.assertIn("label_printer_port = COM7", text)
        self.assertEqual(self.cfg()["label_printer_port"], "COM7")


if __name__ == "__main__":
    unittest.main()
