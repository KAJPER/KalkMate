"""Testy przebiegu flashowania (flasher_common._run_job) i testu kamery (KALKPROV:CAMTEST).

Bez sprzetu: esptool/espefuse (EspTools), port szeregowy i start urzadzenia sa
podmienione. Sprawdzamy KOLEJNOSC krokow - zwlaszcza ze Release (eFuse
DIS_DOWNLOAD_MANUAL_ENCRYPT) nigdy nie jest palony bez poprawnego startu,
prowizjonowania i testu kamery.
Uruchom:  python -m unittest discover -s tools/flasher/tests -v
"""
import zlib
import base64
import csv
import hashlib
import os
import shutil
import struct
import sys
import tempfile
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import flasher_common as fc  # noqa: E402

MAC = "68EE8F6056A4"
_real_sleep = time.sleep
# Firmware z analiza obrazu (Q1); CAM_OK_NOQ1 = 2.3.9/2.4.0 - sam JPEG, bez oceny tresci.
CAM_OK_NOQ1 = "KALKPROV:CAM:OK:2048x1536:312345:0:OV5640"
CAM_OK = CAM_OK_NOQ1 + ":Q1:M128:C45"
# Bledy tresci zdjecia / linii danych: (odpowiedz, poczatek tekstu, fragment instrukcji)
CAM_IMAGE_ERRORS = (
    ("STRIPES:v=0.97/h=0.02", "Zdjecie w pionowe pasy", "2,8 V"),
    ("ROWS:h=0.95", "Zdjecie w poziome pasy", "2,8 V"),
    ("BLACK:3", "Zdjecie jest czarne", "odslon obiektyw"),
    ("WHITE:252", "Zdjecie jest cale biale (przeswietlone)", "odwroc kamere od lampy"),
    ("FLAT:2", "Zdjecie jest jednolite, bez zadnych szczegolow", "zadrukowana, oswietlona kartke"),
    ("DATALINE:D3", "Uszkodzona linia danych kamery", "zlaczu FFC"),
    ("DATASHORT:D2-D3", "Zwarte linie danych kamery", "mostek cyny"),
    ("DECODE", "Zdjecie z kamery jest uszkodzone", "nie daje sie rozkodowac"),
)


def _partitions_bin():
    """Minimalna tablica partycji: nvs 0x9000, otadata 0xE000, app0 0x10000 (+ MD5)."""
    def entry(ptype, sub, off, size, label):
        return struct.pack("<2sBBII16sI", b"\xAA\x50", ptype, sub, off, size,
                           label.encode().ljust(16, b"\x00"), 0)
    data = (entry(1, 2, 0x9000, 0x5000, "nvs") + entry(1, 0, 0xE000, 0x2000, "otadata")
            + entry(0, 0x10, 0x10000, 0x300000, "app0"))
    md5 = b"\xEB\xEB" + b"\xFF" * 14 + hashlib.md5(data).digest()
    return data + md5 + b"\xFF" * 32


