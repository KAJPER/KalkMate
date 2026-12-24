"""Testy protokolu flasher_worker (tryb --worker dla aplikacji KalkMate Admin).

Bez sprzetu: porty, esptool i przebieg flashowania sa podmienione.
Uruchom:  python -m unittest discover -s tools/flasher/tests -v
(wymaga pyserial; tkinter i Pillow NIE sa potrzebne)
"""
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
FLASHER_DIR = os.path.dirname(HERE)
sys.path.insert(0, FLASHER_DIR)

# Import flasher.py bez tworzenia keys/ obok skryptu (podmieniamy makedirs na czas importu).
with mock.patch("os.makedirs"):
    import flasher  # noqa: E402
import flasher_common as fc  # noqa: E402
import flasher_worker as fw  # noqa: E402

MAC = "68EE8F6056A4"


class FakeNiimbot:
    FEED_MAX_MM = 5

    @staticmethod
    def feed_mm(value):
        return float(value or 0)

    def __init__(self, ports=("COM29",)):
        self.ports = list(ports)
        self.printed = []

    def bluetooth_ports(self):
        return list(self.ports)

    def render_test_label(self, mm):
        return ("test", mm)

    def print_image_auto(self, port, img, **kw):
        self.printed.append((port, img, kw["feed_after"]))
        return port

    def normalize_id(self, mac):
        import re
        dev = re.sub(r"[^0-9A-Fa-f]", "", mac or "").upper()
        if not re.fullmatch(r"[0-9A-F]{12}", dev):
            raise ValueError(f"Niepoprawne ID kalkulatora: {mac!r}")
        return dev

    def print_id_label(self, port, dev, fw_version=None, **kw):
        self.printed.append((port, dev, fw_version))
        return port


class WorkerTestBase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="kalkflash-")
        self.fw_dir = os.path.join(self.tmp, "fw")
        self.keys = os.path.join(self.tmp, "keys")
        os.makedirs(self.keys)
        self.ports = []
        patches = {
            "CONFIG_PATH": os.path.join(self.tmp, "config.json"),
            "LOG_PATH": os.path.join(self.tmp, "production_log.csv"),
            "KEYS_DIR": self.keys,
            "DATA_DIR": self.tmp,
            "DEFAULT_FW_DIR": self.fw_dir,
            "PROJECT_ROOT": self.tmp,
        }
        for k, v in patches.items():
            p = mock.patch.object(flasher, k, v)
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.nl = FakeNiimbot()
        self.host = fw.Host(flasher.load_config, flasher._tool_cmd, lambda: list(self.ports),
                            config_path=flasher.CONFIG_PATH, log_path=flasher.LOG_PATH,
                            keys_dir=self.keys, data_dir=self.tmp, default_fw_dir=self.fw_dir,
                            project_root=None, frozen=False, nl=self.nl)
        self.lines = []
        self.w = fw.Worker(self.host, self.lines.append)

    # -- pomocnicze --
    def events(self, ev=None):
        out = [json.loads(line) for line in self.lines]
        return [e for e in out if ev is None or e["ev"] == ev]

    def last(self, ev):
        evs = self.events(ev)
        self.assertTrue(evs, f"brak zdarzenia {ev}")
        return evs[-1]

    def cmd(self, name, **kw):
        n = len(self.lines)
        self.w.handle({"cmd": name, "id": name, **kw})
        replies = [json.loads(line) for line in self.lines[n:] if json.loads(line)["ev"] == "reply"]
        self.assertEqual(len(replies), 1)
        return replies[0]

    def make_firmware(self, version="2.2.13"):
        os.makedirs(self.fw_dir, exist_ok=True)
        ver = version.encode()
        for name in ("bootloader.bin", "partitions.bin"):
            with open(os.path.join(self.fw_dir, name), "wb") as f:
                f.write(b"\xe9" + b"\x00" * 63)
        with open(os.path.join(self.fw_dir, "firmware.bin"), "wb") as f:
            f.write(b"\xe9" + b"\x00" * 31 + b"\x00" + ver + b"\x00" + b"\x00" * 32)
        with open(os.path.join(self.fw_dir, "fw_version.txt"), "w") as f:
            f.write(version + "\n")

    def connect_device(self):
        self.ports = [{"port": "COM7", "vid": 0x303A, "pid": 0x1001, "desc": "", "serial": ""}]
        out = f"Chip is ESP32-S3 (QFN56) (revision v0.2)\nMAC: {':'.join(MAC[i:i + 2] for i in range(0, 12, 2))}\n"
        with mock.patch.object(fc, "run_capture", return_value=(0, out, "")), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.w.poll_ports_once()
        self.assertEqual(self.w.dev_state, "ready")


