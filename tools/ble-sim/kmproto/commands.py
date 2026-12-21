"""Katalog komend (rozdz. 9): kierunek, wymóg odblokowania, dozwolone stany, timeout."""
from __future__ import annotations

import re
from dataclasses import dataclass

STATES = {"calc", "menu", "phone", "settings", "solve", "camera", "ota", "pairing", "busy"}
ALL = frozenset(STATES)
STAR = frozenset(STATES - {"ota", "pairing"})          # „*” = wszystkie poza ota, pairing
STAR_NO_SC = frozenset(STAR - {"solve", "camera"})
DIALOG = frozenset({"menu", "phone"})

ERROR_CODES = {
    "E_PROTO", "E_BAD_REQ", "E_UNKNOWN_CMD", "E_TOO_BIG", "E_LOCKED", "E_AUTH",
    "E_AUTH_LOCKOUT", "E_BUSY", "E_CANCELLED", "E_TIMEOUT", "E_NOT_FOUND", "E_LIMIT",
    "E_STORAGE", "E_NET", "E_FORBIDDEN", "E_SERVER", "E_NOT_CLAIMED", "E_BATTERY",
    "E_VERSION", "E_IMAGE", "E_HASH", "E_SIG", "E_NO_STREAM", "E_INTERNAL",
}


@dataclass(frozen=True)
class Cmd:
    name: str
    direction: str          # "T>K", "K>T", "both"
    unlock: bool | str      # True / False / "partial"
    states: frozenset
    timeout: float          # sekundy (po stronie żądającego)
    stream: bool = False    # otwiera strumień kalkulator -> telefon (blob)


_C = [
    Cmd("hello", "T>K", False, ALL, 5), Cmd("ping", "both", False, ALL, 3),
    Cmd("auth.unlock", "T>K", False, ALL, 5), Cmd("auth.lock", "T>K", False, ALL, 3),
    Cmd("bye", "T>K", False, ALL, 3),
    Cmd("status.get", "T>K", "partial", ALL, 3),
    Cmd("account.refresh", "T>K", True, STAR_NO_SC, 30),
    Cmd("fw.info", "T>K", True, ALL, 3),
    Cmd("settings.get", "T>K", True, ALL, 3),
    Cmd("settings.set", "T>K", True, frozenset(STAR - {"settings", "camera", "solve"}), 5),
    Cmd("ble.get", "T>K", True, ALL, 3), Cmd("ble.set", "T>K", True, STAR, 5),
    Cmd("sec.setAiCode", "T>K", True, DIALOG, 75),
    Cmd("sec.setPanicKey", "T>K", True, DIALOG, 75),
    Cmd("wifi.list", "T>K", True, ALL, 3),
    Cmd("wifi.add", "T>K", True, STAR_NO_SC, 5),      # z test:true -> 30 s
    Cmd("wifi.forget", "T>K", True, STAR_NO_SC, 3),
    Cmd("wifi.scan", "T>K", True, STAR_NO_SC, 15),
    Cmd("bonds.list", "T>K", True, ALL, 3), Cmd("bonds.remove", "T>K", True, STAR, 5),
    Cmd("hist.list", "T>K", True, STAR, 5), Cmd("hist.get", "T>K", True, STAR, 5, True),
    Cmd("notes.list", "T>K", True, STAR, 5), Cmd("notes.get", "T>K", True, STAR, 5),
    Cmd("notes.put", "T>K", True, STAR_NO_SC, 45), Cmd("notes.delete", "T>K", True, STAR_NO_SC, 45),
    Cmd("notes.sync", "T>K", True, STAR_NO_SC, 45),
    Cmd("tests.list", "T>K", True, STAR, 5), Cmd("tests.get", "T>K", True, STAR, 5, True),
    Cmd("tests.sync", "T>K", True, STAR_NO_SC, 60),
    Cmd("queue.list", "T>K", True, STAR, 3), Cmd("queue.flush", "T>K", True, DIALOG, 5),
    Cmd("diag.evlog", "T>K", True, STAR, 5, True),
    Cmd("fw.ticket", "T>K", True, STAR_NO_SC, 45),
    Cmd("ota.prepare", "T>K", True, DIALOG, 75),     # wznowienie także w stanie „ota”
    Cmd("ota.status", "T>K", True, ALL, 3),
    Cmd("ota.commit", "T>K", True, frozenset({"ota"}), 30),
    Cmd("ota.abort", "T>K", True, frozenset({"ota"}), 5),
    Cmd("tun.open", "K>T", False, ALL, 15),
]
COMMANDS: dict[str, Cmd] = {c.name: c for c in _C}

