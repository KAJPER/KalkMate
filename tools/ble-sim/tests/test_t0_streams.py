"""T0: strumienie — bloki z CRC, okno, ACK/NAK, timeout, okno 0, generacje (rozdz. 6.5), sans-IO."""
import os
import random

import pytest

from kmproto import frame as fr
from kmproto.stream import RxStream, StreamFailed, StreamTiming, StreamTimeout, TxStream

T = StreamTiming(ack_timeout=2.0, max_timeouts=5, nak_interval=0.5, probe_interval=2.0)


async def pump(tx: TxStream, rx: RxStream, *, mp=166, lose=None, corrupt=None, steps=100000,
               t0=0.0, dt=0.01):
    """Symulacja łącza: nadawca -> odbiorca -> ACK/NAK. Zwraca czas końca."""
    now = t0
    for i in range(steps):
        if tx.done:
            return now
        tx.tick(now)
        f = tx.next_frame(mp, now)
        if f is None:
            now += dt
            continue
        now += 0.001                       # czas „na antenie” jednej ramki
        raw = f.encode()
        if lose and lose(f, i):
            continue
        if corrupt and corrupt(f, i):
            b = bytearray(raw)
            b[12] ^= 0xFF if len(b) > 12 else 0
            raw = bytes(b)
        for o in await rx.on_data(fr.Frame.decode(raw), now):
            if o.type == fr.ACK:
                tx.on_ack(o.off, fr.ack_window(o))
            elif o.type == fr.NAK:
                tx.on_nak(o.off)
    raise AssertionError("strumień nie zakończył się")