class _InlineThread:
    """threading.Thread uruchamiany od razu w biezacym watku (deterministyczne testy)."""

    def __init__(self, target=None, args=(), kwargs=None, daemon=None):
        self._t, self._a, self._k = target, args, kwargs or {}

    def start(self):
        self._t(*self._a, **self._k)

    def is_alive(self):
        return False

    def join(self, timeout=None):
        pass


class ParseTests(unittest.TestCase):
    def test_parse_valid(self):
        self.assertEqual(fw.parse_command('{"cmd":"ping","id":3}'), {"cmd": "ping", "id": 3})
        self.assertEqual(fw.parse_command(b'{"cmd":"ping"}\r\n'), {"cmd": "ping"})

    def test_parse_blank(self):
        self.assertIsNone(fw.parse_command("   \n"))

    def test_parse_errors(self):
        for bad in ("nope", "[1,2]", '{"id":1}', '{"cmd":5}', '"cmd"'):
            with self.assertRaises(ValueError, msg=bad):
                fw.parse_command(bad)

    def test_encode_is_single_ascii_line(self):
        line = fw.encode_event({"ev": "log", "text": "zażółć\ngęślą — 한국어"})
        self.assertNotIn("\n", line)
        line.encode("ascii")
        self.assertEqual(json.loads(line)["text"], "zażółć\ngęślą — 한국어")


