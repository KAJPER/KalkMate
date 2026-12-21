#!/usr/bin/env python3
# =====================================================================
#  flasher_common.py - wspolna logika flashera KalkMate
#  (GUI flasher.py + CLI flasher_cli.py). BEZ tkintera - CLI musi
#  dzialac, nawet gdy Tk jest zepsuty.
#
#  Audyt 2026-10-16 - co tu jest i dlaczego:
#    * Prowizjonowanie kodu AI: wszystko poza "KALKPROV:OK" = FAIL
#      calego flashowania (wczesniej tylko czerwony wpis w konsoli, a
#      urzadzenie szlo do klienta z kodem 1111). Jedna automatyczna
#      powtorka: reset -> czekaj na port -> ponow komende.
#    * Weryfikacja startu po flashu: po resecie czekamy na port USB i na
#      log firmware'u ("=== KalkMate startup", "[FW] v...", "[CFG]"...).
#      UWAGA: firmware jest budowany z ARDUINO_USB_MODE=1 (HWCDC =
#      USB-Serial-JTAG), wiec po starcie wystawia TEN SAM VID:PID
#      0x303A:0x1001 co bootloader ROM w trybie download. Sama obecnosc
#      portu NIE dowodzi startu firmware'u - dowodem jest dopiero jego log
#      (albo odpowiedz KALKPROV:). PID 0x4001 (TinyUSB) obslugujemy na
#      wypadek buildu z ARDUINO_USB_MODE=0.
#    * Klucz Flash Encryption: dokladnie 64 B (XTS-AES-256), odcisk
#      SHA-256 przypiety w <klucz>.sha256 (TOFU), NIGDY auto-generowany.
#    * Czyszczenie NVS + otadata przed zapisem (zakres liczony z
#      partitions.bin, ktory wgrywamy).
#    * Filtrowanie wyjscia narzedzi: espefuse 4.5.1 `burn_key` wypisuje
#      klucz w hex ("-> [xx xx ...]") - wycinamy to, zanim trafi do logu.
#    * Timeouty na wszystkich wywolaniach esptool/espefuse/espsecure.
#    * production_log.csv: wersja FW, SHA-256 obrazow, odcisk klucza,
#      wynik startu i prowizjonowania (bez samego kodu).
#
#  2026-12-20 (fw 2.3.9):
#    * Test kamery: w tym samym oknie prowizjonowania KALKPROV:CAMTEST ->
#      jedno zdjecie produkcyjna sciezka firmware'u. Kamera FAIL = FAIL
#      calego zadania (przed Release!). Stary firmware (bez CAMTEST) =
#      tylko ostrzezenie. Kolumna camera_test na koncu production_log.csv.
#    * PROD_REL na swiezym chipie: jedno zadanie robi wszystko, co PROD_DEV
#      (klucz FE + SPI_BOOT_CRYPT_CNT, te same funkcje), a Release pali
#      dopiero po poprawnym starcie, prowizjonowaniu i tescie kamery.
#      PROD_REL zawsze czysci NVS + otadata (okno prowizjonowania = test kamery).
#
#  2026-12-21:
#    * Test kamery ocenia TRESC zdjecia: egzemplarz z martwa matryca dal
#      poprawny JPEG z samymi pionowymi pasami i przeszedlby do Release.
#      Firmware z analiza obrazu dopisuje do OK pole Q1 (+ M/C/W=...) i zglasza
#      ERR:STRIPES/ROWS/BLACK/WHITE/FLAT/DATALINE/DATASHORT/DECODE = FAIL przed
#      Release. OK bez Q1 / z ostrzezeniami W= / w trybie 3-4 = "warn".
# =====================================================================

import zlib
import base64
import csv
import hashlib
import json
import os
import re
import struct
import subprocess
import threading
import time
from datetime import datetime

import serial
from serial.tools import list_ports

# ----------------------------------------------------------------------
# Stale
# ----------------------------------------------------------------------
ESP_VID = 0x303A
PID_USB_SERIAL_JTAG = 0x1001   # ROM download mode ORAZ firmware KalkMate (HWCDC)
PID_TINYUSB_CDC = 0x4001       # firmware zbudowany z ARDUINO_USB_MODE=0 (TinyUSB)
ESP32S3_USB_IDS = [(ESP_VID, PID_USB_SERIAL_JTAG), (ESP_VID, PID_TINYUSB_CDC)]

FE_KEY_LEN = 64                # XTS-AES-256 (BLOCK_KEY0 + BLOCK_KEY1)
SUBPROCESS_TIMEOUT = 300       # s - write_flash ~1.5 MB @921600 to ~20-40 s
QUICK_TIMEOUT = 60             # s - read_mac / summary / erase_region
PORT_TIMEOUT = 15.0            # s - od resetu do pojawienia sie portu USB
BOOT_LOG_TIMEOUT = 15.0        # s - od otwarcia portu do pierwszej linii logu firmware'u
PROV_RESPONSE_TIMEOUT = 8.0    # s - od wyslania komendy do odpowiedzi KALKPROV:
# Test kamery (KALKPROV:CAMTEST, fw >= 2.3.9): od KALKPROV:CAM:START do wyniku.
# Z kodu firmware'u: OV2640 ~2 s, OV5640 tryb 0 ~3-6 s, tryby awaryjne
# (kazdy pusty tryb = init + 4 s czekania na klatke) do ~20-30 s, najgorzej
# ~55 s (wszystkie 5 trybow). 90 s = zapas.
CAM_TEST_TIMEOUT = 90.0
# Po odpowiedzi na SETLANG (bez SETCODE) nowy firmware od razu odpowiada
# KALKPROV:CAM:START - brak tego po tylu sekundach = firmware bez CAMTEST.
CAM_START_GRACE = 3.0
CAMTEST_MIN_FW = (2, 3, 9)     # pierwsza wersja firmware'u z KALKPROV:CAMTEST
CAM_MIN_JPEG = 2048            # B - jak CAM_SELFTEST_MIN_JPEG w camera.h
CAM_RISKY_MODE = 3             # od tego trybu awaryjnego (3-4) zdjecie trzeba obejrzec
CAM_RAW_MAX = 200              # znaki - cala linia odpowiedzi kamery (z polami Q1/M/C/W=...)
CAM_REASON_MAX = 120           # znaki - kod bledu + szczegoly analizy obrazu
CAM_AIM_HINT = "skieruj kamere na dobrze oswietlona, zadrukowana kartke"
# Komendy wysylamy OD RAZU po otwarciu portu (bylo: 4 s "na slepo", gdy nie widac logu).
# Pierwsze linie logu po resecie czesto gina, zanim PC otworzy port, a okno
# prowizjonowania (3 s w fw <= 2.3.8, 6 s od 2.3.9) zamykalo sie przed wysylka ->
# NO_WINDOW, kod zostawal 1111. Firmware buforuje RX, wiec wczesna wysylka jest bezpieczna.
BLIND_SEND_AFTER = 0.0         # s od otwarcia portu do pierwszej wysylki
RESEND_AFTER = 1.5             # s - jedna powtorka, gdy brak JAKIEJKOLWIEK odpowiedzi KALKPROV
# Sama weryfikacja startu (bez KALKPROV, np. po Release): od fw 2.2.0 caly log startu
# leci, zanim PC zacznie czytac port, a potem cisza - pytamy firmware KALKPING
# (fw 2.3.9+ odpowiada KALKPONG:<wersja>; starszy milczy, wtedy liczy sie sam log).
PING_AFTER = 1.0              # s od otwarcia portu bez logu do pierwszego KALKPING
PING_EVERY = 1.0              # s miedzy kolejnymi KALKPING

MODES = ("DEV", "PROD_DEV", "PROD_REL")
PROD_MODES = ("PROD_DEV", "PROD_REL")

LOG_HEADER = [
    "timestamp", "mac", "port", "mode", "result", "error",
    "fw_version", "fw_version_in_image",
    "sha256_bootloader", "sha256_partitions", "sha256_firmware",
    "fe_key_sha256", "nvs_erased", "boot_check", "prov_result", "tool",
    "camera_test",      # 2026-12 (fw 2.3.9) - nowe kolumny TYLKO na koncu
]
LEGACY_LOG_HEADER = LOG_HEADER[:6]


# ----------------------------------------------------------------------
# Hashowanie / klucz FE
# ----------------------------------------------------------------------
def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def short_hash(h, n=16):
    return (h[:n] + "...") if h else "-"


def fingerprint_path(key_path):
    """keys/flash_encryption_key.bin -> keys/flash_encryption_key.sha256"""
    return os.path.splitext(key_path)[0] + ".sha256"


def read_key_fingerprint(fp_path):
    """Zwraca zapisany odcisk (hex, lower) albo None gdy pliku brak.
    ValueError gdy plik istnieje, ale jest uszkodzony."""
    try:
        with open(fp_path, "r", encoding="ascii", errors="replace") as f:
            tok = f.read().split()
    except FileNotFoundError:
        return None
    if not tok or not re.fullmatch(r"[0-9a-fA-F]{64}", tok[0]):
        raise ValueError(f"Uszkodzony plik odcisku klucza: {fp_path}")
    return tok[0].lower()


def write_key_fingerprint(fp_path, sha, key_name):
    """Zapis odcisku - tryb 'x': nigdy nie nadpisuje istniejacego."""
    with open(fp_path, "x", encoding="ascii", newline="\n") as f:
        f.write(f"{sha}  {key_name}\n")


def check_fe_key(key_path):
    """Sprawdza plik klucza FE BEZ wypisywania jego tresci.

    status: OK | NO_KEY | BAD_LEN | NO_FP | MISMATCH | BAD_FP
    """
    fp_path = fingerprint_path(key_path)
    r = {"status": None, "sha256": None, "size": None,
         "fp_path": fp_path, "expected": None, "msg": ""}
    if not os.path.isfile(key_path):
        r["status"] = "NO_KEY"
        r["msg"] = (f"Brak klucza Flash Encryption: {key_path}\n"
                    "Flasher NIE generuje klucza automatycznie. Skopiuj produkcyjny "
                    "klucz 64 B z OFFLINE backupu do tego folderu (NIE plik z "
                    "'Klucze kalkmate' - to stary, skompromitowany klucz 32 B).")
        return r
    size = os.path.getsize(key_path)
    r["size"] = size
    if size != FE_KEY_LEN:
        hint = (" To wyglada na STARY, SKOMPROMITOWANY klucz 32 B (XTS-AES-128) - "
                "nie uzywaj go." if size == 32 else "")
        r["status"] = "BAD_LEN"
        r["msg"] = (f"Klucz FE ma {size} B, wymagane dokladnie {FE_KEY_LEN} B "
                    f"(XTS-AES-256): {key_path}.{hint}")
        return r
    sha = sha256_file(key_path)
    r["sha256"] = sha
    try:
        expected = read_key_fingerprint(fp_path)
    except ValueError as e:
        r["status"] = "BAD_FP"
        r["msg"] = str(e)
        return r
    r["expected"] = expected
    if expected is None:
        r["status"] = "NO_FP"
        r["msg"] = (f"Brak zapisanego odcisku klucza FE ({fp_path}). "
                    f"SHA-256 obecnego klucza: {sha}")
    elif expected != sha:
        r["status"] = "MISMATCH"
        r["msg"] = (f"KLUCZ FE NIE ZGADZA SIE z zapisanym odciskiem!\n"
                    f"  plik:    {key_path}\n"
                    f"  SHA-256: {short_hash(sha)}\n"
                    f"  odcisk:  {short_hash(expected)} ({fp_path})\n"
                    "Ktos podmienil/wygenerowal klucz. Przywroc produkcyjny klucz "
                    "z offline backupu. Flashowanie zablokowane.")
    else:
        r["status"] = "OK"
        r["msg"] = f"Klucz FE OK (64 B, SHA-256 {short_hash(sha)})"
    return r


