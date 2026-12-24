#!/usr/bin/env python3
# =====================================================================
#  flasher_worker.py - tryb bezokienkowy programatora dla aplikacji
#  KalkMate Admin (Rust):  flasher.py --worker  /  KalkMateFlasher.exe --worker
#
#  Silnik zostaje TEN SAM co w GUI Tk: cala logika esptool/espefuse,
#  klucz Flash Encryption, eFuse, KALKPROV i production_log.csv jest w
#  flasher_common.py (fc). Ten plik to tylko protokol + odpowiednik
#  FlasherApp (walidacja, potwierdzenia, wykrywanie portu, etykiety)
#  bez tkintera.
#
#  Protokol: JSON lines (UTF-8, jeden obiekt na linie, kazda linia flush).
#    stdin  <- komendy:  {"cmd": "<nazwa>", "id": <dowolne>, ...argumenty}
#    stdout -> zdarzenia: {"ev": "<nazwa>", ...}
#  Kazda komenda dostaje dokladnie jedna odpowiedz
#    {"ev": "reply", "id": <id>, "cmd": "<nazwa>", "ok": true|false, "error": "...", ...dane}
#  a zmiany stanu przychodza jako zdarzenia (hello, config, firmware, key,
#  device, status, busy, log, step, job_started, job_done, label_ports,
#  label_result, production_log). Szczegoly: PROTOKOL nizej.
#
#  Bezpieczenstwo (jak w GUI Tk):
#    * flash = dwa kroki: "preflight" zwraca liste potwierdzen, ktore UI
#      musi pokazac; "flash" sprawdza WSZYSTKO jeszcze raz i odmawia, jesli
#      ktores potwierdzenie nie przyszlo (PROD_REL: wpisane "PROD_REL").
#    * zamkniecie stdin w trakcie flashowania NIE przerywa zadania -
#      worker konczy flash (eFuse!), zapisuje production_log.csv i wychodzi.
#    * wszystko, co inne moduly wypisza przez print(), idzie na stderr -
#      stdout nalezy wylacznie do protokolu.
# =====================================================================
"""
PROTOKOL (wersja 1)

Komendy (stdin):
  hello / get_state            -> odpowiedz + pelny stan (hello, config, firmware, key, device, status, busy)
  ping                         -> odpowiedz {"pong": true}
  set_detect {on}              -> wl./wyl. automatyczne wykrywanie portu (np. gdy ekran niewidoczny)
  refresh_device               -> zapomnij biezace urzadzenie i odczytaj MAC od nowa
  set_config {values}          -> esptool, espefuse, espsecure, baud, label_printer_port, label_print_after_flash,
                                  label_feed_mm (wysuw papieru po wydruku)
  set_firmware_dir {dir}       -> folder z bootloader.bin + partitions.bin + firmware.bin
  firmware_info / key_info     -> odswiez zdarzenie firmware / key
  generate_key {confirm}       -> NOWY klucz FE (confirm musi byc "NOWY KLUCZ"); nigdy nie nadpisuje
  label_ports {probe}          -> porty Bluetooth drukarki Niimbot (od razu), a gdy probe
                                  (domyslnie tak) - w tle sonda portow: wyniki w logu,
                                  dzialajacy port wybrany/zapisany, drugie zdarzenie
                                  label_ports z polem "probe"
  print_label {device_id}      -> etykieta ID (Code 128) na Niimbot
  print_test_label {feed_mm}   -> zapisuje label_feed_mm i drukuje etykiete testowa
  production_log {limit}       -> ostatnie wpisy production_log.csv
  preflight {mode, code, lang, wipe_rel}
                               -> odpowiedz {confirms: [...], port, mac, mode, wipe}
                                  (wipe_rel ignorowany: kazdy tryb czysci NVS + otadata,
                                  bo test kamery wymaga okna prowizjonowania)
  flash {mode, code, lang, wipe_rel, port, mac, confirmed: {kind: true | "tekst"}}
                               -> start zadania; dalej zdarzenia log/step/status, na koncu job_done
                                  (job_done.camera = {status, verdict ok|fail|warn|skip, text,
                                  summary, width, height, bytes, mode, model, reason,
                                  analysed, mean, contrast, warnings,
                                  photos [sciezki JPG pobranych kablem],
                                  photo_checks [{path, mode, verdict, text}] -
                                  analiza na komputerze}); verdict "warn" =
                                  zadanie OK, ale status koncowy ma ton "warn"
  shutdown                     -> wyjscie (po zakonczeniu ewentualnego flashowania)
"""

import csv
import json
import os
import re
import sys
import threading
import time

import flasher_common as fc

PROTOCOL = 1
STEP_RE = re.compile(r"^\[(\d)/(\d)\]\s*(.*)")
CONFIG_KEYS = ("esptool", "espefuse", "espsecure", "baud",
               "label_printer_port", "label_print_after_flash", "label_feed_mm")
BAUDS = (115200, 230400, 460800, 921600, 1500000, 2000000)
TYPED_PROD_REL = "PROD_REL"
TYPED_NEW_KEY = "NOWY KLUCZ"
# Po wydruku etykiety polaczenie z drukarka zostaje otwarte tyle sekund
# (kolejna etykieta bez zestawiania Bluetooth od nowa). Krotko: w tym czasie
# port COM jest zajety dla --niimbot-back z aplikacji admina.
LABEL_KEEP_ALIVE = 30


class CommandError(Exception):
    """Blad komendy - trafia do odpowiedzi jako {"ok": false, "error": ...}."""