class StateTests(WorkerTestBase):
    def test_hello_emits_full_state(self):
        r = self.cmd("hello")
        self.assertTrue(r["ok"])
        kinds = [e["ev"] for e in self.events()]
        for ev in ("hello", "config", "firmware", "key", "device", "status", "busy"):
            self.assertIn(ev, kinds)
        hello = self.last("hello")
        self.assertEqual(hello["protocol"], fw.PROTOCOL)
        self.assertEqual(hello["modes"], ["DEV", "PROD_DEV", "PROD_REL"])
        self.assertIn({"code": "pl", "name": "Polski"}, hello["langs"])
        self.assertTrue(hello["label_support"])
        self.assertEqual(self.last("key")["status"], "NO_KEY")
        self.assertTrue(self.last("key")["can_generate"])

    def test_unknown_and_private_commands(self):
        self.assertFalse(self.cmd("bogus")["ok"])
        self.assertFalse(self.cmd("__init__")["ok"])
        self.assertFalse(self.cmd("not-ident")["ok"])

    def test_ping_and_shutdown(self):
        self.assertTrue(self.cmd("ping")["pong"])
        self.assertFalse(self.w.handle({"cmd": "shutdown"}))

    def test_firmware_missing_and_present(self):
        self.cmd("firmware_info")
        ev = self.last("firmware")
        self.assertFalse(ev["ok"])
        self.assertEqual(len(ev["missing"]), 3)
        self.make_firmware()
        self.cmd("firmware_info")
        ev = self.last("firmware")
        self.assertTrue(ev["ok"])
        self.assertEqual(ev["version"], "2.2.13")
        self.assertEqual(ev["version_source"], "fw_version.txt")
        self.assertTrue(ev["in_image"])
        self.assertEqual(ev["warnings"], [])

    def test_set_firmware_dir(self):
        r = self.cmd("set_firmware_dir", dir=os.path.join(self.tmp, "nie-ma"))
        self.assertFalse(r["ok"])
        other = os.path.join(self.tmp, "other")
        os.makedirs(other)
        open(os.path.join(other, "firmware.bin"), "wb").close()
        r = self.cmd("set_firmware_dir", dir=other)
        self.assertFalse(r["ok"])
        self.assertIn("bootloader.bin", r["error"])
        self.make_firmware()
        r = self.cmd("set_firmware_dir", dir=self.fw_dir)
        self.assertTrue(r["ok"], r)
        with open(flasher.CONFIG_PATH, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["firmware_bin"], os.path.join(self.fw_dir, "firmware.bin"))

    def test_set_config_whitelist_and_validation(self):
        r = self.cmd("set_config", values={"fe_key_file": "/tmp/evil.bin"})
        self.assertFalse(r["ok"])
        r = self.cmd("set_config", values={"chip": "esp32"})
        self.assertFalse(r["ok"])
        self.assertFalse(self.cmd("set_config", values={"baud": 12345})["ok"])
        self.assertFalse(self.cmd("set_config", values={"baud": "abc"})["ok"])
        self.assertFalse(self.cmd("set_config", values={"esptool": "  "})["ok"])
        self.assertFalse(self.cmd("set_config", values="x")["ok"])
        for bad in (-1, 6, "abc", None):
            self.assertFalse(self.cmd("set_config", values={"label_feed_mm": bad})["ok"], bad)

    def test_set_config_saves(self):
        tool = os.path.join(self.tmp, "esptool.py")
        open(tool, "w").close()
        r = self.cmd("set_config", values={"esptool": tool, "baud": "460800",
                                           "label_printer_port": "COM30",
                                           "label_print_after_flash": False,
                                           "label_feed_mm": 2,
                                           "espsecure": ""})
        self.assertTrue(r["ok"], r)
        with open(flasher.CONFIG_PATH, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(saved["esptool"], tool)
        self.assertEqual(saved["baud"], 460800)
        self.assertEqual(saved["label_printer_port"], "COM30")
        self.assertFalse(saved["label_print_after_flash"])
        self.assertEqual(saved["label_feed_mm"], 2)
        self.assertNotIn("espsecure", saved)
        self.assertEqual(self.last("config")["values"]["baud"], 460800)


class DeviceTests(WorkerTestBase):
    def test_no_ports(self):
        self.w.poll_ports_once()
        self.cmd("get_state")
        dev = self.last("device")
        self.assertEqual(dev["state"], "none")
        self.assertFalse(dev["can_flash"])

    def test_detect_and_read_mac_then_unplug(self):
        self.connect_device()
        dev = self.last("device")
        self.assertEqual((dev["state"], dev["port"], dev["mac"]), ("ready", "COM7", MAC))
        self.assertEqual(dev["chip"], "ESP32-S3 (QFN56) (revision v0.2)")
        self.assertTrue(dev["can_flash"])
        self.assertEqual(self.last("status")["text"], "WYKRYTO URZADZENIE")
        self.ports = []
        self.w.poll_ports_once()
        self.assertEqual(self.last("device")["state"], "none")
        self.assertEqual(self.last("status")["tone"], "idle")

    def test_read_mac_failure(self):
        self.ports = [{"port": "COM7", "vid": 0x303A, "pid": 0x1001}]
        with mock.patch.object(fc, "run_capture", side_effect=fc.ToolTimeout("x")), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.w.poll_ports_once()
        dev = self.last("device")
        self.assertEqual(dev["state"], "error")
        self.assertIn("Timeout", dev["msg"])

    def test_esptool_missing(self):
        self.ports = [{"port": "COM7", "vid": 0x303A, "pid": 0x1001}]
        with mock.patch.object(fc, "run_capture", side_effect=FileNotFoundError()), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.w.poll_ports_once()
        self.assertIn("esptool", self.last("device")["msg"])

    def test_detect_disabled(self):
        self.ports = [{"port": "COM7", "vid": 0x303A, "pid": 0x1001}]
        self.cmd("set_detect", on=False)
        self.w.poll_ports_once()
        self.assertEqual(self.w.current_port, None)


class FlashPlanTests(WorkerTestBase):
    def test_preflight_requires_device(self):
        r = self.cmd("preflight", mode="DEV")
        self.assertFalse(r["ok"])
        self.assertIn("Brak urzadzenia", r["error"])

    def test_preflight_bad_inputs(self):
        self.connect_device()
        self.make_firmware()
        self.assertFalse(self.cmd("preflight", mode="XYZ")["ok"])
        self.assertIn("4 cyfry", self.cmd("preflight", mode="DEV", code="12a4")["error"])
        self.assertFalse(self.cmd("preflight", mode="DEV", code="12345")["ok"])
        self.assertFalse(self.cmd("preflight", mode="DEV", lang="xx")["ok"])
        self.assertFalse(self.cmd("preflight", mode="DEV", mac="000000000000")["ok"])

    def test_preflight_dev_no_confirms(self):
        self.connect_device()
        self.make_firmware()
        r = self.cmd("preflight", mode="DEV", code="1234", lang="pl")
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["confirms"], [])
        self.assertTrue(r["wipe"])
        self.assertEqual(r["mac"], MAC)

    def test_preflight_missing_firmware(self):
        self.connect_device()
        r = self.cmd("preflight", mode="DEV")
        self.assertFalse(r["ok"])
        self.assertIn("Brak plikow", r["error"])

    def test_fw_warning_needs_confirm(self):
        self.connect_device()
        self.make_firmware()
        os.remove(os.path.join(self.fw_dir, "fw_version.txt"))
        r = self.cmd("preflight", mode="DEV")
        self.assertEqual([c["kind"] for c in r["confirms"]], ["fw_warnings"])

    def test_prod_without_key_fails_and_logs(self):
        self.connect_device()
        self.make_firmware()
        r = self.cmd("preflight", mode="PROD_DEV")
        self.assertFalse(r["ok"])
        self.assertEqual(self.last("status")["text"], "BLAD KLUCZA FE!")
        log = fw.read_production_log(flasher.LOG_PATH)
        self.assertEqual(log["rows"][0]["result"], "FAIL")
        self.assertEqual(log["rows"][0]["error"], "[klucz] NO_KEY")

    def test_prod_rel_has_no_confirms(self):
        self.connect_device()
        self.make_firmware()
        self.assertTrue(self.cmd("generate_key", confirm="nowy klucz")["ok"])
        # z kodem AI: NVS czyszczony automatycznie, bez pytania
        r = self.cmd("preflight", mode="PROD_REL", code="4321")
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["confirms"], [])
        self.assertTrue(r["wipe"])
        r = self.cmd("preflight", mode="PROD_REL")
        self.assertEqual(r["confirms"], [])
        self.assertTrue(r["wipe"])     # zawsze: test kamery wymaga okna prowizjonowania
        r = self.cmd("preflight", mode="PROD_REL", wipe_rel=False)
        self.assertTrue(r["wipe"])

    def test_prod_dev_pin_key_tofu(self):
        self.connect_device()
        self.make_firmware()
        with open(os.path.join(self.keys, "flash_encryption_key.bin"), "wb") as f:
            f.write(os.urandom(64))
        self.cmd("key_info")
        self.assertEqual(self.last("key")["status"], "NO_FP")
        r = self.cmd("preflight", mode="PROD_DEV")
        self.assertEqual([c["kind"] for c in r["confirms"]], ["pin_key", "prod_dev"])
        # bez potwierdzenia odcisku -> odmowa, odcisk NIE zapisany
        r = self.cmd("flash", mode="PROD_DEV", confirmed={"prod_dev": True})
        self.assertFalse(r["ok"])
        self.assertFalse(os.path.exists(os.path.join(self.keys, "flash_encryption_key.sha256")))
        with mock.patch.object(fc, "run_flash_job", side_effect=lambda job: _ok_result(job)), \
                mock.patch.object(threading, "Thread", _InlineThread):
            r = self.cmd("flash", mode="PROD_DEV", confirmed={"pin_key": True, "prod_dev": True})
        self.assertTrue(r["ok"], r)
        self.assertEqual(fc.check_fe_key(os.path.join(self.keys, "flash_encryption_key.bin"))["status"], "OK")

    def test_bad_key_length(self):
        self.connect_device()
        self.make_firmware()
        with open(os.path.join(self.keys, "flash_encryption_key.bin"), "wb") as f:
            f.write(os.urandom(32))
        r = self.cmd("preflight", mode="PROD_REL")
        self.assertFalse(r["ok"])
        self.assertIn("64 B", r["error"])

    def test_flash_requires_confirmations(self):
        self.connect_device()
        self.make_firmware()
        self.cmd("generate_key", confirm="NOWY KLUCZ")
        self.assertFalse(self.cmd("flash", mode="PROD_REL")["ok"])   # bez preflightu (brak slownika)
        r = self.cmd("flash", mode="PROD_DEV", confirmed={})
        self.assertFalse(r["ok"])     # PROD_DEV nadal wymaga potwierdzenia
        self.assertFalse(self.w.busy)

    def test_flash_dev_success(self):
        self.connect_device()
        self.make_firmware()
        self.cmd("label_ports")          # jak przy starcie workera: pierwszy port BT
        seen = {}

        def fake_run(job):
            seen.update(mode=job.mode, code=job.code, lang=job.lang, wipe=job.wipe_nvs,
                        tool=job.tool_name, mac=job.mac)
            job.log("[1/6] Stan Flash Encryption (eFuse)...", "step")
            job.status("SPRAWDZAM eFuse...")
            return _ok_result(job)

        with mock.patch.object(fc, "run_flash_job", side_effect=fake_run), \
                mock.patch.object(threading, "Thread", _InlineThread):
            r = self.cmd("flash", mode="DEV", code="9087", lang="de", confirmed={}, mac=MAC, port="COM7")
        self.assertTrue(r["ok"], r)
        self.assertEqual(seen, {"mode": "DEV", "code": "9087", "lang": "de", "wipe": True,
                                "tool": "admin", "mac": MAC})
        self.assertIn({"ev": "step", "index": 1, "total": 6, "text": "Stan Flash Encryption (eFuse)..."},
                      self.events("step"))
        done = self.last("job_done")
        self.assertTrue(done["ok"])
        self.assertEqual(done["fw_version"], "2.2.13")
        self.assertEqual(done["camera"]["status"], "OK")
        self.assertEqual(done["camera"]["verdict"], "ok")
        self.assertEqual(done["camera"]["summary"], "OK 2048x1536 312345B tryb0 OV5640")
        self.assertIn("Kamera: OK 2048x1536, 305 KB", done["camera"]["text"])
        self.assertFalse(done["released"])
        self.assertTrue(self.last("job_started")["camera_test"])
        self.assertTrue(done["label_printed"])
        self.assertEqual(self.nl.printed, [("COM29", MAC, "2.2.13")])
        self.assertFalse(self.w.busy)
        self.assertEqual(self.last("device")["state"], "done")
        self.assertFalse(self.last("device")["can_flash"])
        self.assertEqual(self.last("status")["tone"], "ok")
        rows = self.last("production_log")["rows"]
        self.assertEqual((rows[0]["mac"], rows[0]["result"], rows[0]["tool"]), (MAC, "OK", "admin"))
        self.assertEqual(rows[0]["camera_test"], "OK 2048x1536 312345B tryb0 OV5640")
        # sflashowane -> kolejny flash dopiero po odlaczeniu / odswiezeniu
        self.assertFalse(self.cmd("preflight", mode="DEV")["ok"])
        self.assertFalse([line for line in self.lines if "9087" in line], "kod AI nie moze trafic do zdarzen")

    def test_flash_failure(self):
        self.connect_device()
        self.make_firmware()

        def fake_run(job):
            r = fc.FlashResult(job)
            r.error = "[efuse] esptool exit 2"
            return r

        with mock.patch.object(fc, "run_flash_job", side_effect=fake_run), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.assertTrue(self.cmd("flash", mode="DEV", confirmed={})["ok"])
        done = self.last("job_done")
        self.assertFalse(done["ok"])
        self.assertEqual(done["error"], "[efuse] esptool exit 2")
        self.assertEqual(done["camera"]["status"], "NOT_RUN")
        self.assertEqual(done["camera"]["verdict"], "skip")
        self.assertEqual(self.last("device")["state"], "ready")   # mozna ponowic
        self.assertEqual(self.last("status")["tone"], "err")
        self.assertEqual(self.nl.printed, [])

    def test_flash_camera_failure_status(self):
        self.connect_device()
        self.make_firmware("2.3.9")

        def fake_run(job):
            r = fc.FlashResult(job)
            r.fw = fc.firmware_info(job.cfg, None)
            r.boot_check = "OK"
            r.camera = fc.parse_cam_reply("KALKPROV:CAM:ERR:NOSENSOR")
            r.error = "[kamera] Kamera nie robi zdjecia (NOSENSOR) - NIE WYSYLAJ"
            return r

        with mock.patch.object(fc, "run_flash_job", side_effect=fake_run), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.assertTrue(self.cmd("flash", mode="DEV", confirmed={})["ok"])
        done = self.last("job_done")
        self.assertFalse(done["ok"])
        self.assertEqual(done["camera"]["verdict"], "fail")
        self.assertEqual(done["camera"]["reason"], "NOSENSOR")
        self.assertEqual(self.last("status")["text"], "KAMERA NIE ROBI ZDJECIA — NIE WYSYLAJ")
        self.assertEqual(self.last("production_log")["rows"][0]["camera_test"], "FAIL:NOSENSOR")

    def run_camera_job(self, cam, error=""):
        self.connect_device()
        self.make_firmware("2.4.1")

        def fake_run(job):
            r = _ok_result(job)
            r.camera = fc.parse_cam_reply(cam) if isinstance(cam, str) else cam
            r.ok, r.error = not error, error
            return r

        with mock.patch.object(fc, "run_flash_job", side_effect=fake_run), \
                mock.patch.object(threading, "Thread", _InlineThread):
            self.assertTrue(self.cmd("flash", mode="DEV", confirmed={})["ok"])
        return self.last("job_done")

    def test_flash_bad_picture_status(self):
        done = self.run_camera_job("KALKPROV:CAM:ERR:STRIPES:0.97", error="[kamera] Zdjecie w pionowe pasy")
        self.assertFalse(done["ok"])
        self.assertEqual(done["camera"]["verdict"], "fail")
        self.assertEqual(self.last("status"), {"ev": "status", "tone": "err",
                                               "text": "KAMERA: PASY ZAMIAST ZDJECIA — NIE WYSYLAJ"})
        self.assertEqual(self.last("production_log")["rows"][0]["camera_test"], "FAIL:STRIPES:0.97")

    def test_flash_camera_warning_is_success_but_visible(self):
        done = self.run_camera_job("KALKPROV:CAM:OK:2048x1536:312345:0:OV5640:Q1:W=NOFOCUS,DARK")
        self.assertTrue(done["ok"])
        self.assertEqual(done["camera"]["verdict"], "warn")
        self.assertEqual(done["camera"]["warnings"], ["NOFOCUS", "DARK"])
        self.assertEqual(self.last("status"), {"ev": "status", "tone": "warn",
                                               "text": "SUKCES, ale SPRAWDZ KAMERE — patrz log"})
        self.assertTrue([e for e in self.events("log") if e["level"] == "warn" and "autofocus" in e["text"]])
        self.assertEqual(self.last("device")["state"], "done")
        self.assertEqual(self.last("production_log")["rows"][0]["camera_test"],
                         "OK 2048x1536 312345B tryb0 OV5640 W=NOFOCUS,DARK")

    def test_no_boot_is_not_blamed_on_camera(self):
        self.run_camera_job({"status": "NO_BOOT"}, error="[start] urzadzenie nie wystartowalo")
        self.assertEqual(self.last("status")["text"], "BLAD! — patrz log, NIE WYSYLAJ")

    def test_busy_blocks_mutating(self):
        self.w.busy = True
        for name in ("set_config", "set_firmware_dir", "generate_key", "preflight", "flash"):
            r = self.cmd(name)
            self.assertFalse(r["ok"])
            self.assertIn("Trwa programowanie", r["error"])
        self.assertTrue(self.cmd("ping")["ok"])
        self.assertTrue(self.cmd("production_log")["ok"])