# Kalkulator obsługuje je natychmiast, poza kolejką workera (6.4).
IMMEDIATE = {"ping", "status.get", "ota.status"}

# Dozwolone bez odblokowania (7.3).
UNLOCK_FREE = {"hello", "ping", "auth.unlock", "auth.lock", "status.get", "bye"}

EVENTS = {"state", "keepalive", "battery", "solve", "bye", "net"}
BYE_REASONS = {"panic", "sleep", "off", "reboot", "user", "bond_removed", "no_hello", "calc_mode"}

PANIC_KEYS = ["MUL", "DIV", "MPLUS", "MMINUS", "MR", "MC", "SQRT", "PERCENT", "MU"]

# Lista hostów tunelu (3.2 p. 2) — wbudowana w aplikację.
TUNNEL_ALLOWED_HOSTS = ("api.kalkmate.pl", "ca.kalkmate.pl", "kalkmate.pl")
TUNNEL_ALLOWED_PORTS = (443,)

# Pola ustawień (9.3): nazwa -> (min, max) albo "bool".
SETTINGS_FIELDS: dict[str, tuple[int, int] | str] = {
    "brightness": (0, 15), "language": (0, 11), "solveMode": (0, 2), "autoSleep": "bool",
    "sleepMinutes": (0, 10), "rotate180": "bool", "camWbMode": (0, 4),
    "camBrightness": (-2, 2), "camModel": (0, 2), "wifiKeep": (0, 3), "aiEffort": (0, 4),
    "otaBeta": (0, 1),
}
LANGS = [(0, "pl", "Polski"), (1, "en", "English"), (2, "de", "Deutsch"), (3, "cs", "Čeština"),
         (4, "sk", "Slovenčina"), (5, "lt", "Lietuvių"), (6, "be", "Беларуская"),
         (7, "es", "Español"), (8, "pt", "Português"), (9, "fr", "Français"),
         (10, "it", "Italiano"), (11, "ko", "한국어")]

BLE_MODES = ["off", "ai", "always"]
NET_PREFS = ["ask", "auto", "wifi", "phone"]

VERSION_RE = re.compile(r"^\d+\.\d+\.\d+$")
CODE_RE = re.compile(r"^\d{1,11}$")


def parse_version(v: str) -> tuple[int, int, int]:
    if not VERSION_RE.match(v or ""):
        raise ValueError(v)
    a, b, c = v.split(".")
    return int(a), int(b), int(c)


def utf16_len(s: str) -> int:
    """Długość jak JS String.length (jednostki UTF-16) — limity notatek (8.2, 12.2)."""
    return len(s.encode("utf-16-le")) // 2


def utf8_trunc(s: str, max_bytes: int) -> str:
    """Ucięcie na granicy znaku UTF-8."""
    b = s.encode("utf-8")[:max_bytes]
    return b.decode("utf-8", errors="ignore")


def negotiate(p_tel: int, pm_tel: int, p_kalk: int, pm_kalk: int) -> int | None:
    """Wersja = min(p) o ile >= max(pm); inaczej None (7.4)."""
    v = min(p_tel, p_kalk)
    return v if v >= max(pm_tel, pm_kalk) else None


class RpcError(Exception):
    """Odpowiedź ok:false (albo lokalny timeout żądającego — E_TIMEOUT)."""

    def __init__(self, err: str, msg: str = "", **fields):
        super().__init__(f"{err}: {msg}" if msg else err)
        self.err = err
        self.msg = msg
        self.fields = fields

    def to_resp(self) -> dict:
        d = {"ok": False, "err": self.err}
        if self.msg:
            d["msg"] = self.msg
        d.update(self.fields)
        return d
