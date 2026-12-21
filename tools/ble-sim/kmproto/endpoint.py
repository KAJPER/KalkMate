"""Silnik protokołu dla jednej strony łącza (telefon albo kalkulator).

Niezależny od transportu: dostaje bajty zapisów/notyfikacji (`feed`) i wysyła je
przez funkcję `write(char_uuid, bytes)`. Używany przez kmsim (rola "calc") i kmctl
(rola "phone"), więc obie strony testują tę samą implementację referencyjną.
"""
from __future__ import annotations

import asyncio
import inspect
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from . import frame as fr
from .commands import COMMANDS, RpcError
from .ctrl import (JsonDepthError, ReasmError, Reassembler, decode_json, encode_json,
                   err_frame, fragment)
from .stream import RxStream, StreamFailed, StreamTiming, TxStream

log = logging.getLogger("kmproto")


@dataclass
class Timing:
    reasm_timeout: float = 2.0
    tick: float = 0.05
    rpc_scale: float = 1.0         # mnożnik timeoutów RPC (testy mogą skrócić)
    stream: StreamTiming = field(default_factory=StreamTiming)


WriteFn = Callable[[str, bytes], Awaitable[None]]
FrameLog = Callable[[str, str, fr.Frame, dict | None], None]


class _RxCtx:
    def __init__(self, ep: "Endpoint", rx: RxStream):
        self.rx = rx
        self.q: asyncio.Queue[fr.Frame] = asyncio.Queue()
        self.done: asyncio.Future = asyncio.get_running_loop().create_future()
        self.task = asyncio.ensure_future(self._run(ep))

    async def _run(self, ep: "Endpoint"):
        while True:
            f = await self.q.get()
            try:
                out = await self.rx.on_data(f, ep.now())
            except Exception as e:  # błąd zapisu (np. odrzucony obraz) — RST
                log.debug("rx sink error chan=%s: %r", self.rx.chan, e)
                err = getattr(e, "err", "E_INTERNAL")
                extra = getattr(e, "fields", {})
                await ep.rst(self.rx.chan, err, getattr(e, "msg", "") or "", **extra)
                return
            for o in out:
                if o.type == fr.ACK and ep.ack_delay:
                    await asyncio.sleep(ep.ack_delay)
                await ep.write_frame(ep.data_out, o)
            if self.rx.finished and not self.done.done():
                self.done.set_result(True)


