"""Emulator kalkulatora KalkMate — logika peryferium (rozdz. 7–12, 19.2).

Niezależny od radia: transport (bless/BlueZ, pętla w procesie, TCP) woła
`on_connect / on_write / read_info / on_disconnect` i dostarcza `host.notify()`.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import contextlib
import copy
import hashlib
import hmac
import json
import logging
import random
import re
import secrets
import ssl
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

import yaml

from kmproto import frame as fr
from kmproto.commands import (BLE_MODES, CODE_RE, COMMANDS, IMMEDIATE, LANGS, NET_PREFS,
                              PANIC_KEYS, SETTINGS_FIELDS, RpcError,
                              negotiate, parse_version, utf16_len, utf8_trunc)
from kmproto.ctrl import encode_json
from kmproto.endpoint import Endpoint, Timing
from kmproto.stream import RxStream, TxStream

from . import image as img
from .net import Channel, HttpResult, TcpChannel, TlsChannel, http_exchange
from .ui import CANCEL, OK, TIMEOUT, AutoUi, Ui

log = logging.getLogger("kmsim")

CAPS = ["tun", "ota", "notes.w", "hist", "tests", "wifi", "queue", "diag"]
NOTES_MAX_BYTES = 61440
OQ_MAX = 3
OQ_MAX_ATTEMPTS = 3

DEFAULT_CONFIG: dict[str, Any] = {
    "deviceId": "68FE71E43B94",
    "fw": "3.0.0",
    "idf": "5.5.0",
    "partition": "app0",
    "apiKey": "test-fleet-key",                 # TESTOWY — nie klucz floty
    "deviceToken": "test-device-token-0001",    # TESTOWY
    "licenseKey": "",
    "aiCode": "1234",
    "panicKey": "MU",
    "settings": {"brightness": 8, "language": 0, "solveMode": 0, "autoSleep": True,
                 "sleepMinutes": 3, "rotate180": False, "camWbMode": 0, "camBrightness": 0,
                 "camModel": 0, "wifiKeep": 1, "aiEffort": 0, "otaBeta": 0},
    "ble": {"mode": "ai", "netPref": "ask"},
    "wifi": {"online": False,
             "saved": [{"ssid": "Dom", "pass": "tajnehaslo1"}],
             "scan": [{"ssid": "Dom", "rssi": -48, "auth": "wpa2", "ch": 6},
                      {"ssid": "Szkola-Goscie", "rssi": -70, "auth": "open", "ch": 1},
                      {"ssid": "Dom", "rssi": -80, "auth": "wpa2", "ch": 11},
                      {"ssid": "Sasiad_5G", "rssi": -85, "auth": "wpa3", "ch": 36}]},
    "battery": {"mv": 3950, "pct": 78, "charging": False, "usb": False, "src": "max17048"},
    "state": "menu",
    "account": {"paired": True, "email": "kasia@example.com", "licenseStatus": "active",
                "daysLeft": -1, "aiModel": "auto"},
    "claimed": True,
    "server": {"host": "api.kalkmate.pl", "port": 443},
    "bonds": [],
    "fixtures": None,
}


def load_config(path: str | Path | None) -> dict:
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    base = Path(__file__).resolve().parent
    if path:
        p = Path(path)
        data = yaml.safe_load(p.read_text(encoding="utf-8")) or {}
        for k, v in data.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k].update(v)
            else:
                cfg[k] = v
        base = p.resolve().parent
    fx = Path(cfg["fixtures"]) if cfg.get("fixtures") else Path(__file__).resolve().parent / "fixtures"
    if not fx.is_absolute():
        fx = base / fx
    cfg["_fixtures"] = fx
    return cfg


@dataclass
class Faults:
    mtu_cap: int | None = None
    drop_link_at: str | None = None       # "ota:50%" | "tun:10KB"
    crc_error_rate: float = 0.0
    ack_delay_ms: int = 0
    nak_rate: float = 0.0
    window: int | None = None
    slow_flash_ms: int = 0
    busy_state: str | None = None
    unlock_lockout: bool = False
    bond_lost: bool = False
    rng: random.Random = field(default_factory=lambda: random.Random(1234))

    def drop_spec(self) -> tuple[str, float] | None:
        if not self.drop_link_at:
            return None
        kind, _, val = self.drop_link_at.partition(":")
        val = val.strip().upper()
        if val.endswith("%"):
            return kind, float(val[:-1]) / 100.0
        mult = 1024 if val.endswith("KB") else (1024 * 1024 if val.endswith("MB") else 1)
        return kind, -float(re.sub(r"[A-Z]+$", "", val)) * mult  # ujemne = bajty


class PeripheralHost(Protocol):
    async def notify(self, char: str, data: bytes) -> None: ...
    async def disconnect(self) -> None: ...
    def set_adv(self, mode: str) -> None: ...


class _NullHost:
    async def notify(self, char, data):
        pass

    async def disconnect(self):
        pass

    def set_adv(self, mode):
        pass


def bond_id(addr: str) -> str:
    """id bondu: pierwsze 4 B SHA-256 z typu + adresu tożsamości (9.6)."""
    return hashlib.sha256(("public:" + addr.upper()).encode()).hexdigest()[:8]


@dataclass
class Session:
    ep: Endpoint
    peer: str
    bond: str
    hello: bool = False
    unlocked: bool = False
    app: str = ""
    phone: str = ""
    mtu: int = 23
    net_online: bool = False
    net_kind: str = "none"
    subs: set = field(default_factory=set)
    tunnels: int = 0


class OtaSession:
    def __init__(self, version, size, sha256, sig, channel, downgrade):
        self.version, self.size, self.sha256, self.sig = version, size, sha256, sig
        self.channel, self.downgrade = channel, downgrade
        self.chan = 0
        self.gen = 0
        self.written = 0
        self.sha = hashlib.sha256()
        self.data = bytearray()
        self.state = "receiving"
        self.complete = False
        self.wait_task: asyncio.Task | None = None
        self.dropped = False


class SimError(Exception):
    def __init__(self, err, msg="", **fields):
        super().__init__(err)
        self.err, self.msg, self.fields = err, msg, fields


class TunnelChannel:
    """Kanał bajtów nad tunelem BLE (strona kalkulatora): BIO dla TLS (10.1)."""

    def __init__(self, dev: "SimDevice", ep: Endpoint, chan: int):
        self.dev, self.ep, self.chan = dev, ep, chan
        self.q: asyncio.Queue = asyncio.Queue()
        self.tx: TxStream | None = None
        self.closed_rx = False
        self.bytes = 0

    def _sink(self, data: bytes):
        self.bytes += len(data)
        self.dev._count_tunnel(len(data))
        self.q.put_nowait(data)

    async def send(self, data: bytes) -> None:
        if self.tx is None or self.ep.closed or self.chan not in self.ep.tx:
            raise ConnectionError("tunel zamknięty")
        self.tx.write(data)
        self.bytes += len(data)
        self.dev._count_tunnel(len(data))
        self.ep.wake()
        while self.tx.buffered > 65536 and not self.ep.closed and self.chan in self.ep.tx:
            await asyncio.sleep(0.01)

    async def recv(self) -> bytes:
        d = await self.q.get()
        if isinstance(d, Exception):
            raise d
        return d

    async def close(self) -> None:
        if self.tx and not self.tx.eof:
            self.tx.finish()
            self.ep.wake()

    async def abort(self) -> None:
        if not self.ep.closed:
            await self.ep.rst(self.chan, "E_NET", detail="reset")


class SimDevice:
    def __init__(self, cfg: dict | None = None, *, ui: Ui | None = None, faults: Faults | None = None,
                 server_addr: tuple[str, int] | None = None, ca_path: str | None = None,
                 pubkey_path: str | None = None, timing: Timing | None = None,
                 insecure: bool = False, reboot_delay: float = 5.0, ota_wait_s: float = 300.0,
                 frame_log=None):
        self.cfg = cfg or load_config(None)
        self.ui = ui or AutoUi()
        self.faults = faults or Faults()
        self.server_addr = server_addr
        self.ca_path = ca_path
        self.pub = img.load_public(pubkey_path) if pubkey_path else img.load_public()
        self.timing = timing or Timing()
        self.insecure = insecure
        self.reboot_delay = reboot_delay
        self.keepalive_s = 5.0
        self.adv_blocked = False   # po panic: advertising OFF do następnego wejścia w tryb AI
        self.ota_wait_s = ota_wait_s
        self.frame_log = frame_log
        self.host: PeripheralHost = _NullHost()
        self.clock = time.monotonic
        self.t0 = time.monotonic()
        c = self.cfg
        self.fw = c["fw"]
        self.settings = dict(c["settings"])
        self.ble_mode = c["ble"]["mode"]
        self.net_pref = c["ble"]["netPref"]
        self.ai_code = str(c["aiCode"])
        self.panic_key = c["panicKey"]
        self.wifi_saved = [dict(x) for x in c["wifi"]["saved"]]
        self.wifi_scan_list = list(c["wifi"]["scan"])
        self.wifi_online = bool(c["wifi"]["online"])
        self.battery = dict(c["battery"])
        self._state = c["state"]
        self.account = dict(c["account"]) if c.get("account") else None
        if self.account is not None:
            self.account["at"] = 0
        self.claimed: bool | None = c.get("claimed")
        self.bonds: list[dict] = [dict(b) for b in c.get("bonds") or []]
        if self.faults.bond_lost:
            self.bonds = []
        self.pending_validation = False
        self.time_offset: int | None = None
        self.evlog: list[str] = []
        self.queue: list[dict] = []
        self.sess: Session | None = None
        self.pairing = False
        self.passkey: int | None = None
        self.ota: OtaSession | None = None
        self._chan = 0
        self.auth_fail = 0
        self.lock_until = 0.0
        self.lock_dur = 0
        if self.faults.unlock_lockout:
            self.lock_dur, self.lock_until = 60, self.clock() + 60
        self._tun_bytes = 0
        self._dropped_tun = False
        self.solve_events: list[dict] = []
        self.solve_text = ""
        self.ssl_ctx = self._make_ssl()
        self._load_fixtures()

    # --- dane --------------------------------------------------------------
    def _load_fixtures(self):
        fx: Path = self.cfg["_fixtures"]
        self.history: list[dict] = []
        hd = fx / "history"
        if hd.is_dir():
            for p in sorted(hd.glob("*.json"))[:5]:
                self.history.append(json.loads(p.read_text(encoding="utf-8")))
        self.notes: list[dict] = json.loads((fx / "notes.json").read_text("utf-8")) if (fx / "notes.json").exists() else []
        self.tests: list[dict] = json.loads((fx / "tests.json").read_text("utf-8")) if (fx / "tests.json").exists() else []
        ev = fx / "evlog.txt"
        self.evlog = ev.read_text("utf-8").splitlines() if ev.exists() else []

    def _make_ssl(self) -> ssl.SSLContext:
        ctx = ssl.create_default_context(cafile=self.ca_path) if self.ca_path else ssl.create_default_context()
        return ctx

    def _ev(self, text: str):
        self.evlog.append(f"{int(time.time())} {text}")

    def up_s(self) -> int:
        return int(time.monotonic() - self.t0)

    @property
    def name(self) -> str:
        return f"KalkMate-{self.cfg['deviceId'][-4:].upper()}"

    @property
    def state(self) -> str:
        return self.faults.busy_state or self._state

    async def set_state(self, st: str, reason: str | None = None):
        if st == self._state:
            return
        self._state = st
        if st == "calc" and self.sess:
            self.sess.unlocked = False
        await self._evt("state", state=self.state, **({"reason": reason} if reason else {}))

    def info_bytes(self) -> bytes:
        return encode_json({"p": fr.PROTO_P, "pm": fr.PROTO_PM, "fw": self.fw})

    def bat(self) -> dict:
        b = self.battery
        return {"mv": int(b["mv"]), "pct": int(b.get("pct", -1)), "charging": bool(b.get("charging")),
                "usb": bool(b.get("usb")), "src": b.get("src", "max17048")}

    # --- połączenie (woła transport) --------------------------------------
    def is_bonded(self, addr: str) -> bool:
        return self.insecure or any(b["id"] == bond_id(addr) for b in self.bonds)

    def start_pairing_window(self, seconds: float = 120) -> bool:
        """Ustawienia -> Telefon -> Połącz z telefonem (4.3). False przy limicie 3 bondów."""
        if len(self.bonds) >= 3:
            self.ui.show("Limit 3 telefonów. Usuń jeden, aby dodać nowy")
            return False
        self.ui.show(f"Parowanie z telefonem — wybierz {self.name} (120 s)")
        self.pairing = True
        self.host.set_adv("pairing")
        loop = asyncio.get_running_loop()
        loop.call_later(seconds, self._pairing_expired)
        return True

    def _pairing_expired(self):
        if self.pairing:
            self.pairing = False
            self.host.set_adv("reconnect" if self.bonds else "off")

    def pairing_request(self, addr: str) -> int | None:
        """Telefon żąda parowania; zwraca passkey (wyświetlany na „OLED”) albo None (odmowa)."""
        if not self.pairing:
            return None
        if len(self.bonds) >= 3 and not any(b["id"] == bond_id(addr) for b in self.bonds):
            self.ui.show("Limit 3 telefonów. Usuń jeden, aby dodać nowy")
            return None
        self.passkey = secrets.randbelow(1_000_000)
        self.ui.passkey(self.passkey)
        return self.passkey

    def pairing_complete(self, addr: str, ok: bool):
        self.passkey = None
        if not ok:
            self.ui.show("Parowanie nieudane — spróbuj ponownie")
            return
        bid = bond_id(addr)
        self.bonds = [b for b in self.bonds if b["id"] != bid]
        self.bonds.append({"id": bid, "addr": addr, "name": "", "lastSeen": 0})
        self.ui.show("Sparowano")

    def on_connect(self, peer: str, mtu: int = 23):
        if self.sess:
            self.sess.ep.close()
        ep = Endpoint("calc", self._write, mtu=mtu, timing=self.timing, frame_log=self.frame_log,
                      name="kmsim")
        ep.immediate = set(IMMEDIATE)
        ep.on_request = self._on_request
        ep.on_event = self._on_event
        ep.on_rst = self._on_rst
        ep.ack_delay = self.faults.ack_delay_ms / 1000.0
        if self.faults.crc_error_rate:
            ep.tx_filter = self._corrupt
            ep.rx_filter = self._corrupt
        self.sess = Session(ep, peer, bond_id(peer), mtu=mtu)
        asyncio.get_running_loop().call_later(10.0 * self.timing.rpc_scale, self._hello_timeout, self.sess)

    def _hello_timeout(self, s: Session):
        if self.sess is s and not s.hello:
            asyncio.ensure_future(self._bye_and_disconnect("no_hello"))

    def on_subscribe(self, char: str):
        if self.sess:
            self.sess.subs.add(char)

    async def on_write(self, char: str, data: bytes):
        if self.sess:
            await self.sess.ep.feed(char, data)

    def on_disconnect(self):
        s, self.sess = self.sess, None
        if s:
            s.ep.close()
        if self.ota and self.ota.state == "receiving":
            self.ota.state = "waiting"
            self.ui.show("Połączenie z telefonem przerwane — czekam 5:00")
            self.ota.wait_task = asyncio.ensure_future(self._ota_wait(self.ota))
        if not self.pairing:
            ok = self.bonds and self.ble_mode != "off" and not self.adv_blocked \
                and (self._state != "calc" or self.ble_mode == "always")
            self.host.set_adv("reconnect" if ok else "off")

    async def _write(self, char: str, data: bytes):
        await self.host.notify(char, data)

    def _corrupt(self, char: str, data: bytes) -> bytes:
        if char in (fr.CTRL_RX, fr.CTRL_TX, fr.DATA_RX, fr.DATA_TX) and len(data) > fr.HEADER_LEN + 4 \
                and data[1] & fr.CRC and self.faults.rng.random() < self.faults.crc_error_rate:
            b = bytearray(data)
            b[fr.HEADER_LEN] ^= 0x01
            return bytes(b)
        return data

    async def disconnect(self):
        await self.host.disconnect()

    async def _bye_and_disconnect(self, reason: str, delay: float = 0.0):
        if self.sess:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(self._evt("bye", reason=reason), 0.5)
        if delay:
            await asyncio.sleep(delay)
        await self.disconnect()

    async def _evt(self, name: str, **fields):
        s = self.sess
        if s and s.hello and not s.ep.closed:
            with contextlib.suppress(RpcError):
                await s.ep.event(name, **fields)

    def _alloc_chan(self) -> int:
        open_ = set(self.sess.ep.tx) | set(self.sess.ep.rx) if self.sess else set()
        for _ in range(0xFFFE):
            self._chan = 1 if self._chan >= 0xFFFE else self._chan + 1
            if self._chan not in open_:
                return self._chan
        raise SimError("E_INTERNAL", detail="chan")

    @contextlib.asynccontextmanager
    async def _keepalive(self):
        async def run():
            while True:
                await asyncio.sleep(self.keepalive_s)
                await self._evt("keepalive")
        t = asyncio.ensure_future(run())
        try:
            yield
        finally:
            t.cancel()

    # --- zdarzenia od telefonu ----------------------------------------------
    async def _on_event(self, obj: dict):
        if obj.get("evt") == "net" and self.sess:
            self.sess.net_online = bool(obj.get("online"))
            self.sess.net_kind = str(obj.get("kind", "none"))

    # --- dispatcher -----------------------------------------------------------
    async def _on_request(self, cmd: str, msg: dict):
        s = self.sess
        c = COMMANDS.get(cmd)
        if c is None or c.direction == "K>T":
            raise RpcError("E_UNKNOWN_CMD")
        if not s.hello and cmd != "hello":
            raise RpcError("E_PROTO", detail="hello")
        if c.unlock is True and not s.unlocked:
            raise RpcError("E_LOCKED")
        st = self.state
        allowed = c.states
        if cmd == "ota.prepare" and self.ota and self.ota.state in ("waiting", "receiving"):
            allowed = allowed | {"ota"}
        if st not in allowed:
            raise RpcError("E_BUSY", state=st)
        if c.stream and st == "camera":
            raise RpcError("E_BUSY", state=st)
        h = getattr(self, "c_" + cmd.replace(".", "_"))
        try:
            return await h(msg)
        except SimError as e:
            raise RpcError(e.err, e.msg, **e.fields)

    # --- walidacja ------------------------------------------------------------
    @staticmethod
    def _str(m, k, maxb, minb=0, required=True) -> str | None:
        v = m.get(k)
        if v is None and not required:
            return None
        if not isinstance(v, str) or not (minb <= len(v.encode()) <= maxb):
            raise RpcError("E_BAD_REQ", field=k)
        return v

    @staticmethod
    def _int(m, k, lo, hi, required=True, default=None) -> int | None:
        v = m.get(k, default)
        if v is None and not required:
            return None
        if not isinstance(v, int) or isinstance(v, bool) or not lo <= v <= hi:
            raise RpcError("E_BAD_REQ", field=k)
        return v

    # === 9.1 Sesja ============================================================
    async def c_hello(self, m):
        s = self.sess
        p = self._int(m, "p", 0, 0x7FFFFFFF)
        pm = self._int(m, "pm", 0, 0x7FFFFFFF)
        mtu = self._int(m, "mtu", 23, 517)
        if negotiate(p, pm, fr.PROTO_P, fr.PROTO_PM) is None:
            raise RpcError("E_PROTO", detail="version", p=fr.PROTO_P, pm=fr.PROTO_PM)
        eff = min(mtu, self.faults.mtu_cap or 517, s.mtu if s.mtu > 23 else 517)
        if eff < fr.MIN_MTU:
            raise RpcError("E_PROTO", detail="mtu")
        for k in ("app", "phone", "os"):
            self._str(m, k, 24, 0, required=(k == "app"))
        net = m.get("net") or {}
        if not isinstance(net, dict):
            raise RpcError("E_BAD_REQ", field="net")
        t = m.get("time")
        if isinstance(t, int) and not isinstance(t, bool) and t > 0 and self.time_offset is None:
            self.time_offset = t - int(time.time())   # „settimeofday” tylko dla event_log
        s.hello, s.unlocked = True, False
        s.app, s.phone = m.get("app", ""), m.get("phone", "") or ""
        s.mtu = eff
        s.ep.mtu = eff
        s.net_online, s.net_kind = bool(net.get("online")), str(net.get("kind", "none"))
        for b in self.bonds:
            if b["id"] == s.bond:
                b["name"] = s.phone[:24]
                b["lastSeen"] = int(time.time())
        if self.ota and self.ota.state == "waiting":
            self._state = "ota"

        async def after():
            if self._state == "menu" and self.queue and s.net_online:
                asyncio.ensure_future(self._queue_prompt())
        return ({"p": fr.PROTO_P, "pm": fr.PROTO_PM, "fw": self.fw, "dev": self.cfg["deviceId"],
                 "name": self.name, "hw": "s3", "caps": CAPS, "maxMsg": fr.DEFAULT_MAX_MSG,
                 "block": fr.DEFAULT_BLOCK, "rxWindow": self.faults.window or fr.DEFAULT_CALC_RX_WINDOW,
                 "locked": True, "state": self.state, "bondId": s.bond}, after)

    async def c_ping(self, m):
        t = int(time.time()) + self.time_offset if self.time_offset is not None else 0
        return {"time": t, "upS": self.up_s()}

    def check_code(self, code: Any) -> None:
        """Porównanie kodu AI w stałym czasie z limitem prób (7.3)."""
        now = self.clock()
        if now < self.lock_until:
            raise RpcError("E_AUTH_LOCKOUT", retryAfterMs=int((self.lock_until - now) * 1000))
        if not isinstance(code, str) or not CODE_RE.match(code):
            raise RpcError("E_BAD_REQ", field="code")
        if hmac.compare_digest(code.encode(), self.ai_code.encode()):
            self.auth_fail, self.lock_dur = 0, 0
            return
        self.auth_fail += 1
        self._ev("ble auth fail")
        if self.lock_dur:
            self.lock_dur = min(self.lock_dur * 2, 3600)
            self.lock_until = now + self.lock_dur
            raise RpcError("E_AUTH", left=0)
        if self.auth_fail >= 5:
            self.lock_dur = 60
            self.lock_until = now + 60
            raise RpcError("E_AUTH", left=0)
        raise RpcError("E_AUTH", left=5 - self.auth_fail)

    def keypad_code_ok(self):
        """Poprawny kod wpisany na klawiaturze zeruje licznik (7.3)."""
        self.auth_fail, self.lock_dur, self.lock_until = 0, 0, 0.0

    async def c_auth_unlock(self, m):
        if not isinstance(m.get("code"), str):
            raise RpcError("E_BAD_REQ", field="code")
        self.check_code(m["code"])
        self.sess.unlocked = True
        return {"locked": False}

    async def c_auth_lock(self, m):
        self.sess.unlocked = False
        return {"locked": True}

    async def c_bye(self, m):
        async def after():
            await asyncio.sleep(0.2)
            await self.disconnect()
        return {}, after

    # === 9.2 Status i konto ===================================================
    async def c_status_get(self, m):
        r = {"fw": self.fw, "otaChannel": "beta" if self.settings["otaBeta"] else "stable",
             "state": self.state, "upS": self.up_s(), "bat": self.bat(),
             "queue": {"count": len(self.queue), "max": OQ_MAX}}
        if self.sess.unlocked:
            w = {"saved": len(self.wifi_saved), "connected": self.wifi_online}
            if self.wifi_online and self.wifi_saved:
                w["ssid"] = self.wifi_saved[0]["ssid"]
                w["rssi"] = -55
            r["wifi"] = w
            r["account"] = self.account
        return r

    async def c_account_refresh(self, m):
        res = await self.http("GET", "/api/device/account-status")
        self._raise_http(res)
        j = self._json(res)
        a = {"paired": bool(j.get("paired")), "at": self.up_s()}
        if j.get("userEmail"):
            a["email"] = j["userEmail"]
        lic = j.get("license") or {}
        if lic:
            a["licenseStatus"] = lic.get("status")
            a["daysLeft"] = lic.get("daysLeft", -1)
        self.account = a
        return {"account": a}

    async def c_fw_info(self, m):
        return {"version": self.fw, "otaChannel": "beta" if self.settings["otaBeta"] else "stable",
                "partition": self.cfg["partition"], "pendingValidation": self.pending_validation,
                "idf": self.cfg["idf"]}

    # === 9.3 Ustawienia =======================================================
    async def c_settings_get(self, m):
        return {"values": dict(self.settings),
                "langs": [{"i": i, "code": c, "name": n} for i, c, n in LANGS]}

    async def c_settings_set(self, m):
        vals = m.get("values")
        if not isinstance(vals, dict):
            raise RpcError("E_BAD_REQ", field="values")
        new = dict(self.settings)
        for k, v in vals.items():          # walidacja całości przed zapisem
            spec = SETTINGS_FIELDS.get(k)
            if spec is None:
                raise RpcError("E_BAD_REQ", field=k)
            if spec == "bool":
                if not isinstance(v, bool):
                    raise RpcError("E_BAD_REQ", field=k)
            elif not isinstance(v, int) or isinstance(v, bool) or not spec[0] <= v <= spec[1]:
                raise RpcError("E_BAD_REQ", field=k)
            new[k] = v
        self.settings = new
        return {"values": dict(self.settings)}

    async def c_ble_get(self, m):
        return {"mode": self.ble_mode, "netPref": self.net_pref}

    async def c_ble_set(self, m):
        mode, pref = m.get("mode"), m.get("netPref")
        if mode is not None and mode not in BLE_MODES:
            raise RpcError("E_BAD_REQ", field="mode")
        if pref is not None and pref not in NET_PREFS:
            raise RpcError("E_BAD_REQ", field="netPref")
        if pref is not None:
            self.net_pref = pref
        after = None
        if mode is not None:
            self.ble_mode = mode
            if mode == "off":
                async def after():
                    self.host.set_adv("off")
                    await self._bye_and_disconnect("off")
        return {"mode": self.ble_mode, "netPref": self.net_pref}, after

    # === 9.4 Kod AI i panic ===================================================
    async def c_sec_setAiCode(self, m):
        new = m.get("new")
        if not isinstance(m.get("current"), str):
            raise RpcError("E_BAD_REQ", field="current")
        if not isinstance(new, str) or not CODE_RE.match(new):
            raise RpcError("E_BAD_REQ", field="new")
        self.check_code(m["current"])
        async with self._keepalive():
            for _ in range(3):
                a = await self.ui.enter_code("Telefon zmienia kod AI — wpisz NOWY kod i naciśnij =", hint=new)
                if a == TIMEOUT:
                    raise RpcError("E_TIMEOUT")
                if a == CANCEL:
                    raise RpcError("E_CANCELLED")
                if a == new:
                    self.ai_code = new
                    self.keypad_code_ok()
                    return {}
                self.ui.show("Kody się różnią")
        raise RpcError("E_CANCELLED")

    async def c_sec_setPanicKey(self, m):
        key = m.get("key")
        if not isinstance(m.get("current"), str):
            raise RpcError("E_BAD_REQ", field="current")
        if key not in PANIC_KEYS:
            raise RpcError("E_BAD_REQ", field="key")
        self.check_code(m["current"])
        async with self._keepalive():
            for _ in range(3):
                a = await self.ui.press_key(f"Naciśnij nowy klawisz panic: [{key}]", hint=key)
                if a == TIMEOUT:
                    raise RpcError("E_TIMEOUT")
                if a == CANCEL:
                    raise RpcError("E_CANCELLED")
                if a == key:
                    self.panic_key = key
                    return {}
        raise RpcError("E_CANCELLED")

    # === 9.5 Wi-Fi =============================================================
    async def c_wifi_list(self, m):
        return {"nets": [{"idx": i, "ssid": n["ssid"]} for i, n in enumerate(self.wifi_saved)], "max": 8}

    async def c_wifi_add(self, m):
        ssid = self._str(m, "ssid", 32, 1)
        pw = m.get("pass", "")
        if not isinstance(pw, str) or not (
                pw == "" or (8 <= len(pw) <= 63 and pw.isascii())
                or (len(pw) == 64 and all(ch in "0123456789abcdefABCDEF" for ch in pw))):
            raise RpcError("E_BAD_REQ", field="pass")
        test = m.get("test", False)
        if not isinstance(test, bool):
            raise RpcError("E_BAD_REQ", field="test")
        self.wifi_saved = [n for n in self.wifi_saved if n["ssid"] != ssid]
        self.wifi_saved.insert(0, {"ssid": ssid, "pass": pw})
        del self.wifi_saved[8:]
        r = {"idx": 0, "count": len(self.wifi_saved)}
        if test:
            await asyncio.sleep(0.2)
            ok = any(a["ssid"] == ssid for a in self.wifi_scan_list)
            r["connected"] = ok
            if not ok:
                r["reason"] = 201   # WIFI_REASON_NO_AP_FOUND
        return r

    async def c_wifi_forget(self, m):
        idx = self._int(m, "idx", 0, 0x7FFFFFFF)
        if idx >= len(self.wifi_saved):
            raise RpcError("E_NOT_FOUND")
        del self.wifi_saved[idx]
        return {"count": len(self.wifi_saved)}

    async def c_wifi_scan(self, m):
        mx = self._int(m, "max", 1, 20, required=False, default=20)
        await asyncio.sleep(0.1)
        best: dict[str, dict] = {}
        for a in self.wifi_scan_list:
            if a["ssid"] not in best or a["rssi"] > best[a["ssid"]]["rssi"]:
                best[a["ssid"]] = a
        saved = {n["ssid"] for n in self.wifi_saved}
        aps = sorted(best.values(), key=lambda a: -a["rssi"])[:mx]
        return {"aps": [{"ssid": a["ssid"], "rssi": a["rssi"], "auth": a["auth"], "ch": a["ch"],
                         "saved": a["ssid"] in saved} for a in aps]}

    # === 9.6 Bondy ===============================================================
    async def c_bonds_list(self, m):
        return {"bonds": [{"id": b["id"], "name": b.get("name", ""), "self": b["id"] == self.sess.bond,
                           "lastSeen": int(b.get("lastSeen", 0))} for b in self.bonds], "max": 3}

    async def c_bonds_remove(self, m):
        bid = m.get("id")
        b = next((x for x in self.bonds if x["id"] == bid), None)
        if b is None:
            raise RpcError("E_NOT_FOUND")
        self.bonds.remove(b)
        if hasattr(self.host, "remove_bond"):
            await self.host.remove_bond(b.get("addr", ""))
        if bid == self.sess.bond:
            async def after():
                await self._bye_and_disconnect("bond_removed", 0.05)
            return {}, after
        return {}

    # === 9.7 Historia, notatki, sprawdziany, kolejka, diag ===================
    def _blob(self, data: bytes, ctype: str):
        ep = self.sess.ep
        if len(ep.tx) + len(ep.rx) >= 4:
            raise RpcError("E_LIMIT", max=4)
        chan = self._alloc_chan()
        tx = TxStream(chan, 1, window=fr.DEFAULT_PHONE_WINDOW, block=fr.DEFAULT_BLOCK,
                      data=data, eof=True)

        def after():
            fut = ep.add_tx(tx)
            fut.add_done_callback(lambda f: (not f.cancelled() and f.exception() is None) and ep.close_stream(chan))
        return {"blob": {"chan": chan, "size": len(data), "crc32": fr.crc32(data), "ctype": ctype}}, after

    async def c_hist_list(self, m):
        items = []
        for i, h in enumerate(self.history):
            q, a = h.get("q", ""), h.get("a", "")
            items.append({"idx": i, "q": utf8_trunc(q, 80), "qLen": len(q.encode()), "aLen": len(a.encode()),
                          "upS": int(h.get("upS", 0))})
        return {"items": items, "max": 5}

    async def c_hist_get(self, m):
        idx = self._int(m, "idx", 0, 0x7FFFFFFF)
        if idx >= len(self.history):
            raise RpcError("E_NOT_FOUND")
        h = self.history[idx]
        data = encode_json({"q": h.get("q", ""), "a": h.get("a", ""), "upS": int(h.get("upS", 0))})
        return self._blob(data, "application/json")

    def _notes_bytes(self) -> int:
        return len(encode_json(self.notes)) if self.notes else 2  # type: ignore[arg-type]

    async def c_notes_list(self, m):
        return {"notes": [{"idx": i, "i": n.get("i"), "t": n.get("t", ""), "cLen": utf16_len(n.get("c", ""))}
                          for i, n in enumerate(self.notes)],
                "bytes": self._notes_bytes(), "maxBytes": NOTES_MAX_BYTES, "max": 50, "claimed": self.claimed}

    async def c_notes_get(self, m):
        idx = self._int(m, "idx", 0, 0x7FFFFFFF)
        if idx >= len(self.notes):
            raise RpcError("E_NOT_FOUND")
        n = self.notes[idx]
        return {"idx": idx, "i": n.get("i"), "t": n.get("t", ""), "c": n.get("c", "")}

    async def _notes_sync(self) -> int:
        res = await self.http("GET", "/api/device/notes")
        self._raise_http(res)
        j = self._json(res)
        if j.get("userClaimed") is False:
            self.claimed = False          # fw >= 3.0.0: NIE nadpisuj lokalnego pliku
            return len(self.notes)
        self.claimed = True
        self.notes = [{"t": n.get("title", ""), "c": n.get("content", ""), "i": n.get("id")}
                      for n in j.get("notes", [])]
        return len(self.notes)

    async def c_notes_sync(self, m):
        n = await self._notes_sync()
        return {"count": n, "claimed": self.claimed}

    async def c_notes_put(self, m):
        nid = m.get("i")
        if nid is not None and not isinstance(nid, str):
            raise RpcError("E_BAD_REQ", field="i")
        t, c = m.get("t"), m.get("c")
        if not isinstance(t, str) or utf16_len(t) > 60:
            raise RpcError("E_BAD_REQ", field="t")
        if not isinstance(c, str) or utf16_len(c) > 4000:
            raise RpcError("E_BAD_REQ", field="c")
        body = {"title": t, "content": c} if nid is None else {"id": nid, "title": t, "content": c}
        res = await self.http("POST" if nid is None else "PUT", "/api/device/notes",
                              body=json.dumps(body, ensure_ascii=False).encode(), ctype="application/json")
        if res.status == 409:
            return self._notes_local_put(m, t, c)
        if res.status == 400:
            raise RpcError("E_LIMIT", self._json(res).get("error", ""), max=50)
        if res.status == 404:
            raise RpcError("E_NOT_FOUND")
        self._raise_http(res)
        new_id = (self._json(res).get("note") or {}).get("id", nid)
        await self._notes_sync()
        return {"i": new_id, "mode": "server"}

    def _notes_local_put(self, m, t, c):
        self.claimed = False
        notes = [dict(x) for x in self.notes]
        idx = m.get("idx")   # rozszerzenie symulatora: edycja lokalnej notatki po idx
        if isinstance(idx, int) and not isinstance(idx, bool):
            if not 0 <= idx < len(notes):
                raise RpcError("E_NOT_FOUND")
            notes[idx].update({"t": t, "c": c})
        else:
            if len(notes) >= 50:
                raise RpcError("E_LIMIT", max=50)
            notes.append({"t": t, "c": c})
        if len(encode_json(notes)) > NOTES_MAX_BYTES:  # type: ignore[arg-type]
            raise RpcError("E_LIMIT", max=NOTES_MAX_BYTES)
        self.notes = notes
        return {"i": None, "mode": "local"}

    async def c_notes_delete(self, m):
        nid = m.get("i")
        if isinstance(nid, str):
            res = await self.http("DELETE", f"/api/device/notes?id={nid}")
            if res.status == 409:
                raise RpcError("E_NOT_CLAIMED")
            if res.status == 404:
                raise RpcError("E_NOT_FOUND")
            self._raise_http(res)
            await self._notes_sync()
            return {"mode": "server"}
        idx = self._int(m, "idx", 0, 0x7FFFFFFF)
        if self.claimed:
            raise RpcError("E_BAD_REQ", field="i")
        if idx >= len(self.notes):
            raise RpcError("E_NOT_FOUND")
        del self.notes[idx]
        return {"mode": "local"}

    async def c_tests_list(self, m):
        return {"tests": [{"idx": i, "t": x.get("t", ""), "cLen": utf16_len(x.get("c", ""))}
                          for i, x in enumerate(self.tests)]}

    async def c_tests_get(self, m):
        idx = self._int(m, "idx", 0, 0x7FFFFFFF)
        if idx >= len(self.tests):
            raise RpcError("E_NOT_FOUND")
        x = self.tests[idx]
        return self._blob(encode_json({"t": x.get("t", ""), "c": x.get("c", "")}), "application/json")

    async def c_tests_sync(self, m):
        res = await self.http("GET", "/api/device/tests")
        self._raise_http(res)
        j = self._json(res)
        if j.get("userClaimed") is not False:
            self.tests = [{"t": x.get("title", ""), "c": x.get("content", "")} for x in j.get("tests", [])]
        return {"count": len(self.tests)}

    async def c_queue_list(self, m):
        return {"count": len(self.queue), "max": OQ_MAX,
                "items": [{"idx": i, "type": q["type"], "attempts": q["attempts"], "size": q["size"]}
                          for i, q in enumerate(self.queue)]}

    async def c_queue_flush(self, m):
        if not self.queue:
            return {"started": True}
        if not (self.sess.net_online or self.wifi_online):
            raise RpcError("E_NET", detail="offline")
        asyncio.ensure_future(self._queue_prompt(force=True))
        return {"started": True}

    async def c_diag_evlog(self, m):
        if not self.evlog:
            raise RpcError("E_NOT_FOUND")
        return self._blob(("\n".join(self.evlog) + "\n").encode(), "text/plain")

    # === 9.8 Firmware ============================================================
    async def c_fw_ticket(self, m):
        ch = "beta" if self.settings["otaBeta"] else "stable"
        res = await self.http("POST", "/api/device/firmware/ticket", body=b"",
                              extra={"x-fw-channel": ch})
        self._raise_http(res)
        j = self._json(res)
        out = {k: j.get(k) for k in ("version", "channel", "downgrade", "notes", "size", "sha256",
                                     "sig", "url", "expiresAt")}
        try:
            newer = j["version"] != self.fw and (parse_version(j["version"]) > parse_version(self.fw)
                                                 or bool(j.get("downgrade")))
        except (KeyError, ValueError):
            newer = False
        out["newer"] = newer
        return out

    def _ota_gate(self):
        b = self.bat()
        if not (b["mv"] >= 3700 or b["charging"] or b["usb"]):
            raise RpcError("E_BATTERY", mv=b["mv"], minMv=3700)

    async def c_ota_prepare(self, m):
        s = self.sess
        version, size, sha, sig = m.get("version"), m.get("size"), m.get("sha256"), m.get("sig")
        channel, downgrade = m.get("channel", "stable"), m.get("downgrade", False)
        o = self.ota
        if o and o.state in ("waiting", "receiving"):     # wznowienie (11.4)
            if (sha, size, version) != (o.sha256, o.size, o.version):
                raise RpcError("E_BUSY", state="ota")
            if o.wait_task:
                o.wait_task.cancel()
            o.gen += 1
            o.state = "receiving"
            o.dropped = False
            self._ota_attach(o)
            return {"chan": o.chan, "gen": o.gen, "offset": o.written, "block": fr.DEFAULT_BLOCK,
                    "window": self.faults.window or fr.DEFAULT_CALC_RX_WINDOW}
        if self.state not in ("menu", "phone"):
            raise RpcError("E_BUSY", state=self.state)
        self._ota_gate()
        if not isinstance(size, int) or isinstance(size, bool) or not (img.MIN_SIZE < size <= img.MAX_SIZE):
            raise RpcError("E_IMAGE", detail="size")
        if not isinstance(sig, str) or not sig:
            raise RpcError("E_SIG")
        try:
            if len(base64.b64decode(sig, validate=True)) > 128:
                raise ValueError
        except (ValueError, binascii.Error):
            raise RpcError("E_SIG")
        if not isinstance(version, str):
            raise RpcError("E_BAD_REQ", field="version")
        try:
            nv, cv = parse_version(version), parse_version(self.fw)
        except ValueError:
            raise RpcError("E_BAD_REQ", field="version")
        if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", sha):
            raise RpcError("E_BAD_REQ", field="sha256")
        if not isinstance(downgrade, bool):
            raise RpcError("E_BAD_REQ", field="downgrade")
        if nv == cv or (nv < cv and not downgrade):
            raise RpcError("E_VERSION", current=self.fw)
        async with self._keepalive():
            a = await self.ui.confirm("Aktualizacja z telefonu", [f"v{self.fw} > v{version}", "[OK] Instaluj  [C/CE] Anuluj"])
            if a == OK and nv < cv:
                extra = ["kontynuować?"] + (["Ta wersja nie obsługuje telefonu"] if nv < (3, 0, 0) else [])
                a = await self.ui.confirm(f"STARSZA WERSJA v{version}", extra)
        if a == TIMEOUT:
            raise RpcError("E_TIMEOUT")
        if a != OK:
            raise RpcError("E_CANCELLED")
        o = OtaSession(version, size, sha.lower(), sig, channel, downgrade)
        o.chan, o.gen = self._alloc_chan(), 1
        self.ota = o
        self._state = "ota"
        self._ota_attach(o)
        asyncio.ensure_future(self._evt("state", state="ota"))
        return {"chan": o.chan, "gen": o.gen, "offset": 0, "block": fr.DEFAULT_BLOCK,
                "window": self.faults.window or fr.DEFAULT_CALC_RX_WINDOW}

    def _ota_attach(self, o: OtaSession):
        ep = self.sess.ep
        rx = RxStream(o.chan, o.gen, window=self.faults.window or fr.DEFAULT_CALC_RX_WINDOW,
                      sink=lambda d: self._ota_write(o, d), start=o.written)
        if self.faults.nak_rate:
            rx.force_nak = lambda: self.faults.rng.random() < self.faults.nak_rate
        done = ep.add_rx(rx)
        done.add_done_callback(lambda f: (not f.cancelled() and f.exception() is None) and setattr(o, "complete", True))

    async def _ota_write(self, o: OtaSession, data: bytes):
        if o.written == 0:
            d = img.check_first_block(data, o.version)
            if d:
                self.ota = None
                self._state = "menu"
                raise SimError("E_IMAGE", detail=d)
        if o.written + len(data) > o.size:
            self.ota = None
            self._state = "menu"
            raise SimError("E_IMAGE", detail="size")
        if self.faults.slow_flash_ms:
            await asyncio.sleep(self.faults.slow_flash_ms / 1000)
        o.data += data
        o.sha.update(data)
        o.written += len(data)
        spec = self.faults.drop_spec()
        if spec and spec[0] == "ota" and not o.dropped and o.gen == 1:
            lim = spec[1] * o.size if spec[1] > 0 else -spec[1]
            if o.written >= lim:
                o.dropped = True
                asyncio.ensure_future(self.disconnect())

    async def _ota_wait(self, o: OtaSession):
        await asyncio.sleep(self.ota_wait_s)
        if self.ota is o and o.state == "waiting":
            self._ota_abort("timeout")

    def _ota_abort(self, why: str):
        if self.ota and self.ota.wait_task:
            self.ota.wait_task.cancel()
        self.ota = None
        if self._state == "ota":
            self._state = "menu"
        self._ev(f"ota ble abort: {why}")

    async def c_ota_status(self, m):
        o = self.ota
        if not o:
            return {"state": "idle", "written": 0, "size": 0, "version": ""}
        st = o.state
        return {"state": st, "written": o.written, "size": o.size, "version": o.version}

    async def c_ota_commit(self, m):
        o = self.ota
        if not o:
            raise RpcError("E_IMAGE", detail="no_session")
        self._ota_gate()
        o.state = "verifying"
        if o.written != o.size:
            self._ota_abort("size")
            raise RpcError("E_IMAGE", detail="size")
        if o.sha.hexdigest() != o.sha256:
            self._ota_abort("hash")
            raise RpcError("E_HASH")
        if not img.verify_digest(o.sha.digest(), o.sig, self.pub):
            self._ota_abort("sig")
            raise RpcError("E_SIG")
        o.state = "done"

        async def reboot():
            await self._evt("bye", reason="reboot")
            await asyncio.sleep(0.1)
            await self.disconnect()
            await asyncio.sleep(self.reboot_delay)
            self.fw = o.version
            self.pending_validation = True
            self.ota = None
            self._state = "menu"
            self.host.set_adv("reconnect")

        def after():   # osobne zadanie — worker sesji ginie razem z połączeniem
            asyncio.ensure_future(reboot())
        return {"rebootInMs": 1500}, after

    async def c_ota_abort(self, m):
        if self.ota:
            ch = self.ota.chan
            self._ota_abort("user")
            if ch in self.sess.ep.rx:
                await self.sess.ep.rst(ch, "E_CANCELLED")
        return {}

    def _on_rst(self, chan: int, obj: dict):
        if self.ota and self.ota.chan == chan and obj.get("detail") != "disconnected":
            self._ota_abort("rst " + str(obj.get("err")))

    # === Tunel i HTTP (3, 10) ================================================
    def _count_tunnel(self, n: int):
        self._tun_bytes += n
        spec = self.faults.drop_spec()
        if spec and spec[0] == "tun" and not self._dropped_tun and spec[1] < 0 and self._tun_bytes >= -spec[1]:
            self._dropped_tun = True
            asyncio.ensure_future(self.disconnect())

    def phone_ready(self) -> bool:
        s = self.sess
        return bool(s and s.hello and s.net_online and not s.ep.closed)

    async def open_tunnel(self, host: str, port: int) -> TunnelChannel:
        s = self.sess
        if not self.phone_ready():
            raise ConnectionError("telefon niegotowy")
        ep = s.ep
        chan = self._alloc_chan()
        tun = TunnelChannel(self, ep, chan)
        win = self.faults.window or fr.DEFAULT_CALC_RX_WINDOW
        rx = RxStream(chan, 1, window=win, sink=tun._sink)
        done = ep.add_rx(rx)

        def _rx_done(f):
            if f.cancelled():
                tun.q.put_nowait(ConnectionError("tunel przerwany"))
            elif f.exception() is not None:
                tun.q.put_nowait(ConnectionError(str(f.exception())))
            else:
                tun.q.put_nowait(b"")
        done.add_done_callback(_rx_done)
        try:
            r = await ep.call("tun.open", timeout=15.0, chan=chan, host=host, port=port,
                              window=win, connectMs=12000)
        except RpcError as e:
            ep.close_stream(chan)
            raise ConnectionError(f"tun.open: {e.err}") from None
        tun.tx = TxStream(chan, 1, window=int(r.get("window", fr.DEFAULT_PHONE_WINDOW)), block=fr.DEFAULT_BLOCK)
        ep.add_tx(tun.tx)
        s.tunnels += 1
        return tun

    def _headers(self, transport: str, rid: str | None = None) -> dict:
        h = {"x-api-key": self.cfg["apiKey"], "x-device-id": self.cfg["deviceId"], "x-fw-version": self.fw}
        if self.cfg.get("licenseKey"):
            h["x-license-key"] = self.cfg["licenseKey"]
        h["x-device-token"] = self.cfg["deviceToken"]
        if rid:
            h["x-request-id"] = rid
        if transport == "ble":
            h["x-transport"] = "ble"
            h["x-relay-app"] = (self.sess.app if self.sess else "")[:32]
        return h

    async def _connect(self, transport: str) -> Channel:
        host, port = self.cfg["server"]["host"], int(self.cfg["server"]["port"])
        if transport == "wifi":
            h, p = self.server_addr or (host, port)
            raw: Channel = await TcpChannel.connect(h, p)
        else:
            raw = await self.open_tunnel(host, port)
        tls = TlsChannel(raw, self.ssl_ctx, host)
        try:
            await asyncio.wait_for(tls.handshake(), 12.0)
        except Exception:
            with contextlib.suppress(Exception):
                await raw.abort()
            raise
        return tls

    def pick_transport(self) -> str | None:
        if self.wifi_online:
            return "wifi"
        if self.phone_ready():
            return "ble"
        return None

    async def http(self, method: str, path: str, body: bytes = b"", ctype: str | None = None,
                   extra: dict | None = None, transport: str | None = None, rid: str | None = None,
                   on_text=None) -> HttpResult:
        transport = transport or self.pick_transport()
        if transport is None:
            raise RpcError("E_NET", detail="offline")
        h = self._headers(transport, rid)
        if ctype:
            h["Content-Type"] = ctype
        if extra:
            h.update(extra)
        tries = 2
        last = HttpResult(-1, error="connect")
        for _ in range(tries):     # do 2 prób połączenia, ten sam host (3.2 p. 4)
            try:
                ch = await self._connect(transport)
            except Exception as e:
                last = HttpResult(-1, error=f"connect: {e}")
                continue
            try:
                ka = self._keepalive() if transport == "ble" else contextlib.nullcontext()
                async with ka:     # evt keepalive co 5 s przy otwartym tunelu (6.6)
                    res = await http_exchange(ch, method, self.cfg["server"]["host"], path, h, body,
                                              on_text=on_text)
            except Exception as e:
                res = HttpResult(-1, error=f"io: {e}")
            with contextlib.suppress(Exception):
                await ch.close()
            if res.status == 200 and path.startswith("/api/") and transport in ("wifi", "ble"):
                self.pending_validation = False   # otaConfirmServerOk() (3.2 p. 5, 11.5)
            return res
        return last

    @staticmethod
    def _json(res: HttpResult) -> dict:
        try:
            return json.loads(res.body.strip() or b"{}")
        except Exception:
            return {}

    def _raise_http(self, res: HttpResult):
        if res.status < 0:
            raise RpcError("E_NET", detail="timeout" if "timeout" in res.error else "reset")
        if res.status != 200:
            raise RpcError("E_SERVER", http=res.status, msg=str(self._json(res).get("error", ""))[:63])

    # === Rozwiązywanie zadania (3.1, 10) ======================================
    async def choose_net(self) -> str | None:
        """_solEnsureNet (10.2): 'wifi' / 'ble' / None (do kolejki)."""
        pref = self.net_pref
        if pref == "phone" and self.phone_ready():
            return "ble"
        if self.wifi_online and self.wifi_saved:
            return "wifi"
        if pref == "wifi":
            return None
        if not self.sess or not self.sess.hello:
            return None                       # „Czekam na telefon…” — w symulatorze od razu kolejka
        if not self.sess.net_online:
            self.ui.show("Telefon bez internetu")
            return None
        if pref == "auto":
            return "ble"
        async with self._keepalive():
            a = await self.ui.confirm("Brak Wi-Fi", ["Wysłać przez telefon?", self.sess.phone])
        return "ble" if a == OK else None

    async def solve(self, text: str | None = None, photo: bytes | None = None,
                    queued: dict | None = None, transport: str | None = None) -> dict:
        """Ścieżka kalkulatora: evt solve, tun.open, TLS, POST /api/device/solve, RETRY/FATAL, kolejka."""
        item = queued or {"rid": secrets.token_hex(8), "type": "photo" if photo else "text",
                          "text": text, "photo": photo, "attempts": 0,
                          "size": len(photo) if photo else len((text or "").encode())}
        rid = item["rid"]
        prev = self._state
        await self.set_state("solve")
        try:
            tr = transport or await self.choose_net()
            if tr is None:
                return await self._enqueue(item, "offline")
            await self._evt("solve", phase="connecting", transport=tr, rid=rid)
            if item["type"] == "photo":
                bnd = "KalkMateB"
                body = (f"--{bnd}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"photo.jpg\"\r\n"
                        f"Content-Type: image/jpeg\r\n\r\n").encode() + item["photo"] + f"\r\n--{bnd}--\r\n".encode()
                ctype = f"multipart/form-data; boundary={bnd}"
            else:
                body = json.dumps({"mode": "text", "text": item["text"]}, ensure_ascii=False).encode()
                ctype = "application/json"
            extra = {"x-solve-mode": str(self.settings["solveMode"]),
                     "x-language": LANGS[self.settings["language"]][1], "x-resp-stream": "2"}
            eff = [None, "minimal", "low", "medium", "high"][self.settings["aiEffort"]]
            if eff:
                extra["x-ai-effort"] = eff
            await self._evt("solve", phase="sending", transport=tr, rid=rid, bytes=len(body))
            self.solve_text = ""

            def on_text(t):
                self.solve_text += t
            item["attempts"] += 1
            res = await self.http("POST", "/api/device/solve", body, ctype, extra, tr, rid, on_text)
            fj = res.final_json if res.final_json is not None else self._json(res)
            code = res.status
            if code == 200 and isinstance(fj.get("status"), int):
                code = fj["status"]
            solved = code == 200 and (res.streamed_text or fj.get("solution")) and not res.truncated
            if solved:
                self.history.insert(0, {"q": item.get("text") or "[Zdjecie]",
                                        "a": res.streamed_text or fj.get("solution", ""), "upS": self.up_s()})
                del self.history[5:]
                if queued in self.queue:
                    self.queue.remove(queued)
                await self._evt("solve", phase="done", transport=tr, rid=rid, http=200)
                return {"result": "ok", "transport": tr, "text": res.streamed_text or fj.get("solution")}
            retry = res.status <= 0 or code == 429 or code >= 500 or res.truncated
            if retry:
                return await self._enqueue(item, f"retry http={code}", tr)
            if queued in self.queue:
                self.queue.remove(queued)
            await self._evt("solve", phase="error", transport=tr, rid=rid, http=code)
            return {"result": "fatal", "http": code, "transport": tr}
        finally:
            if self._state == "solve":         # panic mógł już przełączyć na kalkulator
                await self.set_state(prev if prev != "solve" else "menu")

    async def _enqueue(self, item: dict, why: str, tr: str | None = None) -> dict:
        if item not in self.queue:
            if item["attempts"] >= OQ_MAX_ATTEMPTS:
                return {"result": "dropped", "why": why}
            if len(self.queue) >= OQ_MAX:
                await self._evt("solve", phase="error", transport=tr or "wifi", rid=item["rid"])
                return {"result": "queue_full", "why": why}
            self.queue.append(item)
        elif item["attempts"] >= OQ_MAX_ATTEMPTS:
            self.queue.remove(item)
            return {"result": "dropped", "why": why}
        await self._evt("solve", phase="queued", transport=tr or "wifi", rid=item["rid"])
        return {"result": "queued", "why": why, "rid": item["rid"]}

    async def _queue_prompt(self, force: bool = False):
        if not self.queue:
            return
        async with self._keepalive():
            a = await self.ui.confirm("Kolejka", [f"Wysłać {len(self.queue)} zaległych zadań przez telefon?"])
        if a != OK:
            return
        for it in list(self.queue):
            await self.solve(queued=it, transport="ble" if self.phone_ready() else ("wifi" if self.wifi_online else None))

    # === Panic, uśpienie ======================================================
    async def panic(self):
        """Panic: bye(panic) w <=20 ms, RST tuneli, przerwanie OTA, rozłączenie, advertising OFF."""
        s = self.sess
        if s:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(s.ep.event("bye", reason="panic"), 0.02)
            for ch in list(s.ep.tx.keys() | s.ep.rx.keys()):
                with contextlib.suppress(Exception):
                    await s.ep.rst(ch, "E_CANCELLED")
            s.unlocked = False
        if self.ota:
            self._ota_abort("panic")
        self.adv_blocked = True
        self._state = "calc"
        self.host.set_adv("off")
        await self.disconnect()

    def enter_ai_mode(self):
        """Wpisanie kodu AI na klawiaturze: menu, RECONNECT (o ile tryb BLE pozwala)."""
        self.keypad_code_ok()
        self.adv_blocked = False
        self._state = "menu"
        if self.ble_mode != "off" and self.bonds and not self.sess:
            self.host.set_adv("reconnect")