# ----------------------------------------------------------------------
# Parsowanie odpowiedzi kamery + polityka
# ----------------------------------------------------------------------
class CamReplyTests(unittest.TestCase):
    def test_ok(self):
        c = fc.parse_cam_reply(CAM_OK)
        self.assertEqual((c["status"], c["width"], c["height"], c["bytes"], c["mode"], c["model"]),
                         ("OK", 2048, 1536, 312345, 0, "OV5640"))
        self.assertEqual(fc.camera_summary(c), "OK 2048x1536 312345B tryb0 OV5640")
        v, text = fc.camera_verdict(c, "2.3.9")
        self.assertEqual(v, "ok")
        self.assertEqual(text, "Kamera: OK 2048x1536, 305 KB (OV5640)")
        self.assertEqual((c["analysed"], c["mean"], c["contrast"], c["warnings"]), (True, 128, 45, []))

    def test_fallback_modes(self):
        def verdict(mode):
            c = fc.parse_cam_reply(f"KALKPROV:CAM:OK:1600x1200:98765:{mode}:OV5640:Q1")
            self.assertEqual(fc.camera_summary(c), f"OK 1600x1200 98765B tryb{mode} OV5640")
            return fc.camera_verdict(c, "2.4.1")
        self.assertEqual(verdict(0), ("ok", "Kamera: OK 1600x1200, 96 KB (OV5640)"))
        for m in (1, 2):
            self.assertEqual(verdict(m), ("ok", f"Kamera: OK 1600x1200, 96 KB (tryb awaryjny {m}, OV5640)"))
        for m in (3, 4):
            v, text = verdict(m)
            self.assertEqual(v, "warn")
            self.assertIn(f"tryb awaryjny {m} - obejrzyj zdjecie zanim wyslesz", text)

    def test_ok_without_q1_is_warning(self):
        c = fc.parse_cam_reply(CAM_OK_NOQ1)
        self.assertFalse(c["analysed"])
        for ver in ("2.3.9", "2.4.0", None):
            v, text = fc.camera_verdict(c, ver)
            self.assertEqual(v, "warn", ver)
            self.assertIn("nie ocenia tresci zdjecia", text)
        self.assertEqual(fc.camera_summary(c), "OK 2048x1536 312345B tryb0 OV5640")

    def test_warnings(self):
        for code, frag in (("NOFOCUS", "autofocus"), ("COLOR", "zafarb"), ("DARK", "bardzo ciemne")):
            c = fc.parse_cam_reply(f"{CAM_OK}:W={code}")
            self.assertEqual(c["warnings"], [code])
            v, text = fc.camera_verdict(c, "2.4.1")
            self.assertEqual(v, "warn", code)
            self.assertIn("UWAGA: ", text)
            self.assertIn(frag, text)
            self.assertNotIn("nie ocenia tresci", text)
            self.assertEqual(fc.camera_summary(c), f"OK 2048x1536 312345B tryb0 OV5640 W={code}")
        c = fc.parse_cam_reply(f"{CAM_OK}:W=NOFOCUS,COLOR,DARK")
        self.assertEqual(fc.camera_summary(c), "OK 2048x1536 312345B tryb0 OV5640 W=NOFOCUS,COLOR,DARK")
        text = fc.camera_verdict(c)[1]
        for frag in ("autofocus", "zafarb", "bardzo ciemne"):
            self.assertIn(frag, text)
        # nieznany kod ostrzezenia nie moze zginac po cichu
        v, text = fc.camera_verdict(fc.parse_cam_reply(f"{CAM_OK}:W=NOWY"))
        self.assertEqual(v, "warn")
        self.assertIn("NOWY", text)

    def test_extra_fields_any_order_unknown_ignored(self):
        c = fc.parse_cam_reply(CAM_OK_NOQ1 + ":X9:C200:W=DARK:foo=1:M7:Q1:Mabc::C")
        self.assertEqual((c["model"], c["analysed"], c["mean"], c["contrast"], c["warnings"]),
                         ("OV5640", True, 7, 200, ["DARK"]))
        self.assertEqual(fc.camera_verdict(fc.parse_cam_reply(CAM_OK + ":X9:foo=1:W="))[0], "ok")

    def test_image_errors(self):
        for err, start, hint in CAM_IMAGE_ERRORS:
            with self.subTest(err):
                c = fc.parse_cam_reply("KALKPROV:CAM:ERR:" + err)
                self.assertEqual((c["status"], c["reason"]), ("FAIL", err))
                v, text = fc.camera_verdict(c, "2.4.1")
                self.assertEqual(v, "fail")
                self.assertTrue(text.startswith(f"{start} ({err})"), text)
                self.assertIn(hint, text)
                self.assertTrue(text.endswith("NIE WYSYLAJ"), text)
                self.assertNotIn("nie robi zdjecia", text)
                self.assertEqual(fc.camera_summary(c), "FAIL:" + err)
                head = fc.camera_fail_headline(c)
                self.assertTrue(head.endswith("NIE WYSYLAJ"), head)
                self.assertNotIn("NIE ROBI ZDJECIA", head)
        for code in ("BLACK", "WHITE", "FLAT"):
            text = fc.camera_verdict(fc.parse_cam_reply(f"KALKPROV:CAM:ERR:{code}:1"))[1]
            self.assertIn("powtorz", text)
        # kod, ktorego ten programator nie zna = tez FAIL, bez zgadywania przyczyny
        v, text = fc.camera_verdict(fc.parse_cam_reply("KALKPROV:CAM:ERR:NOWYKOD:1"))
        self.assertEqual(v, "fail")
        self.assertIn("nieznany blad NOWYKOD:1", text)
        self.assertEqual(fc.camera_fail_headline({"status": "FAIL", "reason": "NOWYKOD:1"}),
                         "TEST KAMERY NIEUDANY — NIE WYSYLAJ")
        self.assertIn("NIE WYSYLAJ", text)

    def test_long_lines_not_truncated(self):
        details = "STRIPES:" + "v=0.97," * 14 + "end"          # > 100 znakow
        c = fc.parse_cam_reply("KALKPROV:CAM:ERR:" + details)
        self.assertEqual(c["reason"], details)
        self.assertEqual(c["raw"], "ERR:" + details)
        line = CAM_OK + ":" + ":".join(f"X{i}=123" for i in range(12)) + ":W=NOFOCUS,COLOR,DARK"
        c = fc.parse_cam_reply(line)
        self.assertEqual("KALKPROV:CAM:" + c["raw"], line)
        self.assertEqual(c["warnings"], ["NOFOCUS", "COLOR", "DARK"])

    def test_headline_only_when_camera_is_the_cause(self):
        self.assertEqual(fc.camera_fail_headline({"status": "FAIL", "reason": "NOSENSOR"}),
                         "KAMERA NIE ROBI ZDJECIA — NIE WYSYLAJ")
        self.assertEqual(fc.camera_fail_headline({"status": "TIMEOUT"}), "KAMERA NIE ROBI ZDJECIA — NIE WYSYLAJ")
        for cam in (None, {"status": "OK"}, {"status": "NO_BOOT"}, {"status": "NOT_RUN"}):
            self.assertIsNone(fc.camera_fail_headline(cam))

    def test_ok_without_optional_fields(self):
        c = fc.parse_cam_reply("KALKPROV:CAM:OK:1600x1200:200000")
        self.assertEqual(c["status"], "OK")
        self.assertIsNone(c["mode"])
        self.assertEqual(fc.camera_summary(c), "OK 1600x1200 200000B")

    def test_start(self):
        self.assertEqual(fc.parse_cam_reply("KALKPROV:CAM:START")["status"], "START")

    def test_errors(self):
        for line, reason in (("KALKPROV:CAM:ERR:NOSENSOR", "NOSENSOR"),
                             ("KALKPROV:CAM:ERR:INIT:0x105", "INIT:0x105"),
                             ("KALKPROV:CAM:ERR:NOFRAME:4", "NOFRAME:4"),
                             ("KALKPROV:CAM:ERR:SMALL:900", "SMALL:900")):
            c = fc.parse_cam_reply(line)
            self.assertEqual((c["status"], c["reason"]), ("FAIL", reason))
            v, text = fc.camera_verdict(c, "2.3.9")
            self.assertEqual(v, "fail")
            self.assertIn("NIE WYSYLAJ", text)
        self.assertIn("kamera niewykryta", fc.camera_verdict(fc.parse_cam_reply("KALKPROV:CAM:ERR:NOSENSOR"))[1])
        self.assertEqual(fc.camera_summary(fc.parse_cam_reply("KALKPROV:CAM:ERR:NOFRAME:4")), "FAIL:NOFRAME:4")

    def test_pc_side_sanity(self):
        self.assertEqual(fc.parse_cam_reply("KALKPROV:CAM:OK:2048x1536:100:0:OV5640")["reason"], "SMALL")
        self.assertEqual(fc.parse_cam_reply("KALKPROV:CAM:OK:0x0:50000:0:OV5640")["reason"], "BADJPEG")
        self.assertEqual(fc.parse_cam_reply("KALKPROV:CAM:OK:abc:1")["reason"], "BADREPLY")
        self.assertEqual(fc.parse_cam_reply("KALKPROV:CAM:WHAT")["reason"], "BADREPLY")

    def test_versions(self):
        self.assertEqual(fc.parse_version("2.3.9"), (2, 3, 9))
        self.assertEqual(fc.parse_version("v2.10"), (2, 10, 0))
        self.assertIsNone(fc.parse_version(None))
        self.assertTrue(fc.fw_supports_camtest("2.3.9"))
        self.assertTrue(fc.fw_supports_camtest("2.4.0"))
        self.assertFalse(fc.fw_supports_camtest("2.3.8"))
        self.assertIsNone(fc.fw_supports_camtest("?"))

    def test_missing_answer_policy(self):
        for st in ("NO_SUPPORT", "NO_RESPONSE", "NO_WINDOW"):
            # stary / nieznany firmware -> tylko ostrzezenie
            v, text = fc.camera_verdict({"status": st}, "2.3.8")
            self.assertEqual(v, "warn", st)
            self.assertIn("brak testu kamery (stary firmware", text)
            self.assertEqual(fc.camera_verdict({"status": st}, None)[0], "warn")
            # firmware, ktory zna CAMTEST, a nie odpowiedzial -> FAIL
            self.assertEqual(fc.camera_verdict({"status": st}, "2.3.9")[0], "fail", st)
        self.assertEqual(fc.camera_verdict({"status": "TIMEOUT"}, "2.3.8")[0], "fail")
        self.assertEqual(fc.camera_verdict(None)[0], "skip")
        self.assertEqual(fc.camera_verdict({"status": "SKIPPED"})[0], "skip")