class KeyAndLabelTests(WorkerTestBase):
    def test_generate_key(self):
        r = self.cmd("generate_key", confirm="tak")
        self.assertFalse(r["ok"])
        self.assertFalse(os.path.exists(os.path.join(self.keys, "flash_encryption_key.bin")))
        r = self.cmd("generate_key", confirm="NOWY KLUCZ")
        self.assertTrue(r["ok"], r)
        self.assertEqual(len(r["sha256"]), 64)
        self.assertEqual(os.path.getsize(os.path.join(self.keys, "flash_encryption_key.bin")), 64)
        self.assertEqual(self.last("key")["status"], "OK")
        r = self.cmd("generate_key", confirm="NOWY KLUCZ")
        self.assertFalse(r["ok"])
        self.assertIn("nigdy go nie nadpisuje", r["error"])

    def test_generate_key_refuses_with_orphan_fingerprint(self):
        with open(os.path.join(self.keys, "flash_encryption_key.sha256"), "w") as f:
            f.write("a" * 64 + "  flash_encryption_key.bin\n")
        r = self.cmd("generate_key", confirm="NOWY KLUCZ")
        self.assertFalse(r["ok"])
        self.assertIn("PRZYWROC", r["error"])

    def test_label_ports_selects_first(self):
        r = self.cmd("label_ports")
        self.assertEqual(r["ports"], ["COM29"])
        self.assertEqual(self.last("label_ports")["selected"], "COM29")
        with open(flasher.CONFIG_PATH, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["label_printer_port"], "COM29")

    def test_print_label(self):
        self.assertFalse(self.cmd("print_label", device_id="xyz")["ok"])
        self.assertFalse(self.cmd("print_label", device_id=MAC)["ok"])   # brak portu
        self.cmd("label_ports")
        with mock.patch.object(threading, "Thread", _InlineThread):
            r = self.cmd("print_label", device_id="68:ee:8f:60:56:a4")
        self.assertTrue(r["ok"], r)
        self.assertEqual(self.nl.printed, [("COM29", MAC, None)])
        self.assertTrue(self.last("label_result")["ok"])

    def test_print_test_label_saves_feed(self):
        self.cmd("label_ports")
        self.assertFalse(self.cmd("print_test_label", feed_mm=9)["ok"])
        with mock.patch.object(threading, "Thread", _InlineThread):
            r = self.cmd("print_test_label", feed_mm=1.5)
            self.cmd("print_label", device_id=MAC)
        self.assertTrue(r["ok"], r)
        self.assertEqual(self.nl.printed, [("COM29", ("test", 1.5), 1.5), ("COM29", MAC, None)])
        self.assertTrue(self.last("label_result")["ok"])
        with open(flasher.CONFIG_PATH, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["label_feed_mm"], 1.5)

    def test_print_label_without_pillow(self):
        self.w.h.nl = None
        r = self.cmd("print_label", device_id=MAC)
        self.assertFalse(r["ok"])
        self.assertIn("Pillow", r["error"])
        self.assertEqual(self.cmd("label_ports")["ports"], [])


