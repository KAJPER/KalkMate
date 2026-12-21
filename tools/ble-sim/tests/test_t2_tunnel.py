"""T2/T3 (bez radia): Internet przez telefon — tunel TCP z TLS kalkulator<->kmmock, solve, kolejka, panic."""
import asyncio
import os

import pytest

from conftest import Rig
from kmproto.commands import RpcError
from kmsim.device import Faults
from kmsim.ui import CANCEL


def last_solve_req(mock):
    return [r for r in mock.state.requests if r["path"] == "/api/device/solve"][-1]


async def test_solve_text_via_phone_headers_and_events(mock):
    rig = Rig(mock=mock)
    p = await rig.start(unlock=False)                     # tun.open nie wymaga odblokowania
    r = await rig.dev.solve(text="Oblicz 2+2 — żółć")
    assert r["result"] == "ok" and r["transport"] == "ble"
    assert "Oblicz 2+2 — żółć" in r["text"] and "$x = 2$" in rig.dev.solve_text
    h = last_solve_req(mock)["headers"]
    assert h["x-transport"] == "ble" and h["x-relay-app"] == "ios/1.0.0"
    assert h["x-resp-stream"] == "2" and h["x-device-token"] == "test-device-token-0001"
    assert len(h["x-request-id"]) == 16 and h["x-language"] == "pl" and h["x-solve-mode"] == "0"
    assert last_solve_req(mock)["version"] == "1.0"
    await p.wait_event("solve", pred=lambda e: e["phase"] == "done")
    phases = [e["phase"] for e in p.events if e.get("evt") == "solve"]
    assert phases == ["connecting", "sending", "done"]
    assert all("text" not in e for e in p.events)          # bez treści w zdarzeniach
    assert any(e.get("evt") == "state" and e["state"] == "solve" for e in p.events)
    for _ in range(100):
        if p.tunnel_log and not p.tunnels:
            break
        await asyncio.sleep(0.02)
    log = p.tunnel_log[-1]
    assert log["host"] == "api.kalkmate.pl" and log["up"] > 500 and log["down"] > 500
    assert not p.tunnels                                   # oba kierunki zamknięte
    await rig.stop()


async def test_solve_photo_400kb_small_mtu(mock):
    rig = Rig(mock=mock, mtu=185)
    await rig.start(unlock=False)
    photo = b"\xff\xd8\xff\xe0" + os.urandom(400 * 1024)
    r = await rig.dev.solve(photo=photo)
    assert r["result"] == "ok" and f"[Zdjecie {len(photo)} B]" in r["text"]
    assert last_solve_req(mock)["headers"]["content-type"] == "multipart/form-data; boundary=KalkMateB"
    assert rig.dev.history[0]["q"] == "[Zdjecie]"
    await rig.stop()


async def test_solve_wifi_path_has_no_transport_header(mock):
    rig = Rig(mock=mock)
    rig.dev.wifi_online = True
    await rig.start(unlock=False)
    r = await rig.dev.solve(text="x")
    assert r["transport"] == "wifi" and "x-transport" not in last_solve_req(mock)["headers"]
    await rig.stop()


@pytest.mark.parametrize("status", [429, 502])
async def test_server_error_queues_with_same_request_id(mock, status):
    rig = Rig(mock=mock)
    p = await rig.start()
    mock.state.fails.append({"status": status, "count": 1, "path": "/api/device/solve"})
    r = await rig.dev.solve(text="zadanie")
    assert r["result"] == "queued"
    rid = r["rid"]
    q = await p.call("queue.list")
    assert q["count"] == 1 and q["items"][0]["type"] == "text" and q["items"][0]["attempts"] == 1
    await p.wait_event("solve", pred=lambda e: e["phase"] == "queued")
    await p.call("queue.flush")
    for _ in range(100):
        if not rig.dev.queue:
            break
        await asyncio.sleep(0.05)
    assert not rig.dev.queue
    ids = [r["headers"]["x-request-id"] for r in mock.state.requests if r["path"] == "/api/device/solve"]
    assert ids[-2:] == [rid, rid]                          # ten sam x-request-id (idempotencja)
    assert mock.state.solve_charged == 1
    await rig.stop()


async def test_fatal_4xx_not_queued(mock):
    rig = Rig(mock=mock)
    p = await rig.start()
    mock.state.fails.append({"status": 403, "count": 1, "path": "/api/device/solve"})
    r = await rig.dev.solve(text="x")
    assert r["result"] == "fatal" and r["http"] == 403 and not rig.dev.queue
    await p.wait_event("solve", pred=lambda e: e["phase"] == "error")
    await rig.stop()


