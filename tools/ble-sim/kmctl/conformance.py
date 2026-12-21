"""`kmctl conformance` — zestaw zgodności (rozdz. 19.3) przeciw kmsim albo prawdziwemu kalkulatorowi.

Scenariusze używają wyłącznie protokołu (bez dostępu do wnętrza symulatora), więc
ten sam zestaw służy w T1 (kmsim) i T4 (PCB v4). Scenariusze oznaczone `sim_only`
wymagają sterowania symulatorem (np. wymuszenie stanu) i są pomijane dla sprzętu.
"""
from __future__ import annotations

import asyncio
import json
import random
import struct
import time
import traceback
from dataclasses import dataclass
from typing import Awaitable, Callable

from kmproto import frame as fr
from kmproto import vectors as V
from kmproto.commands import RpcError
from kmproto.ctrl import Reassembler, encode_json, fragment

from .phone import PhoneClient


@dataclass
class Ctx:
    connect: Callable[[], Awaitable[PhoneClient]]   # nowe połączenie + hello
    connect_raw: Callable[[], Awaitable[PhoneClient]]  # połączenie + INFO + CCCD, bez hello
    code: str                                       # kod AI
    sim: object | None = None                       # SimDevice (tylko target sim)
    mock: object | None = None


SCENARIOS: list[tuple[str, Callable, bool]] = []


def scenario(name: str, sim_only: bool = False):
    def deco(fn):
        SCENARIOS.append((name, fn, sim_only))
        return fn
    return deco


def expect_err(e: Exception, code: str):
    assert isinstance(e, RpcError) and e.err == code, f"oczekiwano {code}, jest {e!r}"


async def must_fail(coro, code: str) -> RpcError:
    try:
        await coro
    except RpcError as e:
        expect_err(e, code)
        return e
    raise AssertionError(f"oczekiwano błędu {code}")


# --- T0: wektory --------------------------------------------------------------
@scenario("T0 wektory Załącznika A")
async def sc_vectors(ctx: Ctx):
    assert fr.crc32(V.A0_CRC_INPUT) == V.A0_CRC
    assert fragment(fr.REQ, 1, V.A1_PAYLOAD, 498)[0].encode() == V.A1_PING_REQ
    assert fragment(fr.RESP, 1, V.A2_PAYLOAD, 498)[0].encode() == V.A2_RESP
    fs = fragment(fr.REQ, 2, V.A3_MSG, 20)
    assert [f.encode() for f in fs] == [V.A3_FRAG1, V.A3_FRAG2]
    r = Reassembler()
    assert r.feed(fr.Frame.decode(V.A3_FRAG1)) is None
    assert r.feed(fr.Frame.decode(V.A3_FRAG2)).data == V.A3_MSG
    f = fr.Frame.decode(V.A4_DATA)
    assert f.payload == V.A4_PAYLOAD and f.crc == V.A4_CRC
    assert fr.ack_frame(3, 1, 8, 16384).encode() == V.A5_ACK


# --- T1: sesja ------------------------------------------------------------------
@scenario("hello: pola odpowiedzi, sesja zablokowana")
async def sc_hello(ctx: Ctx):
    p = await ctx.connect()
    h = p.hello
    for k in ("p", "pm", "fw", "dev", "name", "hw", "caps", "maxMsg", "block", "rxWindow",
              "locked", "state", "bondId"):
        assert k in h, k
    assert h["locked"] is True and h["name"] == "KalkMate-" + h["dev"][-4:]
    assert p.info["p"] == h["p"] and p.info["pm"] == h["pm"]
    await must_fail(p.call("settings.get"), "E_LOCKED")
    st = await p.call("status.get")
    assert "wifi" not in st and "account" not in st and "bat" in st
    await p.close()


@scenario("hello: niezgodna wersja / za małe MTU")
async def sc_hello_version(ctx: Ctx):
    p = await ctx.connect_raw()
    e = await must_fail(p.say_hello(p=0, pm=0), "E_PROTO")
    assert e.fields.get("detail") == "version"
    e = await must_fail(p.say_hello(p=9, pm=9), "E_PROTO")
    e = await must_fail(p.say_hello(mtu=100), "E_PROTO")
    assert e.fields.get("detail") == "mtu"
    await p.say_hello()
    await p.close()