# ----------------------------------------------------------------------
# Protokol na porcie szeregowym (boot_check_and_provision)
# ----------------------------------------------------------------------
class FakeSerial:
    """Urzadzenie: najpierw log startu, po zapisie komend - odpowiedzi z `respond`."""

    def __init__(self, boot_lines, respond, after_lines=()):
        self.rx = [(ln + "\n").encode() for ln in boot_lines]
        self.respond = respond
        self.after_lines = list(after_lines)
        self.written = b""

    def read(self, n):
        if self.rx:
            return self.rx.pop(0)
        if self.after_lines and self.written:
            return (self.after_lines.pop(0) + "\n").encode()
        _real_sleep(0.005)
        return b""

    def write(self, data):
        self.written += data
        for ln in self.respond(data):
            self.rx.append((ln + "\n").encode())
        return len(data)

    def flush(self):
        pass

    def close(self):
        pass


BOOT = ["=== KalkMate startup ===", "[FW] v2.3.9 build x", "[PROV] Pierwszy boot — okno 3s"]


def new_fw(data):
    out = []
    for ln in data.decode().splitlines():
        if ln.startswith("KALKPROV:SETLANG:"):
            out.append("KALKPROV:LANG:OK")
        elif ln == "KALKPROV:CAMTEST":
            out += ["KALKPROV:CAM:START", "[CAM] OK JPEG/QXGA OV5640", CAM_OK]
        elif ln.startswith("KALKPROV:SETCODE:"):
            out += ["KALKPROV:OK", "[PROV] Kod AI ustawiony"]
    return out


def old_fw(data):
    """Firmware sprzed 2.3.9: CAMTEST ignorowany (jak kazda nieznana linia)."""
    return [x for x in new_fw(data) if not x.startswith(("KALKPROV:CAM:", "[CAM]"))]