class Host:
    """To, co worker bierze z flasher.py (sciezki, config, uruchamianie narzedzi).
    Osobna klasa, zeby testy mogly podac wlasne (tymczasowe) sciezki."""

    def __init__(self, load_config, tool_cmd, list_ports, *, config_path, log_path,
                 keys_dir, data_dir, default_fw_dir, project_root=None, frozen=False,
                 subprocess_flags=0, nl=None):
        self.load_config = load_config
        self.tool_cmd = tool_cmd
        self.list_ports = list_ports
        self.config_path = config_path
        self.log_path = log_path
        self.keys_dir = keys_dir
        self.data_dir = data_dir
        self.default_fw_dir = default_fw_dir
        self.project_root = project_root
        self.frozen = frozen
        self.subprocess_flags = subprocess_flags
        self.nl = nl

    @classmethod
    def from_module(cls, m):
        return cls(m.load_config, m._tool_cmd, m.find_esp32s3_ports,
                   config_path=m.CONFIG_PATH, log_path=m.LOG_PATH, keys_dir=m.KEYS_DIR,
                   data_dir=m.DATA_DIR, default_fw_dir=m.DEFAULT_FW_DIR,
                   project_root=None if m.FROZEN else m.PROJECT_ROOT, frozen=m.FROZEN,
                   subprocess_flags=m._SUBPROCESS_FLAGS, nl=m.nl)


def parse_command(line):
    """Linia stdin -> dict z kluczem "cmd". ValueError przy smieciach."""
    if isinstance(line, bytes):
        line = line.decode("utf-8", "replace")
    line = line.strip()
    if not line:
        return None
    try:
        obj = json.loads(line)
    except json.JSONDecodeError as e:
        raise ValueError(f"niepoprawny JSON: {e.msg}") from None
    if not isinstance(obj, dict) or not isinstance(obj.get("cmd"), str):
        raise ValueError('oczekiwano obiektu {"cmd": "..."}')
    return obj


def encode_event(ev):
    """Zdarzenie -> jedna linia ASCII (ensure_ascii: brak problemow ze strona kodowa Windows)."""
    return json.dumps(ev, ensure_ascii=True, separators=(",", ":"), default=str)


def read_production_log(path, limit=50):
    """Ostatnie `limit` wierszy production_log.csv (najnowsze pierwsze)."""
    out = {"path": path, "rows": [], "total": 0, "exists": os.path.isfile(path)}
    pending = os.path.splitext(path)[0] + "_PENDING.csv"
    out["pending_path"] = pending if os.path.isfile(pending) else None
    if not out["exists"]:
        return out
    with open(path, "r", newline="", encoding="utf-8-sig", errors="replace") as f:
        rows = list(csv.DictReader(f))
    out["total"] = len(rows)
    keep = ("timestamp", "mac", "port", "mode", "result", "error", "fw_version",
            "nvs_erased", "boot_check", "prov_result", "tool", "camera_test")
    out["rows"] = [{k: (r.get(k) or "") for k in keep} for r in reversed(rows[-max(1, int(limit)):])]
    return out