class Endpoint:
    def __init__(self, role: str, write: WriteFn, *, mtu: int = 185,
                 timing: Timing | None = None, frame_log: FrameLog | None = None,
                 name: str = ""):
        assert role in ("phone", "calc")
        self.role = role
        self.name = name or role
        self.timing = timing or Timing()
        self._write = write
        self.mtu = mtu
        if role == "phone":
            self.ctrl_out, self.data_out = fr.CTRL_RX, fr.DATA_RX
            self.ctrl_in, self.data_in = fr.CTRL_TX, fr.DATA_TX
            self._seq_lo, self._seq_hi = 0x0001, 0x7FFF
        else:
            self.ctrl_out, self.data_out = fr.CTRL_TX, fr.DATA_TX
            self.ctrl_in, self.data_in = fr.CTRL_RX, fr.DATA_RX
            self._seq_lo, self._seq_hi = 0x8000, 0xFFFE
        self._next_seq = self._seq_lo
        self.max_msg = fr.DEFAULT_MAX_MSG       # co przyjmujemy
        self.peer_max_msg = fr.DEFAULT_MAX_MSG  # co wolno nam wysłać
        self.reasm = Reassembler(self.max_msg)
        self._reasm_timer: asyncio.TimerHandle | None = None
        self._pending: dict[int, tuple[asyncio.Future, str]] = {}
        self._sent: dict[tuple[int, int], bytes] = {}
        self._retried: set[tuple[int, int]] = set()
        self._out_sem = asyncio.Semaphore(4)
        self._in_flight = 0
        self._wlock = asyncio.Lock()
        self.on_request: Callable[[str, dict], Awaitable[Any]] | None = None
        self.on_event: Callable[[dict], Any] | None = None
        self.on_resp: Callable[[str, dict], None] | None = None
        self.on_rst: Callable[[int, dict], Any] | None = None
        self.on_closed: Callable[[], Any] | None = None
        self.immediate: set[str] = set()
        self.serial = role == "calc"
        self.tx: dict[int, TxStream] = {}
        self.rx: dict[int, _RxCtx] = {}
        self._tx_done: dict[int, asyncio.Future] = {}
        self.frame_log = frame_log
        # wstrzykiwanie błędów
        self.tx_filter: Callable[[str, bytes], bytes | None] | None = None
        self.rx_filter: Callable[[str, bytes], bytes | None] | None = None
        self.ack_delay = 0.0
        self.closed = False
        self._wake = asyncio.Event()
        self._req_q: asyncio.Queue = asyncio.Queue()
        self._tasks = [asyncio.ensure_future(self._pump())]
        if self.serial:
            self._tasks.append(asyncio.ensure_future(self._worker()))

    # --- pomocnicze ----------------------------------------------------------
    @staticmethod
    def now() -> float:
        return asyncio.get_running_loop().time()

    @property
    def max_payload(self) -> int:
        return fr.max_payload(self.mtu)

    def _alloc_seq(self) -> int:
        for _ in range(self._seq_hi - self._seq_lo + 1):
            s = self._next_seq
            self._next_seq = self._seq_lo if s >= self._seq_hi else s + 1
            if s not in self._pending:
                return s
        raise RuntimeError("brak wolnych seq")

    def _log(self, direction: str, char: str, f: fr.Frame, obj: dict | None = None):
        if self.frame_log:
            self.frame_log(direction, char, f, obj)

    async def write_frame(self, char: str, f: fr.Frame) -> None:
        if self.closed:
            return
        data = f.encode()
        if len(data) > self.mtu - 3:
            raise ValueError(f"ramka {len(data)} B > ATT_MTU-3 ({self.mtu - 3})")
        self._log("->", char, f)
        if self.tx_filter:
            data = self.tx_filter(char, data)
            if data is None:
                return
        async with self._wlock:
            if not self.closed:
                await self._write(char, data)

    # --- wysyłanie wiadomości CTRL -----------------------------------------
    async def send_msg(self, ftype: int, seq: int, obj: dict) -> None:
        data = encode_json(obj)
        if len(data) > self.peer_max_msg:
            raise RpcError("E_TOO_BIG", max=self.peer_max_msg)
        self._sent[(ftype, seq)] = data
        if len(self._sent) > 64:
            self._sent.pop(next(iter(self._sent)))
        await self._send_bytes(ftype, seq, data, obj)

    async def _send_bytes(self, ftype: int, seq: int, data: bytes, obj: dict | None):
        for f in fragment(ftype, seq, data, self.max_payload):
            if f.flags & fr.LAST:
                self._log("->", self.ctrl_out, f, obj)
                obj = None
            await self.write_frame(self.ctrl_out, f)

    async def request(self, obj: dict, timeout: float | None = None) -> dict:
        """Wysyła REQ i zwraca surową odpowiedź (także ok:false)."""
        cmd = obj.get("cmd", "")
        if timeout is None:
            c = COMMANDS.get(cmd)
            timeout = (c.timeout if c else 5.0)
        timeout *= self.timing.rpc_scale
        async with self._out_sem:
            if self.closed:
                raise RpcError("E_NET", detail="disconnected")
            seq = self._alloc_seq()
            fut = asyncio.get_running_loop().create_future()
            self._pending[seq] = (fut, cmd)
            try:
                await self.send_msg(fr.REQ, seq, obj)
                return await asyncio.wait_for(fut, timeout)
            except asyncio.TimeoutError:
                raise RpcError("E_TIMEOUT", msg="lokalny timeout odpowiedzi") from None
            finally:
                self._pending.pop(seq, None)

    async def call(self, cmd: str, timeout: float | None = None, **args) -> dict:
        """Jak request(), ale ok:false -> RpcError."""
        resp = await self.request({"cmd": cmd, **args}, timeout)
        if not resp.get("ok"):
            fields = {k: v for k, v in resp.items() if k not in ("ok", "err", "msg")}
            raise RpcError(resp.get("err", "E_INTERNAL"), resp.get("msg", ""), **fields)
        return resp

    async def event(self, name: str, **fields) -> None:
        seq = self._alloc_seq()
        await self.send_msg(fr.EVT, seq, {"evt": name, **fields})

    # --- odbiór ------------------------------------------------------------
    async def feed(self, char: str, data: bytes) -> None:
        if self.closed:
            return
        if self.rx_filter:
            data = self.rx_filter(char, data)
            if data is None:
                return
        try:
            f = fr.Frame.decode(data)
        except fr.FrameError as e:
            log.debug("%s: odrzucona ramka (%s)", self.name, e)
            return
        if char not in (self.ctrl_in, self.data_in) or not fr.valid_on_char(f.type, char):
            log.debug("%s: zły typ %s na %s — odrzucona", self.name, f.type, char)
            return
        if f.is_ctrl:
            self._log("<-", char, f)
            await self._on_ctrl(f)
        else:
            self._log("<-", char, f)
            await self._on_stream(f)

    def _arm_reasm_timer(self):
        if self._reasm_timer:
            self._reasm_timer.cancel()
            self._reasm_timer = None
        if self.reasm.partial:
            seq = self.reasm.partial_seq
            loop = asyncio.get_running_loop()
            self._reasm_timer = loop.call_later(self.timing.reasm_timeout, self._reasm_expired, seq)

    def _reasm_expired(self, seq: int):
        if self.reasm.partial and self.reasm.partial_seq == seq:
            self.reasm.reset()
            asyncio.ensure_future(self.write_frame(self.ctrl_out, err_frame(seq, "E_REASM_TIMEOUT")))

    async def _on_ctrl(self, f: fr.Frame):
        if f.type == fr.ERR:
            await self._on_err(f)
            return
        try:
            m = self.reasm.feed(f)
        except ReasmError as e:
            self._arm_reasm_timer()
            await self.write_frame(self.ctrl_out, err_frame(e.seq, e.err))
            return
        self._arm_reasm_timer()
        if m is None:
            return
        try:
            obj = decode_json(m.data)
        except (ValueError, JsonDepthError, UnicodeDecodeError):
            if m.type == fr.REQ:
                await self.send_msg(fr.RESP, m.seq, {"ok": False, "err": "E_BAD_REQ"})
            return
        self._log("<=", self.ctrl_in, f, obj)
        if m.type == fr.REQ:
            await self._dispatch_req(m.seq, obj)
        elif m.type == fr.RESP:
            p = self._pending.get(m.seq)
            if p and not p[0].done():
                if self.on_resp:
                    self.on_resp(p[1], obj)
                p[0].set_result(obj)
        elif m.type == fr.EVT:
            if self.on_event:
                r = self.on_event(obj)
                if inspect.isawaitable(r):
                    asyncio.ensure_future(r)

    async def _on_err(self, f: fr.Frame):
        try:
            if f.crc is not None and fr.crc32(f.payload) != f.crc:
                return
            err = json.loads(f.payload.decode()).get("err", "E_PROTO")
        except Exception:
            err = "E_PROTO"
        self._log("<=", self.ctrl_in, f, {"err": err})
        seq = f.seq
        for ftype in (fr.REQ, fr.RESP, fr.EVT):
            key = (ftype, seq)
            if key in self._sent:
                if err == "E_CRC" and key not in self._retried:
                    self._retried.add(key)
                    await self._send_bytes(ftype, seq, self._sent[key], None)
                    return
                if ftype == fr.REQ and seq in self._pending:
                    fut = self._pending[seq][0]
                    if not fut.done():
                        fut.set_exception(RpcError(err, msg="błąd warstwy ramek"))
                return

    async def _dispatch_req(self, seq: int, obj: dict):
        cmd = obj.get("cmd")
        if self._in_flight >= 4:
            await self.send_msg(fr.RESP, seq, {"ok": False, "err": "E_BUSY", "state": "inflight"})
            return
        self._in_flight += 1
        if self.serial and cmd not in self.immediate:
            await self._req_q.put((seq, obj))
        else:
            asyncio.ensure_future(self._handle_req(seq, obj))

    async def _worker(self):
        while True:
            seq, obj = await self._req_q.get()
            await self._handle_req(seq, obj)

    async def _handle_req(self, seq: int, obj: dict):
        after = None
        try:
            if self.on_request is None:
                raise RpcError("E_UNKNOWN_CMD")
            r = await self.on_request(obj.get("cmd", ""), obj)
            if isinstance(r, tuple):
                r, after = r
            resp = {"ok": True, **(r or {})}
        except RpcError as e:
            resp = e.to_resp()
        except Exception as e:  # nie wysypuj sesji na błędzie handlera
            log.exception("%s: handler %s", self.name, obj.get("cmd"))
            resp = {"ok": False, "err": "E_INTERNAL", "detail": type(e).__name__}
        finally:
            self._in_flight -= 1
        try:
            await self.send_msg(fr.RESP, seq, resp)
        except RpcError as e:
            await self.send_msg(fr.RESP, seq, e.to_resp())
        if after is not None:
            r = after()
            if inspect.isawaitable(r):
                await r

    # --- strumienie --------------------------------------------------------
    async def _on_stream(self, f: fr.Frame):
        ch = f.chan
        if f.type == fr.DATA:
            ctx = self.rx.get(ch)
            if ctx is None:
                await self.rst(ch, "E_NO_STREAM", gen=f.seq, keep=True)
                return
            if f.seq != ctx.rx.gen:
                return  # stara generacja — odrzuć bez odpowiedzi
            ctx.q.put_nowait(f)
        elif f.type in (fr.ACK, fr.NAK):
            tx = self.tx.get(ch)
            if tx is None or f.seq != tx.gen:
                return
            if f.type == fr.ACK:
                try:
                    tx.on_ack(f.off, fr.ack_window(f))
                except fr.FrameError:
                    return
                if tx.done:
                    fut = self._tx_done.get(ch)
                    if fut and not fut.done():
                        fut.set_result(True)
            else:
                try:
                    tx.on_nak(f.off)
                except StreamFailed as e:  # errata p.10: zły offset NAK / limit NAK
                    await self.rst(ch, e.err, **e.fields)
                    return
            self._wake.set()
        elif f.type == fr.RST:
            try:
                obj = json.loads(f.payload.decode() or "{}")
            except Exception:
                obj = {"err": "E_PROTO"}
            if ch in self.tx or ch in self.rx:
                self._log("<=", self.data_in, f, obj)
                self.close_stream(ch, obj)

    def add_tx(self, tx: TxStream) -> asyncio.Future:
        tx.timing = self.timing.stream
        self.tx[tx.chan] = tx
        fut = asyncio.get_running_loop().create_future()
        self._tx_done[tx.chan] = fut
        self._wake.set()
        return fut

    def add_rx(self, rx: RxStream) -> asyncio.Future:
        rx.timing = self.timing.stream
        old = self.rx.pop(rx.chan, None)
        if old:
            old.task.cancel()
        ctx = _RxCtx(self, rx)
        self.rx[rx.chan] = ctx
        return ctx.done

    def wake(self):
        self._wake.set()

    def close_stream(self, chan: int, rst_obj: dict | None = None):
        """Usuwa strumień (oba kierunki). rst_obj != None -> powiadom on_rst i przerwij oczekujących."""
        tx = self.tx.pop(chan, None)
        ctx = self.rx.pop(chan, None)
        fut = self._tx_done.pop(chan, None)
        if ctx:
            ctx.task.cancel()
        if rst_obj is not None:
            exc = RpcError(rst_obj.get("err", "E_PROTO"), rst_obj.get("msg", ""),
                           **{k: v for k, v in rst_obj.items() if k not in ("err", "msg")})
            for f in (fut, ctx.done if ctx else None):
                if f and not f.done():
                    f.set_exception(exc)
                    f.exception()  # oznacz jako odczytany
            if (tx or ctx) and self.on_rst:
                r = self.on_rst(chan, rst_obj)
                if inspect.isawaitable(r):
                    asyncio.ensure_future(r)

    async def rst(self, chan: int, err: str, msg: str = "", *, gen: int | None = None,
                  keep: bool = False, **fields) -> None:
        """Wysyła RST i zamyka lokalnie strumień (keep=True: tylko wyślij)."""
        obj = {"err": err, **({"msg": msg} if msg else {}), **fields}
        g = gen
        if g is None:
            t = self.tx.get(chan)
            r = self.rx.get(chan)
            g = t.gen if t else (r.rx.gen if r else 1)
        body = encode_json(obj)
        await self.write_frame(self.data_out, fr.Frame(fr.RST, 0, chan, g, 0, body))
        if not keep:
            self.close_stream(chan, obj)

    async def _pump(self):
        try:
            while not self.closed:
                progress = False
                now = self.now()
                for ch, tx in list(self.tx.items()):
                    try:
                        tx.tick(now)
                    except StreamFailed as e:
                        await self.rst(ch, e.err, **e.fields)
                        continue
                    f = tx.next_frame(self.max_payload, now)
                    if f is not None:
                        await self.write_frame(self.data_out, f)
                        progress = True
                if not progress:
                    self._wake.clear()
                    try:
                        await asyncio.wait_for(self._wake.wait(), self.timing.tick)
                    except asyncio.TimeoutError:
                        pass
                else:
                    await asyncio.sleep(0)
        except asyncio.CancelledError:
            pass

    # --- zamknięcie łącza -------------------------------------------------
    def close(self) -> None:
        """Rozłączenie = niejawny RST wszystkich strumieni, błąd oczekujących żądań."""
        if self.closed:
            return
        self.closed = True
        for t in self._tasks:
            t.cancel()
        if self._reasm_timer:
            self._reasm_timer.cancel()
        for ch in list(set(self.tx) | set(self.rx)):
            self.close_stream(ch, {"err": "E_NET", "detail": "disconnected"})
        for fut, _ in list(self._pending.values()):
            if not fut.done():
                fut.set_exception(RpcError("E_NET", detail="disconnected"))
        if self.on_closed:
            r = self.on_closed()
            if inspect.isawaitable(r):
                asyncio.ensure_future(r)
