#!/usr/bin/env python3
"""Porownanie ramek C++ (ble/proto) z referencja Python (tools/ble-sim/kmproto).
Uzycie: interop.py <wyjscie interop_dump>"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools" / "ble-sim"))
from kmproto.ctrl import fragment  # noqa: E402
from kmproto import frame as fr  # noqa: E402
from kmproto.frame import BLOCK_END, REQ, max_payload  # noqa: E402
from kmproto.stream import RxStream, StreamFailed, StreamTiming, TxStream  # noqa: E402

# Czas w ms (jak w C++) — liczby calkowite, bez bledow zaokraglen float.
MS = StreamTiming(ack_timeout=2000, max_timeouts=5, nak_interval=500, probe_interval=2000)
FAULTS = [  # jak w interop_dump.cpp: (total, win, blk, mtu, drop, corrupt, dropR, corruptAll)
    (10000, 16384, 4096, 517, {3}, set(), set(), False),
    (10000, 16384, 4096, 185, set(), {25}, set(), False),
    (5000, 16384, 4096, 517, set(), set(), {2}, False),
    (6000, 16384, 4096, 517, set(), set(), set(), True),
    (12000, 8192, 4096, 517, {2, 15}, {9}, {1, 3}, False),
    (9000, 3000, 1024, 104, {4, 5, 30}, {12}, {2, 6}, False),
    (8192, 4096, 4096, 517, set(), set(), {1}, False),
]


def _sync(coro):
    """RxStream.on_data jest async, ale bez sinka nie czeka — wykonaj synchronicznie."""
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value
    raise RuntimeError("on_data nie zakonczylo sie synchronicznie")


def faults():
    out = []
    for total, win, blk, mtu, drop, corrupt, drop_r, corrupt_all in FAULTS:
        data = bytes((i * 13 + 5) & 255 for i in range(total))
        tx = TxStream(5, 1, window=win, block=blk, data=data, eof=True, timing=MS)
        rx = RxStream(5, 1, window=win, timing=MS)
        out.append(f"# fault {total} {win} {blk} {mtu}")
        now = k = r = 0
        stop = False
        for _ in range(3000):
            if stop or tx.done:
                break
            try:
                tx.tick(now)
            except StreamFailed as e:
                out.append(f"X {e.err} {e.detail}")
                break
            burst = []
            while (f := tx.next_frame(max_payload(mtu), now)) is not None:
                burst.append(f.encode())
            if not burst:
                now += 500
                continue
            for raw in burst:
                out.append("D " + raw.hex())
                k += 1
                if k in drop:
                    continue
                if (corrupt_all or k in corrupt) and len(raw) > 12:
                    b = bytearray(raw)
                    b[12] ^= 0x5A
                    raw = bytes(b)
                replies = _sync(rx.on_data(fr.Frame.decode(raw), now))
                now += 1
                for o in replies:
                    out.append("R " + o.encode().hex())
                    r += 1
                    if r in drop_r:
                        continue
                    if o.type == fr.ACK:
                        tx.on_ack(o.off, fr.ack_window(o))
                    else:
                        try:
                            tx.on_nak(o.off)
                        except StreamFailed as e:
                            out.append(f"X {e.err} {e.detail}")
                            stop = True
                            break
                if stop:
                    break
        out.append(f"E {1 if tx.done else 0} {rx.block_start}")
    return out


def expected():
    out = []
    for L in (1, 14, 166, 167, 500, 2000):
        for mp in (20, 166, 498):
            msg = bytes(ord("a") + (i * 7) % 26 for i in range(L))
            out.append(f"# ctrl {L} {mp}")
            out += ["F " + f.encode().hex() for f in fragment(REQ, 0x0102, msg, mp)]
    for total, win, blk, mtu in ((8, 65536, 4096, 517), (10000, 16384, 4096, 517), (10000, 5000, 4096, 185),
                                 (4096, 65536, 4096, 517), (9000, 3000, 1024, 104), (0, 65536, 4096, 517)):
        data = bytes((i * 7 + 3) & 255 for i in range(total))
        tx = TxStream(3, 1, window=win, block=blk, data=data, eof=True)
        out.append(f"# stream {total} {win} {blk} {mtu}")
        for _ in range(100000):
            if tx.done:
                break
            f = tx.next_frame(max_payload(mtu), 0.0)
            if f is None:
                break
            out.append("D " + f.encode().hex())
            if f.flags & BLOCK_END:
                tx.on_ack(f.off + len(f.payload), win)
    return out + faults()


def main():
    got = Path(sys.argv[1]).read_text().split("\n")
    got = [g for g in got if g]
    exp = expected()
    bad = sum(1 for a, b in zip(got, exp) if a != b) + abs(len(got) - len(exp))
    for a, b in zip(got, exp):
        if a != b:
            print("ROZNICA\n C++: " + a[:120] + "\n  Py: " + b[:120])
            break
    print(f"interop: {len(exp)} linii, {bad} roznic")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