def generate_fe_key(key_path):
    """JAWNA akcja (GUI, z potwierdzeniem). Nigdy nie nadpisuje istniejacego
    klucza ani odcisku. Zwraca SHA-256 nowego klucza."""
    fp_path = fingerprint_path(key_path)
    if os.path.exists(key_path):
        raise FileExistsError(f"Klucz juz istnieje: {key_path}")
    if os.path.exists(fp_path):
        raise FileExistsError(
            f"Istnieje odcisk poprzedniego klucza: {fp_path} - przywroc klucz z "
            "backupu zamiast generowac nowy (albo usun odcisk recznie, jesli "
            "swiadomie zaczynasz NOWA serie).")
    os.makedirs(os.path.dirname(key_path) or ".", exist_ok=True)
    # Klucz czytelny tylko dla wlasciciela (0600 na POSIX; na Windows ACL %APPDATA%).
    fd = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(os.urandom(FE_KEY_LEN))
        f.flush()
        os.fsync(f.fileno())
    sha = sha256_file(key_path)
    write_key_fingerprint(fp_path, sha, os.path.basename(key_path))
    return sha


# ----------------------------------------------------------------------
# Firmware: wersja + SHA-256 obrazow
# ----------------------------------------------------------------------
_FW_DEFINE_RE = re.compile(r'^\s*#define\s+FW_VERSION\s+"([^"]+)"', re.M)


def _is_under(path, root):
    p = os.path.normcase(os.path.abspath(path))
    r = os.path.normcase(os.path.abspath(root))
    return p == r or p.startswith(r.rstrip("\\/") + os.sep)


def is_test_firmware(path):
    """True = obraz testowy (env esp32s3-camtest, wersja "X.Y.Z-test" w binarce).
    Sprawdzany sam obraz, nie fw_version.txt - ten moze nie istniec."""
    with open(path, "rb") as f:
        return re.search(rb"\x00\d+\.\d+\.\d+-test\x00", f.read()) is not None


def firmware_info(cfg, project_root=None):
    """Zbiera info o obrazach do wgrania: istnienie, rozmiar, mtime, SHA-256
    i wersje FW (fw_version.txt obok binow - paczka exe; albo #define
    FW_VERSION z src/main.cpp, gdy biny sa z .pio/build tego repo)."""
    info = {"files": {}, "missing": [], "version": None, "version_source": None,
            "in_image": None, "warnings": []}
    for key, name in (("bootloader_bin", "bootloader"),
                      ("partitions_bin", "partitions"),
                      ("firmware_bin", "firmware")):
        p = cfg.get(key, "")
        if p and os.path.isfile(p):
            st = os.stat(p)
            info["files"][name] = {"path": p, "size": st.st_size,
                                   "mtime": st.st_mtime, "sha256": sha256_file(p)}
        else:
            info["missing"].append(p or name)
    fw_path = cfg.get("firmware_bin", "")
    fw_dir = os.path.dirname(fw_path)
    vf = os.path.join(fw_dir, "fw_version.txt")
    if os.path.isfile(vf):
        with open(vf, "r", encoding="utf-8", errors="replace") as f:
            v = f.readline().strip()
        if v:
            info["version"], info["version_source"] = v, "fw_version.txt"
    roots = [project_root] if project_root else []
    parts = os.path.normpath(os.path.abspath(fw_dir)).split(os.sep) if fw_dir else []
    if len(parts) >= 4 and parts[-3].lower() == ".pio" and parts[-2].lower() == "build":
        roots.append(os.sep.join(parts[:-3]) + (os.sep if len(parts) == 4 else ""))
    for root in roots:
        if info["version"] is not None:
            break
        main_cpp = os.path.join(root, "src", "main.cpp")
        if os.path.isfile(main_cpp) and _is_under(fw_dir, os.path.join(root, ".pio", "build")):
            with open(main_cpp, "r", encoding="utf-8", errors="replace") as f:
                m = _FW_DEFINE_RE.search(f.read())
            if m:
                info["version"], info["version_source"] = m.group(1), "src/main.cpp"
                if os.path.isfile(fw_path) and os.path.getmtime(main_cpp) > os.path.getmtime(fw_path):
                    info["warnings"].append(
                        "src/main.cpp jest nowszy niz firmware.bin - obraz moze byc "
                        "nieaktualny (przebuduj: pio run -e esp32s3)")
    if info["version"] and "firmware" in info["files"]:
        with open(fw_path, "rb") as f:
            data = f.read()
        info["in_image"] = (b"\x00" + info["version"].encode("ascii", "replace") + b"\x00") in data
        if not info["in_image"]:
            info["warnings"].append(
                f"Napisu wersji '{info['version']}' nie znaleziono w firmware.bin - "
                "obraz moze byc z innej wersji niz podaje " + info["version_source"])
    elif not info["version"]:
        info["warnings"].append("Nie udalo sie ustalic wersji firmware'u (brak fw_version.txt "
                                "obok binow i brak src/main.cpp dla tego folderu)")
    return info


# ----------------------------------------------------------------------
# Tablica partycji -> zakres NVS + otadata do wyczyszczenia
# ----------------------------------------------------------------------
def parse_partition_table(path):
    with open(path, "rb") as f:
        data = f.read()
    entries = []
    md5_ok = None
    for i in range(0, min(len(data), 0xC00), 32):
        e = data[i:i + 32]
        if len(e) < 32:
            break
        magic = e[:2]
        if magic == b"\xAA\x50":
            _, ptype, subtype, offset, size, label, flags = struct.unpack("<2sBBII16sI", e)
            entries.append({"label": label.split(b"\x00")[0].decode("ascii", "replace"),
                            "type": ptype, "subtype": subtype,
                            "offset": offset, "size": size, "flags": flags})
        elif magic == b"\xEB\xEB":
            md5_ok = hashlib.md5(data[:i]).digest() == e[16:32]
        elif magic == b"\xFF\xFF":
            break
        else:
            raise ValueError(f"partitions.bin: nieprawidlowy wpis @0x{i:x}")
    if not entries:
        raise ValueError("partitions.bin: pusta tablica partycji")
    if md5_ok is False:
        raise ValueError("partitions.bin: zla suma MD5 tablicy partycji")
    return entries


def nvs_otadata_ranges(partitions_bin, include_otadata=True):
    """Zakresy (offset, size) do erase_region: partycja 'nvs' (+ otadata).
    Dla default_16MB.csv i min_spiffs.csv (legacy) daje 0x9000 + 0x7000.
    otadata czyscimy, bo po OTA moze wskazywac app1 - wtedy swiezo wgrany
    app0 by nie wystartowal (bootloader odpalilby stary firmware z app1)."""
    parts = parse_partition_table(partitions_bin)
    nvs = [p for p in parts if p["type"] == 1 and p["subtype"] == 2 and p["label"] == "nvs"]
    if len(nvs) != 1:
        raise ValueError("partitions.bin: brak (jednoznacznej) partycji 'nvs'")
    ranges = [(nvs[0]["offset"], nvs[0]["size"])]
    if include_otadata:
        ota = [p for p in parts if p["type"] == 1 and p["subtype"] == 0]
        if len(ota) > 1:
            raise ValueError("partitions.bin: wiecej niz jedna partycja otadata")
        if ota:
            ranges.append((ota[0]["offset"], ota[0]["size"]))
    apps = [p for p in parts if p["type"] == 0]
    for off, size in ranges:
        if size == 0 or off % 0x1000 or size % 0x1000:
            raise ValueError(f"partitions.bin: zakres 0x{off:x}+0x{size:x} nie jest wyrownany do 4 KB")
        if off < 0x9000:
            raise ValueError(f"partitions.bin: zakres 0x{off:x} nachodzi na bootloader/tablice partycji")
        for a in apps:
            if off < a["offset"] + a["size"] and a["offset"] < off + size:
                raise ValueError(f"partitions.bin: zakres 0x{off:x} nachodzi na aplikacje '{a['label']}'")
    ranges.sort()
    merged = []
    for off, size in ranges:
        if merged and merged[-1][0] + merged[-1][1] == off:
            merged[-1] = (merged[-1][0], merged[-1][1] + size)
        else:
            merged.append((off, size))
    return merged


def fmt_ranges(ranges):
    return ", ".join(f"0x{o:X}..0x{o + s - 1:X} (0x{s:X} B)" for o, s in ranges)


# ----------------------------------------------------------------------
# Filtrowanie wrazliwych danych z wyjscia narzedzi
# ----------------------------------------------------------------------
# espefuse burn_key:        " - BLOCK_KEY0 -> [xx xx xx ...]"
# espefuse burn_block_data: "[04] BLOCK_KEY0 size=32 bytes, offset=00 - > [xx xx ...]."
# espefuse check_wr_data:   "\t(to write): 0x<64 hex>"  (repr BitArray)
# espefuse print_block (--debug): "01234567 89abcdef ..." (slowa 32-bit)
_ARROW_BRACKET_RE = re.compile(r"-\s*>\s*\[[^\]]*\]")
_HEX_BYTES_RUN_RE = re.compile(r"(?:\b[0-9A-Fa-f]{2}[ :]){15,}[0-9A-Fa-f]{2}\b")
_HEX_WORDS_RUN_RE = re.compile(r"(?:\b(?:0x)?[0-9A-Fa-f]{8}\b[ ,]*){4,}")
_HEX_CONTIG_RE = re.compile(r"\b(?:0x)?[0-9A-Fa-f]{32,}\b")


def redact_sensitive(line):
    line = _ARROW_BRACKET_RE.sub("-> [REDACTED]", line)
    line = _HEX_BYTES_RUN_RE.sub("[REDACTED]", line)
    line = _HEX_WORDS_RUN_RE.sub("[REDACTED] ", line)
    line = _HEX_CONTIG_RE.sub("[REDACTED]", line)
    return line


# ----------------------------------------------------------------------
# Uruchamianie narzedzi (timeout + filtr)
# ----------------------------------------------------------------------
class ToolTimeout(RuntimeError):
    pass


def _child_env():
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUNBUFFERED"] = "1"
    return env


