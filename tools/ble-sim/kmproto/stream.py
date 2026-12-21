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
    nak_interval: float = 0.5     # powtórny NAK (gdy poprzedni „w toku”) najwcześniej po 500 ms
    probe_interval: float = 2.0   # sonda przy oknie 0
    max_naks: int = 16            # errata p.10: 16 kolejnych NAK bez postępu -> RST E_TIMEOUT


class StreamFailed(Exception):
    """Nadawca musi przerwać strumień: RST z `err` (i opcjonalnym `detail`)."""

    def __init__(self, err: str, detail: str = ""):
        super().__init__(err, detail)
        self.err, self.detail = err, detail

    @property
    def fields(self) -> dict:
        return {"detail": self.detail} if self.detail else {}


class StreamTimeout(StreamFailed):
    def __init__(self, detail: str = ""):
        super().__init__("E_TIMEOUT", detail)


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
        self.hi = start                  # najwyższy nadany offset (końca ramki) — do walidacji ACK/NAK
        self.block_start = start
        self.eof = eof
        self.final_sent = False
        self.done = False
        self.failed: str | None = None
        self.last_tx: float | None = None
        self.last_probe = 0.0
        self.timeouts = 0
        self.naks = 0                    # kolejne NAK bez postępu (errata p.10)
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
                self.hi = max(self.hi, self.sent)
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
        self.hi = max(self.hi, end)
        if block_end:
            self.block_start = end
        self.last_tx = now
        return Frame(DATA, flags, self.chan, self.gen, start, payload, c)

    # --- reakcje na odbiorcę ----------------------------------------------------
    def on_ack(self, off: int, window: int) -> None:
        if off < self.acked or off > self.hi:
            return  # spóźniony / niemożliwy ACK — ignoruj
        self._advance(off)
        self.window = window
        if self.final_sent and self.acked == self.total and self.sent == self.total:
            self.done = True

    def _advance(self, off: int) -> None:
        """Potwierdzone bajty do `off` (ACK albo niejawnie NAK, errata p.10)."""
        if off > self.acked:
            self.timeouts = 0
            self.naks = 0
        self.acked = off
        if self.block_start < off:
            # ACK/NAK dla danych nadanych przed cofnięciem (timeout): odbiorca ma już
            # bajty do `off` — bieżący blok zaczynamy od nowa od `off`.
            self.sent = self.block_start = off
        # zwolnij potwierdzone bajty
        drop = self.acked - self._base
        if drop > 0:
            del self._buf[:drop]
            self._base = self.acked

    def on_nak(self, off: int) -> None:
        """NAK(x) wg erraty p.10: x < acked -> spóźniony, ignoruj; x > najwyższy nadany
        offset -> błąd protokołu (StreamFailed E_PROTO); inaczej x = potwierdzone bajty
        (niejawny ACK, okno bez zmian) i cofnięcie do x. `max_naks` kolejnych NAK bez
        postępu -> StreamTimeout (RST E_TIMEOUT {detail:"nak_limit"})."""
        if self.done or self.failed:
            return
        if off < self.acked:
            return
        if off > self.hi:
            self.failed = "E_PROTO"
            raise StreamFailed("E_PROTO", "nak")
        self._advance(off)
        self.naks += 1
        if self.naks >= self.timing.max_naks:
            self.failed = "E_TIMEOUT"
            raise StreamTimeout("nak_limit")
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
        self.nak_pending = False
        self.finished = False
        self.bad_blocks = 0
        # wstrzykiwanie błędów (symulator)
        self.force_nak: Callable[[], bool] | None = None

    async def on_data(self, f: Frame, now: float) -> list[Frame]:
        """Reguły odbiorcy wg erraty p.10 (kolejność sprawdzeń ma znaczenie)."""
        if len(f.payload) == 0 and f.flags == 0:
            return [self._ack()]  # sonda okna 0 -> bieżący ACK (także po zakończeniu)
        if self.finished:
            # Zduplikowany koniec bloku / LAST po zakończeniu (zgubiony końcowy ACK)
            # -> ponów ACK; pozostałe ramki ignoruj.
            return [self._ack()] if f.flags & BLOCK_END else []
        if f.off < self.expected:
            # Duplikat (np. ponowienie po cofnięciu nadawcy) — bez NAK. Duplikat ramki
            # zamykającej już zatwierdzony blok -> ponów ACK (zgubiony ACK).
            if f.flags & BLOCK_END and f.off + len(f.payload) <= self.block_start:
                return [self._ack()]
            return []
        if f.off > self.expected:
            return self._nak(now)  # luka
        self.nak_pending = False   # nadawca nadaje od oczekiwanego offsetu
        self._block += f.payload
        self.expected += len(f.payload)
        if f.flags & LAST and not f.flags & BLOCK_END:
            return self._nak(now)  # LAST wymaga BLOCK_END|CRC
        if not f.flags & BLOCK_END:
            return []
        ok = bool(f.flags & CRC) and f.crc == crc32(self._block)
        if ok and self.force_nak is not None and self.force_nak():
            ok = False
        if not ok:
            self.bad_blocks += 1
            return self._nak(now)
        data = bytes(self._block)
        self._block = bytearray()
        if self.sink is not None and data:
            r = self.sink(data)
            if inspect.isawaitable(r):
                await r
        self.block_start = self.expected
        if f.flags & LAST:
            self.finished = True
        return [self._ack()]

    def _ack(self) -> Frame:
        return ack_frame(self.chan, self.gen, self.block_start, self.window)

    def _nak(self, now: float) -> list[Frame]:
        """Porzuć niepełny blok i poproś o nadanie od potwierdzonego offsetu. Gdy NAK jest
        już „w toku” (nadawca jeszcze się nie cofnął) — powtórz najwcześniej po nak_interval."""
        self.expected = self.block_start
        self._block = bytearray()
        if self.nak_pending and now - self.last_nak < self.timing.nak_interval:
            return []
        self.nak_pending = True
        self.last_nak = now
        return [nak_frame(self.chan, self.gen, self.block_start)]
