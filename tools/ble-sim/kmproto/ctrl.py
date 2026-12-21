"""Wiadomości CTRL: fragmentacja i reasemblacja (rozdz. 6.4)."""
from __future__ import annotations

import json
from dataclasses import dataclass

from .frame import (CRC, CTRL_TYPES, DEFAULT_MAX_MSG, ERR, FIRST, LAST, Frame,
                    crc32)


def encode_json(obj: dict) -> bytes:
    """Kompaktowy JSON, surowy UTF-8 (bez \\uXXXX — 8.2)."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


class JsonDepthError(ValueError):
    pass


def _depth(o, d=0) -> int:
    if isinstance(o, dict):
        return max([d + 1] + [_depth(v, d + 1) for v in o.values()])
    if isinstance(o, list):
        return max([d] + [_depth(v, d) for v in o])
    return d


def decode_json(data: bytes, max_depth: int = 4) -> dict:
    obj = json.loads(data.decode("utf-8"))
    if not isinstance(obj, dict):
        raise ValueError("wiadomość nie jest obiektem JSON")
    if _depth(obj) > max_depth:
        raise JsonDepthError("za głęboko zagnieżdżony JSON")
    return obj


def fragment(ftype: int, seq: int, msg: bytes, max_payload: int) -> list[Frame]:
    """Dzieli wiadomość na ramki: FIRST na pierwszej, LAST|CRC na ostatniej; CRC z całej wiadomości."""
    if ftype not in CTRL_TYPES:
        raise ValueError("fragment() tylko dla ramek CTRL")
    if max_payload <= 0:
        raise ValueError("max_payload <= 0")
    c = crc32(msg)
    frames: list[Frame] = []
    off = 0
    while True:
        part = msg[off:off + max_payload]
        flags = FIRST if off == 0 else 0
        last = off + len(part) >= len(msg)
        if last:
            flags |= LAST | CRC
        frames.append(Frame(ftype, flags, 0, seq, off, bytes(part), c if last else None))
        off += len(part)
        if last:
            return frames


def err_frame(seq: int, err: str) -> Frame:
    body = encode_json({"err": err})
    return Frame(ERR, FIRST | LAST | CRC, 0, seq, 0, body, crc32(body))


@dataclass
class Reassembled:
    type: int
    seq: int
    data: bytes


class ReasmError(Exception):
    def __init__(self, err: str, seq: int):
        super().__init__(err)
        self.err = err
        self.seq = seq


class Reassembler:
    """Odbiorca CTRL dla jednego kierunku (bez przeplotu wiadomości)."""

    def __init__(self, max_msg: int = DEFAULT_MAX_MSG):
        self.max_msg = max_msg
        self._active = False
        self._type = 0
        self._seq = 0
        self._buf = bytearray()

    @property
    def partial(self) -> bool:
        return self._active

    @property
    def partial_seq(self) -> int:
        return self._seq

    def reset(self) -> None:
        self._active = False
        self._buf = bytearray()

    def feed(self, f: Frame) -> Reassembled | None:
        """Zwraca kompletną wiadomość albo None; błędy jako ReasmError (wtedy bufor porzucony)."""
        if f.flags & FIRST:
            self._active, self._type, self._seq, self._buf = True, f.type, f.seq, bytearray()
        elif not self._active:
            raise ReasmError("E_PROTO", f.seq)
        elif f.seq != self._seq or f.type != self._type:
            self.reset()
            raise ReasmError("E_PROTO", f.seq)
        if f.off != len(self._buf):
            self.reset()
            raise ReasmError("E_PROTO", f.seq)
        self._buf += f.payload
        if len(self._buf) > self.max_msg:
            self.reset()
            raise ReasmError("E_TOO_BIG", f.seq)
        if not f.flags & LAST:
            return None
        data = bytes(self._buf)
        self.reset()
        if not f.flags & CRC or f.crc is None:
            raise ReasmError("E_PROTO", f.seq)
        if crc32(data) != f.crc:
            raise ReasmError("E_CRC", f.seq)
        return Reassembled(f.type, f.seq, data)
