"""Strumienie DATA/ACK/NAK/RST z oknem kredytowym, blokami z CRC32 i generacjami (rozdz. 6.5).

Klasy są „sans-IO”: nadawca generuje ramki (`next_frame`), odbiorca przetwarza ramki
i zwraca ramki odpowiedzi. Zegar (`now`, sekundy) podaje wywołujący — testy mogą
sterować czasem.
"""
from __future__ import annotations

import inspect
from dataclasses import dataclass
from typing import Awaitable, Callable

from .frame import (BLOCK_END, CRC, DATA, DEFAULT_BLOCK, LAST, Frame, ack_frame,
                    crc32, nak_frame)


@dataclass
class StreamTiming:
    ack_timeout: float = 2.0      # brak ACK -> cofnij do potwierdzonego
    max_timeouts: int = 5         # po 5 kolejnych -> RST E_TIMEOUT
    nak_interval: float = 0.5     # NAK najwyżej raz na 500 ms
    probe_interval: float = 2.0   # sonda przy oknie 0


class StreamTimeout(Exception):
    pass


class TxStream:
    """Nadawca strumienia. Dane w `buf` (pełny obraz albo dopisywane — tunel)."""

    def __init__(self, chan: int, gen: int, *, window: int, block: int = DEFAULT_BLOCK,
                 data: bytes | None = None, start: int = 0, eof: bool = False,
                 timing: StreamTiming | None = None):
        self.chan, self.gen = chan, gen
        self.window = window
        self.block = block
        self.timing = timing or StreamTiming()
        self._base = start               # offset pierwszego bajtu w _buf
        self._buf = bytearray(data[start:] if data is not None else b"")
        self.acked = start
        self.sent = start
        self.block_start = start
        self.eof = eof
        self.final_sent = False
        self.done = False
        self.failed: str | None = None
        self.last_tx: float | None = None
        self.last_probe = 0.0
        self.timeouts = 0
        self.final_acked_after_send = False

    # --- źródło danych ------------------------------------------------------
    @property
    def total(self) -> int:
        return self._base + len(self._buf)

    def write(self, data: bytes) -> None:
        if self.eof:
            raise ValueError("strumień już zamknięty (LAST)")
        self._buf += data

    def finish(self) -> None:
        self.eof = True

    @property
    def buffered(self) -> int:
        """Bajty niepotwierdzone (w tym jeszcze niewysłane)."""
        return self.total - self.acked

    def _slice(self, a: int, b: int) -> bytes:
        return bytes(self._buf[a - self._base:b - self._base])

    # --- generowanie ramek -----------------------------------------------------
    def next_frame(self, max_payload: int, now: float) -> Frame | None:
        if self.done or self.failed:
            return None
        allowed = self.window - (self.sent - self.acked)
        avail = self.total - self.sent
        if self.window == 0:
            if self.sent == self.acked and now - self.last_probe >= self.timing.probe_interval:
                self.last_probe = now
                return Frame(DATA, 0, self.chan, self.gen, self.sent, b"")
            return None
        if allowed <= 0:
            return None
        if avail == 0:
            # Koniec strumienia bez nowych danych: ramka LAST o długości 0.
            if self.eof and not self.final_sent and self.sent == self.total:
                flags = LAST | BLOCK_END | CRC
                c = crc32(self._slice(self.block_start, self.sent))
                self.final_sent = True
                self.block_start = self.sent
                self.last_tx = now
                return Frame(DATA, flags, self.chan, self.gen, self.sent, b"", c)
            return None
        n = min(max_payload, self.block - (self.sent - self.block_start), allowed, avail)
        if n <= 0:
            return None
        start = self.sent
        payload = self._slice(start, start + n)
        end = start + n
        # Koniec bloku: pełny blok, brak dalszych danych (flush) albo wyczerpane okno
        # (inaczej odbiorca nie potwierdzi i nadawca utknie — patrz README, uwagi do spec.).
        block_end = (end - self.block_start >= self.block) or end == self.total or n == allowed
        flags = 0
        c = None
        if block_end:
            flags |= BLOCK_END | CRC
            c = crc32(self._slice(self.block_start, end))
            if self.eof and end == self.total:
                flags |= LAST
                self.final_sent = True
        self.sent = end
        if block_end:
            self.block_start = end
        self.last_tx = now
        return Frame(DATA, flags, self.chan, self.gen, start, payload, c)

    # --- reakcje na odbiorcę ----------------------------------------------------
    def on_ack(self, off: int, window: int) -> None:
        if off < self.acked or off > self.sent:
            return  # spóźniony / niemożliwy ACK — ignoruj
        if off > self.acked:
            self.timeouts = 0
        self.acked = off
        self.window = window
        # zwolnij potwierdzone bajty
        drop = self.acked - self._base
        if drop > 0:
            del self._buf[:drop]
            self._base = self.acked
        if self.final_sent and self.acked == self.total and self.sent == self.total:
            self.done = True

    def on_nak(self, off: int) -> None:
        # NAK(x): x powinno równać się potwierdzonemu offsetowi; cofamy do początku
        # niepotwierdzonych danych (granica bloku).
        self.rewind()

    def rewind(self) -> None:
        self.sent = self.acked
        self.block_start = self.acked
        if not self.done:
            # ramka LAST nie została potwierdzona — zostanie wysłana ponownie
            self.final_sent = False

    def tick(self, now: float) -> None:
        """Wołane okresowo: timeout ACK -> ponowienie; po 5 kolejnych -> StreamTimeout."""
        if self.done or self.failed:
            return
        outstanding = self.sent > self.acked or (self.final_sent and not self.done)
        if outstanding and self.last_tx is not None and now - self.last_tx >= self.timing.ack_timeout:
            self.timeouts += 1
            if self.timeouts >= self.timing.max_timeouts:
                self.failed = "E_TIMEOUT"
                raise StreamTimeout()
            self.rewind()
            self.last_tx = now