@scenario("unlock: zły kod -> E_AUTH{left}, dobry -> odblokowanie, auth.lock")
async def sc_unlock(ctx: Ctx):
    p = await ctx.connect()
    bad = "9" * (len(ctx.code) + 1)
    e = await must_fail(p.unlock(bad), "E_AUTH")
    assert isinstance(e.fields.get("left"), int)
    r = await p.unlock(ctx.code)
    assert r["locked"] is False
    st = await p.call("status.get")
    assert "wifi" in st and "account" in st
    await p.call("auth.lock")
    await must_fail(p.call("settings.get"), "E_LOCKED")
    await p.close()


@scenario("unlock: blokada po 5 próbach (E_AUTH_LOCKOUT)", sim_only=True)
async def sc_lockout(ctx: Ctx):
    p = await ctx.connect()
    for i in range(5):
        e = await must_fail(p.unlock("0000000"), "E_AUTH")
    assert e.fields["left"] == 0
    e = await must_fail(p.unlock(ctx.code), "E_AUTH_LOCKOUT")
    assert 0 < e.fields["retryAfterMs"] <= 60000
    ctx.sim.lock_until = 0            # przyspieszenie czasu w symulatorze
    await must_fail(p.unlock("0000000"), "E_AUTH")
    assert ctx.sim.lock_dur == 120    # kolejna błędna podwaja blokadę
    ctx.sim.lock_until = 0
    await p.unlock(ctx.code)
    await p.close()


@scenario("komendy: nieznana, złe argumenty, za głęboki JSON")
async def sc_bad(ctx: Ctx):
    p = await ctx.connect()
    await p.unlock(ctx.code)
    await must_fail(p.call("nie.ma"), "E_UNKNOWN_CMD")
    await must_fail(p.call("settings.set", values={"brightness": 99}), "E_BAD_REQ")
    await must_fail(p.call("settings.set", values={"autoSleep": 1}), "E_BAD_REQ")
    await must_fail(p.call("wifi.add", ssid="", **{"pass": "x"}), "E_BAD_REQ")
    await must_fail(p.call("wifi.add", ssid="A", **{"pass": "short"}), "E_BAD_REQ")
    await must_fail(p.call("hist.get", idx=-1), "E_BAD_REQ")
    await must_fail(p.call("ping", a={"b": {"c": {"d": {"e": 1}}}}), "E_BAD_REQ")
    await p.close()


@scenario("odczyty: status/fw/settings/ble/wifi/bonds/listy")
async def sc_reads(ctx: Ctx):
    p = await ctx.connect()
    await p.unlock(ctx.code)
    fi = await p.call("fw.info")
    assert fi["version"] == p.hello["fw"]
    s = await p.call("settings.get")
    assert len(s["langs"]) == 12 and "otaBeta" in s["values"]
    b = await p.call("ble.get")
    assert b["mode"] in ("off", "ai", "always")
    w = await p.call("wifi.list")
    assert w["max"] == 8 and all("pass" not in n for n in w["nets"])
    bl = await p.call("bonds.list")
    assert bl["max"] == 3 and all(x["self"] == (x["id"] == p.hello["bondId"]) for x in bl["bonds"])
    for c in ("hist.list", "notes.list", "tests.list", "queue.list", "ota.status"):
        await p.call(c)
    await p.close()


@scenario("ustawienia: zapis wszystko-albo-nic i przywrócenie")
async def sc_settings(ctx: Ctx):
    p = await ctx.connect()
    await p.unlock(ctx.code)
    before = (await p.call("settings.get"))["values"]
    await must_fail(p.call("settings.set", values={"brightness": 3, "language": 99}), "E_BAD_REQ")
    assert (await p.call("settings.get"))["values"] == before
    nb = (before["brightness"] + 1) % 16
    r = await p.call("settings.set", values={"brightness": nb})
    assert r["values"]["brightness"] == nb
    await p.call("settings.set", values={"brightness": before["brightness"]})
    await p.close()


@scenario("bloby: hist.get / tests.get z kontrolą CRC całości")
async def sc_blobs(ctx: Ctx):
    p = await ctx.connect()
    await p.unlock(ctx.code)
    h = await p.call("hist.list")
    if h["items"]:
        _, data = await p.get_blob("hist.get", idx=0)
        assert "a" in json.loads(data)
    t = await p.call("tests.list")
    if t["tests"]:
        _, data = await p.get_blob("tests.get", idx=0)
        assert "c" in json.loads(data)
    await must_fail(p.call("hist.get", idx=99), "E_NOT_FOUND")
    await p.close()