def run_tool(cmd, log, prefix="", stdin_input=None, timeout=SUBPROCESS_TIMEOUT,
             creationflags=0):
    """Odpala narzedzie, streamuje (przefiltrowane) wyjscie do log(), ubija
    po `timeout` s. Zwraca przefiltrowane wyjscie; CalledProcessError przy
    exit != 0, ToolTimeout przy przekroczeniu czasu."""
    log(f"  $ {' '.join(cmd)}", "cmd")
    proc = subprocess.Popen(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        stdin=subprocess.PIPE if stdin_input else subprocess.DEVNULL,
        text=True, encoding="utf-8", errors="replace", bufsize=1,
        creationflags=creationflags, env=_child_env())
    killed = []

    def _kill():
        killed.append(True)
        try:
            proc.kill()
        except Exception:
            pass

    timer = threading.Timer(timeout, _kill)
    timer.daemon = True
    timer.start()
    out = []
    try:
        if stdin_input:
            try:
                proc.stdin.write(stdin_input)
                proc.stdin.flush()
                proc.stdin.close()
            except OSError:
                pass
        for line in proc.stdout:
            line = redact_sensitive(line.rstrip("\r\n"))
            out.append(line)
            log(f"  [{prefix}] {line}", "tool")
        proc.wait()
    finally:
        timer.cancel()
    if killed:
        raise ToolTimeout(f"{prefix or 'narzedzie'}: przekroczono {timeout} s - proces ubity")
    if proc.returncode != 0:
        raise subprocess.CalledProcessError(proc.returncode, cmd, output="\n".join(out))
    return "\n".join(out)


def run_capture(cmd, timeout=QUICK_TIMEOUT, creationflags=0):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                           errors="replace", timeout=timeout,
                           creationflags=creationflags, env=_child_env(),
                           stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        raise ToolTimeout(f"przekroczono {timeout} s: {' '.join(cmd[:4])} ...")
    return p.returncode, p.stdout or "", p.stderr or ""


_MAC_RE = re.compile(r"^\s*MAC:\s*([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})", re.M)


def parse_mac(text):
    m = _MAC_RE.search(text or "")
    return m.group(1).replace(":", "").upper() if m else None


# ----------------------------------------------------------------------
# eFuse - stan Flash Encryption (dawne FlasherApp._efuse_burn_state)
# ----------------------------------------------------------------------
def _crypt_cnt_enabled(v):
    """SPI_BOOT_CRYPT_CNT: szyfrowanie wlaczone przy NIEPARZYSTEJ liczbie bitow."""
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return bin(v).count("1") % 2 == 1
    s = str(v).strip().lower()
    if re.fullmatch(r"\d+", s):
        return bin(int(s)).count("1") % 2 == 1
    m = re.fullmatch(r"0b([01]+)", s)
    if m:
        return m.group(1).count("1") % 2 == 1
    if "disable" in s:
        return False
    if "enable" in s:
        return True
    raise ValueError(f"nieznana wartosc SPI_BOOT_CRYPT_CNT: {v!r}")


def _bool_value(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return v != 0
    s = str(v).strip().lower()
    if s in ("true", "1", "yes"):
        return True
    if s in ("false", "0", "no"):
        return False
    return None


def purpose_kind(v):
    if v is None:
        return None
    s = str(v).strip().upper()
    if s == "2" or "XTS_AES_256_KEY_1" in s:
        return "XTS_AES_256_KEY_1"
    if s == "3" or "XTS_AES_256_KEY_2" in s:
        return "XTS_AES_256_KEY_2"
    if s == "4" or "XTS_AES_128_KEY" in s:
        return "XTS_AES_128_KEY"
    if s in ("0", "USER", ""):
        return "USER"
    return "OTHER:" + s[:30]


def parse_efuse_summary(text):
    i = (text or "").find("{")
    if i < 0:
        raise ValueError("brak JSON w wyjsciu espefuse summary")
    data, _ = json.JSONDecoder().raw_decode(text[i:])

    def field(name):
        v = data.get(name)
        return v if isinstance(v, dict) else None

    bk0 = field("BLOCK_KEY0")
    cc = field("SPI_BOOT_CRYPT_CNT")
    if bk0 is None or cc is None:
        raise ValueError("w summary brak BLOCK_KEY0 / SPI_BOOT_CRYPT_CNT")
    dme = field("DIS_DOWNLOAD_MANUAL_ENCRYPT")
    kp0 = field("KEY_PURPOSE_0")
    kp1 = field("KEY_PURPOSE_1")
    # Wszystkie bloki kluczy: druga polowa klucza XTS-AES-256 nie musi lezec w
    # BLOCK_KEY1 — espefuse burn_key bierze nastepny WOLNY blok (np. BLOCK_KEY2,
    # gdy KEY1 byl juz zajety), a sprzet akceptuje dowolna pare blokow.
    purposes = []
    for n in range(6):
        f = field(f"KEY_PURPOSE_{n}")
        purposes.append(purpose_kind(f.get("value")) if f else None)
    return {
        "key_burned": bk0.get("readable", True) is False,
        "crypt_enabled": _crypt_cnt_enabled(cc.get("value")),
        "crypt_raw": str(cc.get("value")),
        "manual_encrypt_disabled": _bool_value(dme.get("value")) if dme else None,
        "key_purpose_0": purpose_kind(kp0.get("value")) if kp0 else None,
        "key_purpose_1": purpose_kind(kp1.get("value")) if kp1 else None,
        "key_purposes": purposes,
    }


def check_key_purposes(state, log):
    """Gdy klucz jest juz spalony: musi to byc XTS-AES-256 (2 bloki).
    XTS_AES_128_KEY = seria ze starym kluczem 32 B -> nasz klucz 64 B by
    tego chipa zepsul."""
    k0, k1 = state.get("key_purpose_0"), state.get("key_purpose_1")
    if k0 is None:
        log("  [!] Nie udalo sie odczytac KEY_PURPOSE_0 - nie weryfikuje typu klucza na chipie", "warn")
        return
    if k0 != "XTS_AES_256_KEY_1":
        raise RuntimeError(
            f"Na chipie spalony klucz o przeznaczeniu {k0} (oczekiwane XTS_AES_256_KEY_1). "
            "To chip z innej serii / starym kluczem 32 B - obrazy zaszyfrowane kluczem "
            "64 B nie wystartuja. Przerywam.")
    purposes = state.get("key_purposes") or [k0, k1]
    known = [(n, v) for n, v in enumerate(purposes) if v is not None and n > 0]
    if not known:
        log("  [!] Nie udalo sie odczytac KEY_PURPOSE_1..5 - nie weryfikuje drugiej polowy klucza", "warn")
        return
    second = [n for n, v in known if v == "XTS_AES_256_KEY_2"]
    if len(second) != 1:
        found = ", ".join(f"KEY_PURPOSE_{n}={v}" for n, v in known)
        raise RuntimeError(
            "Druga polowa klucza FE (XTS_AES_256_KEY_2) "
            + ("nie jest spalona w zadnym bloku" if not second else f"jest w {len(second)} blokach")
            + f" ({found}) - przerywam.")
    if second[0] != 1:
        log(f"  [i] Druga polowa klucza FE w BLOCK_KEY{second[0]} (BLOCK_KEY1 byl zajety) - OK", "info")


# ----------------------------------------------------------------------
# Porty USB
# ----------------------------------------------------------------------
def list_esp_ports(include_tinyusb=True):
    out = []
    for p in list_ports.comports():
        vid = p.vid if p.vid is not None else 0
        pid = p.pid if p.pid is not None else 0
        if (vid, pid) in ESP32S3_USB_IDS and (include_tinyusb or pid != PID_TINYUSB_CDC):
            out.append({"port": p.device, "vid": vid, "pid": pid,
                        "desc": p.description or "", "serial": p.serial_number or ""})
    return out


def mac_from_serial_number(sn):
    """USB-Serial-JTAG podaje MAC jako iSerial ("68:EE:8F:60:56:A4")."""
    s = re.sub(r"[^0-9A-Fa-f]", "", sn or "")
    return s.upper() if len(s) == 12 else None


def _pick_port(mac, port_hint):
    ports = list_esp_ports()
    if not ports:
        return None, False
    if mac:
        for p in ports:
            if mac_from_serial_number(p["serial"]) == mac:
                return p, False
    if port_hint:
        for p in ports:
            if p["port"] == port_hint:
                return p, False
    if len(ports) == 1:
        return ports[0], False
    return None, True


def _open_serial(port, pid):
    ser = serial.Serial()
    ser.port = port
    ser.baudrate = 115200
    ser.timeout = 0.1
    ser.write_timeout = 2
    if pid == PID_USB_SERIAL_JTAG:
        # USB-Serial-JTAG resetuje chip przy RTS=1/DTR=0 - otwieramy z obiema
        # liniami nieaktywnymi (stan "idle"), zeby samo otwarcie/zamkniecie
        # portu nie zrestartowalo urzadzenia w trakcie okna prowizjonowania.
        ser.dtr = False
        ser.rts = False
    ser.open()
    return ser


# ----------------------------------------------------------------------
# Weryfikacja startu firmware'u + prowizjonowanie kodu AI
# ----------------------------------------------------------------------
_FW_LINE_RE = re.compile(
    r"^(=== KalkMate|\[[A-Za-z][A-Za-z0-9_\-]*\]|KALKPROV:|KALKPONG:|\[\s*\d+\]\[[EWIDV]\])")
_EARLY_PREFIXES = ("=== KalkMate startup", "[FW]", "[BOOT]", "[EARLY]", "[NVS]",
                   "[PROV] Pierwszy boot")
_LATE_PREFIXES = ("[CFG]", "[WiFi-auto]", "[OTA]", "[TIME]")   # drukowane PO oknie PROV
_ROM_DOWNLOAD_RE = re.compile(r"waiting for download|\(DOWNLOAD", re.I)
_BOOT_ERROR_RE = re.compile(r"invalid header|Guru Meditation|abort\(\) was called|"
                            r"flash read err|Checksum failure|Backtrace:", re.I)
_FW_VER_RE = re.compile(r"^(?:\[FW\] v|KALKPONG:)(\S+)")
_DEEP_SLEEP_RE = re.compile(r"^\[EARLY\].*deep sleep", re.I)


# KALKPROV:SETLANG - jezyk interfejsu kalkulatora. Indeks w krotce = kalkSettings.language
# w firmware (0..3 = helpery 4-argumentowe, 4..11 = tabela src/i18n_extra.h).
# 11=ko: UI kalkulatora zostaje po angielsku (fonty ASCII), po koreansku sa
# tylko odpowiedzi AI. Firmware sprzed 2.1.7 odrzuci "ko" (KALKPROV:LANG:ERR:BADLANG).
LANG_CODES = ("pl", "en", "de", "cs", "sk", "lt", "be", "es", "pt", "fr", "it", "ko")
LANG_NAMES = {"pl": "Polski", "en": "English", "de": "Deutsch", "cs": "Čeština",
              "sk": "Slovenčina", "lt": "Lietuvių", "be": "Беларуская", "es": "Español",
              "pt": "Português", "fr": "Français", "it": "Italiano",
              "ko": "한국어 (Korean, UI EN)"}


# ----------------------------------------------------------------------
# Test kamery (KALKPROV:CAMTEST, fw >= 2.3.9)
# ----------------------------------------------------------------------
# Statusy wyniku testu kamery (dict "cam", pole "status"):
#   OK          - zdjecie zrobione (KALKPROV:CAM:OK:<w>x<h>:<bajty>:<tryb>:<model>[:<pole>...])
#                 Dodatkowe pola (kolejnosc dowolna, nieznane ignorujemy):
#                   Q1 = firmware ocenil tresc zdjecia; M<n> jasnosc, C<n> kontrast (0-255);
#                   W=<KOD>[,<KOD>...] ostrzezenia (CAM_WARNINGS)
#   FAIL        - firmware zglosil blad (KALKPROV:CAM:ERR:<powod>) / restart w trakcie
#   TIMEOUT     - byl KALKPROV:CAM:START, wyniku brak w CAM_TEST_TIMEOUT
#   NO_SUPPORT  - firmware odpowiedzial na SETLANG/SETCODE, ale nie na CAMTEST (stary)
#   NO_RESPONSE / NO_WINDOW / NO_PORT / NO_BOOT - jak dla prowizjonowania
#   NOT_RUN     - zadanie przerwane przed testem;  SKIPPED - test wylaczony
CAM_FAIL_STATUSES = ("FAIL", "TIMEOUT")
CAM_REASONS = {
    "NOMCP": "brak MCP23017 (sterowanie zasilaniem kamery)",
    "NOSENSOR": "kamera niewykryta (tasma FFC / zlacze / zasilanie kamery)",
    "INIT": "blad inicjalizacji kamery",
    "NOFRAME": "kamera nie oddaje klatek w zadnym trybie",
    "BADJPEG": "uszkodzony JPEG",
    "SMALL": "podejrzanie maly JPEG",
    "NOMEM": "brak pamieci na zdjecie",
    "RESTART": "urzadzenie zrestartowalo sie w trakcie testu (brownout?)",
    "BADREPLY": "niezrozumiala odpowiedz firmware'u",
}
# Zdjecie JEST, ale zle (analiza obrazu w firmware) - "nie robi zdjecia" byloby
# nieprawda. Kod -> (co widac, co zrobic, krotki status na ekran programatora).
CAM_IMAGE_REASONS = {
    "STRIPES": ("Zdjecie w pionowe pasy",
                "matryca nie oddaje obrazu: sprawdz modul kamery, tasme FFC i zasilanie analogowe 2,8 V",
                "KAMERA: PASY ZAMIAST ZDJECIA"),
    "ROWS": ("Zdjecie w poziome pasy",
             "matryca nie oddaje obrazu: sprawdz modul kamery, tasme FFC i zasilanie analogowe 2,8 V",
             "KAMERA: PASY ZAMIAST ZDJECIA"),
    "BLACK": ("Zdjecie jest czarne",
              "zakryty obiektyw albo martwa matryca: odslon obiektyw, skieruj kamere na cos dobrze "
              "oswietlonego i powtorz programowanie; jesli znow bedzie czarne - wymien kamere",
              "KAMERA: CZARNE ZDJECIE, POWTORZ"),
    "WHITE": ("Zdjecie jest cale biale (przeswietlone)",
              "odwroc kamere od lampy / okna i powtorz programowanie; jesli znow bedzie biale - "
              "wymien kamere",
              "KAMERA: BIALE ZDJECIE, POWTORZ"),
    "FLAT": ("Zdjecie jest jednolite, bez zadnych szczegolow",
             "skieruj kamere na zadrukowana, oswietlona kartke i powtorz programowanie; jesli sie "
             "powtorzy - wina kamery, wymien ja",
             "KAMERA: PUSTE ZDJECIE, POWTORZ"),
    "DATALINE": ("Uszkodzona linia danych kamery",
                 "linia stale 0 albo 1: przerwa lub zwarcie na tasmie / zlaczu FFC; popraw "
                 "polaczenie i powtorz programowanie",
                 "KAMERA: USZKODZONE POLACZENIE"),
    "DATASHORT": ("Zwarte linie danych kamery",
                  "mostek cyny na zlaczu FFC; usun zwarcie i powtorz programowanie",
                  "KAMERA: USZKODZONE POLACZENIE"),
    "DECODE": ("Zdjecie z kamery jest uszkodzone",
               "JPEG nie daje sie rozkodowac: sprawdz tasme / zlacze FFC i modul kamery, powtorz "
               "programowanie",
               "KAMERA: USZKODZONE ZDJECIE"),
}
# Ostrzezenia z pola W= przy OK (zadanie przechodzi, werdykt "warn").
CAM_WARNINGS = {
    "NOFOCUS": "autofocus nie zlapal ostrosci (sprawdz, czy zdjecie jest ostre)",
    "COLOR": "silny zafarb albo brak jednej skladowej koloru (sprawdz kolory zdjecia)",
    "DARK": "zdjecie bardzo ciemne (za malo swiatla albo czesciowo zakryty obiektyw)",
    # tylko z analizy na komputerze (photo_check.py):
    "PARTSTRIPES": "pasy na czesci zdjecia (obejrzyj je)",
    "CUT": "dol zdjecia jest pusty - wyglada na uciete (obejrzyj je)",
}


def parse_version(v):
    """"2.3.9" -> (2, 3, 9); None gdy sie nie da."""
    m = re.match(r"^\s*v?(\d+)\.(\d+)(?:\.(\d+))?", str(v or ""))
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3) or 0))