Sink = Callable[[bytes], "Awaitable[None] | None"]


class RxStream:
    """Odbiorca strumienia. `sink` wołany dla każdego poprawnego bloku przed ACK."""

    def __init__(self, chan: int, gen: int, *, window: int, sink: Sink | None = None,
                 start: int = 0, timing: StreamTiming | None = None):
        self.chan, self.gen = chan, gen
        self.window = window
        self.sink = sink
        self.timing = timing or StreamTiming()
        self.expected = start
        self.block_start = start
        self._block = bytearray()
        self.last_nak = -1e9
        self.finished = False
        self.bad_blocks = 0
        # wstrzykiwanie błędów (symulator)
        self.force_nak: Callable[[], bool] | None = None

    async def on_data(self, f: Frame, now: float) -> list[Frame]:
        if self.finished:
            # retransmisja po zgubionym ACK końcowym — potwierdź ponownie
            return [ack_frame(self.chan, self.gen, self.expected, self.window)]
        if len(f.payload) == 0 and f.flags == 0:
            return [ack_frame(self.chan, self.gen, self.expected, self.window)]  # sonda okna 0
        if f.off != self.expected:
            if f.off > self.expected and now - self.last_nak >= self.timing.nak_interval:
                self.last_nak = now
                return [nak_frame(self.chan, self.gen, self.expected)]
            return []
        self._block += f.payload
        self.expected += len(f.payload)
        if not f.flags & BLOCK_END:
            return []
        ok = bool(f.flags & CRC) and f.crc == crc32(self._block)
        if ok and self.force_nak is not None and self.force_nak():
            ok = False
        if not ok:
            self.bad_blocks += 1
            self.expected = self.block_start
            self._block = bytearray()
            self.last_nak = now
            return [nak_frame(self.chan, self.gen, self.block_start)]
        data = bytes(self._block)
        self._block = bytearray()
        if self.sink is not None and data:
            r = self.sink(data)
            if inspect.isawaitable(r):
                await r
        self.block_start = self.expected
        if f.flags & LAST:
            self.finished = True
        return [ack_frame(self.chan, self.gen, self.expected, self.window)]
