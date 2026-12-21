"""T2 (bez radia): katalog komend kmsim — stany, odblokowanie, dialogi, Wi-Fi, bondy, notatki, kolejka."""
import asyncio
import json

import pytest

from conftest import AI_CODE, Rig
from kmproto.commands import RpcError
from kmsim.device import Faults
from kmsim.ui import CANCEL, TIMEOUT, ScriptUi


async def err_of(coro) -> RpcError:
    with pytest.raises(RpcError) as e:
        await coro
    return e.value


async def test_commands_before_hello_and_status_partial():
    rig = Rig()
    p = await rig.phone.connect(do_hello=False)
    e = await err_of(rig.phone.call("ping"))
    assert e.err == "E_PROTO" and e.fields["detail"] == "hello"
    await rig.phone.say_hello()
    st = await rig.phone.call("status.get")
    assert st["bat"]["src"] == "max17048" and st["queue"] == {"count": 0, "max": 3}
    assert st["otaChannel"] == "stable"
    await rig.stop()


async def test_state_gating_busy():
    rig = Rig(faults=Faults(busy_state="solve"))
    p = await rig.start()
    e = await err_of(p.call("settings.set", values={"brightness": 1}))
    assert e.err == "E_BUSY" and e.fields["state"] == "solve"
    e = await err_of(p.call("sec.setAiCode", current=AI_CODE, new="5678"))
    assert e.err == "E_BUSY"
    assert (await p.call("settings.get"))["values"]
    await rig.stop()
    rig = Rig(faults=Faults(busy_state="camera"))
    p = await rig.start()
    assert (await err_of(p.call("hist.get", idx=0))).err == "E_BUSY"   # strumień przy kamerze
    await rig.stop()


async def test_unlock_lockout_and_keypad_reset():
    rig = Rig(faults=Faults(unlock_lockout=True))
    p = await rig.start(unlock=False)
    e = await err_of(p.unlock(AI_CODE))
    assert e.err == "E_AUTH_LOCKOUT" and e.fields["retryAfterMs"] > 50000
    rig.dev.keypad_code_ok()                    # poprawny kod na klawiaturze zeruje blokadę
    await p.unlock(AI_CODE)
    e = await err_of(p.call("auth.unlock", code="12a"))
    assert e.err == "E_BAD_REQ"
    await rig.stop()


async def test_lockout_doubling_cap():
    rig = Rig()
    p = await rig.start(unlock=False)
    for _ in range(5):
        await err_of(p.unlock("1"))
    durs = []
    for _ in range(8):
        rig.dev.lock_until = 0
        await err_of(p.unlock("1"))
        durs.append(rig.dev.lock_dur)
    assert durs[:3] == [120, 240, 480] and durs[-1] == 3600
    await rig.stop()


async def test_sec_set_ai_code_dialog():
    ui = ScriptUi(["9999", "5678"])            # pierwsza próba: inne cyfry, druga: zgodne
    rig = Rig(ui=ui)
    p = await rig.start()
    e = await err_of(p.call("sec.setAiCode", current="0000", new="5678"))
    assert e.err == "E_AUTH" and e.fields["left"] == 4
    await p.call("sec.setAiCode", current=AI_CODE, new="5678")
    assert rig.dev.ai_code == "5678"
    rig.ui.answers = [CANCEL]
    assert (await err_of(p.call("sec.setAiCode", current="5678", new="1111"))).err == "E_CANCELLED"
    rig.ui.answers = [TIMEOUT]
    assert (await err_of(p.call("sec.setAiCode", current="5678", new="1111"))).err == "E_TIMEOUT"
    rig.ui.answers = ["1", "2", "3"]
    assert (await err_of(p.call("sec.setAiCode", current="5678", new="1111"))).err == "E_CANCELLED"
    assert (await err_of(p.call("sec.setAiCode", current="5678", new="12a"))).err == "E_BAD_REQ"
    await rig.stop()


async def test_sec_set_panic_key():
    rig = Rig()
    p = await rig.start()
    e = await err_of(p.call("sec.setPanicKey", current=AI_CODE, key="ADD"))
    assert e.err == "E_BAD_REQ" and e.fields["field"] == "key"
    await p.call("sec.setPanicKey", current=AI_CODE, key="SQRT")
    assert rig.dev.panic_key == "SQRT"
    await rig.stop()