def make_jpeg(kind):
    """Syntetyczne zdjecia: kartka z tekstem i ich zepsute wersje."""
    import io
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter
    rng = np.random.default_rng(1)
    im = Image.new("RGB", (1600, 1200), (190, 190, 185))
    d = ImageDraw.Draw(im)
    for y in range(60, 1150, 40):
        x = 80
        while x < 1500:
            w = int(rng.integers(6, 40))
            d.rectangle((x, y + int(rng.integers(0, 8)), x + w, y + 14), fill=(40, 40, 45))
            x += w + int(rng.integers(6, 20))
    if kind == "blur":
        im = im.filter(ImageFilter.GaussianBlur(6))
    a = np.asarray(im).astype(int)
    if kind == "stripes":
        a = np.zeros_like(a) + 190 + np.repeat(rng.integers(-30, 30, 200), 8)[None, :, None]
    elif kind == "black":
        a = np.zeros_like(a) + 3
    elif kind == "cut":
        a[800:] = 128
    a = np.clip(a + rng.normal(0, 2, a.shape), 0, 255)
    if kind == "cut":
        a[800:] = 128
    buf = io.BytesIO()
    Image.fromarray(a.astype("uint8")).save(buf, "JPEG", quality=88)
    b = buf.getvalue()
    return b[:len(b) // 2] if kind == "truncated" else b


class PhotoCheckTests(unittest.TestCase):
    def check(self, kinds, cam=None):
        cam = dict(cam or fc.parse_cam_reply(CAM_OK))
        logs = []
        with tempfile.TemporaryDirectory() as d:
            paths = []
            for mode, k in kinds:
                paths.append(os.path.join(d, f"AA_x_tryb{mode}.jpg"))
                with open(paths[-1], "wb") as f:
                    f.write(make_jpeg(k))
            fc.check_photos(cam, paths, lambda m, lv="": logs.append(m))
        return cam, logs

    def test_good_photo(self):
        cam, _ = self.check([(0, "ok")])
        self.assertEqual((cam["status"], cam["analysed"], cam["warnings"]), ("OK", True, []))
        self.assertEqual(fc.camera_verdict(cam, "2.4.0")[0], "ok")
        self.assertIn("ostre", cam["photo_checks"][0]["text"])

    def test_computer_rejects_photo_the_device_accepted(self):
        for kind, code in (("stripes", "STRIPES"), ("black", "BLACK"), ("truncated", "DECODE")):
            cam, _ = self.check([(0, kind)])
            self.assertEqual((cam["status"], cam["reason"].split(":")[0]), ("FAIL", code))
            self.assertEqual(fc.camera_verdict(cam, "2.4.0")[0], "fail")

    def test_computer_warnings(self):
        for kind, code in (("blur", "NOFOCUS"), ("cut", "CUT")):
            cam, _ = self.check([(0, kind)])
            self.assertEqual((cam["status"], cam["warnings"]), ("OK", [code]))
            self.assertEqual(fc.camera_verdict(cam, "2.4.0")[0], "warn")

    def test_sharp_photo_clears_autofocus_warning(self):
        base = fc.parse_cam_reply(CAM_OK)
        base["warnings"] = ["NOFOCUS"]
        self.assertEqual(self.check([(0, "ok")], base)[0]["warnings"], [])

    def test_device_failure_is_never_overruled(self):
        cam, _ = self.check([(3, "ok")], {"status": "FAIL", "reason": "STRIPES:99:3"})
        self.assertEqual((cam["status"], cam["reason"]), ("FAIL", "STRIPES:99:3"))
        self.assertEqual(cam["photo_checks"][0]["verdict"], "OK")

    def test_only_the_final_photo_decides(self):
        cam, _ = self.check([(3, "stripes"), (0, "ok")])
        self.assertEqual(cam["status"], "OK")
        self.assertEqual([c["verdict"] for c in cam["photo_checks"]], ["STRIPES", "OK"])

    def test_analysis_crash_keeps_device_result(self):
        cam = fc.parse_cam_reply(CAM_OK)
        fc.check_photos(cam, ["nie/ma/takiego_tryb0.jpg"], lambda m, lv="": None)
        self.assertEqual(cam["status"], "OK")


class PhotoFw:
    """new_fw + KALKPROV:IMG:* jak w src/cam_photos.h; `lose` = co ktora linia D ginie
    (raz), `corrupt` = przeklamana przy pierwszym wyslaniu."""

    def __init__(self, photos, lose=0, corrupt=0, dead=False):
        self.photos, self.lose, self.corrupt, self.dead = photos, lose, corrupt, dead
        self.n, self.ended = 0, False

    def __call__(self, data):
        out = new_fw(data)
        for ln in data.decode().splitlines():
            if ln == "KALKPROV:IMG:LIST":
                out.append("KALKPROV:IMG:LIST:%d%s" % (len(self.photos), "".join(
                    (":" if i == 0 else ",") + f"{m}={len(b)}" for i, (m, b) in enumerate(self.photos))))
            elif ln.startswith("KALKPROV:IMG:GET:") and not self.dead:
                _, _, _, idx, off = ln.split(":")
                b, off = self.photos[int(idx)][1], int(off)
                for o in range(off, min(len(b), off + 768 * 16), 768):
                    part = b[o:o + 768]
                    self.n += 1
                    if self.lose and self.n % self.lose == 0:
                        continue
                    crc = zlib.crc32(part) ^ (1 if self.corrupt and self.n % self.corrupt == 0 else 0)
                    out.append(f"KALKPROV:IMG:D:{idx}:{o}:{crc:08x}:" + base64.b64encode(part).decode())
                    if self.n % 5 == 0:
                        out.append("E (1) gdma: no peripheral")      # wtret logu IDF
            elif ln == "KALKPROV:IMG:END":
                self.ended = True
                out.append("KALKPROV:IMG:END")
        return out


class ProtocolTests(unittest.TestCase):
    def photo_session(self, fw, **kw):
        tmp = tempfile.mkdtemp(prefix="kalkimg-")
        self.addCleanup(shutil.rmtree, tmp, ignore_errors=True)
        with mock.patch.object(fc, "IMG_IDLE_TIMEOUT", 0.05), mock.patch.object(fc, "IMG_LIST_TIMEOUT", 0.1):
            return self.run_session(FakeSerial(BOOT, fw), camtest=True,
                                    photos_dir=os.path.join(tmp, "zdjecia"), **kw)

    def test_photos_pulled_after_code_even_with_lost_and_corrupt_lines(self):
        a, b = os.urandom(50_001), os.urandom(768)
        for kw in ({}, {"lose": 3}, {"corrupt": 4}, {"lose": 1000, "corrupt": 7}):
            fw = PhotoFw([(3, a), (0, b)], **kw)
            res, logs = self.photo_session(fw, code="4321", lang="pl")
            self.assertEqual(res["prov"], "OK")
            self.assertEqual([p[-9:] for p in res["photos"]], ["tryb3.jpg", "tryb0.jpg"], kw)
            for p, want in zip(res["photos"], (a, b)):
                with open(p, "rb") as f:
                    self.assertEqual(f.read(), want)
            self.assertTrue(fw.ended)
            self.assertFalse([m for m in logs if "IMG:D" in m], "dane zdjecia w logu")

    def test_photos_missing_never_break_provisioning(self):
        for fw in (new_fw, PhotoFw([]), PhotoFw([(0, b"x" * 2000)], dead=True)):
            res, _ = self.photo_session(fw, code="4321")
            self.assertEqual((res["prov"], res["cam"]["status"]), ("OK", "OK"))
            self.assertFalse(res.get("photos"))

    def test_photos_not_requested_without_dir(self):
        ser = FakeSerial(BOOT, PhotoFw([(0, b"x" * 100)]))
        self.run_session(ser, camtest=True)
        self.assertNotIn(b"IMG", ser.written)

    def run_session(self, ser, **kw):
        logs = []
        with mock.patch.object(fc, "_pick_port",
                               return_value=({"port": "COM7", "vid": 0x303A, "pid": 0x1001}, False)), \
                mock.patch.object(fc, "_open_serial", return_value=ser), \
                mock.patch.object(fc, "CAM_START_GRACE", 0.3), \
                mock.patch.object(fc.time, "sleep", side_effect=lambda s: None if s >= 0.5 else _real_sleep(s)):
            res = fc.boot_check_and_provision(MAC, kw.pop("code", None), lambda m, lv="": logs.append(m),
                                              port_hint="COM7", **kw)
        return res, logs

    def test_new_fw_lang_camtest_code_one_write_in_order(self):
        ser = FakeSerial(BOOT, new_fw)
        res, logs = self.run_session(ser, code="4321", lang="de", camtest=True)
        self.assertEqual(ser.written, b"KALKPROV:SETLANG:de\nKALKPROV:CAMTEST\nKALKPROV:SETCODE:4321\n")
        self.assertTrue(res["boot"])
        self.assertEqual(res["prov"], "OK")
        self.assertEqual(res["cam"]["status"], "OK")
        self.assertEqual(res["cam"]["width"], 2048)
        self.assertFalse([m for m in logs if "4321" in m], "kod AI w logu")

    def test_old_fw_with_code_is_no_support(self):
        res, _ = self.run_session(FakeSerial(BOOT, old_fw), code="4321", lang="pl", camtest=True)
        self.assertEqual(res["prov"], "OK")
        self.assertEqual(res["cam"]["status"], "NO_SUPPORT")

    def test_old_fw_lang_only_is_no_support_after_grace(self):
        t0 = time.time()
        res, _ = self.run_session(FakeSerial(BOOT, old_fw), lang="pl", camtest=True)
        self.assertEqual(res["prov"], "OK")
        self.assertEqual(res["cam"]["status"], "NO_SUPPORT")
        self.assertLess(time.time() - t0, 3.0)

    def test_new_fw_camtest_only(self):
        ser = FakeSerial(BOOT, new_fw)
        res, _ = self.run_session(ser, camtest=True)
        self.assertEqual(ser.written, b"KALKPROV:CAMTEST\n")
        self.assertEqual(res["prov"], "SKIPPED")
        self.assertEqual(res["cam"]["status"], "OK")

    def test_old_fw_camtest_only_window_passes(self):
        res, _ = self.run_session(FakeSerial(BOOT, old_fw, after_lines=["[CFG] bright=3"]), camtest=True)
        self.assertEqual(res["prov"], "SKIPPED")
        self.assertEqual(res["cam"]["status"], "NO_RESPONSE")

    def test_no_window(self):
        boot = ["=== KalkMate startup ===", "[FW] v2.3.9 build x", "[CFG] bright=3 lang=0"]
        res, _ = self.run_session(FakeSerial(boot, lambda d: []), code="1234", camtest=True)
        self.assertEqual(res["prov"], "NO_WINDOW")
        self.assertEqual(res["cam"]["status"], "NO_WINDOW")

    def test_camera_error_then_code(self):
        def fw(data):
            return [("KALKPROV:CAM:ERR:NOFRAME:4" if x == CAM_OK else x) for x in new_fw(data)]
        res, _ = self.run_session(FakeSerial(BOOT, fw), code="1234", camtest=True)
        self.assertEqual(res["prov"], "OK")
        self.assertEqual((res["cam"]["status"], res["cam"]["reason"]), ("FAIL", "NOFRAME:4"))

    def test_restart_during_camera_test(self):
        def fw(data):
            return ["KALKPROV:CAM:START", "=== KalkMate startup ===", "[FW] v2.3.9", "[CFG] x"]
        res, _ = self.run_session(FakeSerial(BOOT, fw), code="1234", camtest=True)
        self.assertEqual((res["cam"]["status"], res["cam"]["reason"]), ("FAIL", "RESTART"))
        self.assertEqual(res["prov"], "NO_RESPONSE")

    def test_camera_timeout(self):
        def fw(data):
            return ["KALKPROV:CAM:START"]
        res, _ = self.run_session(FakeSerial(BOOT, fw), camtest=True, cam_timeout=0.3)
        self.assertEqual(res["cam"]["status"], "TIMEOUT")
        self.assertEqual(fc.camera_verdict(res["cam"], "2.3.9")[0], "fail")

    def test_lost_boot_log_still_provisions_inside_window(self):
        """Regresja (PROD_REL 80456B8392B8): linie z poczatku setup() zginely, zanim PC
        otworzyl port; urzadzenie milczy w oknie, a po jego zamknieciu drukuje [CFG].
        Komendy musza pojsc od razu po otwarciu portu, nie po 4 s „na slepo”."""
        class WindowedSerial(FakeSerial):
            def __init__(self, window):
                super().__init__([], new_fw)
                self.t0 = time.time()
                self.window = window

            def read(self, n):
                if not self.rx and not self.written and time.time() - self.t0 > self.window:
                    self.rx.append(b"[CFG] bright=8 lang=1\n")   # okno minelo bez komend
                return super().read(n)

            def write(self, data):
                if time.time() - self.t0 > self.window:
                    self.written += data      # po oknie firmware juz nie slucha
                    return len(data)
                return super().write(data)

        ser = WindowedSerial(window=1.0)
        res, _ = self.run_session(ser, code="1234", lang="pl", camtest=True)
        self.assertEqual(res["prov"], "OK")
        self.assertEqual(res["cam"]["status"], "OK")
        self.assertEqual(ser.written.count(b"KALKPROV:SETCODE:"), 1, "bez zbednej powtorki")

    def test_resend_once_when_first_batch_lost(self):
        class DeafFirst(FakeSerial):
            writes = 0

            def write(self, data):
                self.writes += 1
                if self.writes == 1:
                    self.written += data      # pierwsza paczka zgubiona
                    return len(data)
                return super().write(data)

        ser = DeafFirst([], new_fw)
        res, _ = self.run_session(ser, code="1234")
        self.assertEqual(res["prov"], "OK")
        self.assertEqual(ser.writes, 2)

    def test_silent_boot_confirmed_by_ping(self):
        """Regresja (PROD_REL 80456B8392B8, start po Release): caly log startu zginal przed
        otwarciem portu, potem cisza. Programator pyta KALKPING -> KALKPONG:<wersja>."""
        def fw(data):
            return ["KALKPONG:2.3.9"] if b"KALKPING\n" in data else []
        ser = FakeSerial([], fw)
        t0 = time.time()
        res, _ = self.run_session(ser)
        self.assertTrue(res["boot"])
        self.assertEqual(res["fw_seen"], "2.3.9")
        self.assertTrue(ser.written.startswith(b"KALKPING\n"))
        self.assertLess(time.time() - t0, 4.0)

    def test_no_ping_when_log_visible(self):
        ser = FakeSerial(BOOT, lambda d: [])
        res, _ = self.run_session(ser)
        self.assertTrue(res["boot"])
        self.assertEqual(res["fw_seen"], "2.3.9")
        self.assertEqual(ser.written, b"")

    def test_silent_old_fw_still_fails_after_timeout(self):
        ser = FakeSerial([], lambda d: [])
        res, _ = self.run_session(ser, boot_timeout=2.5)
        self.assertFalse(res["boot"])
        self.assertIn("brak logu", res["detail"])
        self.assertGreaterEqual(ser.written.count(b"KALKPING\n"), 1)

    def test_without_camtest_unchanged(self):
        ser = FakeSerial(BOOT, new_fw)
        res, _ = self.run_session(ser, code="1234", lang="en")
        self.assertEqual(ser.written, b"KALKPROV:SETLANG:en\nKALKPROV:SETCODE:1234\n")
        self.assertEqual(res["prov"], "OK")
        self.assertIsNone(res["cam"])


# ----------------------------------------------------------------------
# Przebieg zadania (_run_job): PROD_REL na swiezym chipie, kamera przed Release
# ----------------------------------------------------------------------
FRESH = {"key_burned": False, "crypt_enabled": False, "crypt_raw": "0",
         "manual_encrypt_disabled": False, "key_purpose_0": "USER", "key_purpose_1": "USER",
         "key_purposes": ["USER"] * 6}
AFTER_PROD_DEV = {"key_burned": True, "crypt_enabled": True, "crypt_raw": "1",
                  "manual_encrypt_disabled": False, "key_purpose_0": "XTS_AES_256_KEY_1",
                  "key_purpose_1": "XTS_AES_256_KEY_2",
                  "key_purposes": ["XTS_AES_256_KEY_1", "XTS_AES_256_KEY_2"] + ["USER"] * 4}


class FakeTools:
    def __init__(self, state):
        self.state = dict(state)
        self.calls = []

    def efuse_state(self, port):
        self.calls.append("efuse_state")
        return dict(self.state)

    def encrypt_images(self, key_file, out_dir):
        self.calls.append("encrypt")
        return [("0x0", "b_enc"), ("0x8000", "p_enc"), ("0x10000", "f_enc")]

    def erase_ranges(self, port, ranges):
        self.calls.append("erase:" + ",".join(f"{o:X}+{s:X}" for o, s in ranges))

    def write_flash(self, port, pairs, force=False):
        self.calls.append(f"write_flash(force={force})")

    def burn_key(self, port, key_file):
        self.calls.append("burn_key")

    def burn_efuse(self, port, name, value, prefix):
        self.calls.append(f"burn:{name}")

    def reset(self, port, expected_mac=None):
        self.calls.append("reset")
        return MAC


def boot_res(prov="OK", cam=CAM_OK, boot=True, fw_seen=None):
    c = fc.parse_cam_reply(cam) if isinstance(cam, str) else cam
    return {"boot": boot, "prov": prov, "lang": None, "cam": c, "detail": "" if boot else "brak logu",
            "fw_seen": fw_seen, "port": "COM7"}


class JobTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="kalkjob-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.make_fw("2.3.9")
        self.key = os.path.join(self.tmp, "k", "flash_encryption_key.bin")
        fc.generate_fe_key(self.key)          # tymczasowy klucz testowy + odcisk
        self.cfg = {
            "bootloader_bin": os.path.join(self.tmp, "bootloader.bin"),
            "partitions_bin": os.path.join(self.tmp, "partitions.bin"),
            "firmware_bin": os.path.join(self.tmp, "firmware.bin"),
            "flash_addr_bootloader": "0x0", "flash_addr_partitions": "0x8000",
            "flash_addr_firmware": "0x10000", "fe_key_file": self.key,
        }
        self.logs = []

    def make_fw(self, version):
        with open(os.path.join(self.tmp, "bootloader.bin"), "wb") as f:
            f.write(b"\xe9" + b"\x00" * 63)
        with open(os.path.join(self.tmp, "partitions.bin"), "wb") as f:
            f.write(_partitions_bin())
        with open(os.path.join(self.tmp, "firmware.bin"), "wb") as f:
            f.write(b"\xe9" + b"\x00" * 31 + b"\x00" + version.encode() + b"\x00" + b"\x00" * 32)
        with open(os.path.join(self.tmp, "fw_version.txt"), "w") as f:
            f.write(version + "\n")

    def run_job(self, mode, state, boots, code="4321", lang="pl", **kw):
        tools = FakeTools(state)
        seen = []

        def fake_boot(mac, code_, log, port_hint=None, lang=None, camtest=False, **k):
            seen.append({"code": code_, "lang": lang, "camtest": camtest})
            tools.calls.append("boot" + ("+cam" if camtest else "") + ("+prov" if (code_ or lang) else ""))
            return boots.pop(0)

        job = fc.FlashJob(self.cfg, tools, mode, "COM7", MAC, lambda m, lv="": self.logs.append((lv, m)),
                          code=code, lang=lang, keys_dir=self.tmp, **kw)
        with mock.patch.object(fc, "boot_check_and_provision", side_effect=fake_boot):
            r = fc.run_flash_job(job)
        return r, tools.calls, seen

    # --- PROD_REL na swiezym chipie: kroki PROD_DEV + kamera + Release ---
    def test_prod_rel_fresh_chip_full_sequence(self):
        r, calls, seen = self.run_job("PROD_REL", FRESH, [boot_res(), boot_res(prov="SKIPPED", cam=None)])
        self.assertTrue(r.ok, r.error)
        self.assertEqual(calls, [
            "efuse_state", "encrypt", "erase:9000+7000", "write_flash(force=True)",
            "burn_key", "burn:SPI_BOOT_CRYPT_CNT",                  # = PROD_DEV
            "reset", "boot+cam+prov",                               # start + kod/jezyk + kamera
            "burn:DIS_DOWNLOAD_MANUAL_ENCRYPT",                     # Release DOPIERO teraz
            "reset", "boot",                                        # start po Release
        ])
        self.assertTrue(seen[0]["camtest"])
        self.assertTrue(r.fe_setup and r.released and r.nvs_erased)
        row = r.log_row()
        self.assertEqual(row["camera_test"], "OK 2048x1536 312345B tryb0 OV5640")
        self.assertEqual(row["result"], "OK")
        self.assertEqual(row["prov_result"], "OK")

    def test_prod_rel_after_prod_dev_unchanged(self):
        r, calls, _ = self.run_job("PROD_REL", AFTER_PROD_DEV, [boot_res(), boot_res(prov="SKIPPED", cam=None)])
        self.assertTrue(r.ok, r.error)
        self.assertNotIn("burn_key", calls)
        self.assertNotIn("burn:SPI_BOOT_CRYPT_CNT", calls)
        self.assertIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
        self.assertFalse(r.fe_setup)

    def test_prod_rel_interrupted_prod_dev_only_crypt_cnt(self):
        st = dict(AFTER_PROD_DEV, crypt_enabled=False, crypt_raw="0")
        r, calls, _ = self.run_job("PROD_REL", st, [boot_res(), boot_res(prov="SKIPPED", cam=None)])
        self.assertTrue(r.ok, r.error)
        self.assertNotIn("burn_key", calls)
        self.assertIn("burn:SPI_BOOT_CRYPT_CNT", calls)

    def test_prod_rel_without_code_still_wipes_and_tests_camera(self):
        r, calls, seen = self.run_job("PROD_REL", AFTER_PROD_DEV,
                                      [boot_res(prov="SKIPPED"), boot_res(prov="SKIPPED", cam=None)],
                                      code=None, lang=None, wipe_nvs=False, camera_test=False)
        self.assertTrue(r.ok, r.error)
        self.assertTrue(r.job.wipe_nvs and r.job.camera_test)
        self.assertIn("erase:9000+7000", calls)
        self.assertTrue(seen[0]["camtest"])

    # --- firmware testowy (esp32s3-camtest): PROD_REL odmawia przed dotknieciem chipa ---
    def test_test_firmware_refused_for_prod_rel(self):
        self.make_fw("2.4.0-test")
        os.remove(os.path.join(self.tmp, "fw_version.txt"))   # wykrycie z samego obrazu
        for state in (FRESH, AFTER_PROD_DEV):
            r, calls, _ = self.run_job("PROD_REL", state, [])
            self.assertFalse(r.ok)
            self.assertIn("TESTOWY", r.error)
            self.assertEqual(calls, [])

    def test_test_firmware_allowed_for_dev(self):
        self.make_fw("2.4.0-test")
        r, _, _ = self.run_job("DEV", FRESH, [boot_res()])
        self.assertTrue(r.ok, r.error)
        self.assertTrue(any("NIE WYSYLAC" in m for _, m in self.logs))

    # --- kamera FAIL = brak Release, urzadzenie do przeflashowania ---
    def test_prod_rel_camera_fail_blocks_release(self):
        r, calls, _ = self.run_job("PROD_REL", FRESH, [boot_res(cam="KALKPROV:CAM:ERR:NOFRAME:4")])
        self.assertFalse(r.ok)
        self.assertIn("Kamera nie robi zdjecia", r.error)
        self.assertIn("Release NIE spalony", r.error)
        self.assertTrue(r.error.startswith("[kamera]"))
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
        self.assertEqual(calls.count("reset"), 1)          # sprzet - bez automatycznej powtorki
        self.assertFalse(r.released)
        self.assertEqual(r.log_row()["camera_test"], "FAIL:NOFRAME:4")
        self.assertEqual(r.log_row()["result"], "FAIL")

    def test_bad_picture_blocks_release_in_every_state(self):
        for err, start, _ in CAM_IMAGE_ERRORS:
            for state in (FRESH, AFTER_PROD_DEV):
                with self.subTest(err=err, fresh=state is FRESH):
                    r, calls, _ = self.run_job("PROD_REL", state, [boot_res(cam="KALKPROV:CAM:ERR:" + err)])
                    self.assertFalse(r.ok)
                    self.assertTrue(r.error.startswith(f"[kamera] {start} ({err})"), r.error)
                    self.assertIn("NIE WYSYLAJ", r.error)
                    self.assertIn("Release NIE spalony", r.error)
                    self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
                    self.assertEqual(calls.count("reset"), 1)
                    self.assertFalse(r.released)
                    self.assertEqual(r.log_row()["camera_test"], "FAIL:" + err)
                    self.assertEqual(r.log_row()["result"], "FAIL")

    def test_bad_picture_fails_dev_and_prod_dev(self):
        for mode in ("DEV", "PROD_DEV"):
            for err, start, _ in CAM_IMAGE_ERRORS:
                with self.subTest(mode=mode, err=err):
                    r, _, _ = self.run_job(mode, FRESH, [boot_res(cam="KALKPROV:CAM:ERR:" + err)])
                    self.assertFalse(r.ok)
                    self.assertIn(start, r.error)

    def test_camera_warnings_pass_job(self):
        for cam, frag, summary in (
                (CAM_OK + ":W=NOFOCUS,DARK", "autofocus", "OK 2048x1536 312345B tryb0 OV5640 W=NOFOCUS,DARK"),
                (CAM_OK_NOQ1, "nie ocenia tresci", "OK 2048x1536 312345B tryb0 OV5640"),
                ("KALKPROV:CAM:OK:1600x1200:98765:4:OV5640:Q1", "tryb awaryjny 4",
                 "OK 1600x1200 98765B tryb4 OV5640")):
            with self.subTest(cam):
                self.logs.clear()
                r, calls, _ = self.run_job("PROD_REL", FRESH, [boot_res(cam=cam),
                                                               boot_res(prov="SKIPPED", cam=None)])
                self.assertTrue(r.ok, r.error)
                self.assertEqual(calls.count("reset"), 2)      # bez powtorki proby
                self.assertIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
                self.assertEqual(r.camera_payload()["verdict"], "warn")
                self.assertTrue(any(lv == "warn" and frag in m for lv, m in self.logs), self.logs)
                self.assertEqual(r.log_row()["camera_test"], summary)
                self.assertEqual(r.log_row()["result"], "OK")

    def test_prod_rel_camera_timeout_blocks_release(self):
        r, calls, _ = self.run_job("PROD_REL", AFTER_PROD_DEV, [boot_res(cam={"status": "TIMEOUT"})])
        self.assertFalse(r.ok)
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)

    def test_prod_rel_new_fw_no_answer_retries_then_fails(self):
        r, calls, _ = self.run_job("PROD_REL", AFTER_PROD_DEV,
                                   [boot_res(cam={"status": "NO_RESPONSE"}),
                                    boot_res(cam={"status": "NO_RESPONSE"})])
        self.assertFalse(r.ok)
        self.assertIn("obsluguje KALKPROV:CAMTEST", r.error)
        self.assertIn("erase:9000+5000", calls)            # NVS czyszczony ponownie przed powtorka
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)

    def test_new_fw_no_answer_then_ok_on_retry(self):
        r, calls, _ = self.run_job("PROD_REL", AFTER_PROD_DEV,
                                   [boot_res(prov="NO_RESPONSE", cam={"status": "NO_RESPONSE"}),
                                    boot_res(), boot_res(prov="SKIPPED", cam=None)])
        self.assertTrue(r.ok, r.error)
        self.assertIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)

    def test_old_fw_without_camtest_is_warning_only(self):
        self.make_fw("2.3.8")
        r, calls, _ = self.run_job("PROD_REL", FRESH, [boot_res(cam={"status": "NO_SUPPORT"}),
                                                       boot_res(prov="SKIPPED", cam=None)])
        self.assertTrue(r.ok, r.error)
        self.assertIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
        self.assertTrue(any(lv == "warn" and "brak testu kamery (stary firmware" in m for lv, m in self.logs))
        self.assertEqual(r.camera_payload()["verdict"], "warn")
        self.assertEqual(r.log_row()["camera_test"], "NO_SUPPORT")

    # --- bez Release przy innych bledach ---
    def test_prov_fail_blocks_release(self):
        r, calls, _ = self.run_job("PROD_REL", FRESH, [boot_res(prov="ERR:NVS"), boot_res(prov="ERR:NVS")])
        self.assertFalse(r.ok)
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)
        self.assertIn("burn_key", calls)                    # FE wlaczone, Release nie - mozna powtorzyc

    def test_no_boot_blocks_release(self):
        r, calls, _ = self.run_job("PROD_REL", FRESH, [boot_res(boot=False, prov="NO_BOOT", cam={"status": "NO_BOOT"}),
                                                       boot_res(boot=False, prov="NO_BOOT", cam={"status": "NO_BOOT"})])
        self.assertFalse(r.ok)
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)

    def test_prod_rel_inconsistent_efuse_refused(self):
        st = dict(FRESH, crypt_enabled=True, crypt_raw="1")
        r, calls, _ = self.run_job("PROD_REL", st, [])
        self.assertFalse(r.ok)
        self.assertIn("Niespojny stan eFuse", r.error)
        self.assertEqual(calls, ["efuse_state"])

    def test_prod_rel_old_128bit_key_refused(self):
        st = dict(AFTER_PROD_DEV, key_purpose_0="XTS_AES_128_KEY",
                  key_purposes=["XTS_AES_128_KEY"] + ["USER"] * 5)
        r, calls, _ = self.run_job("PROD_REL", st, [])
        self.assertFalse(r.ok)
        self.assertEqual(calls, ["efuse_state"])

    def test_prod_rel_fingerprint_mismatch_refused_before_any_write(self):
        with open(fc.fingerprint_path(self.key), "w") as f:
            f.write("0" * 64 + "  flash_encryption_key.bin\n")
        r, calls, _ = self.run_job("PROD_REL", FRESH, [])
        self.assertFalse(r.ok)
        self.assertIn("NIE ZGADZA SIE", r.error)
        self.assertEqual(calls, ["efuse_state"])

    # --- DEV / PROD_DEV ---
    def test_dev_camera_fail_is_job_fail(self):
        r, calls, _ = self.run_job("DEV", FRESH, [boot_res(cam="KALKPROV:CAM:ERR:NOSENSOR")])
        self.assertFalse(r.ok)
        self.assertIn("NOSENSOR", r.error)
        self.assertNotIn("burn_key", calls)

    def test_prod_dev_never_releases(self):
        r, calls, _ = self.run_job("PROD_DEV", FRESH, [boot_res()])
        self.assertTrue(r.ok, r.error)
        self.assertIn("burn_key", calls)
        self.assertNotIn("burn:DIS_DOWNLOAD_MANUAL_ENCRYPT", calls)

    def test_dev_camera_test_disabled(self):
        r, _, seen = self.run_job("DEV", FRESH, [boot_res(cam=None)], camera_test=False)
        self.assertTrue(r.ok, r.error)
        self.assertFalse(seen[0]["camtest"])
        self.assertEqual(r.log_row()["camera_test"], "SKIPPED")

    def test_needs_fe_setup(self):
        self.assertTrue(fc.needs_fe_setup("PROD_DEV", AFTER_PROD_DEV))
        self.assertTrue(fc.needs_fe_setup("PROD_REL", FRESH))
        self.assertFalse(fc.needs_fe_setup("PROD_REL", AFTER_PROD_DEV))
        self.assertFalse(fc.needs_fe_setup("DEV", FRESH))