async def test_net_pref_ask_cancel_goes_to_queue_and_phone_offline(mock):
    rig = Rig(mock=mock)
    p = await rig.start()
    await p.call("ble.set", netPref="ask")
    rig.ui.answers = [CANCEL]
    assert (await rig.dev.solve(text="a"))["result"] == "queued"
    await p.set_online(False)
    await asyncio.sleep(0.05)
    assert (await rig.dev.solve(text="b"))["result"] == "queued"
    e = None
    try:
        await p.call("queue.flush")
    except RpcError as ex:
        e = ex
    assert e and e.err == "E_NET"
    await rig.stop()


async def test_tunnel_forbidden_host_and_phone_limit(mock):
    rig = Rig(mock=mock)
    p = await rig.start()
    rig.dev.cfg["server"]["host"] = "evil.example.com"
    r = await rig.dev.solve(text="x")
    assert r["result"] == "queued"
    assert p.tunnel_log[-1]["err"] == "E_FORBIDDEN"
    await rig.stop()


async def test_link_drop_mid_tunnel_requeues(mock):
    rig = Rig(mock=mock, faults=Faults(drop_link_at="tun:10KB"))
    await rig.start()
    r = await rig.dev.solve(photo=os.urandom(200 * 1024))
    assert r["result"] == "queued"


async def test_panic_resets_tunnels_and_disconnects(mock):
    mock.state.keepalive_s = 1.0                           # wolny serwer — tunel otwarty dłużej
    rig = Rig(mock=mock)
    p = await rig.start()
    task = asyncio.ensure_future(rig.dev.solve(text="x"))
    for _ in range(200):
        if p.tunnels:
            break
        await asyncio.sleep(0.01)
    assert p.tunnels
    await rig.dev.panic()
    await asyncio.wait_for(p.disconnected.wait(), 2)
    assert any(e.get("evt") == "bye" and e["reason"] == "panic" for e in p.events)
    res = await task
    assert res["result"] == "queued"
    assert rig.link.adv == "off" and rig.dev.state == "calc"


async def test_keepalive_during_tunnel(mock):
    mock.state.keepalive_s = 0.3
    rig = Rig(mock=mock)
    rig.dev.keepalive_s = 0.05
    p = await rig.start()
    await rig.dev.solve(text="x")
    assert sum(1 for e in p.events if e.get("evt") == "keepalive") >= 2
    await rig.stop()


async def test_account_notes_tests_over_tunnel(mock):
    rig = Rig(mock=mock)
    p = await rig.start()
    a = (await p.call("account.refresh"))["account"]
    assert a["paired"] is True and a["email"] == "kasia@example.com"
    r = await p.call("notes.put", t="Nowa żółta", c="treść")
    assert r["mode"] == "server" and r["i"].startswith("clx")
    assert mock.state.notes[-1]["title"] == "Nowa żółta"
    n = await p.call("notes.list")
    assert n["claimed"] is True and n["notes"][-1]["i"] == r["i"]
    await p.call("notes.put", i=r["i"], t="Zmieniona", c="x")
    assert mock.state.notes[-1]["title"] == "Zmieniona"
    await p.call("notes.delete", i=r["i"])
    assert not mock.state.notes
    e = None
    try:
        await p.call("notes.put", t="x" * 61, c="")
    except RpcError as ex:
        e = ex
    assert e.err == "E_BAD_REQ" and e.fields["field"] == "t"
    mock.state.tests = [{"id": "t1", "title": "Spr", "content": "abc", "position": 0}]
    assert (await p.call("tests.sync"))["count"] == 1
    # urządzenie bez konta: 409 -> edycja lokalna, sync nie nadpisuje pliku
    mock.state.claimed = False
    r = await p.call("notes.put", t="Lokalna", c="abc")
    assert r["mode"] == "local"
    assert (await p.call("notes.sync"))["claimed"] is False
    assert (await p.call("notes.list"))["notes"][-1]["t"] == "Lokalna"
    await p.call("notes.delete", idx=0)
    # brak transportu -> E_NET
    await p.set_online(False)
    await asyncio.sleep(0.05)
    try:
        await p.call("notes.put", t="a", c="b")
        assert False
    except RpcError as ex:
        assert ex.err == "E_NET"
    await rig.stop()