async def test_wifi_commands():
    rig = Rig()
    p = await rig.start()
    r = await p.call("wifi.add", ssid="Szkola-Goscie", **{"pass": ""}, test=True)
    assert r == {"ok": True, "idx": 0, "count": 2, "connected": True}
    r = await p.call("wifi.add", ssid="Nieznana", **{"pass": "a" * 64}, test=True)
    assert r["connected"] is False and r["reason"] == 201
    r = await p.call("wifi.add", ssid="Dom", **{"pass": "nowehaslo"})
    nets = (await p.call("wifi.list"))["nets"]
    assert [n["ssid"] for n in nets] == ["Dom", "Nieznana", "Szkola-Goscie"]
    for i in range(10):
        await p.call("wifi.add", ssid=f"N{i}", **{"pass": "12345678"})
    assert len((await p.call("wifi.list"))["nets"]) == 8
    assert (await p.call("wifi.forget", idx=7))["count"] == 7
    assert (await err_of(p.call("wifi.forget", idx=7))).err == "E_NOT_FOUND"
    aps = (await p.call("wifi.scan", max=20))["aps"]
    assert [a["ssid"] for a in aps].count("Dom") == 1 and aps[0]["rssi"] >= aps[-1]["rssi"]
    assert (await err_of(p.call("wifi.add", ssid="x" * 33, **{"pass": ""}))).err == "E_BAD_REQ"
    await rig.stop()


async def test_ble_set_and_off():
    rig = Rig()
    p = await rig.start()
    assert await p.call("ble.set", netPref="auto") == {"ok": True, "mode": "ai", "netPref": "auto"}
    assert (await err_of(p.call("ble.set", mode="sometimes"))).err == "E_BAD_REQ"
    await p.call("ble.set", mode="off")
    await asyncio.wait_for(p.disconnected.wait(), 2)
    assert any(e.get("evt") == "bye" and e["reason"] == "off" for e in p.events)
    assert rig.link.adv == "off"


async def test_bonds_list_and_remove_self():
    rig = Rig()
    rig.dev.bonds.append({"id": "deadbeef", "addr": "AA", "name": "Pixel", "lastSeen": 0})
    p = await rig.start()
    bl = (await p.call("bonds.list"))["bonds"]
    me = next(b for b in bl if b["self"])
    assert me["name"] == "iPhone Kasi" and len(bl) == 2
    await p.call("bonds.remove", id="deadbeef")
    assert (await err_of(p.call("bonds.remove", id="deadbeef"))).err == "E_NOT_FOUND"
    await p.call("bonds.remove", id=me["id"])
    await asyncio.wait_for(p.disconnected.wait(), 2)
    assert p.events[-1] == {"evt": "bye", "reason": "bond_removed"} or \
        any(e.get("reason") == "bond_removed" for e in p.events)
    assert rig.dev.bonds == []


async def test_history_notes_tests_lists_and_blobs():
    rig = Rig()
    p = await rig.start()
    h = await p.call("hist.list")
    assert h["max"] == 5 and len(h["items"]) == 3 and len(h["items"][0]["q"].encode()) <= 80
    r, data = await p.get_blob("hist.get", idx=0)
    j = json.loads(data)
    assert r["blob"]["ctype"] == "application/json" and len(data) > 16000 and j["a"].startswith("Rozwiązanie")
    n = await p.call("notes.list")
    assert n["max"] == 50 and n["maxBytes"] == 61440 and n["notes"][0]["i"] == "clxnote000001"
    g = await p.call("notes.get", idx=0)
    assert g["c"].startswith("(a+b)²")
    _, tdata = await p.get_blob("tests.get", idx=0)
    assert json.loads(tdata)["t"].startswith("Sprawdzian")
    _, ev = await p.get_blob("diag.evlog")
    assert b"boot" in ev
    await rig.stop()


async def test_blob_with_small_mtu_and_concurrent_ping():
    rig = Rig(mtu=104)
    p = await rig.start()
    task = asyncio.ensure_future(p.get_blob("hist.get", idx=0))
    assert "upS" in await p.call("ping")       # ping obsługiwany natychmiast
    _, data = await task
    assert json.loads(data)["upS"] == 1820
    await rig.stop()


async def test_queue_list_empty_and_ota_status_idle():
    rig = Rig()
    p = await rig.start()
    assert (await p.call("queue.list"))["count"] == 0
    assert (await p.call("ota.status"))["state"] == "idle"
    assert (await err_of(p.call("ota.commit"))).err == "E_BUSY"
    await rig.stop()


async def test_bye_disconnects():
    rig = Rig()
    p = await rig.start(unlock=False)
    await p.call("bye", reason="user")
    await asyncio.wait_for(p.disconnected.wait(), 2)


async def test_no_hello_timeout():
    rig = Rig()
    await rig.phone.connect(do_hello=False)
    await asyncio.wait_for(rig.phone.disconnected.wait(), 2)   # 10 s * rpc_scale; tu skrócone niżej


@pytest.fixture(autouse=True)
def _short_hello(monkeypatch):
    # 10 s bez hello -> rozłączenie; w testach skracamy przez rpc_scale
    from conftest import fast_timing
    orig = fast_timing

    def ft():
        t = orig()
        t.rpc_scale = 0.1
        return t
    monkeypatch.setattr("conftest.fast_timing", ft)