def fw_supports_camtest(version):
    """True/False wg wersji firmware'u; None gdy wersja nieznana."""
    t = parse_version(version)
    return None if t is None else t >= CAMTEST_MIN_FW


def parse_cam_reply(line):
    """Linia KALKPROV:CAM:... -> dict ze statusem (START | OK | FAIL).
    OK sprawdzamy jeszcze raz po stronie PC (wymiary > 0, rozmiar >= CAM_MIN_JPEG).
    Pola za modelem (Q1, M, C, W=) - patrz opis statusow wyzej; nieznane sa ignorowane."""
    body = line.strip()[len("KALKPROV:CAM:"):] if line.strip().startswith("KALKPROV:CAM:") else line.strip()
    if body == "START":
        return {"status": "START", "raw": body}
    if body.startswith("OK:"):
        parts = body.split(":")
        try:
            w, h = (int(x) for x in parts[1].lower().split("x", 1))
            n = int(parts[2])
        except (IndexError, ValueError):
            return {"status": "FAIL", "reason": "BADREPLY", "raw": body[:CAM_RAW_MAX]}
        mode = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else None
        model = parts[4][:20] if len(parts) > 4 else ""
        r = {"status": "OK", "width": w, "height": h, "bytes": n, "mode": mode,
             "model": model, "analysed": False, "mean": None, "contrast": None, "warnings": [],
             "raw": body[:CAM_RAW_MAX]}
        for f in (x.strip() for x in parts[5:]):
            if f == "Q1":
                r["analysed"] = True
            elif re.fullmatch(r"M\d{1,3}", f):
                r["mean"] = int(f[1:])
            elif re.fullmatch(r"C\d{1,3}", f):
                r["contrast"] = int(f[1:])
            elif f.startswith("W="):
                for code in f[2:].split(","):
                    code = code.strip()[:20]
                    if code and code not in r["warnings"]:
                        r["warnings"].append(code)
        if w <= 0 or h <= 0:
            r.update(status="FAIL", reason="BADJPEG")
        elif n < CAM_MIN_JPEG:
            r.update(status="FAIL", reason="SMALL")
        return r
    if body.startswith("ERR:"):
        return {"status": "FAIL", "reason": body[4:][:CAM_REASON_MAX] or "?", "raw": body[:CAM_RAW_MAX]}
    return {"status": "FAIL", "reason": "BADREPLY", "raw": body[:CAM_RAW_MAX]}


def check_photos(cam, paths, log):
    """Analiza pobranych zdjec NA KOMPUTERZE (photo_check.py). Uzupelnia `cam`:
      photo_checks - [{path, mode, verdict, text}] dla kazdego zdjecia,
      status/reason/warnings/mean/contrast - wg zdjecia z wlasciwego testu (ostatnie).
    Komputer moze zdjecie odrzucic; blad zgloszony przez kalkulator zostaje bledem.
    NIGDY nie rzuca - bez analizy zostaje ocena z kalkulatora."""
    try:
        import photo_check
        checks = []
        for p in paths:
            with open(p, "rb") as f:
                a = photo_check.analyze(f.read())
            m = re.search(r"_tryb(\d+)\.jpg$", p)
            checks.append((p, int(m.group(1)) if m else None, a))
            log(f"  [zdjecia] analiza na komputerze, tryb {m.group(1) if m else '?'}: "
                f"{photo_check.describe(a)}"
                + (f" - {a['verdict']}" if a["verdict"] != "OK" else "")
                + (f" - UWAGA: {', '.join(a['warnings'])}" if a["warnings"] else ""),
                "ok" if a["verdict"] == "OK" and not a["warnings"] else "warn")
        cam["photo_checks"] = [{"path": p, "mode": m, "verdict": a["verdict"],
                                "text": photo_check.describe(a)} for p, m, a in checks]
        if not checks or cam.get("status") != "OK" or checks[-1][1] != cam.get("mode"):
            return
        a = checks[-1][2]
        cam["analysed"] = True
        if a["verdict"] != "OK":
            pct = {"STRIPES": "col_pct", "ROWS": "row_pct"}.get(a["verdict"])
            cam.update(status="FAIL", reason=a["verdict"] + (f":{a[pct]}:{cam.get('mode')}" if pct else ""))
            return
        # Ostrzezenia liczy komputer; NOFOCUS z kalkulatora (autofocus) zostaje tylko
        # wtedy, gdy ostrosci nie da sie ocenic ze zdjecia.
        warns = list(a["warnings"])
        if ("NOFOCUS" in (cam.get("warnings") or []) and "NOFOCUS" not in warns
                and a["detail"] < photo_check.SHARP_MIN_DETAIL):
            warns.append("NOFOCUS")
        cam.update(warnings=warns, mean=a["mean"], contrast=a["contrast"])
    except Exception as e:  # noqa: BLE001
        log(f"  [zdjecia] analiza na komputerze nieudana: {e} - zostaje ocena z kalkulatora", "warn")


def camera_summary(cam):
    """Krotki opis do production_log.csv / zdarzen: "OK 2048x1536 312345B tryb0 OV5640"
    (+ " W=NOFOCUS,DARK" przy ostrzezeniach), "FAIL:NOFRAME:4", "NO_SUPPORT", "" (brak testu)."""
    if not cam:
        return ""
    st = cam.get("status") or ""
    if st == "OK":
        s = f"OK {cam.get('width')}x{cam.get('height')} {cam.get('bytes')}B"
        if cam.get("mode") is not None:
            s += f" tryb{cam['mode']}"
        if cam.get("model"):
            s += f" {cam['model']}"
        if cam.get("warnings"):
            s += " W=" + ",".join(cam["warnings"])
        return s
    if st == "FAIL":
        return f"FAIL:{cam.get('reason') or '?'}"
    return st


def _camera_fail_code(cam):
    return (cam.get("reason") or "").split(":", 1)[0]


def camera_fail_headline(cam):
    """Krotki status na ekran programatora (duze litery), gdy zawinila kamera; None =
    wynik kamery nie jest przyczyna (np. brak startu - firmware nie odpowiedzial)."""
    if not cam or cam.get("status") not in CAM_FAIL_STATUSES:
        return None
    code = _camera_fail_code(cam)
    if code in CAM_IMAGE_REASONS:
        return CAM_IMAGE_REASONS[code][2] + " — NIE WYSYLAJ"
    if code and code not in CAM_REASONS:
        return "TEST KAMERY NIEUDANY — NIE WYSYLAJ"     # kod z nowszego firmware'u
    return "KAMERA NIE ROBI ZDJECIA — NIE WYSYLAJ"


