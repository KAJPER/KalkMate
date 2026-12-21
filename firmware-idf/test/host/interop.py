#!/usr/bin/env python3
"""Porownanie ramek C++ (ble/proto) z referencja Python (tools/ble-sim/kmproto).
Uzycie: interop.py <wyjscie interop_dump>"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools" / "ble-sim"))
from kmproto.ctrl import fragment  # noqa: E402
from kmproto.frame import BLOCK_END, REQ, max_payload  # noqa: E402
from kmproto.stream import TxStream  # noqa: E402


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
    return out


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