class Worker:
    def __init__(self, host, write):
        self.h = host
        self._write = write
        self._out_lock = threading.Lock()
        self.lock = threading.RLock()
        self.cfg = host.load_config()
        self.busy = False
        self.job_thread = None
        self.detect = True
        self.stop = threading.Event()
        self.current_port = None
        self.current_vid = self.current_pid = None
        self.current_mac = None
        self.current_chip = None
        self.dev_state = "none"      # none | reading | ready | error | done
        self.dev_msg = ""
        self.dev_others = 0
        self._label_busy = False
        self._label_probing = False
        self._status = ("OCZEKUJE NA URZADZENIE...", "idle")

    # -- wyjscie -----------------------------------------------------------
    def emit(self, ev, **kw):
        kw = {"ev": ev, **kw}
        line = encode_event(kw)
        with self._out_lock:
            try:
                self._write(line)
            except (OSError, ValueError):
                pass   # aplikacja zamknieta - flash i tak musi sie dokonczyc

    def log(self, text, level="info"):
        for part in str(text).split("\n"):
            self.emit("log", text=part, level=level)

    def flog(self, msg, level="info"):
        """Callback logu dla flasher_common (+ postep krokow [k/6])."""
        m = STEP_RE.match(msg)
        if m and level == "step":
            self.emit("step", index=int(m.group(1)), total=int(m.group(2)), text=m.group(3))
        self.log(msg, level)

    def set_status(self, text, tone):
        self._status = (text, tone)
        self.emit("status", text=text, tone=tone)

    def _set_busy(self, busy):
        self.busy = busy
        self.emit("busy", busy=busy)

    # -- stan ----------------------------------------------------------------
    def emit_hello(self):
        nl = self.h.nl
        self.emit("hello", protocol=PROTOCOL, frozen=self.h.frozen, pid=os.getpid(),
                  data_dir=self.h.data_dir, config_path=self.h.config_path,
                  log_path=self.h.log_path, keys_dir=self.h.keys_dir,
                  default_fw_dir=self.h.default_fw_dir, label_support=nl is not None,
                  modes=list(fc.MODES), prod_modes=list(fc.PROD_MODES),
                  langs=[{"code": c, "name": fc.LANG_NAMES[c]} for c in fc.LANG_CODES],
                  default_lang="pl", typed_prod_rel=TYPED_PROD_REL, typed_new_key=TYPED_NEW_KEY)

    def emit_config(self):
        self.emit("config", values=dict(self.cfg), bauds=list(BAUDS))

    def firmware_info(self):
        try:
            info = fc.firmware_info(self.cfg, self.h.project_root)
        except Exception as e:  # noqa: BLE001
            info = {"files": {}, "missing": [str(e)], "version": None,
                    "version_source": None, "in_image": None, "warnings": []}
        return info

    def emit_firmware(self, info=None):
        info = info or self.firmware_info()
        self.emit("firmware", dir=os.path.dirname(self.cfg.get("firmware_bin", "")),
                  default_dir=self.h.default_fw_dir, ok=not info["missing"], **info)
        return info

    def emit_key(self):
        chk = fc.check_fe_key(self.cfg["fe_key_file"])
        self.emit("key", status=chk["status"], sha256=chk["sha256"], size=chk["size"],
                  path=self.cfg["fe_key_file"], fp_path=chk["fp_path"], msg=chk["msg"],
                  can_generate=chk["status"] == "NO_KEY")
        return chk

    def device_payload(self):
        return {"state": self.dev_state, "port": self.current_port, "vid": self.current_vid,
                "pid": self.current_pid, "mac": self.current_mac, "chip": self.current_chip,
                "others": self.dev_others, "msg": self.dev_msg,
                "can_flash": self.dev_state == "ready" and not self.busy}

    def emit_device(self):
        self.emit("device", **self.device_payload())

    def emit_state(self):
        self.emit_hello()
        self.emit_config()
        self.emit_firmware()
        self.emit_key()
        self.emit_device()
        self.emit("status", text=self._status[0], tone=self._status[1])
        self.emit("busy", busy=self.busy)

    def log_startup_info(self, info=None):
        """Odpowiednik FlasherApp._log_startup_info."""
        self.log(f"[i] Tryb: {'paczka (PyInstaller)' if self.h.frozen else 'dev (python)'}  dane: {self.h.data_dir}")
        info = info or self.firmware_info()
        from datetime import datetime
        for name in ("bootloader", "partitions", "firmware"):
            f = info["files"].get(name)
            if f:
                self.log(f"[i] {name:<10} {f['size']:>8} B  "
                         f"{datetime.fromtimestamp(f['mtime']):%Y-%m-%d %H:%M}  "
                         f"sha256 {fc.short_hash(f['sha256'], 12)}  {f['path']}")
        for m in info["missing"]:
            self.log(f"[!] BRAK: {m}", "err")
        if info.get("version"):
            self.log(f"[i] Wersja firmware: v{info['version']} ({info['version_source']}"
                     f"{', potwierdzona w obrazie' if info.get('in_image') else ''})", "step")
        for w in info.get("warnings", []):
            self.log(f"[!] {w}", "warn")
        key = self.cfg["fe_key_file"]
        chk = fc.check_fe_key(key)
        if chk["status"] == "NO_KEY":
            self.log(f"[!] Brak klucza Flash Encryption: {key}", "warn")
            self.log("    DEV dziala bez klucza. PROD_DEV/PROD_REL wymagaja PRODUKCYJNEGO klucza 64 B: "
                     "skopiuj go z OFFLINE backupu (pendrive w sejfie) do tego folderu. NIE uzywaj "
                     "pliku z folderu 'tools/flasher/Klucze kalkmate' — to stary, skompromitowany "
                     "klucz 32 B, a nie backup. Flasher NIGDY nie generuje klucza sam.", "warn")
        elif chk["status"] in ("OK", "NO_FP"):
            self.log(f"[i] Klucz FE: {key}  (64 B, SHA-256 {fc.short_hash(chk['sha256'])}"
                     f"{', odcisk zgodny' if chk['status'] == 'OK' else ', odcisk jeszcze nieprzypiety'})")
        else:
            self.log(f"[!] {chk['msg']}", "err")

    def save_config(self):
        with open(self.h.config_path, "w", encoding="utf-8") as f:
            json.dump(self.cfg, f, indent=2)

    # -- wykrywanie urzadzenia -------------------------------------------------
    def poll_ports_once(self):
        """Odpowiednik FlasherApp.poll_ports (jeden obrot)."""
        if self.busy or not self.detect:
            return
        ports = self.h.list_ports()
        with self.lock:
            if ports:
                p = ports[0]
                others = len(ports) - 1
                if p["port"] != self.current_port:
                    self.current_port = p["port"]
                    self.current_vid, self.current_pid = p.get("vid"), p.get("pid")
                    self.current_mac = self.current_chip = None
                    self.dev_state, self.dev_msg, self.dev_others = "reading", "", others
                    self.emit_device()
                    self.set_status("WYKRYTO URZADZENIE", "info")
                    self.log(f"[+] Wykryto ESP32-S3 na {p['port']} "
                             f"(VID:PID={p.get('vid', 0):04x}:{p.get('pid', 0):04x})")
                    if others:
                        self.log("[!] Podlaczonych kilka urzadzen ESP32 - programuje pierwsze "
                                 f"({p['port']}); odlacz pozostale", "warn")
                    threading.Thread(target=self.read_chip_info, args=(p["port"],), daemon=True).start()
                elif others != self.dev_others:
                    self.dev_others = others
                    self.emit_device()
            elif self.current_port is not None or self.dev_state != "none":
                if self.current_port is not None:
                    self.log(f"[-] Odlaczono urzadzenie {self.current_port}")
                self.current_port = self.current_mac = self.current_chip = None
                self.current_vid = self.current_pid = None
                self.dev_state, self.dev_msg, self.dev_others = "none", "", 0
                self.emit_device()
                self.set_status("OCZEKUJE NA URZADZENIE...", "idle")

    def read_chip_info(self, port):
        """(watek) Odczyt MAC + typu chipa - jak FlasherApp.read_chip_info."""
        msg = None
        try:
            cmd = self.h.tool_cmd(self.cfg["esptool"]) + [
                "--chip", self.cfg["chip"], "--port", port, "--baud", "115200",
                "--after", "no_reset", "chip_id"]
            rc, out, err = fc.run_capture(cmd, timeout=20, creationflags=self.h.subprocess_flags)
            output = out + err
            mac = fc.parse_mac(output)
            chip = self.cfg["chip"]
            for line in output.splitlines():
                if "Chip is" in line:
                    chip = line.split("Chip is")[1].strip()
            if mac:
                with self.lock:
                    if port != self.current_port:
                        return      # urzadzenie zmienilo sie w miedzyczasie
                    self.current_mac, self.current_chip = mac, chip
                    self.dev_state, self.dev_msg = "ready", ""
                    self.emit_device()
                self.log(f"[i] MAC: {mac}  chip: {chip}")
                return
            msg = "Nie udalo sie odczytac MAC"
            self.log(f"[!] Nie udalo sie odczytac MAC:\n{fc.redact_sensitive(output[:300])}", "err")
        except fc.ToolTimeout:
            msg = "Timeout odczytu chipa (czy w bootloader mode?)"
            self.log(f"[!] {msg}", "err")
        except FileNotFoundError:
            msg = f"Nie znaleziono '{self.cfg['esptool']}' - popraw sciezke esptool w ustawieniach"
            self.log(f"[!] BLAD: {msg} ({self.h.config_path})", "err")
        except Exception as e:  # noqa: BLE001
            msg = f"Blad odczytu: {e}"
            self.log(f"[!] {msg}", "err")
        with self.lock:
            if port == self.current_port and self.dev_state == "reading":
                self.dev_state, self.dev_msg = "error", msg or "blad odczytu"
                self.emit_device()

    def _poll_loop(self):
        while not self.stop.wait(0.5):
            try:
                self.poll_ports_once()
            except Exception as e:  # noqa: BLE001 - np. chwilowy blad list_ports
                self.log(f"[!] Wykrywanie portow: {e}", "warn")

    # -- etykiety (Niimbot) -----------------------------------------------------
    def _bt_ports(self):
        nl = self.h.nl
        try:
            return nl.bluetooth_ports() if nl else []
        except Exception as e:  # noqa: BLE001
            self.log(f"[!] Porty Bluetooth: {e}", "warn")
            return []

    def _set_label_port(self, port, why):
        self.cfg["label_printer_port"] = port
        try:
            self.save_config()
        except OSError as e:
            self.log(f"[!] Nie zapisano config.json: {e}", "warn")
        self.log(f"[i] Drukarka etykiet: {port} ({why})", "ok")
        self.emit_config()

    def label_ports(self, probe=False):
        nl = self.h.nl
        ports = self._bt_ports()
        cur = self.cfg.get("label_printer_port", "")
        if cur and cur not in ports:
            ports.append(cur)
        if not cur and ports:
            # jak w GUI Tk: pierwszy port BT zostaje wybrany (i zapisany);
            # sonda nizej poprawi wybor, jesli to akurat port "przychodzacy"
            self.cfg["label_printer_port"] = ports[0]
            try:
                self.save_config()
            except OSError as e:
                self.log(f"[!] Nie zapisano config.json: {e}", "warn")
            self.emit_config()
        self.emit("label_ports", ports=ports, selected=self.cfg.get("label_printer_port", ""))
        if probe and ports and nl is not None and hasattr(nl, "probe_ports") and not self._label_probing:
            self._label_probing = True
            threading.Thread(target=self._probe_label_ports, args=(list(ports),), daemon=True).start()
        return ports

    def _probe_label_ports(self, ports):
        """(watek) Windows tworzy DWA porty COM dla sparowanej drukarki - dziala tylko
        "wychodzacy". Sprawdz wszystkie rownolegle (GET_INFO) i wybierz dzialajacy."""
        nl = self.h.nl
        try:
            self.log(f"[i] Sprawdzam porty drukarki etykiet: {', '.join(ports)}...", "dev")
            results = nl.probe_ports(ports, details=False, pings=1)
            for r in results:
                self.log("[i] " + nl.describe_probe(r), "ok" if r.get("ok") else "dev")
            ok = [r["port"] for r in results if r.get("ok")]
            cur = self.cfg.get("label_printer_port", "")
            if ok and cur not in ok:
                self._set_label_port(ok[0], "odpowiada na sonde")
            elif not ok:
                self.log("[!] Zaden port Bluetooth nie odpowiada jak drukarka Niimbot "
                         "(wlaczona? nie polaczona z telefonem?)", "warn")
            self.emit("label_ports", ports=ports, selected=self.cfg.get("label_printer_port", ""),
                      probe=[{"port": r["port"], "ok": bool(r.get("ok")), "model": r.get("model"),
                              "rtt_ms": (r.get("rtt_ms") or [None, None, None])[1],
                              "error": r.get("error", "")} for r in results])
        except Exception as e:  # noqa: BLE001
            self.log(f"[!] Sonda portow drukarki: {e}", "warn")
        finally:
            self._label_probing = False

    def print_label(self, dev, fw_version=None):
        nl = self.h.nl
        return self._print(f"etykiete ID {dev}", lambda port, **kw: nl.print_id_label(port, dev, fw_version, **kw))

    def print_test_label(self):
        nl = self.h.nl
        mm = nl.feed_mm(self.cfg.get("label_feed_mm"))
        return self._print(f"etykiete testowa (wysuw {mm:.1f} mm)",
                           lambda port, **kw: nl.print_image_auto(port, nl.render_test_label(mm), **kw))

    def _print(self, what, send):
        """Druk etykiety; bledy tylko do logu (jak FlasherApp._print_label). Zwraca (ok, blad).
        Polaczenie z drukarka zostaje otwarte LABEL_KEEP_ALIVE s; gdy wybrany port nie
        odpowiada, probowane sa pozostale porty Bluetooth (dzialajacy zostaje zapisany)."""
        port = self.cfg.get("label_printer_port") or ""
        try:
            if not port:
                self.log("[!] Etykieta: nie wybrano portu drukarki", "warn")
                return False, "nie wybrano portu drukarki"
            self.log(f"[i] Drukuje {what} na {port}...", "dev")
            used = send(port, keep_alive=LABEL_KEEP_ALIVE, candidates=self._bt_ports(),
                        feed_after=self.h.nl.feed_mm(self.cfg.get("label_feed_mm")),
                        log=lambda m: self.log(m, "dev"))
            self.log(f"[i] Wydrukowano {what}", "ok")
            if used and used != port:
                self._set_label_port(used, f"{port} nie odpowiadal")
                self.emit("label_ports", ports=self._bt_ports(), selected=used)
            return True, ""
        except Exception as e:  # noqa: BLE001
            self.log(f"[!] Nie wydrukowano ({what}): {e}", "warn")
            return False, str(e)

    # -- flash: walidacja + potwierdzenia ------------------------------------------
    def plan(self, a, confirmed=None):
        """Wspolna walidacja dla preflight (confirmed=None: zbiera potwierdzenia)
        i flash (confirmed=dict: kazde wymagane potwierdzenie musi byc obecne).
        Odpowiednik FlasherApp.start_flash + _preflight_key."""
        mode = a.get("mode")
        if mode not in fc.MODES:
            raise CommandError(f"Nieznany tryb {mode!r} (dozwolone: {', '.join(fc.MODES)})")
        port, mac = self.current_port, self.current_mac
        if not port or not mac:
            raise CommandError("Brak urzadzenia albo nie odczytano MAC.")
        if self.dev_state != "ready":
            raise CommandError("Urzadzenie nie jest gotowe (sflashowane - odlacz je i podlacz nastepne, "
                               "albo kliknij Odswiez).")
        if (a.get("port") and a["port"] != port) or (a.get("mac") and a["mac"] != mac):
            raise CommandError("Urzadzenie zmienilo sie od potwierdzenia - sprobuj jeszcze raz.")
        code = str(a.get("code") or "").strip()
        if code and not re.fullmatch(r"[0-9]{4}", code):
            raise CommandError("Kod AI musi miec dokladnie 4 cyfry (albo zostaw pole puste).")
        lang = a.get("lang") or None
        if lang is not None and lang not in fc.LANG_CODES:
            raise CommandError(f"Nieznany jezyk {lang!r}")
        # PROD_REL zawsze czysci NVS + otadata: test kamery (i kod AI / jezyk) dziala
        # tylko w oknie prowizjonowania, ktore otwiera sie na swiezym NVS. Kasuje
        # token / WiFi / ustawienia z QC (akceptowane przy pakowaniu). wipe_rel
        # zostaje w protokole dla zgodnosci (ignorowany).
        wipe = True
        confirms = []

        def need(kind, title, text, typed=None, danger=False):
            if confirmed is None:
                confirms.append({"kind": kind, "title": title, "text": text,
                                 "typed": typed, "danger": danger})
                return True
            v = confirmed.get(kind)
            if typed is not None:
                if not isinstance(v, str) or v.strip().upper() != typed.upper():
                    raise CommandError(f"Brak potwierdzenia „{title}” (wpisz {typed})")
            elif v is not True:
                raise CommandError(f"Brak potwierdzenia „{title}”")
            return True

        fw = self.emit_firmware()
        if fw["missing"]:
            raise CommandError("Brak plikow firmware:\n" + "\n".join(fw["missing"]))
        if fw["warnings"]:
            need("fw_warnings", "Firmware — ostrzeżenie",
                 "\n\n".join(fw["warnings"]) + "\n\nKontynuować mimo to?")

        key_sha = None
        pin = None
        if mode in fc.PROD_MODES:
            key = self.cfg["fe_key_file"]
            chk = fc.check_fe_key(key)
            st = chk["status"]
            if st == "OK":
                key_sha = chk["sha256"]
            elif st == "NO_FP":
                need("pin_key", "Odcisk klucza FE — pierwsze użycie",
                     "Nie ma zapisanego odcisku klucza Flash Encryption.\n\n"
                     f"Klucz: {key}\nSHA-256: {chk['sha256']}\n\n"
                     "Przypiąć ten odcisk jako PRODUKCYJNY? Od teraz każdy inny plik klucza = FAIL.\n\n"
                     "Potwierdź TYLKO, jeśli to na pewno klucz, którym zaszyfrowane są dotychczasowe "
                     "urządzenia (porównaj SHA-256 z offline backupem).", danger=True)
                key_sha = chk["sha256"]
                pin = chk
            else:
                self.log(f"!!! {chk['msg']}", "err")
                self._log_fail_row(mac, port, mode, f"[klucz] {st}", chk.get("sha256") or "")
                self.set_status("BLAD KLUCZA FE!", "err")
                self.emit_key()
                raise CommandError(chk["msg"])

        # PROD_REL: bez potwierdzen (wybor trybu w programatorze wystarcza). Dziala
        # na swiezym chipie (najpierw kroki PROD_DEV: klucz FE + szyfrowanie) i na
        # chipie po PROD_DEV; Release palony dopiero po poprawnym starcie firmware'u,
        # kodzie AI / jezyku i tescie kamery. Zostaja tylko pytania o realne problemy
        # (ostrzezenia firmware'u, pierwsze przypiecie odcisku klucza).
        if mode == "PROD_DEV":
            need("prod_dev", "Flash Encryption (Development)",
                 f"Włączam Flash Encryption na {mac}.\n\n"
                 "Możesz jeszcze sflashować kilka razy w trybie dev, ale po PRZEŁĄCZENIU na "
                 "Release jest game over.\n\nKontynuować?", danger=True)

        return {"mode": mode, "port": port, "mac": mac, "code": code or None, "lang": lang,
                "wipe": wipe, "key_sha": key_sha, "pin": pin, "confirms": confirms, "fw": fw}

    def _log_fail_row(self, mac, port, mode, error, key_sha=""):
        try:
            fc.append_production_log(self.h.log_path, {
                "mac": mac or "?", "port": port or "?", "mode": mode, "result": "FAIL",
                "error": error, "fe_key_sha256": key_sha or "", "tool": "admin"})
        except Exception as e:  # noqa: BLE001
            self.log(f"!!! NIE ZAPISANO wpisu w production_log.csv: {e}", "err")

    def start_flash(self, a):
        confirmed = a.get("confirmed")
        if not isinstance(confirmed, dict):
            raise CommandError("Brak potwierdzen (najpierw preflight)")
        plan = self.plan(a, confirmed)
        if plan["pin"] is not None:
            chk = plan["pin"]
            key = self.cfg["fe_key_file"]
            try:
                fc.write_key_fingerprint(chk["fp_path"], chk["sha256"], os.path.basename(key))
            except FileExistsError:
                # ktos przypial odcisk w miedzyczasie - sprawdz od nowa
                chk2 = fc.check_fe_key(key)
                self.emit_key()
                if chk2["status"] != "OK" or chk2["sha256"] != chk["sha256"]:
                    raise CommandError(chk2["msg"] or "Odcisk klucza FE zmienil sie - sprobuj ponownie")
            else:
                self.log(f"[!] Przypieto odcisk klucza FE ({chk['fp_path']}): "
                         f"SHA-256 {chk['sha256']} — inny klucz zablokuje PROD", "warn")
                self.emit_key()

        tools = fc.EspTools(self.cfg, self.h.tool_cmd, self.flog, self.h.subprocess_flags)
        job = fc.FlashJob(self.cfg, tools, plan["mode"], plan["port"], plan["mac"], self.flog,
                          code=plan["code"], lang=plan["lang"], wipe_nvs=plan["wipe"],
                          key_sha=plan["key_sha"], project_root=self.h.project_root,
                          keys_dir=self.h.keys_dir, tool_name="admin",
                          photos_dir=os.path.join(self.h.data_dir, "zdjecia"),
                          status=lambda text: self.set_status(text, "busy"))
        self._set_busy(True)
        self.emit_device()
        self.emit("job_started", mode=job.mode, port=job.port, mac=job.mac, code=bool(job.code),
                  lang=job.lang, wipe=job.wipe_nvs, camera_test=job.camera_test)
        self.job_thread = threading.Thread(target=self._do_flash, args=(job,), daemon=False)
        self.job_thread.start()
        return {"mode": job.mode, "mac": job.mac, "port": job.port}

    def _do_flash(self, job):
        """(watek) odpowiednik FlasherApp._do_flash."""
        r = None
        where = None
        label_ok = None
        try:
            self.set_status("FLASHUJE...", "busy")
            self.emit("step", index=0, total=6, text="Start")
            self.log(f"=== FLASH START: {job.mac} na {job.port}, tryb={job.mode}"
                     f"{', kod AI: TAK' if job.code else ''}"
                     f"{', jezyk: ' + job.lang if job.lang else ''}"
                     f"{', NVS+otadata: czyszczone' if job.wipe_nvs else ''}"
                     f"{', test kamery' if job.camera_test else ''} ===", "step")
            r = fc.run_flash_job(job)
        except Exception as e:  # noqa: BLE001 - run_flash_job nie rzuca, ale na wszelki wypadek
            self.log(f"!!! BLAD: {e}", "err")
        finally:
            row = r.log_row() if r else {"mac": job.mac, "port": job.port, "mode": job.mode,
                                         "result": "FAIL", "error": "wyjatek flashera", "tool": "admin"}
            try:
                where = fc.append_production_log(self.h.log_path, row)
                if os.path.normcase(where) != os.path.normcase(self.h.log_path):
                    self.log(f"[!] production_log.csv zablokowany (Excel?) — wpis zapisany w {where}", "warn")
            except Exception as e:  # noqa: BLE001
                self.log(f"!!! NIE ZAPISANO wpisu w production_log.csv: {e}", "err")
            ok = r is not None and r.ok
            fw_ver = ((r.fw or {}).get("version") if r else None)
            camera = r.camera_payload() if r is not None else None
            if ok:
                self.log(f"=== FLASH SUKCES: {job.mac} (v{fw_ver or '?'}, start: OK"
                         f"{', kod AI: OK' if job.code else ''}"
                         f"{', jezyk: ' + job.lang if job.lang else ''}"
                         f"{', kamera: ' + camera['summary'] if camera and camera.get('summary') else ''}) ===", "ok")
                if camera and camera.get("verdict") == "warn":
                    self.log(f"[!] {camera['text']}", "warn")
                if r.nvs_erased:
                    self.log("[i] NVS wyczyszczony. Jesli to urzadzenie zwrocone od klienta / bylo juz "
                             f"sparowane: panel admina -> urzadzenie {job.mac} -> „Reset tokenu”.", "warn")
                if (self.h.nl and self.cfg.get("label_print_after_flash")
                        and self.cfg.get("label_printer_port")):
                    label_ok, _ = self.print_label(job.mac, fw_ver)
                self.emit("step", index=6, total=6, text="Gotowe")
                if camera and camera.get("verdict") == "warn":
                    self.set_status("SUKCES, ale SPRAWDZ KAMERE — patrz log", "warn")
                else:
                    self.set_status("SUKCES — odlacz urzadzenie", "ok")
            else:
                err = r.error if r is not None else "wyjatek flashera"
                self.log(f"=== FLASH FAIL: {job.mac} — {err} ===", "err")
                self.set_status(fc.camera_fail_headline(camera) or "BLAD! — patrz log, NIE WYSYLAJ", "err")
            with self.lock:
                if self.current_port == job.port and self.current_mac == job.mac:
                    # Po sukcesie: kolejny flash dopiero po odlaczeniu (jak w GUI Tk).
                    self.dev_state = "done" if ok else "ready"
                self.busy = False
            self.emit("busy", busy=False)
            self.emit_device()
            self.emit("job_done", ok=ok, error=("" if ok else (r.error if r else "wyjatek flashera")),
                      mac=job.mac, port=job.port, mode=job.mode, fw_version=fw_ver,
                      nvs_erased=bool(r and r.nvs_erased), code=bool(job.code), lang=job.lang,
                      prov=(r.prov_summary() if r else ""), log_file=where, label_printed=label_ok,
                      camera=camera, fe_setup=bool(r and r.fe_setup), released=bool(r and r.released))
            try:
                self.emit("production_log", **read_production_log(self.h.log_path, 50))
            except Exception:  # noqa: BLE001
                pass

    # -- dispatch -------------------------------------------------------------------
    def handle(self, cmd):
        """Wykonuje komende (dict) i wysyla odpowiedz. Zwraca False dla shutdown."""
        name = cmd.get("cmd")
        rid = cmd.get("id")
        fn = getattr(self, "cmd_" + name, None) if isinstance(name, str) and name.isidentifier() else None
        if fn is None:
            self.emit("reply", id=rid, cmd=name, ok=False, error=f"Nieznana komenda {name!r}")
            return True
        try:
            if name in MUTATING and self.busy:
                raise CommandError("Trwa programowanie - poczekaj na koniec")
            data = fn(cmd) or {}
        except CommandError as e:
            self.emit("reply", id=rid, cmd=name, ok=False, error=str(e))
        except Exception as e:  # noqa: BLE001
            self.emit("reply", id=rid, cmd=name, ok=False, error=f"{type(e).__name__}: {e}")
        else:
            self.emit("reply", id=rid, cmd=name, ok=True, **data)
        return name != "shutdown"

    def cmd_hello(self, a):
        self.emit_state()
        return {}

    cmd_get_state = cmd_hello

    def cmd_ping(self, a):
        return {"pong": True}

    def cmd_set_detect(self, a):
        self.detect = bool(a.get("on", True))
        return {"on": self.detect}

    def cmd_refresh_device(self, a):
        with self.lock:
            self.current_port = None
            self.dev_state = "none"
        self.poll_ports_once()
        return {}

    def cmd_set_config(self, a):
        values = a.get("values")
        if not isinstance(values, dict):
            raise CommandError("values: oczekiwano obiektu")
        bad = [k for k in values if k not in CONFIG_KEYS]
        if bad:
            raise CommandError(f"Tych ustawien nie mozna zmieniac z aplikacji: {', '.join(bad)}")
        new = dict(self.cfg)
        for k, v in values.items():
            if k == "baud":
                try:
                    v = int(v)
                except (TypeError, ValueError):
                    raise CommandError("baud: oczekiwano liczby") from None
                if v not in BAUDS:
                    raise CommandError(f"baud: dozwolone {', '.join(map(str, BAUDS))}")
            elif k == "label_print_after_flash":
                v = bool(v)
            elif k == "label_feed_mm":
                try:
                    ok = 0 <= float(v) <= self.h.nl.FEED_MAX_MM if self.h.nl else False
                except (TypeError, ValueError):
                    ok = False
                if not ok:
                    raise CommandError("label_feed_mm: oczekiwano 0-5 mm")
                v = float(v)
            else:
                v = str(v or "").strip()
            if k == "espsecure" and not v:
                new.pop("espsecure", None)   # domyslnie wyliczany z espefuse
                continue
            if k in ("esptool", "espefuse") and not v:
                raise CommandError(f"{k}: sciezka nie moze byc pusta")
            new[k] = v
        self.cfg = new
        self.save_config()
        # load_config normalizuje (np. nieistniejaca sciezka -> autodetekcja) i zapisuje
        self.cfg = self.h.load_config()
        changed = [k for k in values if k in ("esptool", "espefuse") and self.cfg.get(k) != new.get(k)]
        for k in changed:
            self.log(f"[!] {k}: '{new.get(k)}' nie istnieje - uzyto autodetekcji: {self.cfg.get(k)}", "warn")
        self.emit_config()
        return {"replaced": changed}

    def cmd_set_firmware_dir(self, a):
        d = str(a.get("dir") or "").strip()
        if not d or not os.path.isdir(d):
            raise CommandError(f"Nie ma takiego folderu: {d}")
        missing = [n for n in ("bootloader.bin", "partitions.bin", "firmware.bin")
                   if not os.path.exists(os.path.join(d, n))]
        if missing:
            raise CommandError(f"W folderze brakuje: {', '.join(missing)}")
        self.cfg["bootloader_bin"] = os.path.join(d, "bootloader.bin")
        self.cfg["partitions_bin"] = os.path.join(d, "partitions.bin")
        self.cfg["firmware_bin"] = os.path.join(d, "firmware.bin")
        self.save_config()
        self.log(f"[i] Firmware: {d}")
        self.emit_config()
        info = self.emit_firmware()
        self.log_startup_info(info)
        return {"dir": d}

    def cmd_firmware_info(self, a):
        info = self.emit_firmware()
        return {"ok_files": not info["missing"]}

    def cmd_key_info(self, a):
        return {"status": self.emit_key()["status"]}

    def cmd_generate_key(self, a):
        """JAWNA akcja: nowy klucz FE = nowa seria. Nigdy nie nadpisuje (jak FlasherApp.generate_key)."""
        key_file = self.cfg["fe_key_file"]
        fp = fc.fingerprint_path(key_file)
        if os.path.exists(key_file):
            raise CommandError(f"Klucz juz istnieje: {key_file} - flasher nigdy go nie nadpisuje.")
        if os.path.exists(fp):
            raise CommandError(
                f"Istnieje odcisk poprzedniego klucza: {fp}. Klucz zaginal? PRZYWROC go z offline "
                "backupu zamiast generowac nowy — urzadzen z poprzednim kluczem nowym nie sflashujesz. "
                "(Jesli swiadomie zaczynasz NOWA serie: usun recznie plik odcisku.)")
        if str(a.get("confirm") or "").strip().upper() != TYPED_NEW_KEY:
            self.log("[i] Generowanie klucza anulowane")
            raise CommandError(f"Potwierdzenie: wpisz {TYPED_NEW_KEY}")
        try:
            sha = fc.generate_fe_key(key_file)
        except Exception as e:  # noqa: BLE001
            raise CommandError(f"Nie udalo sie: {e}") from None
        self.log(f"[!] Wygenerowano NOWY klucz FE: {key_file} (SHA-256 {sha})", "warn")
        self.emit_key()
        return {"sha256": sha, "path": key_file}

    def cmd_label_ports(self, a):
        probe = a.get("probe", True)
        return {"ports": self.label_ports(probe=probe is not False)}

    def cmd_print_label(self, a):
        nl = self.h.nl
        if nl is None:
            raise CommandError("Brak modulu Pillow - nie moge drukowac etykiet.")
        try:
            dev = nl.normalize_id(str(a.get("device_id") or ""))
        except ValueError as e:
            raise CommandError(str(e)) from None
        self._start_print(dev, lambda: self.print_label(dev, a.get("fw_version")))
        return {"device_id": dev}

    def cmd_print_test_label(self, a):
        if self.h.nl is None:
            raise CommandError("Brak modulu Pillow - nie moge drukowac etykiet.")
        if "feed_mm" in a:
            self.cmd_set_config({"values": {"label_feed_mm": a["feed_mm"]}})
        self._start_print("", self.print_test_label)
        return {}

    def _start_print(self, dev, job):
        if self._label_busy:
            raise CommandError("Drukowanie etykiety juz trwa")
        if not self.cfg.get("label_printer_port"):
            raise CommandError("Nie wybrano portu drukarki etykiet")
        self._label_busy = True

        def run():
            try:
                ok, err = job()
                self.emit("label_result", ok=ok, device_id=dev, error=err)
            finally:
                self._label_busy = False

        threading.Thread(target=run, daemon=True).start()

    def cmd_production_log(self, a):
        try:
            limit = int(a.get("limit") or 50)
        except (TypeError, ValueError):
            limit = 50
        data = read_production_log(self.h.log_path, max(1, min(limit, 1000)))
        self.emit("production_log", **data)
        return {"total": data["total"]}

    def cmd_preflight(self, a):
        p = self.plan(a, None)
        return {"confirms": p["confirms"], "port": p["port"], "mac": p["mac"],
                "mode": p["mode"], "wipe": p["wipe"]}

    def cmd_flash(self, a):
        return self.start_flash(a)

    def cmd_shutdown(self, a):
        return {"waiting_for_job": bool(self.busy)}

    # -- petla -----------------------------------------------------------------------
    def run(self, stdin):
        self.emit_state()
        self.log_startup_info()
        if self.h.nl is not None:
            try:
                # Sonda tylko gdy nie ma sprawdzonego portu (nie budzimy drukarki co start).
                cur = self.cfg.get("label_printer_port", "")
                self.label_ports(probe=not cur or cur not in self._bt_ports())
            except Exception as e:  # noqa: BLE001
                self.log(f"[!] Porty drukarki etykiet: {e}", "warn")
        poller = threading.Thread(target=self._poll_loop, daemon=True)
        poller.start()
        try:
            while True:
                raw = stdin.readline()
                if not raw:
                    break      # aplikacja zamknela potok
                try:
                    cmd = parse_command(raw)
                except ValueError as e:
                    self.emit("reply", id=None, cmd=None, ok=False, error=str(e))
                    continue
                if cmd is None:
                    continue
                if not self.handle(cmd):
                    break
        finally:
            self.stop.set()
            t = self.job_thread
            if t is not None and t.is_alive():
                # NIGDY nie przerywamy flashowania (eFuse!) - czekamy na koniec.
                t.join()
            close = getattr(self.h.nl, "close_connections", None)
            if close is not None:
                try:
                    close()        # zwolnij port COM drukarki
                except Exception:  # noqa: BLE001
                    pass
        return 0


MUTATING = {"set_config", "set_firmware_dir", "generate_key", "preflight", "flash",
            "refresh_device"}


def main(flasher_module):
    """Wejscie z flasher.py --worker. stdout = wylacznie protokol."""
    if sys.stdin is None or sys.stdout is None:
        return 2       # exe --windowed bez przekierowanych potokow
    proto = sys.stdout
    sys.stdout = sys.stderr if sys.stderr is not None else open(os.devnull, "w")
    stdin = sys.stdin.buffer if hasattr(sys.stdin, "buffer") else sys.stdin

    def write(line):
        proto.write(line + "\n")
        proto.flush()

    try:
        host = Host.from_module(flasher_module)
        worker = Worker(host, write)
    except Exception as e:  # noqa: BLE001 - np. uszkodzony config.json
        write(encode_event({"ev": "fatal", "error": f"{type(e).__name__}: {e}"}))
        return 1
    return worker.run(stdin)
