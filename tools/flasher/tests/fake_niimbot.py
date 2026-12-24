"""Atrapa drukarki Niimbot (B1 / B1 Pro) dla testow bez sprzetu.

FakeDevice mowi protokolem Niimbot (odpowiedzi jak w zrzucie B1 Pro fw 2.12
z niimbluelib test/dumps.ts), sklada odebrane wiersze w obraz i pozwala
symulowac problemy laczy Bluetooth SPP: nieudane otwarcie portu, zgubione
pakiety, smieci w strumieniu, opoznienia, "zalanie" wierszami, zajeta drukarke,
otwarta klapke, zerwane polaczenie. FakeDevice.factory podaje sie jako
serial_factory (w miejsce serial.Serial).
"""
import struct
import threading
import time

import serial


def pkt(cmd, data=b""):
    data = bytes(data)
    chk = cmd ^ len(data)
    for b in data:
        chk ^= b
    return b"\x55\x55" + bytes([cmd, len(data)]) + data + bytes([chk]) + b"\xaa\xaa"


class FakeDevice:
    def __init__(self, model=4097, *, protocol=(3, 2), connect_result=3, fail_opens=0,
                 open_error="OSError(22, 'The semaphore timeout period has expired.', None, 121)",
                 silent=False, drop_first=0, garbage=b"", latency=0.0, busy_starts=0,
                 lid_open=False, paper=True, min_row_gap=0.0, mute_after=None, status_error=0,
                 drop_after_end=False, refuse_after_end=0):
        self.model = model
        self.protocol = protocol
        self.connect_result = connect_result
        self.fail_opens = fail_opens
        self.open_error = open_error
        self.silent = silent
        self.drop = drop_first
        self.garbage = garbage
        self.latency = latency
        self.busy_starts = busy_starts
        self.lid_open = lid_open
        self.paper = paper
        self.min_row_gap = min_row_gap
        self.mute_after = mute_after          # po tej komendzie drukarka milknie
        self.status_error = status_error
        self.drop_after_end = drop_after_end
        self.refuse_after_end = refuse_after_end   # tyle ustawien odrzuca po wydruku
        self.refuse = 0
        self.muted = False
        self.opens = 0
        self.open_handles = 0
        self.handles = []
        self.received = []                    # (cmd, data) wszystkie pakiety
        self.rows_dropped = 0
        self.job = None
        self.jobs = []                        # zakonczone zadania
        self._last_row = None
        self.lock = threading.Lock()

    # -- "serial.Serial(port, baud, timeout=..., write_timeout=...)" --
    def factory(self, port, baud=115200, timeout=None, write_timeout=None):
        with self.lock:
            self.opens += 1
            if self.opens <= self.fail_opens:
                raise serial.SerialException(f"could not open port '{port}': {self.open_error}")
            self.open_handles += 1
        h = FakeSerial(self, port, timeout)
        self.handles.append(h)
        return h

    def commands(self):
        return [c for c, _ in self.received]

    # -- logika drukarki --
    def handle(self, cmd, data, now):
        """Zwraca bajty odpowiedzi (moze b"")."""
        self.received.append((cmd, data))
        if self.silent or self.muted:
            return b""
        if self.drop:
            self.drop -= 1
            return b""
        if cmd in (0x83, 0x84, 0x85):
            self._row(cmd, data, now)
            return b""
        out = self._respond(cmd, data)
        if self.mute_after is not None and cmd == self.mute_after:
            self.muted = True
        if out and self.garbage:
            out = self.garbage + out
        return out

    def _respond(self, cmd, data):
        if cmd == 0xC1:
            return pkt(0xC2, [self.connect_result]) if self.connect_result is not None else b""
        if cmd == 0xA5:
            d = bytes([0x30, 0x30, 0x0C, 0x1C, 0, 0x96, 0, 0, 0, 0x0A, 1, *self.protocol, 6, 0x22, 0])
            return pkt(0xB5, d)
        if cmd == 0x40:
            key = data[0]
            val = {8: struct.pack(">H", self.model), 9: b"\x02\x0c", 12: b"\x02\x01", 10: b"\x28",
                   11: b"I304031441", 3: b"\x01"}.get(key, b"\x00")
            return pkt(0x40 + key, val)
        if cmd == 0xDC:
            lid = 1 if self.lid_open else 0
            pap = 0 if self.paper else 1
            if data[:1] == b"\x04":
                return pkt(0xD9, bytes([0x1D, 0xDE, 0x28, 0x47, lid, pap, 1, 0, 0, 0, 0, 0, 0]))
            return pkt(0xDD, bytes([0] * 9 + [lid, 40, pap, 1]))
        if cmd in (0x21, 0x23) and self.refuse:
            self.refuse -= 1
            return pkt(cmd + 0x10, b"\x00")
        if cmd in (0x21, 0x23):
            return pkt(cmd + 0x10, b"\x01")
        if cmd == 0x01:
            if self.lid_open or not self.paper or self.busy_starts:
                if self.busy_starts:
                    self.busy_starts -= 1
                return pkt(0x02, b"\x00")
            if self.job is not None and not self.job["ended"]:
                return pkt(0x02, b"\x00")
            self.job = {"start": data, "total": struct.unpack(">H", data[:2])[0], "page_start": False,
                        "size": None, "rows": {}, "page_end": False, "printed": 0, "ended": False}
            return pkt(0x02, b"\x01")
        if cmd == 0x03:
            if self.job is None:
                return pkt(0xDB, b"\x18")
            self.job["page_start"] = True
            return pkt(0x04, b"\x01")
        if cmd == 0x13:
            if self.job is None:
                return pkt(0xDB, b"\x18")
            rows, cols, copies = struct.unpack(">HHH", data[:6])
            self.job["size"] = {"raw": data, "rows": rows, "cols": cols, "copies": copies}
            return pkt(0x14, b"\x01")
        if cmd == 0xE3:
            if self.job is None or self.job["size"] is None:
                return pkt(0xE4, b"\x00")
            self.job["page_end"] = True
            return pkt(0xE4, b"\x01")
        if cmd == 0xA3:
            j = self.job
            page = 0
            err = 0
            if j is not None and j["page_end"]:
                complete = len(j["rows"]) == j["size"]["rows"]
                if not complete:
                    err = 0x06              # blad danych - brakuje wierszy
                elif self.status_error:
                    err = self.status_error
                else:
                    j["printed"] = min(j["size"]["copies"], j["printed"] + 1)
                page = j["printed"]
            return pkt(0xB3, struct.pack(">HBB", page, 100, 100) + bytes([0, 0, err, 0, 0, 0]))
        if cmd == 0xF3:
            if self.job is not None:
                self.job["ended"] = True
                self.jobs.append(self.job)
                self.refuse = self.refuse_after_end
                self.job = None
            if self.drop_after_end:
                self.drop += 1
            return pkt(0xF4, b"\x01")
        return pkt(0x00, b"\x00")

    def _row(self, cmd, data, now):
        if self.min_row_gap and self._last_row is not None and now - self._last_row < self.min_row_gap:
            self.rows_dropped += 1          # przepelniony bufor drukarki
            self._last_row = now
            return
        self._last_row = now
        j = self.job
        if j is None or j["size"] is None:
            return
        bpr = j["size"]["cols"] // 8
        pos = struct.unpack(">H", data[:2])[0]
        if cmd == 0x84:
            rep, row = data[2], bytes(bpr)
        elif cmd == 0x85:
            rep, row = data[5], bytes(data[6:])
        else:
            rep = data[5]
            r = bytearray(bpr)
            idx = data[6:]
            for k in range(0, len(idx), 2):
                px = struct.unpack(">H", idx[k:k + 2])[0]
                r[px // 8] |= 0x80 >> (px % 8)
            row = bytes(r)
        for k in range(rep):
            j["rows"][pos + k] = row


class FakeSerial:
    """Minimalny odpowiednik serial.Serial (read/write/in_waiting/reset/close)."""

    def __init__(self, dev, port, timeout):
        self.dev = dev
        self.port = port
        self.timeout = timeout
        self.is_open = True
        self.broken = False
        self.queue = []          # [(czas_gotowosci, bajty)]
        self.pending = b""
        self.writes = []

    def _ready(self):
        now = time.monotonic()
        while self.queue and self.queue[0][0] <= now:
            self.pending += self.queue.pop(0)[1]
        return self.pending

    @property
    def in_waiting(self):
        self._check()
        return len(self._ready())

    def _check(self):
        if not self.is_open:
            raise serial.SerialException("Attempting to use a port that is not open")
        if self.broken:
            raise serial.SerialException("ClearCommError failed (OSError(22, 'device gone', None, 1167))")

    def read(self, n=1):
        self._check()
        end = time.monotonic() + (self.timeout or 0)
        while not self._ready():
            left = end - time.monotonic()
            if left <= 0:
                return b""
            nxt = self.queue[0][0] - time.monotonic() if self.queue else left
            time.sleep(max(0.0005, min(left, nxt)))
        out, self.pending = self.pending[:n], self.pending[n:]
        return out

    def write(self, data):
        self._check()
        self.writes.append(bytes(data))
        now = time.monotonic()
        buf = bytes(data)
        while True:
            i = buf.find(b"\x55\x55")
            if i < 0 or len(buf) < i + 4:
                break
            ln = buf[i + 3]
            end = i + 4 + ln + 3
            cmd, payload = buf[i + 2], buf[i + 4:i + 4 + ln]
            buf = buf[end:]
            resp = self.dev.handle(cmd, payload, now)
            if resp:
                self.queue.append((now + self.dev.latency, resp))
        return len(data)

    def flush(self):
        self._check()

    def reset_input_buffer(self):
        self._check()
        self._ready()
        self.pending = b""

    def reset_output_buffer(self):
        self._check()

    def close(self):
        if self.is_open:
            self.is_open = False
            with self.dev.lock:
                self.dev.open_handles -= 1


class MultiPort:
    """Kilka portow COM -> rozne urzadzenia (np. wychodzacy dziala, przychodzacy milczy)."""

    def __init__(self, **devices):
        self.devices = devices

    def factory(self, port, baud=115200, timeout=None, write_timeout=None):
        dev = self.devices.get(port)
        if dev is None:
            raise serial.SerialException(
                f"could not open port '{port}': FileNotFoundError(2, 'The system cannot find the file specified.', None, 2)")
        return dev.factory(port, baud, timeout, write_timeout)
