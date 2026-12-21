"""Port centrali BLE przez `bleak` — test prawdziwego kalkulatora albo kmsim na drugim adapterze."""
from __future__ import annotations

import asyncio
import contextlib
import sys
from typing import Awaitable, Callable

from kmproto import frame as fr


async def scan(timeout: float = 8.0) -> list[tuple[str, str, int]]:
    """Skan w trybie PAIRING (kalkulator ogłasza UUID serwisu i nazwę)."""
    from bleak import BleakScanner
    found = await BleakScanner.discover(timeout=timeout, service_uuids=[fr.SERVICE], return_adv=True)
    return [(d.address, a.local_name or d.name or "?", a.rssi) for d, a in found.values()]


class BleakCentral:
    def __init__(self, address: str, *, adapter: str | None = None,
                 passkey_provider: Callable[[str], Awaitable[int | None]] | None = None):
        self.address = address
        self.adapter = adapter
        self.passkey_provider = passkey_provider
        self.client = None
        self.mtu = 23
        self.connected = False
        self.on_disconnected: Callable[[], None] | None = None
        self._q: asyncio.Queue = asyncio.Queue()
        self._subs: dict[str, Callable] = {}
        self._task: asyncio.Task | None = None

    async def connect(self):
        from bleak import BleakClient
        if sys.platform.startswith("linux"):
            from kmsim.bluez_agent import ask_passkey_stdin, register_agent
            with contextlib.suppress(Exception):   # agent KeyboardOnly: wpisanie kodu z OLED
                await register_agent("KeyboardOnly", on_request=self.passkey_provider or ask_passkey_stdin)
        kw = {"adapter": self.adapter} if self.adapter else {}
        self.client = BleakClient(self.address, disconnected_callback=self._down, **kw)
        await self.client.connect()
        backend = getattr(self.client, "_backend", None)
        if hasattr(backend, "_acquire_mtu"):       # BlueZ: MTU znane po AcquireWrite
            with contextlib.suppress(Exception):
                await backend._acquire_mtu()
        self.mtu = self.client.mtu_size
        self.connected = True
        self._task = asyncio.ensure_future(self._pump())

    def _down(self, _client):
        self.connected = False
        if self.on_disconnected:
            self.on_disconnected()

    async def _pump(self):
        # jedna kolejka dla obu charakterystyk = zachowana kolejność notyfikacji (RESP przed DATA)
        while True:
            char, data = await self._q.get()
            cb = self._subs.get(char)
            if cb:
                await cb(char, data)

    async def read(self, char: str) -> bytes:
        return bytes(await self.client.read_gatt_char(char))   # INFO -> parowanie

    async def subscribe(self, char: str, cb):
        self._subs[char] = cb
        await self.client.start_notify(char, lambda _c, d: self._q.put_nowait((char, bytes(d))))

    async def write(self, char: str, data: bytes):
        if len(data) > self.mtu - 3:
            raise ValueError("zapis > ATT_MTU-3")
        await self.client.write_gatt_char(char, data, response=False)

    async def close(self):
        if self._task:
            self._task.cancel()
        if self.client:
            with contextlib.suppress(Exception):
                await self.client.disconnect()