def camera_verdict(cam, fw_version=None):
    """Polityka testu kamery -> (werdykt, tekst):
      "ok"   - zdjecie OK, tresc oceniona przez firmware (Q1), bez ostrzezen, tryb 0-2
      "fail" - kamera nie robi zdjecia / zdjecie jest zle (pasy, czarne...) ALBO firmware
               >= 2.3.9 nie odpowiedzial (= FAIL zadania, w PROD_REL bez Release)
      "warn" - zadanie przechodzi, ale czlowiek ma obejrzec zdjecie: ostrzezenia W=, tryb
               awaryjny 3-4, firmware bez oceny tresci zdjecia (brak Q1); albo brak testu,
               bo firmware go nie zna (stary) / wersja nieznana
      "skip" - test nie byl zlecony"""
    if not cam or cam.get("status") in (None, "SKIPPED"):
        return "skip", "test kamery pominiety"
    st = cam["status"]
    if st == "OK":
        kb = max(1, round((cam.get("bytes") or 0) / 1024))
        mode = cam.get("mode") or 0
        extra = ", ".join(x for x in (
            f"tryb awaryjny {mode}" if 0 < mode < CAM_RISKY_MODE else "",
            cam.get("model") or "") if x)
        text = (f"Kamera: OK {cam.get('width')}x{cam.get('height')}, {kb} KB"
                + (f" ({extra})" if extra else ""))
        warns = [CAM_WARNINGS.get(w, f"nieznane ostrzezenie {w}") for w in cam.get("warnings") or []]
        if mode >= CAM_RISKY_MODE:
            warns.append(f"tryb awaryjny {mode} - obejrzyj zdjecie zanim wyslesz")
        if not cam.get("analysed"):
            warns.append("ten firmware nie ocenia tresci zdjecia (moga byc same pasy) - "
                         "obejrzyj zdjecie zanim wyslesz")
        if warns:
            return "warn", text + " - UWAGA: " + "; ".join(warns)
        return "ok", text
    if st in CAM_FAIL_STATUSES:
        reason = cam.get("reason") or ("brak wyniku w %.0f s" % CAM_TEST_TIMEOUT if st == "TIMEOUT" else "?")
        key = _camera_fail_code(cam)
        if key in CAM_IMAGE_REASONS:
            what, todo, _ = CAM_IMAGE_REASONS[key]
            return "fail", f"{what} ({reason}) - {todo}. NIE WYSYLAJ"
        human = CAM_REASONS.get(key)
        if st == "FAIL" and not human:
            return "fail", f"Test kamery nieudany (nieznany blad {reason}) - NIE WYSYLAJ"
        return "fail", (f"Kamera nie robi zdjecia ({reason}" + (f" - {human}" if human else "")
                        + ") - NIE WYSYLAJ")
    sup = fw_supports_camtest(fw_version)
    if sup:
        return "fail", (f"Brak wyniku testu kamery ({st}), a firmware v{fw_version} obsluguje "
                        "KALKPROV:CAMTEST - kamera niesprawdzona, NIE WYSYLAJ")
    return "warn", (f"brak testu kamery (stary firmware{' v' + fw_version if fw_version else ''}"
                    f" bez KALKPROV:CAMTEST; {st})")


# ----------------------------------------------------------------------
# Zdjecia z testu kamery pobierane kablem (fw >= 2.4.0, src/cam_photos.h)
# ----------------------------------------------------------------------
IMG_LIST_TIMEOUT = 1.5      # brak odpowiedzi = firmware bez tej funkcji
IMG_IDLE_TIMEOUT = 0.6      # cisza po pytaniu o dane = pytamy ponownie
IMG_TOTAL_TIMEOUT = 60.0
IMG_MAX_RETRIES = 8         # tyle pytan z rzedu bez zadnych nowych danych = rezygnacja
IMG_MAX_BYTES = 4 * 1024 * 1024
IMG_CHUNK, IMG_LINES = 768, 16      # CAM_PHOTO_CHUNK / CAM_PHOTO_LINES


def pull_photos(ser, out_dir, mac, log):
    """Pobierz zdjecia z testu kamery i zapisz jako JPG. Zwraca liste sciezek.
    NIGDY nie rzuca - brak zdjec nie moze zepsuc programowania."""
    paths = []
    rx = bytearray()

    def ask(cmd):
        ser.write(b"KALKPROV:IMG:" + cmd + b"\n")
        ser.flush()

    def lines(idle):
        """Kolejne linie KALKPROV:IMG:*, az do `idle` s ciszy."""
        last = time.time()
        while time.time() - last < idle:
            chunk = ser.read(getattr(ser, "in_waiting", 0) or 1)   # bez czekania na pelny bufor
            if not chunk:
                continue
            rx.extend(chunk)
            while (nl := rx.find(b"\n")) >= 0:
                raw = bytes(rx[:nl]).strip()
                del rx[:nl + 1]
                i = raw.find(b"KALKPROV:IMG:")     # przed nia moze byc urwana linia logu
                if i >= 0:
                    last = time.time()
                    yield raw[i + len(b"KALKPROV:IMG:"):]

    try:
        t0 = time.time()
        ask(b"LIST")
        listing = next((ln for ln in lines(IMG_LIST_TIMEOUT) if ln.startswith(b"LIST:")), None)
        if listing is None:
            return paths
        parts = listing.decode("ascii", "replace").split(":")
        items = []
        for it in (parts[2].split(",") if len(parts) > 2 and parts[2] else []):
            m, n = it.split("=")
            items.append((int(m), int(n)))
        if not items:
            return paths
        log(f"  [zdjecia] pobieram kablem {len(items)} "
            f"({sum(n for _, n in items) // 1024} KB)...", "info")
        stamp = time.strftime("%Y%m%d-%H%M%S")
        for idx, (mode, size) in enumerate(items):
            if not 0 < size <= IMG_MAX_BYTES:
                continue
            data = bytearray(size)
            missing = set(range(0, size, IMG_CHUNK))
            stalls = 0
            while missing and stalls < IMG_MAX_RETRIES and time.time() - t0 < IMG_TOTAL_TIMEOUT:
                start = min(missing)
                # firmware odsyla IMG_LINES kolejnych linii od `start`
                want = {o for o in range(start, min(size, start + IMG_CHUNK * IMG_LINES), IMG_CHUNK)}
                final = max(want)
                before = len(missing)
                ask(b"GET:%d:%d" % (idx, start))
                for ln in lines(IMG_IDLE_TIMEOUT):
                    if ln.startswith(b"ERR"):
                        break
                    f = ln.split(b":", 4)
                    if len(f) != 5 or f[0] != b"D":
                        continue
                    try:
                        i, off, crc = int(f[1]), int(f[2]), int(f[3], 16)
                        part = base64.b64decode(f[4], validate=True)
                    except ValueError:
                        continue
                    if i != idx or off not in want or len(part) != min(IMG_CHUNK, size - off):
                        continue
                    if zlib.crc32(part) == crc:
                        data[off:off + len(part)] = part
                        missing.discard(off)
                    if off == final:
                        break
                stalls = stalls + 1 if len(missing) == before else 0
            if missing:
                log(f"  [zdjecia] tryb {mode}: nie udalo sie pobrac calego zdjecia", "warn")
                continue
            os.makedirs(out_dir, exist_ok=True)
            path = os.path.join(out_dir, f"{mac or 'nieznane'}_{stamp}_tryb{mode}.jpg")
            with open(path, "wb") as fh:
                fh.write(data)
            paths.append(path)
            log(f"  [zdjecia] tryb {mode}: {path}", "ok")
        ask(b"END")
    except Exception as e:  # noqa: BLE001
        log(f"  [zdjecia] nie udalo sie pobrac: {e}", "warn")
    return paths