# --- warstwa ramek ----------------------------------------------------------
@scenario("ramki: duże żądanie we fragmentach, E_CRC, E_PROTO, E_REASM_TIMEOUT, E_NO_STREAM")
async def sc_frames(ctx: Ctx):
    p = await ctx.connect()
    await p.unlock(ctx.code)
    # duża wiadomość (wiele fragmentów)
    r = await p.call("ping", pad="x" * 3000)
    assert "upS" in r
    ep = p.ep
    got: list[fr.Frame] = []
    orig = ep._on_ctrl

    async def spy(f):
        if f.type == fr.ERR:
            got.append(f)
        await orig(f)
    ep._on_ctrl = spy
    # zły CRC
    body = encode_json({"cmd": "ping"})
    await p.central.write(fr.CTRL_RX, fr.Frame(fr.REQ, 0x07, 0, 0x7001, 0, body, fr.crc32(body) ^ 1).encode())
    # fragment bez FIRST
    await p.central.write(fr.CTRL_RX, fr.Frame(fr.REQ, 0x00, 0, 0x7002, 5, b"abc").encode())
    # urwana wiadomość -> E_REASM_TIMEOUT (2 s)
    await p.central.write(fr.CTRL_RX, fr.Frame(fr.REQ, fr.FIRST, 0, 0x7003, 0, b'{"cmd":').encode())
    # DATA dla nieznanego kanału -> RST E_NO_STREAM
    rst: list[fr.Frame] = []
    orig_s = ep._on_stream

    async def spy_s(f):
        if f.type == fr.RST:
            rst.append(f)
        await orig_s(f)
    ep._on_stream = spy_s
    await p.central.write(fr.DATA_RX, fr.Frame(fr.DATA, 0x0C, 0x4242, 1, 0, b"zz", fr.crc32(b"zz")).encode())
    t0 = time.monotonic()
    while len(got) < 3 and time.monotonic() - t0 < 5:
        await asyncio.sleep(0.05)
    errs = [json.loads(f.payload)["err"] for f in got]
    assert errs[:2] == ["E_CRC", "E_PROTO"], errs
    assert "E_REASM_TIMEOUT" in errs, errs
    assert rst and json.loads(rst[0].payload)["err"] == "E_NO_STREAM"
    await p.call("ping")
    await p.close()


@scenario("fuzzing ramek: losowe nagłówki/długości/typy nie psują sesji")
async def sc_fuzz(ctx: Ctx):
    p = await ctx.connect()
    rnd = random.Random(7)
    mx = p.ep.mtu - 3
    for _ in range(300):
        n = rnd.randint(0, mx)
        b = bytearray(rnd.getrandbits(8) for _ in range(n))
        if n >= 12 and rnd.random() < 0.7:
            b[0] = rnd.choice([1, 2, 3, 4, 0x10, 0x11, 0x12, 0x13, 0x55])
            struct.pack_into("<H", b, 10, max(0, n - 12 - (4 if b[1] & 4 else 0)))
            if b[0] < 0x10:
                struct.pack_into("<H", b, 2, 0)
        await p.central.write(rnd.choice([fr.CTRL_RX, fr.DATA_RX]), bytes(b))
    await asyncio.sleep(2.5)  # wygaśnięcie ewentualnej reasemblacji
    r = await p.call("ping")
    assert "upS" in r
    await p.close()


async def run(ctx: Ctx, *, include_sim_only: bool, only: str | None = None,
              out=print) -> tuple[int, int]:
    ok = fail = 0
    for name, fn, sim_only in SCENARIOS:
        if sim_only and not include_sim_only:
            out(f"SKIP  {name} (tylko symulator)")
            continue
        if only and only not in name:
            continue
        t0 = time.monotonic()
        opened: list[PhoneClient] = []
        c0, r0 = ctx.connect, ctx.connect_raw

        async def tracked(f):
            p = await f()
            opened.append(p)
            return p
        ctx.connect, ctx.connect_raw = (lambda: tracked(c0)), (lambda: tracked(r0))
        try:
            await asyncio.wait_for(fn(ctx), 60)
            ok += 1
            out(f"PASS  {name}  ({time.monotonic() - t0:.1f} s)")
        except Exception as e:
            fail += 1
            out(f"FAIL  {name}: {e!r}")
            out(traceback.format_exc(limit=3))
        finally:
            ctx.connect, ctx.connect_raw = c0, r0
            for p in opened:      # maks. 1 połączenie — zawsze zamykaj
                await p.close()
            await asyncio.sleep(0.2)
    out(f"\nWynik: {ok} OK, {fail} FAIL")
    return ok, fail
