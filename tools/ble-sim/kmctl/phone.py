"""PhoneClient — strona telefonu (central) protokołu: hello, unlock, komendy, bloby, OTA, tunel.

Działa nad dowolnym portem centrali: LoopbackLink (w procesie), TcpCentral, BleakCentral.
Jest wzorcem zachowania dla aplikacji iOS/Android (kolejność z rozdz. 7.1).
"""
from __future__ import annotations

import asyncio
import contextlib
import hashlib
import json
import logging
from pathlib import Path

from kmproto import frame as fr
from kmproto.commands import TUNNEL_ALLOWED_HOSTS, TUNNEL_ALLOWED_PORTS, RpcError
from kmproto.endpoint import Endpoint, Timing
from kmproto.stream import RxStream, TxStream

log = logging.getLogger("kmctl")


class PhoneClient:
    def __init__(self, central, *, app: str = "kmctl/1.0.0", phone: str = "kmctl",
                 os_name: str = "Linux", online: bool = True, net_kind: str = "wifi",
                 resolve: dict[str, tuple[str, int]] | None = None,
                 allow_hosts=TUNNEL_ALLOWED_HOSTS, timing: Timing | None = None,
                 frame_log=None):
        self.central = central
        self.app, self.phone, self.os_name = app, phone, os_name
        self.online, self.net_kind = online, net_kind
        self.resolve = resolve or {}
        self.allow_hosts = set(allow_hosts)
        self.timing = timing or Timing()
        self.frame_log = frame_log
        self.ep: Endpoint | None = None
        self.info: dict | None = None
        self.hello: dict | None = None
        self.events: list[dict] = []
        self._evt_waiters: list[tuple[str, asyncio.Future]] = []
        self.blobs: dict[int, tuple[bytearray, asyncio.Future]] = {}
        self.tunnels: dict[int, dict] = {}
        self.tunnel_log: list[dict] = []
        self.disconnected = asyncio.Event()

    # --- połączenie (7.1) ----------------------------------------------------
    async def connect(self, *, do_hello: bool = True, hello_overrides: dict | None = None) -> dict:
        self.disconnected.clear()
        self.central.on_disconnected = self._on_link_down
        if not getattr(self.central, "connected", False):
            await self.central.connect()
        mtu = getattr(self.central, "mtu", 185)
        self.info = json.loads(await self.central.read(fr.INFO))   # wymusza parowanie
        ep = Endpoint("phone", self.central.write, mtu=mtu, timing=self.timing,
                      frame_log=self.frame_log, name="kmctl")
        ep.on_event = self._on_event
        ep.on_request = self._on_request
        ep.on_resp = self._on_resp
        ep.on_rst = self._on_rst
        self.ep = ep
        await self.central.subscribe(fr.CTRL_TX, ep.feed)
        await self.central.subscribe(fr.DATA_TX, ep.feed)
        if not do_hello:
            return self.info
        return await self.say_hello(**(hello_overrides or {}))

    async def say_hello(self, **over) -> dict:
        req = {"p": fr.PROTO_P, "pm": fr.PROTO_PM, "app": self.app, "phone": self.phone,
               "os": self.os_name, "mtu": getattr(self.central, "mtu", 185),
               "time": int(__import__("time").time()),
               "net": {"online": self.online, "kind": self.net_kind if self.online else "none"},
               "caps": ["tun", "ota"]}
        req.update(over)
        self.hello = await self.ep.call("hello", **req)
        return self.hello

    def _on_link_down(self):
        if self.ep:
            self.ep.close()
        for t in self.tunnels.values():
            w = t.get("writer")
            if w:
                w.close()
        self.disconnected.set()

    async def close(self):
        with contextlib.suppress(Exception):
            await self.central.close()
        self._on_link_down()

    # --- RPC --------------------------------------------------------------
    async def call(self, cmd: str, timeout: float | None = None, **args) -> dict:
        return await self.ep.call(cmd, timeout, **args)

    async def raw(self, cmd: str, timeout: float | None = None, **args) -> dict:
        return await self.ep.request({"cmd": cmd, **args}, timeout)

    async def unlock(self, code: str) -> dict:
        return await self.call("auth.unlock", code=code)

    async def set_online(self, online: bool, kind: str = "wifi"):
        self.online = online
        await self.ep.event("net", online=online, kind=kind if online else "none")

    # --- zdarzenia ---------------------------------------------------------
    def _on_event(self, obj: dict):
        self.events.append(obj)
        for name, fut in list(self._evt_waiters):
            if obj.get("evt") == name and not fut.done():
                fut.set_result(obj)
                self._evt_waiters.remove((name, fut))

    async def wait_event(self, name: str, timeout: float = 5.0, pred=None) -> dict:
        for e in self.events:
            if e.get("evt") == name and (pred is None or pred(e)) and not e.get("_seen"):
                e["_seen"] = True
                return e
        while True:
            fut = asyncio.get_running_loop().create_future()
            self._evt_waiters.append((name, fut))
            e = await asyncio.wait_for(fut, timeout)
            if pred is None or pred(e):
                e["_seen"] = True
                return e

    # --- bloby (9.7) -------------------------------------------------------
    def _on_resp(self, cmd: str, resp: dict):
        # Rejestracja odbiorcy PRZED pierwszą ramką DATA (przychodzi zaraz po RESP).
        b = resp.get("blob") if resp.get("ok") else None
        if isinstance(b, dict) and "chan" in b:
            buf = bytearray()
            rx = RxStream(b["chan"], 1, window=fr.DEFAULT_PHONE_WINDOW, sink=buf.extend)
            done = self.ep.add_rx(rx)
            self.blobs[b["chan"]] = (buf, done)

    async def get_blob(self, cmd: str, timeout: float = 30.0, **args) -> tuple[dict, bytes]:
        resp = await self.call(cmd, **args)
        b = resp["blob"]
        buf, done = self.blobs.pop(b["chan"])
        try:
            await asyncio.wait_for(done, timeout)
        finally:
            self.ep.close_stream(b["chan"])
        data = bytes(buf)
        if len(data) != b["size"] or fr.crc32(data) != b["crc32"]:
            raise RpcError("E_CRC", msg="blob: zły rozmiar/CRC całości")
        return resp, data

    # --- firmware (11) -------------------------------------------------------
    @staticmethod
    async def download_firmware(url: str, dest: Path, size: int, sha256: str, *,
                                ssl_ctx=None, stop_after: int | None = None) -> Path:
        """Pobranie z obsługą Range (wznawianie). stop_after — przerwij po N bajtach (test)."""
        import aiohttp
        have = dest.stat().st_size if dest.exists() else 0
        hdrs = {"Range": f"bytes={have}-"} if have else {}
        async with aiohttp.ClientSession() as s:
            async with s.get(url, headers=hdrs, ssl=ssl_ctx) as r:
                if r.status not in (200, 206):
                    raise RpcError("E_SERVER", http=r.status)
                mode = "ab" if r.status == 206 else "wb"
                got = 0
                with open(dest, mode) as f:
                    async for chunk in r.content.iter_chunked(16384):
                        if stop_after is not None and got + len(chunk) >= stop_after:
                            f.write(chunk[:stop_after - got])
                            return dest
                        f.write(chunk)
                        got += len(chunk)
        data = dest.read_bytes()
        if len(data) != size or hashlib.sha256(data).hexdigest() != sha256:
            dest.unlink()
            raise RpcError("E_HASH", msg="pobrany plik niezgodny z biletem")
        return dest

    async def ota_send(self, image: bytes, ticket: dict, *, timeout: float = 120.0) -> dict:
        """ota.prepare (+wznowienie) i przesłanie obrazu. Zwraca RESP prepare."""
        p = await self.call("ota.prepare", version=ticket["version"], size=len(image),
                            sha256=ticket["sha256"], sig=ticket["sig"],
                            channel=ticket.get("channel", "stable"),
                            downgrade=bool(ticket.get("downgrade", False)))
        tx = TxStream(p["chan"], p["gen"], window=p["window"], block=p["block"], data=image,
                      start=p["offset"], eof=True)
        done = self.ep.add_tx(tx)
        await asyncio.wait_for(done, timeout)
        self.ep.close_stream(p["chan"])
        return p

    async def ota_install(self, image: bytes, ticket: dict) -> dict:
        await self.ota_send(image, ticket)
        return await self.call("ota.commit")

    # --- tunel (strona telefonu, 9.9) ----------------------------------------
    async def _on_request(self, cmd: str, msg: dict):
        if cmd == "ping":
            return {"time": 0, "upS": 0}
        if cmd != "tun.open":
            raise RpcError("E_UNKNOWN_CMD")
        chan, host, port = msg.get("chan"), msg.get("host"), msg.get("port")
        if host not in self.allow_hosts or port not in TUNNEL_ALLOWED_PORTS:
            self.tunnel_log.append({"host": host, "port": port, "err": "E_FORBIDDEN"})
            raise RpcError("E_FORBIDDEN")
        if not self.online:
            raise RpcError("E_NET", detail="offline")
        if len(self.tunnels) >= 2:
            raise RpcError("E_BUSY")
        th, tp = self.resolve.get(host, (host, port))
        try:
            r, w = await asyncio.wait_for(asyncio.open_connection(th, tp),
                                          min(msg.get("connectMs", 12000), 15000) / 1000)
        except asyncio.TimeoutError:
            raise RpcError("E_NET", detail="timeout")
        except ConnectionRefusedError:
            raise RpcError("E_NET", detail="refused")
        except OSError:
            raise RpcError("E_NET", detail="dns")
        with contextlib.suppress(OSError):
            import socket
            w.get_extra_info("socket").setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        t = {"host": host, "writer": w, "bytes_up": 0, "bytes_down": 0}
        self.tunnels[chan] = t
        ep = self.ep

        def sink(data: bytes):     # kalkulator -> serwer (bez zmian, bez logowania treści)
            t["bytes_up"] += len(data)
            w.write(data)
        rx = RxStream(chan, 1, window=fr.DEFAULT_PHONE_WINDOW, sink=sink)
        rx_done = ep.add_rx(rx)
        tx = TxStream(chan, 1, window=int(msg.get("window", fr.DEFAULT_CALC_RX_WINDOW)),
                      block=fr.DEFAULT_BLOCK)

        def on_up_done(f):
            if not f.cancelled() and f.exception() is None:
                with contextlib.suppress(OSError, RuntimeError):
                    if w.can_write_eof():
                        w.write_eof()          # LAST od kalkulatora -> shutdown(SHUT_WR)
                t["up_closed"] = True
                self._maybe_close(chan)
        rx_done.add_done_callback(on_up_done)

        async def pump_down():
            try:
                while True:
                    d = await r.read(8192)
                    if not d:
                        break
                    t["bytes_down"] += len(d)
                    tx.write(d)
                    ep.wake()
                    while tx.buffered > 4 * fr.DEFAULT_PHONE_WINDOW and chan in ep.tx:
                        await asyncio.sleep(0.01)
                tx.finish()
                ep.wake()
            except (ConnectionError, OSError) as e:
                with contextlib.suppress(Exception):
                    await ep.rst(chan, "E_NET", detail="reset")
                log.debug("tunel %s: %r", chan, e)

        def after():
            fut = ep.add_tx(tx)

            def down_done(f):
                if not f.cancelled() and f.exception() is None:
                    t["down_closed"] = True
                    self._maybe_close(chan)
            fut.add_done_callback(down_done)
            t["task"] = asyncio.ensure_future(pump_down())
        return {"window": fr.DEFAULT_PHONE_WINDOW}, after

    def _on_rst(self, chan: int, obj: dict):
        t = self.tunnels.pop(chan, None)
        if t:
            t["writer"].close()
            if t.get("task"):
                t["task"].cancel()
            self.tunnel_log.append({"host": t["host"], "rst": obj.get("err")})

    def _maybe_close(self, chan: int):
        t = self.tunnels.get(chan)
        if t and t.get("up_closed") and t.get("down_closed"):
            self.tunnels.pop(chan, None)
            self.ep.close_stream(chan)
            t["writer"].close()
            self.tunnel_log.append({"host": t["host"], "up": t["bytes_up"], "down": t["bytes_down"]})