def boot_check_and_provision(mac, code, log, port_hint=None,
                             port_timeout=PORT_TIMEOUT, boot_timeout=BOOT_LOG_TIMEOUT,
                             max_dev_lines=80, lang=None, camtest=False,
                             cam_timeout=CAM_TEST_TIMEOUT, photos_dir=None):
    """Wolac ZARAZ po resecie urzadzenia (esptool --after hard_reset).

    Czeka na port USB (max port_timeout), otwiera go i czyta log firmware'u.
    Firmware uznajemy za uruchomiony po pierwszej linii jego logu (albo
    odpowiedzi KALKPROV:). Gdy jest cos do wyslania (jezyk / test kamery /
    kod AI), wysyla - JEDNYM zapisem, w tej kolejnosci - KALKPROV:SETLANG,
    KALKPROV:CAMTEST, KALKPROV:SETCODE zaraz po pierwszej linii z poczatku
    setup() - firmware buforuje RX, a okno 3 s otwiera sie chwile pozniej.
    Firmware zamyka okno zaraz po udanym SETCODE, wiec SETCODE ostatni;
    w trakcie testu kamery (do kilkudziesieciu s) SETCODE czeka w buforze RX
    (firmware przedluza okno po kazdej komendzie).

    Zwraca dict: boot (bool), prov (OK | ERR:... | NO_RESPONSE | NO_WINDOW |
    NO_PORT | NO_BOOT | SKIPPED), cam (dict - patrz parse_cam_reply/statusy
    wyzej - albo None, gdy camtest=False), detail, fw_seen, port.
    Kod AI nigdy nie trafia do logu.
    """
    if lang is not None and lang not in LANG_CODES:
        raise ValueError(f"nieznany jezyk {lang!r} (dozwolone: {', '.join(LANG_CODES)})")
    want_prov = bool(code or lang)   # kod AI i/lub jezyk
    want = want_prov or bool(camtest)
    res = {"boot": False, "prov": "SKIPPED" if not want_prov else None,
           "lang": None, "cam": None, "detail": "", "fw_seen": None, "port": None}
    t_reset = time.time()
    time.sleep(0.7)   # stara instancja portu znika po resecie USB
    ser = None
    t_open = None
    t_boot = None
    sent_at = None
    deadline = None          # do kiedy czekamy na brakujace odpowiedzi
    cam_started = False
    resent = got_reply = False   # jedna powtorka wysylki, dopoki nie ma odpowiedzi KALKPROV
    ping_at = None               # ostatni KALKPING (tylko weryfikacja startu, bez KALKPROV)
    saw_banner = saw_late = dl_hint = warned_multi = False
    err_hint = None
    lines_logged = 0
    buf = b""

    def _pending():
        return (want_prov and res["prov"] is None) or (camtest and res["cam"] is None)

    def _finish_pending(status):
        if want_prov and res["prov"] is None:
            res["prov"] = status
        if camtest and res["cam"] is None:
            res["cam"] = {"status": "TIMEOUT" if cam_started else status}

    def _send():
        nonlocal sent_at, deadline
        try:
            # Kolejnosc: jezyk, test kamery, kod (firmware zamyka okno zaraz po udanym SETCODE).
            data = b""
            if lang:
                data += b"KALKPROV:SETLANG:" + lang.encode("ascii") + b"\n"
            if camtest:
                data += b"KALKPROV:CAMTEST\n"
            if code:
                data += b"KALKPROV:SETCODE:" + code.encode("ascii") + b"\n"
            ser.write(data)
            ser.flush()
            sent_at = time.time()
            deadline = sent_at + PROV_RESPONSE_TIMEOUT
            what = " + ".join(x for x in (f"jezyka {lang}" if lang else "",
                                          "testu kamery" if camtest else "",
                                          "kodu AI" if code else "") if x)
            log(f"  [prov] wyslano komendy: {what}", "cmd")
        except (serial.SerialException, OSError) as e:
            log(f"  [prov] blad wysylania: {e}", "warn")

    try:
        while True:
            now = time.time()
            if ser is None:
                limit = (t_reset + port_timeout) if t_open is None else (t_open + boot_timeout)
                if now > limit:
                    if t_open is None:
                        res["detail"] = (f"urzadzenie nie wystartowalo: brak portu USB "
                                         f"{port_timeout:.0f} s po resecie")
                    else:
                        res["detail"] = "port USB zniknal i nie wrocil"
                    break
                pinfo, multi = _pick_port(mac, port_hint)
                if multi and not warned_multi:
                    log("  [!] Podlaczonych kilka urzadzen ESP32 - odlacz pozostale", "warn")
                    warned_multi = True
                if pinfo:
                    try:
                        ser = _open_serial(pinfo["port"], pinfo["pid"])
                        res["port"] = pinfo["port"]
                        if t_open is None:
                            t_open = time.time()
                            log(f"  [start] port {pinfo['port']} "
                                f"({pinfo['vid']:04X}:{pinfo['pid']:04X}) po "
                                f"{t_open - t_reset:.1f} s, czekam na log firmware'u...", "info")
                    except (serial.SerialException, OSError, ValueError):
                        ser = None
                if ser is None:
                    time.sleep(0.1)
                    continue

            # --- warunki konca ---
            if not res["boot"] and now > t_open + boot_timeout:
                res["detail"] = (f"urzadzenie nie wystartowalo: brak logu firmware'u "
                                 f"{boot_timeout:.0f} s po otwarciu portu")
                break
            if not want and res["boot"]:
                # chwile dluzej, zeby zlapac "[FW] v..." (kontrola wersji)
                if t_boot is None:
                    t_boot = now
                if res["fw_seen"] or now > t_boot + 2.0:
                    break
            if want and not _pending():
                if photos_dir and (res["cam"] or {}).get("status") in ("OK", "FAIL"):
                    res["photos"] = pull_photos(ser, photos_dir, mac, log)
                break
            if (not want and not res["boot"] and now > t_open + PING_AFTER
                    and (ping_at is None or now > ping_at + PING_EVERY)):
                ping_at = now
                try:
                    ser.write(b"KALKPING\n")
                    ser.flush()
                except (serial.SerialException, OSError):
                    pass   # port zniknal - obsluzy go read() nizej
            if want and sent_at is None and now > t_open + BLIND_SEND_AFTER:
                _send()
            if (want and sent_at is not None and not resent and not got_reply
                    and not saw_late and now > sent_at + RESEND_AFTER):
                # pierwsza paczka mogla trafic w moment, gdy firmware jeszcze nie czytal USB
                resent = True
                _send()
            if want and sent_at is not None and deadline is not None and now > deadline:
                if (camtest and res["cam"] is None and not cam_started
                        and (res["lang"] is not None or res["prov"] not in (None, "SKIPPED"))):
                    # firmware odpowiedzial na SETLANG/SETCODE, a na CAMTEST nie = nie zna komendy
                    res["cam"] = {"status": "NO_SUPPORT"}
                _finish_pending("NO_WINDOW" if (saw_late and not saw_banner) else "NO_RESPONSE")
                break

            try:
                chunk = ser.read(512)
            except (serial.SerialException, OSError) as e:
                log(f"  [start] port zamkniety ({e}) - ponawiam otwarcie", "warn")
                try:
                    ser.close()
                except Exception:
                    pass
                ser = None
                buf = b""
                continue
            if not chunk:
                continue
            buf += chunk
            while b"\n" in buf:
                raw, buf = buf.split(b"\n", 1)
                line = raw.decode("utf-8", "replace").strip()
                if not line:
                    continue
                if lines_logged < max_dev_lines or line.startswith(("KALKPROV:", "[CAM] TEST")):
                    log(f"  [dev] {redact_sensitive(line)}", "dev")
                    lines_logged += 1
                if cam_started and res["cam"] is None and line.startswith("=== KalkMate startup"):
                    # restart w trakcie testu kamery (brownout przy starcie kamery?)
                    res["cam"] = {"status": "FAIL", "reason": "RESTART"}
                if _BOOT_ERROR_RE.search(line):
                    err_hint = line[:120]
                if _ROM_DOWNLOAD_RE.search(line):
                    dl_hint = True
                if _FW_LINE_RE.match(line):
                    res["boot"] = True
                    m = _FW_VER_RE.match(line)
                    if m:
                        res["fw_seen"] = m.group(1)
                if line.startswith("[PROV] Pierwszy boot"):
                    saw_banner = True
                if line.startswith(_LATE_PREFIXES):
                    saw_late = True
                if _DEEP_SLEEP_RE.match(line):
                    res["detail"] = "urzadzenie przeszlo w deep sleep (niska bateria?)"
                if line.startswith("KALKPROV:"):
                    got_reply = True
                if line.startswith("KALKPROV:CAM:"):
                    res["boot"] = True
                    c = parse_cam_reply(line)
                    if c["status"] == "START":
                        cam_started = True
                        deadline = time.time() + cam_timeout
                        log(f"  [kamera] test w toku (do {cam_timeout:.0f} s) - {CAM_AIM_HINT}", "info")
                    elif camtest and res["cam"] is None:
                        res["cam"] = c
                        deadline = time.time() + PROV_RESPONSE_TIMEOUT   # SETCODE z bufora RX
                elif line.startswith("KALKPROV:LANG:"):
                    res["boot"] = True
                    res["lang"] = ("OK" if line == "KALKPROV:LANG:OK"
                                   else "LANG_" + line[len("KALKPROV:LANG:"):][:30])
                    if res["lang"] != "OK" and res["prov"] is None:
                        res["prov"] = res["lang"]          # blad jezyka = FAIL
                    elif not code and res["prov"] is None:
                        res["prov"] = "OK"                 # tylko jezyk - gotowe
                    if camtest and not code and res["cam"] is None and not cam_started:
                        # nowy firmware wysle KALKPROV:CAM:START zaraz po tej linii
                        deadline = time.time() + CAM_START_GRACE
                elif line.startswith("KALKPROV:"):
                    res["boot"] = True
                    if code and res["prov"] is None:
                        res["prov"] = "OK" if line == "KALKPROV:OK" else line[len("KALKPROV:"):][:40]
                        # kod OK, ale jezyk wyslany i niepotwierdzony = FAIL
                        if res["prov"] == "OK" and lang and res["lang"] != "OK":
                            res["prov"] = res["lang"] or "LANG_NO_RESPONSE"
                        if camtest and res["cam"] is None:
                            # CAMTEST idzie PRZED SETCODE - odpowiedz na kod bez
                            # KALKPROV:CAM:START = firmware nie zna CAMTEST
                            res["cam"] = ({"status": "TIMEOUT"} if cam_started
                                          else {"status": "NO_SUPPORT"})
                if want and _pending() and res["boot"]:
                    if saw_late and not saw_banner:
                        _finish_pending("NO_WINDOW")     # okno minelo / flaga done juz w NVS
                    elif saw_late and saw_banner and sent_at is not None:
                        _finish_pending("NO_RESPONSE")   # okno minelo bez odpowiedzi
                    elif sent_at is None and line.startswith(_EARLY_PREFIXES):
                        _send()
            if len(buf) > 4096:
                buf = buf[-1024:]
    finally:
        if ser is not None:
            try:
                ser.close()
            except Exception:
                pass

    if want and _pending():
        _finish_pending("NO_PORT" if t_open is None else ("NO_BOOT" if not res["boot"] else "NO_RESPONSE"))
    if not res["boot"]:
        if err_hint:
            res["detail"] += f"; ostatni blad z urzadzenia: {err_hint}"
        if dl_hint:
            res["detail"] += "; chip stoi w trybie DOWNLOAD (ROM)"
    return res


# ----------------------------------------------------------------------
# Wrapper na esptool / espefuse / espsecure
# ----------------------------------------------------------------------
class EspTools:
    def __init__(self, cfg, tool_cmd, log, creationflags=0):
        self.cfg = cfg
        self.tool_cmd = tool_cmd
        self.log = log
        self.cf = creationflags

    def _esptool(self, port, args, baud=None, after="no_reset"):
        return self.tool_cmd(self.cfg["esptool"]) + [
            "--chip", self.cfg["chip"], "--port", port,
            "--baud", str(baud or self.cfg["baud"]),
            "--before", "default_reset", "--after", after] + list(args)

    def _espefuse(self, port, args):
        return self.tool_cmd(self.cfg["espefuse"]) + [
            "--chip", self.cfg["chip"], "--port", port] + list(args)

    def run(self, cmd, prefix, stdin_input=None, timeout=SUBPROCESS_TIMEOUT):
        return run_tool(cmd, self.log, prefix, stdin_input, timeout, self.cf)

    def read_mac(self, port, after="no_reset"):
        out = self.run(self._esptool(port, ["read_mac"], baud=115200, after=after),
                       "esptool", timeout=QUICK_TIMEOUT)
        return parse_mac(out)

    def reset(self, port, expected_mac=None):
        """Reset do normalnego bootu (RTS przez USB-Serial-JTAG). Przy okazji
        sprawdza, czy na porcie dalej jest TO SAMO urzadzenie."""
        mac = self.read_mac(port, after="hard_reset")
        if expected_mac and mac and mac != expected_mac:
            raise RuntimeError(f"Na porcie {port} jest inne urzadzenie (MAC {mac}, "
                               f"oczekiwany {expected_mac}) - przerywam")
        return mac

    def efuse_state(self, port):
        cmd = self._espefuse(port, ["summary", "--format", "json"])
        self.log(f"  $ {' '.join(cmd)}", "cmd")
        rc, out, err = run_capture(cmd, QUICK_TIMEOUT, self.cf)
        try:
            return parse_efuse_summary(out)
        except (ValueError, json.JSONDecodeError) as e:
            tail = redact_sensitive((out[-400:] + "\n" + err[-400:]).strip())
            raise RuntimeError(f"Nie udalo sie odczytac stanu eFuse (exit {rc}): {e}\n{tail}")

    def erase_ranges(self, port, ranges):
        for off, size in ranges:
            # esptool >= 4.6 odmawia erase na chipie z aktywnym Flash Encryption
            # bez --force. Kasujemy wylacznie NVS/otadata (0x9000..0xFFFF) —
            # bootloader (0x0), tablica partycji (0x8000) i aplikacja (0x10000)
            # nietkniete, wiec --force jest tu bezpieczne. Twarda blokada
            # zakresu, zeby --force nigdy nie objelo niczego innego.
            if off < 0x9000 or off + size > 0x10000:
                raise RuntimeError(f"erase_region poza NVS/otadata (0x{off:X}+0x{size:X}) - odmowa")
            self.run(self._esptool(port, ["erase_region", "--force", f"0x{off:X}", f"0x{size:X}"]),
                     "esptool-erase", timeout=QUICK_TIMEOUT)

    def write_flash(self, port, pairs, force=False):
        args = ["write_flash"] + (["--force"] if force else [])
        for addr, path in pairs:
            args += [addr, path]
        self.run(self._esptool(port, args, after="no_reset"), "esptool")

    def encrypt_images(self, key_file, out_dir):
        espsecure = self.cfg.get("espsecure") or self.cfg["espefuse"].replace("espefuse", "espsecure")
        os.makedirs(out_dir, exist_ok=True)
        outs = []
        for addr_key, bin_key in (("flash_addr_bootloader", "bootloader_bin"),
                                  ("flash_addr_partitions", "partitions_bin"),
                                  ("flash_addr_firmware", "firmware_bin")):
            src, addr = self.cfg[bin_key], self.cfg[addr_key]
            dst = os.path.join(out_dir, os.path.basename(src).replace(".bin", "_enc.bin"))
            if os.path.exists(dst):
                os.remove(dst)    # nigdy nie wgrywaj starego zaszyfrowanego obrazu
            cmd = self.tool_cmd(espsecure) + ["encrypt_flash_data", "--aes_xts",
                                              "--keyfile", key_file, "--address", addr,
                                              "--output", dst, src]
            self.run(cmd, "espsecure", timeout=QUICK_TIMEOUT)
            if not os.path.isfile(dst) or os.path.getsize(dst) < os.path.getsize(src):
                raise RuntimeError(f"espsecure nie utworzyl poprawnego {dst}")
            outs.append((addr, dst))
        return outs

    def burn_key(self, port, key_file):
        self.run(self._espefuse(port, ["burn_key", "BLOCK_KEY0", key_file, "XTS_AES_256_KEY"]),
                 "espefuse-key", stdin_input="BURN\n")

    def burn_efuse(self, port, name, value, prefix):
        self.run(self._espefuse(port, ["burn_efuse", name, value]), prefix, stdin_input="BURN\n")