# ----------------------------------------------------------------------
# production_log.csv: nowa kolumna na koncu, migracja starego naglowka
# ----------------------------------------------------------------------
class LogMigrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="kalklog-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.path = os.path.join(self.tmp, "production_log.csv")

    def test_header_ends_with_camera_test(self):
        self.assertEqual(fc.LOG_HEADER[-1], "camera_test")
        self.assertEqual(fc.LOG_HEADER[:6], fc.LEGACY_LOG_HEADER)

    def test_comma_in_warnings_survives_csv(self):
        cam = fc.camera_summary(fc.parse_cam_reply(CAM_OK + ":W=NOFOCUS,COLOR,DARK"))
        fc.append_production_log(self.path, {"mac": "BB", "result": "OK", "tool": "gui", "camera_test": cam})
        with open(self.path, newline="", encoding="utf-8") as f:
            rows = list(csv.reader(f))
        self.assertEqual(len(rows[1]), len(fc.LOG_HEADER))
        self.assertEqual(rows[1][-1], "OK 2048x1536 312345B tryb0 OV5640 W=NOFOCUS,COLOR,DARK")

    def test_migrates_16_column_log(self):
        old_header = fc.LOG_HEADER[:16]
        with open(self.path, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(old_header)
            w.writerow(["2026-12-01T10:00:00", "AA", "COM7", "DEV", "OK", ""] + [""] * 9 + ["gui"])
        fc.append_production_log(self.path, {"mac": "BB", "mode": "PROD_REL", "result": "OK",
                                             "camera_test": "OK 2048x1536 312345B tryb0 OV5640"})
        with open(self.path, newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["tool"], "gui")
        self.assertEqual(rows[0]["camera_test"], "")
        self.assertEqual(rows[1]["camera_test"], "OK 2048x1536 312345B tryb0 OV5640")
        self.assertEqual([p for p in os.listdir(self.tmp) if "_old_" in p], [])

    def test_migrates_legacy_6_column_log(self):
        with open(self.path, "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows([fc.LEGACY_LOG_HEADER, ["t", "AA", "COM7", "DEV", "OK", ""]])
        fc.append_production_log(self.path, {"mac": "BB", "result": "OK"})
        with open(self.path, newline="", encoding="utf-8") as f:
            rows = list(csv.reader(f))
        self.assertEqual(rows[0], fc.LOG_HEADER)
        self.assertEqual(len(rows[1]), len(fc.LOG_HEADER))


if __name__ == "__main__":
    unittest.main()
