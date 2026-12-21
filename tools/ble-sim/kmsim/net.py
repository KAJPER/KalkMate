"""Transport HTTPS symulatora: kanał bajtów (TCP „Wi-Fi” albo tunel BLE) + TLS (MemoryBIO) + HTTP/1.0.

Odtwarza ścieżkę firmware: ten sam klient HTTP nad dowolnym transportem; TLS
kończy się w kalkulatorze (telefon przekazuje tylko zaszyfrowane bajty — 3.2 C).
"""
from __future__ import annotations

import asyncio
import ssl
from dataclasses import dataclass, field
from typing import Callable, Protocol


class Channel(Protocol):
    async def send(self, data: bytes) -> None: ...
    async def recv(self) -> bytes: ...          # b"" = EOF
    async def close(self) -> None: ...          # półzamknięcie zapisu
    async def abort(self) -> None: ...


class TcpChannel:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.r, self.w = reader, writer

    @classmethod
    async def connect(cls, host: str, port: int, timeout: float = 12.0) -> "TcpChannel":
        r, w = await asyncio.wait_for(asyncio.open_connection(host, port), timeout)
        return cls(r, w)

    async def send(self, data: bytes) -> None:
        self.w.write(data)
        await self.w.drain()

    async def recv(self) -> bytes:
        return await self.r.read(65536)

    async def close(self) -> None:
        try:
            if self.w.can_write_eof():
                self.w.write_eof()
        except (OSError, RuntimeError):
            pass

    async def abort(self) -> None:
        self.w.close()


class TlsChannel:
    """TLS klienta nad dowolnym kanałem (ssl.MemoryBIO + SSLObject)."""

    def __init__(self, raw: Channel, ctx: ssl.SSLContext, server_hostname: str):
        self.raw = raw
        self._in, self._out = ssl.MemoryBIO(), ssl.MemoryBIO()
        self.obj = ctx.wrap_bio(self._in, self._out, server_hostname=server_hostname)
        self.bytes_out = 0

    async def _flush(self):
        d = self._out.read()
        if d:
            self.bytes_out += len(d)
            await self.raw.send(d)

    async def _fill(self) -> bool:
        d = await self.raw.recv()
        if not d:
            self._in.write_eof()
            return False
        self._in.write(d)
        return True

    async def handshake(self):
        while True:
            try:
                self.obj.do_handshake()
                await self._flush()
                return
            except ssl.SSLWantReadError:
                await self._flush()
                if not await self._fill():
                    raise ConnectionError("EOF w trakcie handshake TLS")

    async def send(self, data: bytes) -> None:
        self.obj.write(data)
        await self._flush()

    async def recv(self) -> bytes:
        while True:
            try:
                return self.obj.read(65536)
            except ssl.SSLWantReadError:
                if not await self._fill():
                    try:
                        return self.obj.read(65536)
                    except (ssl.SSLError, ssl.SSLZeroReturnError):
                        return b""
            except (ssl.SSLZeroReturnError, ssl.SSLEOFError):
                return b""

    async def close(self) -> None:
        try:
            self.obj.unwrap()
        except ssl.SSLError:
            pass
        except ssl.SSLWantReadError:
            pass
        try:
            await self._flush()
        except Exception:
            pass
        await self.raw.close()

    async def abort(self) -> None:
        await self.raw.abort()


@dataclass
class HttpResult:
    status: int                       # -1 = błąd transportu
    headers: dict = field(default_factory=dict)
    body: bytes = b""
    error: str = ""
    streamed_text: str = ""
    final_json: dict | None = None
    truncated: bool = False


async def http_exchange(chan: Channel, method: str, host: str, path: str, headers: dict,
                        body: bytes = b"", *, on_text: Callable[[str], None] | None = None,
                        read_timeout: float = 65.0) -> HttpResult:
    """HTTP/1.0 (jak `useHTTP10(true)`): żądanie, odczyt do EOF, parsowanie strumienia x-resp-stream 2."""
    hdr = [f"{method} {path} HTTP/1.0", f"Host: {host}", "User-Agent: ESP32HTTPClient",
           "Connection: close"]
    for k, v in headers.items():
        hdr.append(f"{k}: {v}")
    if body or method in ("POST", "PUT"):
        hdr.append(f"Content-Length: {len(body)}")
    await chan.send(("\r\n".join(hdr) + "\r\n\r\n").encode() + body)
    buf = bytearray()
    head_end = -1
    status = 0
    rh: dict = {}
    text_start = -1
    text = bytearray()
    scanned = 0
    while True:
        try:
            d = await asyncio.wait_for(chan.recv(), read_timeout)
        except asyncio.TimeoutError:
            return HttpResult(-1, rh, bytes(buf), "timeout")
        if not d:
            break
        buf += d
        if head_end < 0:
            head_end = buf.find(b"\r\n\r\n")
            if head_end < 0:
                continue
            lines = buf[:head_end].decode("latin-1").split("\r\n")
            try:
                status = int(lines[0].split()[1])
            except (IndexError, ValueError):
                return HttpResult(-1, {}, bytes(buf), "bad status line")
            for ln in lines[1:]:
                if ":" in ln:
                    k, v = ln.split(":", 1)
                    rh[k.strip().lower()] = v.strip()
            scanned = head_end + 4
        # strumień treści: \x02 ... \x03 (\x16 = keepalive)
        while scanned < len(buf):
            c = buf[scanned]
            if text_start < 0 and c == 0x02:
                text_start = scanned + 1
            elif text_start >= 0 and c == 0x03:
                break
            elif text_start >= 0 and c != 0x16:
                text.append(c)
                if on_text:
                    try:
                        on_text(bytes([c]).decode("utf-8", "ignore"))
                    except Exception:
                        pass
            scanned += 1
    if head_end < 0:
        return HttpResult(-1, {}, bytes(buf), "no response")
    raw = bytes(buf[head_end + 4:])
    res = HttpResult(status, rh, raw)
    if 0x02 in raw:
        res.streamed_text = text.decode("utf-8", "replace")
        if 0x03 not in raw:
            res.truncated = True
        else:
            tail = raw[raw.index(0x03) + 1:].strip()
            try:
                import json
                res.final_json = json.loads(tail)
            except Exception:
                res.truncated = True
    return res