# ----------------------------------------------------------------------
# Glowny przebieg flashowania (GUI i CLI)
# ----------------------------------------------------------------------
class FlashJob:
    def __init__(self, cfg, tools, mode, port, mac, log, code=None, wipe_nvs=True,
                 key_sha=None, project_root=None, keys_dir=None, tool_name="gui",
                 status=None, lang=None, camera_test=True, photos_dir=None):
        if mode not in MODES:
            raise ValueError(f"nieznany tryb {mode}")
        self.cfg, self.tools, self.mode, self.port, self.mac = cfg, tools, mode, port, mac
        self.log, self.code, self.wipe_nvs, self.key_sha = log, code or None, wipe_nvs, key_sha
        self.project_root, self.keys_dir, self.tool_name = project_root, keys_dir, tool_name
        self.status = status or (lambda text: None)
        if lang is not None and lang not in LANG_CODES:
            raise ValueError(f"nieznany jezyk {lang!r}")
        self.lang = lang or None
        self.camera_test = bool(camera_test)
        self.photos_dir = photos_dir     # None = nie pobieraj zdjec z testu kamery
        if mode == "PROD_REL":
            # Pakowanie do klienta: kamera ZAWSZE sprawdzona przed Release, a test
            # (jak kod AI / jezyk) dziala tylko w oknie prowizjonowania = swiezy NVS.
            # Czyszczenie kasuje token / WiFi / ustawienia z QC - akceptowane.
            self.camera_test = True
            self.wipe_nvs = True

    @property
    def wants_prov(self):
        """Kod AI i/lub jezyk do wgrania w oknie prowizjonowania."""
        return bool(self.code or self.lang)


class FlashResult:
    def __init__(self, job):
        self.job = job
        self.ok = False
        self.error = ""
        self.step = "start"
        self.fw = None
        self.key_sha = None
        self.nvs_erased = False
        self.boot_check = ""
        self.prov = []
        self.efuse = None
        self.camera = None       # dict wyniku testu kamery (patrz parse_cam_reply)
        self.fe_setup = False    # w tym zadaniu palony klucz FE / SPI_BOOT_CRYPT_CNT
        self.released = False    # w tym zadaniu spalony DIS_DOWNLOAD_MANUAL_ENCRYPT
        self.cam_fw = None       # wersja firmware'u, wg ktorej oceniamy brak odpowiedzi na CAMTEST

    def prov_summary(self):
        if not self.job.wants_prov:
            return "SKIPPED"
        return "|".join(self.prov) if self.prov else "NOT_RUN"

    def camera_status(self):
        if not self.job.camera_test:
            return {"status": "SKIPPED"}
        return self.camera or {"status": "NOT_RUN"}

    def camera_summary(self):
        return camera_summary(self.camera_status())

    def camera_payload(self):
        """Dla zdarzenia job_done (flasher_worker): wynik + werdykt + tekst."""
        cam = dict(self.camera_status())
        verdict, text = camera_verdict(cam, self.cam_fw or (self.fw or {}).get("version"))
        if cam.get("status") == "NOT_RUN":
            verdict, text = "skip", "test kamery nie wykonany (zadanie przerwane wczesniej)"
        cam.update(verdict=verdict, text=text, summary=camera_summary(cam))
        return cam

    def log_row(self):
        fw = self.fw or {"files": {}}
        files = fw.get("files", {})
        in_img = fw.get("in_image")
        return {
            "mac": self.job.mac or "?", "port": self.job.port or "?",
            "mode": self.job.mode, "result": "OK" if self.ok else "FAIL",
            "error": self.error,
            "fw_version": fw.get("version") or "",
            "fw_version_in_image": "" if in_img is None else ("yes" if in_img else "no"),
            "sha256_bootloader": files.get("bootloader", {}).get("sha256", ""),
            "sha256_partitions": files.get("partitions", {}).get("sha256", ""),
            "sha256_firmware": files.get("firmware", {}).get("sha256", ""),
            "fe_key_sha256": self.key_sha or "",
            "nvs_erased": "yes" if self.nvs_erased else "no",
            "boot_check": self.boot_check,
            "prov_result": self.prov_summary(),
            "tool": self.job.tool_name,
            "camera_test": self.camera_summary(),
        }


def _boot_and_provision(job, r, attempt_label=""):
    log = job.log
    res = boot_check_and_provision(job.mac, job.code, log, port_hint=job.port, lang=job.lang,
                                   camtest=job.camera_test,
                                   photos_dir=job.photos_dir if job.camera_test else None)
    r.boot_check = "OK" if res["boot"] else "FAIL"
    if job.wants_prov:
        r.prov.append(res["prov"])
    if job.camera_test:
        r.camera = dict(res.get("cam") or {"status": "NO_RESPONSE"})
        if res.get("photos"):
            r.camera["photos"] = res["photos"]
            check_photos(r.camera, res["photos"], log)
        r.cam_fw = (r.fw or {}).get("version") or res.get("fw_seen")
        verdict, text = camera_verdict(r.camera, r.cam_fw)
        log(f"  [kamera] {text}{attempt_label}",
            {"ok": "ok", "fail": "err", "warn": "warn"}.get(verdict, "info"))
    fw_ver = (r.fw or {}).get("version")
    if res["fw_seen"]:
        log(f"  [start] firmware raportuje v{res['fw_seen']}", "info")
        if fw_ver and res["fw_seen"] != fw_ver:
            if (r.fw or {}).get("in_image"):
                raise RuntimeError(f"Urzadzenie raportuje v{res['fw_seen']}, a wgrywano "
                                   f"v{fw_ver} - wystartowal inny firmware niz wgrany (otadata "
                                   "wskazuje app1 po OTA? zly obraz?)")
            log(f"  [!] Urzadzenie raportuje v{res['fw_seen']}, oczekiwano v{fw_ver}", "warn")
    if res["boot"]:
        log(f"  [start] OK - firmware wystartowal{attempt_label}", "ok")
    else:
        log(f"  [!] {res['detail']}{attempt_label}", "err")
    if job.wants_prov:
        lvl = "ok" if res["prov"] == "OK" else "err"
        log(f"  [prov] wynik: {res['prov']}{attempt_label}", lvl)
    elif res["detail"] and res["boot"]:
        log(f"  [!] {res['detail']}", "warn")
    return res


