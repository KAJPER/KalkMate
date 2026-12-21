"""Transporty bez radia: pętla w procesie (`LoopbackLink`) i „GATT przez TCP” (`TcpPeripheralServer`
+ `TcpCentral`). Odwzorowują semantykę GATT, której używa protokół: zapis bez odpowiedzi
(ograniczony do ATT_MTU-3), notyfikacje po subskrypcji, odczyt INFO wymuszający parowanie,
zapisy/notyfikacje odrzucane na łączu bez bondu (jak uprawnienia ENC+AUTHEN), jedno połączenie.

Protokół TCP (do testów międzyprocesowych, np. kmsim na jednym PC, kmctl na drugim):
  ramka = u8 op, u32 len (LE), body
  op 1 CONNECT  K<-T  JSON {"addr": "...", "mtu": 185}
  op 2 WRITE    K<-T  u8 char, dane
  op 3 NOTIFY   K->T  u8 char, dane
  op 4 READ     K<-T  u8 char
  op 5 READ_RSP K->T  u8 status (0 OK, 5 brak uwierzytelnienia), dane
  op 6 SUB      K<-T  u8 char
  op 7 PK_REQ   K->T  (kalkulator pokazuje kod; telefon ma go wpisać)
  op 8 PASSKEY  K<-T  u32 passkey
  op 9 DISC     obie strony
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import struct
from typing import Awaitable, Callable

from kmproto import frame as fr

CHARS = [fr.CTRL_RX, fr.CTRL_TX, fr.DATA_RX, fr.DATA_TX, fr.INFO]
WRITABLE = {fr.CTRL_RX, fr.DATA_RX}
NOTIFIABLE = {fr.CTRL_TX, fr.DATA_TX}


class PairingError(Exception):
    """Odczyt INFO bez bondu, a parowanie odrzucone/nieudane (iOS: Insufficient Authentication)."""


class LinkClosed(ConnectionError):
    pass


NotifyCb = Callable[[str, bytes], Awaitable[None]]


class LoopbackLink:
    """Jednocześnie host peryferium (dla SimDevice) i port centrali (dla PhoneClient)."""

    def __init__(self, dev, *, mtu: int = 185, addr: str = "F0:0D:00:00:00:01",
                 passkey_provider: Callable[[], Awaitable[int | None]] | None = None):
        self.dev, self.mtu, self.addr = dev, mtu, addr
        self.passkey_provider = passkey_provider
        self.connected = False
        self.encrypted = False
        self.adv = "off"
        self._subs: dict[str, NotifyCb] = {}
        self._to_dev: asyncio.Queue = asyncio.Queue()
        self._to_cen: asyncio.Queue = asyncio.Queue()
        self._tasks: list[asyncio.Task] = []
        self.on_disconnected: Callable[[], None] | None = None

    # --- strona centrali ------------------------------------------------
    async def connect(self):
        self.dev.host = self
        self.connected = True
        self.encrypted = self.dev.is_bonded(self.addr)
        self._to_dev, self._to_cen = asyncio.Queue(), asyncio.Queue()
        self._tasks = [asyncio.ensure_future(self._dev_loop()), asyncio.ensure_future(self._cen_loop())]
        self.dev.on_connect(self.addr, self.mtu)

    async def read(self, char: str) -> bytes:
        if not self.connected:
            raise LinkClosed()
        if char != fr.INFO:
            raise ValueError("odczyt tylko INFO")
        if not self.encrypted:
            pk = self.dev.pairing_request(self.addr)
            if pk is None:
                raise PairingError("parowanie odrzucone (kalkulator nie jest w trybie parowania)")
            entered = await self.passkey_provider() if self.passkey_provider else None
            ok = entered == pk
            self.dev.pairing_complete(self.addr, ok)
            if not ok:
                raise PairingError("zły kod parowania")
            self.encrypted = True
        return self.dev.info_bytes()

    async def subscribe(self, char: str, cb: NotifyCb):
        if char not in NOTIFIABLE:
            raise ValueError(char)
        self._subs[char] = cb
        if self.encrypted:
            self.dev.on_subscribe(char)

    async def write(self, char: str, data: bytes):
        if not self.connected:
            raise LinkClosed()
        if char not in WRITABLE:
            raise ValueError(char)
        if len(data) > self.mtu - 3:
            raise ValueError(f"zapis {len(data)} B > ATT_MTU-3")
        if self.encrypted:   # inaczej stos odrzuca (WWR — brak błędu u telefonu)
            self._to_dev.put_nowait((char, bytes(data)))

    async def close(self):
        await self.disconnect()

    # --- strona peryferium ---------------------------------------------
    async def notify(self, char: str, data: bytes):
        if not self.connected or not self.encrypted or char not in self._subs:
            return
        if len(data) > self.mtu - 3:
            raise ValueError(f"notyfikacja {len(data)} B > ATT_MTU-3")
        self._to_cen.put_nowait((char, bytes(data)))

    async def disconnect(self):
        if not self.connected:
            return
        # Notyfikacje już przekazane do stosu wychodzą przed rozłączeniem (jak LL_TERMINATE po flush).
        if asyncio.current_task() is not self._tasks[1]:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(self._to_cen.join(), 0.5)
        self.connected = False
        cur = asyncio.current_task()
        for t in self._tasks:
            if t is not cur:
                t.cancel()
        self.dev.on_disconnect()
        if self.on_disconnected:
            self.on_disconnected()

    def set_adv(self, mode: str):
        self.adv = mode

    async def _dev_loop(self):
        while True:
            char, data = await self._to_dev.get()
            await self.dev.on_write(char, data)

    async def _cen_loop(self):
        while True:
            char, data = await self._to_cen.get()
            try:
                cb = self._subs.get(char)
                if cb:
                    await cb(char, data)
            finally:
                self._to_cen.task_done()


# =============================== TCP ===========================================
_H = struct.Struct("<BI")


async def _send(w: asyncio.StreamWriter, op: int, body: bytes = b""):
    w.write(_H.pack(op, len(body)) + body)
    await w.drain()


async def _recv(r: asyncio.StreamReader) -> tuple[int, bytes]:
    h = await r.readexactly(_H.size)
    op, n = _H.unpack(h)
    return op, await r.readexactly(n) if n else b""


class _TcpHost:
    """Host peryferium dla jednego połączenia TCP."""

    def __init__(self, server: "TcpPeripheralServer", r, w):
        self.server, self.r, self.w = server, r, w
        self.dev = server.dev
        self.connected = False
        self.encrypted = False
        self.subs: set[str] = set()
        self.mtu = 23
        self.addr = ""
        self._pk: asyncio.Future | None = None
        self._wl = asyncio.Lock()

    async def _out(self, op, body=b""):
        async with self._wl:
            with contextlib.suppress(ConnectionError, RuntimeError):
                await _send(self.w, op, body)

    async def notify(self, char, data):
        if self.connected and self.encrypted and char in self.subs:
            await self._out(3, bytes([CHARS.index(char)]) + data)

    async def disconnect(self):
        if self.connected:
            self.connected = False
            await self._out(9)
            self.dev.on_disconnect()
            with contextlib.suppress(Exception):
                self.w.close()

    def set_adv(self, mode):
        self.server.adv = mode

    async def run(self):
        try:
            while True:
                op, body = await _recv(self.r)
                if op == 1:
                    j = json.loads(body)
                    self.addr, self.mtu = j["addr"], int(j.get("mtu", 185))
                    self.dev.host = self
                    self.connected = True
                    self.encrypted = self.dev.is_bonded(self.addr)
                    self.dev.on_connect(self.addr, self.mtu)
                elif op == 2 and self.connected:
                    char = CHARS[body[0]]
                    if self.encrypted and char in WRITABLE and len(body) - 1 <= self.mtu - 3:
                        await self.dev.on_write(char, body[1:])
                elif op == 4 and self.connected:
                    asyncio.ensure_future(self._read(CHARS[body[0]]))
                elif op == 6 and self.connected:
                    char = CHARS[body[0]]
                    self.subs.add(char)
                    if self.encrypted:
                        self.dev.on_subscribe(char)
                elif op == 8 and self._pk and not self._pk.done():
                    self._pk.set_result(struct.unpack("<I", body)[0])
                elif op == 9:
                    break
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            if self.connected:
                self.connected = False
                self.dev.on_disconnect()
            with contextlib.suppress(Exception):
                self.w.close()
            self.server.active = None

    async def _read(self, char):
        if char != fr.INFO:
            await self._out(5, b"\x01")
            return
        if not self.encrypted:
            pk = self.dev.pairing_request(self.addr)
            if pk is None:
                await self._out(5, b"\x05")
                return
            self._pk = asyncio.get_running_loop().create_future()
            await self._out(7)
            try:
                entered = await asyncio.wait_for(self._pk, 30)   # limit SMP 30 s
            except asyncio.TimeoutError:
                entered = None
            ok = entered == pk
            self.dev.pairing_complete(self.addr, ok)
            if not ok:
                await self._out(5, b"\x05")
                return
            self.encrypted = True
            for c in self.subs:
                self.dev.on_subscribe(c)
        await self._out(5, b"\x00" + self.dev.info_bytes())


class TcpPeripheralServer:
    def __init__(self, dev, host: str = "127.0.0.1", port: int = 7777):
        self.dev, self.host, self.port = dev, host, port
        self.active: _TcpHost | None = None
        self.adv = "off"
        self._srv: asyncio.base_events.Server | None = None

    async def start(self):
        self._srv = await asyncio.start_server(self._on_conn, self.host, self.port)
        self.port = self._srv.sockets[0].getsockname()[1]
        return self

    async def _on_conn(self, r, w):
        if self.active is not None:     # maks. 1 połączenie
            w.close()
            return
        h = _TcpHost(self, r, w)
        self.active = h
        await h.run()

    async def stop(self):
        if self.active:
            await self.active.disconnect()
        if self._srv:
            self._srv.close()
            await self._srv.wait_closed()


class TcpCentral:
    """Port centrali dla PhoneClient nad TCP (kmctl --target tcp:HOST:PORT)."""

    def __init__(self, host: str, port: int, *, mtu: int = 185, addr: str = "F0:0D:00:00:00:02",
                 passkey_provider: Callable[[], Awaitable[int | None]] | None = None):
        self.host, self.port, self.mtu, self.addr = host, port, mtu, addr
        self.passkey_provider = passkey_provider
        self._subs: dict[str, NotifyCb] = {}
        self._read_fut: asyncio.Future | None = None
        self.on_disconnected: Callable[[], None] | None = None
        self.connected = False

    async def connect(self):
        self.r, self.w = await asyncio.open_connection(self.host, self.port)
        await _send(self.w, 1, json.dumps({"addr": self.addr, "mtu": self.mtu}).encode())
        self.connected = True
        self._task = asyncio.ensure_future(self._loop())

    async def _loop(self):
        try:
            while True:
                op, body = await _recv(self.r)
                if op == 3:
                    cb = self._subs.get(CHARS[body[0]])
                    if cb:
                        await cb(CHARS[body[0]], body[1:])
                elif op == 5 and self._read_fut and not self._read_fut.done():
                    self._read_fut.set_result(body)
                elif op == 7:
                    pk = await self.passkey_provider() if self.passkey_provider else None
                    await _send(self.w, 8, struct.pack("<I", (pk or 0) & 0xFFFFFFFF))
                elif op == 9:
                    break
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            self.connected = False
            if self._read_fut and not self._read_fut.done():
                self._read_fut.set_exception(LinkClosed())
            if self.on_disconnected:
                self.on_disconnected()

    async def read(self, char: str) -> bytes:
        self._read_fut = asyncio.get_running_loop().create_future()
        await _send(self.w, 4, bytes([CHARS.index(char)]))
        body = await asyncio.wait_for(self._read_fut, 40)
        if body[0] != 0:
            raise PairingError(f"odczyt odrzucony (status {body[0]})")
        return body[1:]

    async def subscribe(self, char: str, cb: NotifyCb):
        self._subs[char] = cb
        await _send(self.w, 6, bytes([CHARS.index(char)]))

    async def write(self, char: str, data: bytes):
        if not self.connected:
            raise LinkClosed()
        if len(data) > self.mtu - 3:
            raise ValueError("zapis > ATT_MTU-3")
        await _send(self.w, 2, bytes([CHARS.index(char)]) + data)

    async def close(self):
        if self.connected:
            with contextlib.suppress(Exception):
                await _send(self.w, 9)
            self.w.close()
