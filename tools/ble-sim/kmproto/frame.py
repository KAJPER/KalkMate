"""Ramki protokołu BLE KalkMate (docs/ble-protocol.md, rozdz. 5–6).

Nagłówek 12 B little-endian: type u8, flags u8, chan u16, seq u16, off u32, len u16,
potem payload i opcjonalny CRC32 (IEEE, jak zlib.crc32).
"""
from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass, field

# --- UUID (rozdz. 5) -------------------------------------------------------
SERVICE = "306e0100-9a17-448e-9484-63cf92cc0b29"
CTRL_RX = "306e0101-9a17-448e-9484-63cf92cc0b29"  # telefon -> kalkulator (REQ/RESP/EVT/ERR)
CTRL_TX = "306e0102-9a17-448e-9484-63cf92cc0b29"  # kalkulator -> telefon (notify)
DATA_RX = "306e0103-9a17-448e-9484-63cf92cc0b29"  # telefon -> kalkulator (DATA, ACK/NAK/RST)
DATA_TX = "306e0104-9a17-448e-9484-63cf92cc0b29"  # kalkulator -> telefon (notify)
INFO = "306e0105-9a17-448e-9484-63cf92cc0b29"     # odczyt szyfrowany, JSON <= 64 B

CHAR_NAMES = {CTRL_RX: "CTRL_RX", CTRL_TX: "CTRL_TX", DATA_RX: "DATA_RX",
              DATA_TX: "DATA_TX", INFO: "INFO"}

PROTO_P = 1
PROTO_PM = 1
MIN_MTU = 104
HEADER_LEN = 12
CRC_LEN = 4
DEFAULT_MAX_MSG = 32768
DEFAULT_BLOCK = 4096
DEFAULT_CALC_RX_WINDOW = 16384
DEFAULT_PHONE_WINDOW = 65536

# --- typy ramek (6.2) -----------------------------------------------------
REQ, RESP, EVT, ERR = 0x01, 0x02, 0x03, 0x04
DATA, ACK, NAK, RST = 0x10, 0x11, 0x12, 0x13
CTRL_TYPES = {REQ, RESP, EVT, ERR}
STREAM_TYPES = {DATA, ACK, NAK, RST}
TYPE_NAMES = {REQ: "REQ", RESP: "RESP", EVT: "EVT", ERR: "ERR",
              DATA: "DATA", ACK: "ACK", NAK: "NAK", RST: "RST"}

# --- flagi (6.3) ------------------------------------------------------------
FIRST, LAST, CRC, BLOCK_END = 0x01, 0x02, 0x04, 0x08

_HDR = struct.Struct("<BBHHIH")
assert _HDR.size == HEADER_LEN


def crc32(data: bytes | bytearray | memoryview) -> int:
    """CRC32 IEEE 802.3 (init/xorout 0xFFFFFFFF). Wektor: crc32(b"123456789") == 0xCBF43926."""
    return zlib.crc32(data) & 0xFFFFFFFF


def max_payload(mtu: int) -> int:
    """maxPayload = ATT_MTU - 3 - 12 - 4 (6.1)."""
    return mtu - 3 - HEADER_LEN - CRC_LEN


class FrameError(ValueError):
    pass


@dataclass
class Frame:
    type: int
    flags: int = 0
    chan: int = 0
    seq: int = 0
    off: int = 0
    payload: bytes = b""
    crc: int | None = None  # obecny wyłącznie, gdy flags & CRC
    raw_len: int = field(default=0, compare=False)

    def encode(self) -> bytes:
        if len(self.payload) > 0xFFFF:
            raise FrameError("payload > 65535")
        out = _HDR.pack(self.type, self.flags, self.chan, self.seq, self.off,
                        len(self.payload)) + bytes(self.payload)
        if self.flags & CRC:
            if self.crc is None:
                raise FrameError("flaga CRC bez wartości crc")
            out += struct.pack("<I", self.crc & 0xFFFFFFFF)
        return out

    @classmethod
    def decode(cls, buf: bytes | bytearray) -> "Frame":
        if len(buf) < HEADER_LEN:
            raise FrameError("ramka krótsza niż nagłówek")
        t, fl, chan, seq, off, ln = _HDR.unpack_from(buf, 0)
        need = HEADER_LEN + ln + (CRC_LEN if fl & CRC else 0)
        if len(buf) != need:
            raise FrameError(f"zła długość ramki: {len(buf)} != {need}")
        payload = bytes(buf[HEADER_LEN:HEADER_LEN + ln])
        c = struct.unpack_from("<I", buf, HEADER_LEN + ln)[0] if fl & CRC else None
        return cls(t, fl, chan, seq, off, payload, c, raw_len=len(buf))

    # --- pomocnicze -------------------------------------------------------
    @property
    def is_ctrl(self) -> bool:
        return self.type in CTRL_TYPES

    @property
    def is_stream(self) -> bool:
        return self.type in STREAM_TYPES

    def describe(self) -> str:
        fl = "|".join(n for b, n in ((FIRST, "FIRST"), (LAST, "LAST"), (CRC, "CRC"),
                                     (BLOCK_END, "BLOCK_END")) if self.flags & b) or "-"
        return (f"{TYPE_NAMES.get(self.type, hex(self.type))} fl={fl} chan={self.chan} "
                f"seq={self.seq} off={self.off} len={len(self.payload)}")


def ack_frame(chan: int, gen: int, off: int, window: int) -> Frame:
    return Frame(ACK, 0, chan, gen, off, struct.pack("<I", window))


def ack_window(frame: Frame) -> int:
    if len(frame.payload) != 4:
        raise FrameError("ACK bez 4-bajtowego okna")
    return struct.unpack("<I", frame.payload)[0]


def nak_frame(chan: int, gen: int, off: int) -> Frame:
    return Frame(NAK, 0, chan, gen, off, b"")


def valid_on_char(frame_type: int, char_uuid: str) -> bool:
    """Ramka o typie nieprawidłowym dla charakterystyki -> odrzucić (6.2)."""
    if char_uuid in (CTRL_RX, CTRL_TX):
        return frame_type in CTRL_TYPES
    if char_uuid in (DATA_RX, DATA_TX):
        return frame_type in STREAM_TYPES
    return False