def _run_job(job, r):
    cfg, t, mode, port, log = job.cfg, job.tools, job.mode, job.port, job.log
    prod = mode in PROD_MODES

    # --- 1. pliki + wersja ---
    r.step = "pliki"
    fw = firmware_info(cfg, job.project_root)
    r.fw = fw
    if fw["missing"]:
        raise FileNotFoundError("Brak pliku: " + ", ".join(fw["missing"]))
    log(f"[i] Firmware v{fw['version'] or '?'} ({fw['version_source'] or 'zrodlo nieznane'}"
        f"{', potwierdzona w obrazie' if fw['in_image'] else ''}), "
        f"firmware.bin SHA-256 {short_hash(fw['files']['firmware']['sha256'])}", "info")
    for w in fw["warnings"]:
        log(f"  [!] {w}", "warn")
    if is_test_firmware(fw["files"]["firmware"]["path"]):
        if mode == "PROD_REL":
            raise RuntimeError(
                "To jest firmware TESTOWY (kamera w wymuszonych trybach) - nie nadaje sie do "
                "wysylki, a po Release nie da sie go podmienic przez USB. Odmawiam. Wybierz "
                "zwykly firmware w \"Zmien folder\" albo usun folder testowy i uruchom program "
                "ponownie. Do testu uzyj DEV.")
        log("  [!] Firmware TESTOWY - tylko do testu kamery, NIE WYSYLAC do klienta", "warn")

    # --- 2. stan eFuse ---
    r.step = "efuse"
    job.status("SPRAWDZAM eFuse...")
    log("[1/6] Stan Flash Encryption (eFuse)...", "step")
    st = t.efuse_state(port)
    r.efuse = st
    log(f"  klucz FE spalony: {'TAK' if st['key_burned'] else 'nie'} | szyfrowanie: "
        f"{'WLACZONE' if st['crypt_enabled'] else 'wylaczone'} ({st['crypt_raw']}) | "
        f"DIS_DOWNLOAD_MANUAL_ENCRYPT: {st['manual_encrypt_disabled']} | "
        f"KEY_PURPOSE_0: {st['key_purpose_0']}", "info")
    if mode == "DEV" and st["crypt_enabled"]:
        raise RuntimeError(
            "Chip ma WLACZONE Flash Encryption - DEV wgralby niezaszyfrowany obraz i "
            "urzadzenie by nie wystartowalo. Odmawiam. Uzyj PROD_DEV (ten sam klucz FE).")
    if prod and st["crypt_enabled"] and not st["key_burned"]:
        raise RuntimeError("Niespojny stan eFuse: szyfrowanie wlaczone, a BLOCK_KEY0 nie jest "
                           "read-protected - nie dotykam tego chipa.")
    if prod and st["key_burned"]:
        check_key_purposes(st, log)
    # Wlaczenie Flash Encryption (klucz + SPI_BOOT_CRYPT_CNT): PROD_DEV zawsze
    # (pomija to, co juz spalone), PROD_REL - gdy chip nie przeszedl PROD_DEV
    # (swiezy albo przerwany PROD_DEV). Te same kroki/funkcje co PROD_DEV.
    fe_setup = needs_fe_setup(mode, st)
    r.fe_setup = fe_setup
    if mode == "PROD_REL":
        if fe_setup:
            log("  PROD_REL na chipie bez Flash Encryption: jedno zadanie = kroki PROD_DEV "
                "(klucz FE + SPI_BOOT_CRYPT_CNT) -> start + kod/jezyk + test kamery -> "
                "dopiero wtedy RELEASE", "warn")
        else:
            log("  PROD_REL na chipie po PROD_DEV: klucz FE i szyfrowanie juz sa", "info")

    # --- 3. klucz + szyfrowanie obrazow ---
    if prod:
        r.step = "klucz"
        chk = check_fe_key(cfg["fe_key_file"])
        if chk["status"] != "OK":
            raise RuntimeError(chk["msg"])
        if job.key_sha and chk["sha256"] != job.key_sha:
            raise RuntimeError("Plik klucza FE zmienil sie od momentu potwierdzenia - przerywam")
        r.key_sha = chk["sha256"]
        log(f"[2/6] Szyfrowanie obrazow kluczem FE (SHA-256 {short_hash(r.key_sha)})...", "step")
        r.step = "szyfrowanie"
        enc_dir = os.path.join(job.keys_dir or os.path.dirname(cfg["fe_key_file"]), "encrypted")
        pairs = t.encrypt_images(cfg["fe_key_file"], enc_dir)
    else:
        log("[2/6] DEV - obrazy bez szyfrowania", "step")
        pairs = [(cfg["flash_addr_bootloader"], cfg["bootloader_bin"]),
                 (cfg["flash_addr_partitions"], cfg["partitions_bin"]),
                 (cfg["flash_addr_firmware"], cfg["firmware_bin"])]

    # --- 4. NVS + otadata ---
    r.step = "nvs"
    if job.wipe_nvs:
        ranges = nvs_otadata_ranges(cfg["partitions_bin"])
        log(f"[3/6] Czyszcze NVS + otadata: {fmt_ranges(ranges)} (token urzadzenia, WiFi, "
            "kod AI, historia, flaga prowizjonowania)", "step")
        t.erase_ranges(port, ranges)
        r.nvs_erased = True
    else:
        log("[3/6] NVS/otadata NIE czyszczone (bez testu kamery i prowizjonowania)", "step")

    # --- 5. zapis ---
    r.step = "zapis"
    job.status("ZAPIS FLASH...")
    log("[4/6] Zapis bootloader + partitions + firmware...", "step")
    t.write_flash(port, pairs, force=prod)

    # --- 5b. PROD_DEV (i PROD_REL na swiezym chipie): eFuse klucz + SPI_BOOT_CRYPT_CNT=1 ---
    if fe_setup:
        r.step = "efuse-burn"
        job.status("FLASH ENCRYPTION (eFuse)...")
        if st["key_burned"]:
            log("  BLOCK_KEY0 juz spalony - pomijam burn_key (typ klucza sprawdzony, "
                "zgodnosci tresci nie da sie zweryfikowac - weryfikuje ja start firmware'u)", "warn")
        else:
            t.burn_key(port, cfg["fe_key_file"])
        if st["crypt_enabled"]:
            log("  SPI_BOOT_CRYPT_CNT juz wlaczony - pomijam", "info")
        else:
            t.burn_efuse(port, "SPI_BOOT_CRYPT_CNT", "1", "espefuse-en")

    # --- 6. reset + weryfikacja startu + kod AI/jezyk + test kamery (z jedna powtorka) ---
    r.step = "start"
    job.status("START / PROWIZJONOWANIE / KAMERA..." if (job.wants_prov or job.camera_test)
               else "WERYFIKACJA STARTU...")
    what = [x for x in ("kodu AI" if job.code else "", f"jezyka {job.lang}" if job.lang else "",
                        "test kamery" if job.camera_test else "") if x]
    log("[5/6] Reset i weryfikacja startu firmware'u"
        + ((" + " + ", ".join(what)) if what else "") + "...", "step")
    t.reset(port, job.mac)
    res = _boot_and_provision(job, r)
    ok, retry_wipe = _attempt_ok(job, r, res)
    if not ok:
        log("  [!] Automatyczna powtorka: reset urzadzenia i ponowna proba...", "warn")
        erase_port = res.get("port") or port
        if retry_wipe and job.wipe_nvs:
            # Okno prowizjonowania moglo sie zamknac bez komendy (flaga done
            # zapisana) - czyscimy sam NVS, zeby otworzylo sie ponownie.
            nvs_only = nvs_otadata_ranges(cfg["partitions_bin"], include_otadata=False)
            log(f"  czyszcze ponownie NVS {fmt_ranges(nvs_only)}, zeby otworzyc okno prowizjonowania", "info")
            t.erase_ranges(erase_port, nvs_only)
        t.reset(erase_port, job.mac)
        res = _boot_and_provision(job, r, " (powtorka)")
    if not res["boot"]:
        raise RuntimeError(res["detail"] or "urzadzenie nie wystartowalo")
    if job.wants_prov and res["prov"] != "OK":
        raise RuntimeError(f"Prowizjonowanie (kod AI / jezyk) nieudane ({r.prov_summary()}) - "
                           "urzadzenie zostaloby z kodem 1111. NIE WYSYLAJ, powtorz flash.")
    if job.camera_test:
        r.step = "kamera"
        verdict, text = camera_verdict(r.camera, r.cam_fw)
        if verdict == "fail":
            # PRZED Release: urzadzenie zostaje do przeflashowania (np. po wymianie kamery/tasmy)
            raise RuntimeError(text + (" (Release NIE spalony - mozna przeflashowac)"
                                       if mode == "PROD_REL" else ""))

    # --- 7. PROD_REL: zamkniecie (po udanym starcie - zly klucz nie przejdzie) ---
    if mode == "PROD_REL":
        r.step = "release"
        job.status("RELEASE (eFuse)...")
        log("[6/6] Przelaczenie FE na RELEASE (DIS_DOWNLOAD_MANUAL_ENCRYPT, PERMANENT)...", "step")
        if st["manual_encrypt_disabled"] is True:
            log("  DIS_DOWNLOAD_MANUAL_ENCRYPT juz spalony - pomijam", "info")
        else:
            t.burn_efuse(port, "DIS_DOWNLOAD_MANUAL_ENCRYPT", "1", "espefuse-release")
            r.released = True
        r.step = "start-po-release"
        t.reset(port, job.mac)
        res2 = boot_check_and_provision(job.mac, None, log, port_hint=port)
        if not res2["boot"]:
            r.boot_check = "FAIL"
            raise RuntimeError("Po RELEASE: " + (res2["detail"] or "urzadzenie nie wystartowalo"))
        log("  [start] OK po RELEASE", "ok")
    else:
        log("[6/6] (RELEASE tylko w PROD_REL)", "step")


def needs_fe_setup(mode, st):
    """Czy w tym zadaniu palic klucz FE / SPI_BOOT_CRYPT_CNT (kroki PROD_DEV).
    PROD_DEV: zawsze (pomija juz spalone). PROD_REL: gdy chip nie ma kompletu
    (klucz spalony + szyfrowanie wlaczone) - swiezy albo przerwany PROD_DEV."""
    if mode == "PROD_DEV":
        return True
    if mode == "PROD_REL":
        return not (st.get("key_burned") and st.get("crypt_enabled"))
    return False


def _attempt_ok(job, r, res):
    """Wynik jednej proby startu -> (ok, czy przed powtorka czyscic NVS).
    Kamera FAIL (firmware odpowiedzial bledem) NIE jest powtarzana - to sprzet;
    brak odpowiedzi na CAMTEST na firmware, ktory go zna, - tak (okno?)."""
    prov_ok = not job.wants_prov or res["prov"] == "OK"
    cam_retry = False
    if job.camera_test:
        cam = r.camera or {}
        cam_retry = (cam.get("status") in ("NO_RESPONSE", "NO_WINDOW")
                     and fw_supports_camtest(r.cam_fw) is True)
    ok = res["boot"] and prov_ok and not cam_retry
    retry_wipe = (job.wants_prov and res["prov"] in ("NO_RESPONSE", "NO_WINDOW")) or cam_retry
    return ok, retry_wipe


def _tool_name(cmd):
    for a in cmd or []:
        s = os.path.basename(str(a)).lower()
        for n in ("espsecure", "espefuse", "esptool"):
            if n in s:
                return n
    return os.path.basename(str(cmd[0])) if cmd else "?"


def run_flash_job(job):
    """Pelny flash; NIGDY nie rzuca - zwraca FlashResult (ok/error)."""
    r = FlashResult(job)
    try:
        _run_job(job, r)
        r.ok = True
    except subprocess.CalledProcessError as e:
        r.error = f"[{r.step}] {_tool_name(e.cmd)} exit {e.returncode}"
    except Exception as e:   # noqa: BLE001 - kazdy blad = FAIL z opisem
        r.error = f"[{r.step}] {e}"
    if not r.ok:
        job.log(f"!!! BLAD: {r.error}", "err")
    return r


# ----------------------------------------------------------------------
# production_log.csv
# ----------------------------------------------------------------------
def _csv_safe(v):
    s = str(v if v is not None else "").replace("\r", " ").replace("\n", " | ")
    if s[:1] in ("=", "+", "-", "@", "\t"):
        s = "'" + s     # bez formul w Excelu
    return s


def _ensure_log_header(path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        with open(path, "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(LOG_HEADER)
        return
    with open(path, "r", newline="", encoding="utf-8-sig") as f:
        rows = list(csv.reader(f))
    if rows and rows[0] == LOG_HEADER:
        return
    if rows and len(rows[0]) >= len(LEGACY_LOG_HEADER) and rows[0] == LOG_HEADER[:len(rows[0])]:
        # Migracja starszego logu (6 kolumn albo 16 - sprzed camera_test): stare
        # wiersze bez zmian, nowe kolumny (zawsze dopisywane NA KONCU) puste.
        tmp = path + ".tmp"
        with open(tmp, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(LOG_HEADER)
            for row in rows[1:]:
                w.writerow(row + [""] * max(0, len(LOG_HEADER) - len(row)))
        os.replace(tmp, path)
        return
    # Nieznany format - nie ruszamy, odkladamy obok i zaczynamy nowy.
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    os.replace(path, os.path.splitext(path)[0] + f"_old_{stamp}.csv")
    with open(path, "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerow(LOG_HEADER)


def append_production_log(path, row):
    """Dopisuje wiersz. Gdy plik jest zablokowany (np. otwarty w Excelu),
    pisze do <log>_PENDING.csv i zwraca te sciezke."""
    values = dict(row)
    values.setdefault("timestamp", datetime.now().isoformat(timespec="seconds"))
    line = [_csv_safe(values.get(k, "")) for k in LOG_HEADER]
    for target in (path, os.path.splitext(path)[0] + "_PENDING.csv"):
        try:
            _ensure_log_header(target)
            with open(target, "a", newline="", encoding="utf-8") as f:
                csv.writer(f).writerow(line)
            return target
        except PermissionError:
            continue
    raise PermissionError(f"Nie da sie zapisac logu produkcyjnego ({path}) - zamknij Excela")