@pytest.mark.parametrize("size", [0, 1, 8, 4095, 4096, 4097, 100_000])
@pytest.mark.parametrize("mp", [85, 166, 498])
async def test_transfer_exact(size, mp):
    data = os.urandom(size)
    out = bytearray()
    tx = TxStream(3, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(3, 1, window=16384, sink=out.extend, timing=T)
    await pump(tx, rx, mp=mp)
    assert bytes(out) == data and rx.finished


async def test_blocks_and_flags():
    data = bytes(range(256)) * 40      # 10240 B -> bloki 4096, 4096, 2048
    tx = TxStream(1, 1, window=65536, block=4096, data=data, eof=True, timing=T)
    frames = []
    while (f := tx.next_frame(498, 0.0)) is not None:
        frames.append(f)
    ends = [f for f in frames if f.flags & fr.BLOCK_END]
    assert [f.off + len(f.payload) for f in ends] == [4096, 8192, 10240]
    assert ends[-1].flags == 0x0E and all(f.flags in (0x00, 0x0C, 0x0E) for f in frames)
    assert ends[0].crc == fr.crc32(data[:4096]) and ends[1].crc == fr.crc32(data[4096:8192])


async def test_window_limits_in_flight():
    tx = TxStream(1, 1, window=8192, block=4096, data=os.urandom(50000), eof=True, timing=T)
    sent = 0
    while (f := tx.next_frame(498, 0.0)) is not None:
        sent += len(f.payload)
    assert sent == 8192
    tx.on_ack(4096, 8192)
    while (f := tx.next_frame(498, 0.0)) is not None:
        sent += len(f.payload)
    assert sent == 4096 + 8192


async def test_window_smaller_than_block_ends_block():
    """Okno < blok (albo niewyrównane): nadawca kończy blok na granicy okna — brak zakleszczenia."""
    data = os.urandom(20000)
    out = bytearray()
    tx = TxStream(1, 1, window=3000, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=3000, sink=out.extend, timing=T)
    await pump(tx, rx)
    assert bytes(out) == data


async def test_lost_frame_nak_and_retransmit():
    data = os.urandom(30000)
    out = bytearray()
    lost = {5}
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    await pump(tx, rx, lose=lambda f, i: i in lost)
    assert bytes(out) == data


async def test_crc_error_nak_block_start():
    data = os.urandom(12000)
    out = bytearray()
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    seen = set()

    def corrupt(f, i):
        if f.flags & fr.BLOCK_END and f.off not in seen:
            seen.add(f.off)
            return True
        return False
    await pump(tx, rx, corrupt=corrupt)
    assert bytes(out) == data and rx.bad_blocks == 3


async def test_random_loss_and_corruption():
    rnd = random.Random(3)
    data = os.urandom(200_000)
    out = bytearray()
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    await pump(tx, rx, mp=498, lose=lambda f, i: rnd.random() < 0.01,
               corrupt=lambda f, i: rnd.random() < 0.01, dt=0.05)
    assert bytes(out) == data


async def test_ack_timeout_rewinds_then_rst():
    tx = TxStream(1, 1, window=16384, block=4096, data=os.urandom(10000), eof=True, timing=T)
    assert tx.next_frame(498, 0.0) is not None
    sent_before = tx.sent
    tx.tick(1.9)
    assert tx.sent == sent_before
    tx.tick(2.0)
    assert tx.sent == 0 and tx.timeouts == 1        # cofnięcie do potwierdzonego
    now = 2.0
    with pytest.raises(StreamTimeout):
        for _ in range(10):
            tx.next_frame(498, now)
            now += 2.0
            tx.tick(now)
    assert tx.failed == "E_TIMEOUT" and tx.timeouts == 5


async def test_window_zero_probe():
    data = os.urandom(9000)
    out = bytearray()
    tx = TxStream(1, 1, window=4096, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=4096, sink=out.extend, timing=T)
    # pierwszy blok
    while (f := tx.next_frame(498, 0.0)) is not None:
        for o in await rx.on_data(f, 0.0):
            tx.on_ack(o.off, 0)                    # odbiorca: okno 0 (pełny bufor)
    assert tx.acked == 4096 and tx.window == 0
    assert tx.next_frame(498, 1.0) is None          # wstrzymane
    probe = tx.next_frame(498, 2.5)
    assert probe.type == fr.DATA and len(probe.payload) == 0 and probe.flags == 0
    rx.window = 8192                               # zwolnił bufor
    (ack,) = await rx.on_data(probe, 2.5)
    assert ack.type == fr.ACK and ack.off == 4096
    tx.on_ack(ack.off, fr.ack_window(ack))
    await pump(tx, rx, t0=3.0)
    assert bytes(out) == data


async def test_nak_rate_limited():
    rx = RxStream(1, 1, window=16384, timing=T)
    f = fr.Frame(fr.DATA, 0, 1, 1, 1000, b"x")
    assert len(await rx.on_data(f, 0.0)) == 1
    assert await rx.on_data(f, 0.3) == []
    assert len(await rx.on_data(f, 0.6)) == 1
    assert await rx.on_data(fr.Frame(fr.DATA, 0, 1, 1, 0, b""), 0.7) != []  # sonda -> ACK


async def test_resume_from_offset_new_generation():
    data = os.urandom(40000)
    out = bytearray(data[:12288])                  # potwierdzone przed zerwaniem
    tx = TxStream(9, 2, window=16384, block=4096, data=data, start=12288, eof=True, timing=T)
    rx = RxStream(9, 2, window=16384, sink=out.extend, start=12288, timing=T)
    await pump(tx, rx)
    assert bytes(out) == data
    first = TxStream(9, 2, window=16384, block=4096, data=data, start=12288, eof=True).next_frame(498, 0)
    assert first.off == 12288 and first.seq == 2


async def test_tunnel_flush_blocks_and_half_close():
    out = bytearray()
    tx = TxStream(7, 1, window=65536, block=4096, timing=T)
    rx = RxStream(7, 1, window=65536, sink=out.extend, timing=T)
    tx.write(b"ClientHello" * 10)
    f = tx.next_frame(498, 0.0)
    assert f.flags == fr.BLOCK_END | fr.CRC and f.off == 0      # flush = koniec bloku
    for o in await rx.on_data(f, 0.0):
        tx.on_ack(o.off, fr.ack_window(o))
    tx.write(b"more")
    tx.finish()
    await pump(tx, rx, t0=1.0)
    assert bytes(out) == b"ClientHello" * 10 + b"more" and rx.finished
    # LAST bez danych (półzamknięcie po wysłaniu wszystkiego)
    tx2 = TxStream(8, 1, window=65536, block=4096, timing=T)
    rx2 = RxStream(8, 1, window=65536, timing=T)
    tx2.finish()
    f = tx2.next_frame(498, 0.0)
    assert f.flags == 0x0E and f.payload == b"" and f.crc == 0
    (a,) = await rx2.on_data(f, 0.0)
    tx2.on_ack(a.off, fr.ack_window(a))
    assert tx2.done and rx2.finished


# --- errata p.10: jedna reguła NAK/wznawiania dla FW/IOS/AND/SIM -------------------

def _blk(tx, n=None, mp=498, now=0.0):
    out = []
    while (n is None or len(out) < n) and (f := tx.next_frame(mp, now)) is not None:
        out.append(f)
    return out


async def test_gap_mid_block_nak_block_start_no_storm():
    """Luka w środku bloku: NAK(początek bloku), porzucony niepełny blok, ramki „w locie”
    nie wywołują kolejnych NAK, po cofnięciu nadawcy transfer idzie dalej bez timeoutu."""
    data = os.urandom(10000)
    out = bytearray()
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    frames = _blk(tx)
    # blok 0 (0..4096) przyjęty w całości
    replies = []
    for f in frames:
        if f.off < 4096:
            replies += await rx.on_data(f, 0.0)
    assert [r.type for r in replies] == [fr.ACK] and replies[0].off == 4096
    tx.on_ack(4096, 16384)
    # w bloku 1 ginie druga ramka -> jeden NAK(4096), reszta bez odpowiedzi
    b1 = [f for f in frames if f.off >= 4096]
    naks = []
    for f in [b1[0]] + b1[2:]:
        naks += await rx.on_data(f, 0.01)
    assert [(r.type, r.off) for r in naks] == [(fr.NAK, 4096)]
    assert rx.expected == 4096
    tx.on_nak(4096)
    assert tx.sent == 4096 and tx.naks == 1
    await pump(tx, rx, t0=0.02)
    assert bytes(out) == data and tx.timeouts == 0 and tx.naks == 0


async def test_corrupt_block_crc_then_recovers():
    data = os.urandom(9000)
    out = bytearray()
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    done = set()

    def corrupt(f, i):
        if f.flags & fr.BLOCK_END and f.off >= 4096 and not done:
            done.add(1)
            return True
        return False
    await pump(tx, rx, corrupt=corrupt)
    assert bytes(out) == data and rx.bad_blocks == 1 and tx.timeouts == 0


async def test_lost_final_ack_reacked_on_last_duplicate():
    data = os.urandom(5000)
    out = bytearray()
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    for f in _blk(tx):
        for o in await rx.on_data(f, 0.0):
            if o.off == 4096:
                tx.on_ack(o.off, fr.ack_window(o))   # końcowy ACK(5000) ginie
    assert rx.finished and not tx.done
    tx.tick(2.0)                                       # timeout -> cofnięcie do 4096
    again = _blk(tx, now=2.0)
    assert again[0].off == 4096 and again[-1].flags & fr.LAST
    assert await rx.on_data(again[0], 2.0) == []      # nie-BLOCK_END po zakończeniu: cisza
    (a,) = await rx.on_data(again[-1], 2.0)           # duplikat LAST -> ponowny ACK
    assert a.type == fr.ACK and a.off == 5000
    tx.on_ack(a.off, fr.ack_window(a))
    assert tx.done and bytes(out) == data


async def test_lost_mid_ack_duplicate_block_end_reacked():
    data = os.urandom(8192)
    rx = RxStream(1, 1, window=4096, timing=T)
    tx = TxStream(1, 1, window=4096, block=4096, data=data, eof=True, timing=T)
    b0 = _blk(tx)
    for f in b0:
        await rx.on_data(f, 0.0)                     # ACK(4096) ginie
    tx.tick(2.0)
    again = _blk(tx, now=2.0)
    replies = []
    for f in again:
        replies += await rx.on_data(f, 2.0)
    assert [(r.type, r.off) for r in replies] == [(fr.ACK, 4096)]


async def test_persistent_corruption_rst_after_nak_limit():
    tx = TxStream(1, 1, window=16384, block=4096, data=os.urandom(6000), eof=True, timing=T)
    rx = RxStream(1, 1, window=16384, timing=T)
    with pytest.raises(StreamTimeout) as ei:
        await pump(tx, rx, corrupt=lambda f, i: bool(f.flags & fr.BLOCK_END) and f.off < 4096)
    assert ei.value.err == "E_TIMEOUT" and ei.value.fields == {"detail": "nak_limit"}
    assert tx.failed == "E_TIMEOUT" and tx.naks == T.max_naks == 16 and tx.timeouts == 0


async def test_duplicates_ignored_without_nak():
    data = os.urandom(3000)
    out = bytearray()
    rx = RxStream(1, 1, window=16384, sink=out.extend, timing=T)
    tx = TxStream(1, 1, window=16384, block=4096, data=data, eof=True, timing=T)
    fs = _blk(tx)
    replies = []
    for f in [fs[0], fs[0], fs[1], fs[0], fs[1]] + fs[2:]:
        replies += await rx.on_data(f, 0.0)
    assert [(r.type, r.off) for r in replies] == [(fr.ACK, 3000)] and bytes(out) == data


async def test_sender_nak_offset_rules():
    tx = TxStream(1, 1, window=16384, block=4096, data=os.urandom(12000), eof=True, timing=T)
    _blk(tx)
    assert tx.sent == 12000
    tx.on_ack(4096, 16384)
    tx.on_nak(0)                                     # spóźniony (< acked) — ignoruj
    assert tx.sent == 12000 and tx.naks == 0
    tx.on_nak(8192)                                  # niejawny ACK(8192) + cofnięcie
    assert tx.acked == 8192 and tx.sent == 8192 and tx.naks == 1
    _blk(tx)
    with pytest.raises(StreamFailed) as ei:
        tx.on_nak(12001)                             # > najwyższego nadanego -> E_PROTO
    assert ei.value.err == "E_PROTO" and tx.failed == "E_PROTO"


async def test_ack_after_timeout_rewind_accepted():
    tx = TxStream(1, 1, window=16384, block=4096, data=os.urandom(9000), eof=True, timing=T)
    _blk(tx)
    tx.tick(2.0)
    assert tx.sent == 0
    tx.on_ack(4096, 16384)                           # ACK sprzed cofnięcia — nadal ważny
    assert tx.acked == 4096 and tx.sent == 4096 and tx.block_start == 4096