class ProductionLogTests(WorkerTestBase):
    def test_read_log_newest_first(self):
        for i in range(5):
            fc.append_production_log(flasher.LOG_PATH, {"mac": f"MAC{i}", "mode": "DEV", "result": "OK"})
        r = self.cmd("production_log", limit=3)
        self.assertEqual(r["total"], 5)
        ev = self.last("production_log")
        self.assertEqual([row["mac"] for row in ev["rows"]], ["MAC4", "MAC3", "MAC2"])
        self.assertTrue(ev["exists"])
        self.assertIsNone(ev["pending_path"])

    def test_missing_log(self):
        self.cmd("production_log", limit="x")
        ev = self.last("production_log")
        self.assertFalse(ev["exists"])
        self.assertEqual(ev["rows"], [])


class RunLoopTests(WorkerTestBase):
    def test_run_handles_garbage_and_eof(self):
        stdin = io.BytesIO(b'{"cmd":"ping","id":1}\nnot json\n\n{"cmd":"production_log","id":2}\n')
        self.assertEqual(self.w.run(stdin), 0)
        replies = self.events("reply")
        self.assertEqual([r["id"] for r in replies], [1, None, 2])
        self.assertFalse(replies[1]["ok"])
        self.assertEqual(self.events()[0]["ev"], "hello")

    def test_run_stops_on_shutdown(self):
        stdin = io.BytesIO(b'{"cmd":"shutdown","id":"s"}\n{"cmd":"ping","id":"never"}\n')
        self.w.run(stdin)
        self.assertEqual([r["id"] for r in self.events("reply")], ["s"])

    def test_broken_stdout_does_not_raise(self):
        def broken(_line):
            raise BrokenPipeError()
        w = fw.Worker(self.host, broken)
        w.emit("log", text="x")   # nie rzuca

    def test_subprocess_end_to_end(self):
        """Prawdziwy proces: flasher.py --worker, bez urzadzen. (Jak kazde uruchomienie
        flashera w trybie dev - przepisuje config.json obok flasher.py.)"""
        import subprocess
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        p = subprocess.run([sys.executable, os.path.join(FLASHER_DIR, "flasher.py"), "--worker"],
                           input=b'{"cmd":"ping","id":1}\n{"cmd":"shutdown","id":2}\n',
                           capture_output=True, timeout=60, env=env, cwd=self.tmp)
        self.assertEqual(p.returncode, 0, p.stderr.decode(errors="replace"))
        evs = [json.loads(line) for line in p.stdout.decode("ascii").splitlines()]
        self.assertEqual(evs[0]["ev"], "hello")
        self.assertEqual([e["id"] for e in evs if e["ev"] == "reply"], [1, 2])


def _ok_result(job):
    r = fc.FlashResult(job)
    r.ok = True
    r.fw = fc.firmware_info(job.cfg, None)
    r.nvs_erased = job.wipe_nvs
    r.boot_check = "OK"
    r.camera = fc.parse_cam_reply("KALKPROV:CAM:OK:2048x1536:312345:0:OV5640:Q1:M128:C45")
    return r


if __name__ == "__main__":
    unittest.main()
