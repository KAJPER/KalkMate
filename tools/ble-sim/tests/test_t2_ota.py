"""T2/T3 (bez radia): aktualizacja przez telefon — bilet, pobranie z Range, ota.*, wznowienie, kontrole."""
import asyncio
import hashlib

import pytest

from conftest import Rig
from kmctl.phone import PhoneClient
from kmproto.commands import RpcError
from kmsim import image as img
from kmsim.device import Faults
from kmsim.ui import CANCEL

SIZE = 300 * 1024


def ticket_for(v: str, **kw) -> dict:
    s = img.make_signed(v, SIZE, **kw)
    return {"version": v, "channel": "stable", "downgrade": False, "size": s["size"],
            "sha256": s["sha256"], "sig": s["sig"], "_image": s["image"]}


async def err_of(coro) -> RpcError:
    with pytest.raises(RpcError) as e:
        await coro
    return e.value


async def test_image_tools():
    s = img.make_signed("3.0.1", SIZE)
    assert img.check_first_block(s["image"][:4096], "3.0.1") is None
    assert img.check_first_block(s["image"][:4096], "3.0.2") == "version"
    assert img.verify_digest(hashlib.sha256(s["image"]).digest(), s["sig"])
    assert not img.verify_digest(hashlib.sha256(s["image"] + b"x").digest(), s["sig"])
    assert img.check_first_block(img.build_image("3.0.1", chip=0x0002)[:4096], "3.0.1") == "chip"
    assert img.check_first_block(img.build_image("3.0.1", magic=0xE8)[:4096], "3.0.1") == "magic"
    assert img.check_first_block(img.build_image("3.0.1", desc_magic=1)[:4096], "3.0.1") == "app_desc"


async def test_ota_full_install_and_reboot():
    rig = Rig()
    p = await rig.start()
    t = ticket_for("3.0.1")
    await p.ota_send(t["_image"], t)
    st = await p.call("ota.status")
    assert st == {"ok": True, "state": "receiving", "written": SIZE, "size": SIZE, "version": "3.0.1"}
    r = await p.call("ota.commit")
    assert r["rebootInMs"] == 1500
    await asyncio.wait_for(p.disconnected.wait(), 2)
    assert any(e.get("evt") == "bye" and e["reason"] == "reboot" for e in p.events)
    await asyncio.sleep(0.4)                          # restart symulatora (reboot_delay)
    p = await rig.reconnect()
    assert p.hello["fw"] == "3.0.1"
    await p.unlock("1234")
    assert (await p.call("fw.info"))["pendingValidation"] is True
    await rig.stop()


async def test_ota_resume_after_link_drop_50_percent():
    rig = Rig(faults=Faults(drop_link_at="ota:50%"))
    p = await rig.start()
    t = ticket_for("3.1.0")
    with pytest.raises(RpcError):
        await p.ota_send(t["_image"], t)
    await asyncio.wait_for(p.disconnected.wait(), 2)
    assert rig.dev.ota.state == "waiting"
    p = await rig.reconnect()
    assert p.hello["state"] == "ota"
    await p.unlock("1234")
    st = await p.call("ota.status")
    assert st["state"] == "waiting" and SIZE // 2 <= st["written"] < SIZE
    # inny obraz przy trwającej sesji -> E_BUSY
    other = ticket_for("3.1.0")
    assert (await err_of(p.call("ota.prepare", version="3.1.0", size=SIZE, sha256=other["sha256"],
                                sig=other["sig"], channel="stable", downgrade=False))).err == "E_BUSY"
    prep = await p.ota_send(t["_image"], t)
    assert prep["gen"] == 2 and prep["offset"] == st["written"] and prep["offset"] % 4096 == 0
    assert len(rig.ui.log) == 1 or all(x[0] != "confirm" for x in rig.ui.log[1:])  # bez 2. potwierdzenia
    assert (await p.call("ota.commit"))["rebootInMs"] == 1500


async def test_ota_checks_order_and_errors():
    rig = Rig()
    p = await rig.start()
    t = ticket_for("3.0.1")
    base = dict(version="3.0.1", size=SIZE, sha256=t["sha256"], sig=t["sig"], channel="stable", downgrade=False)
    rig.dev.battery.update(mv=3600, charging=False, usb=False)
    e = await err_of(p.call("ota.prepare", **base))
    assert e.err == "E_BATTERY" and e.fields == {"mv": 3600, "minMv": 3700}
    rig.dev.battery.update(usb=True)                       # zasilanie zewnętrzne wystarcza
    assert (await err_of(p.call("ota.prepare", **{**base, "size": 65536}))).err == "E_IMAGE"
    assert (await err_of(p.call("ota.prepare", **{**base, "size": 0x640001}))).err == "E_IMAGE"
    assert (await err_of(p.call("ota.prepare", **{**base, "sig": ""}))).err == "E_SIG"
    assert (await err_of(p.call("ota.prepare", **{**base, "sig": "A" * 200}))).err == "E_SIG"
    assert (await err_of(p.call("ota.prepare", **{**base, "version": "3.0"}))).err == "E_BAD_REQ"
    e = await err_of(p.call("ota.prepare", **{**base, "version": "3.0.0"}))
    assert e.err == "E_VERSION" and e.fields["current"] == "3.0.0"
    assert (await err_of(p.call("ota.prepare", **{**base, "version": "2.9.9"}))).err == "E_VERSION"
    rig.ui.answers = [CANCEL]
    assert (await err_of(p.call("ota.prepare", **base))).err == "E_CANCELLED"
    await rig.stop()


async def test_ota_downgrade_needs_flag_and_extra_dialog():
    rig = Rig()
    rig.dev.fw = "3.2.0"
    p = await rig.start()
    t = ticket_for("3.1.0")
    t["downgrade"] = True
    await p.ota_send(t["_image"], t)
    titles = [x[1] for x in rig.ui.log if x[0] == "confirm"]
    assert titles[0] == "Aktualizacja z telefonu" and titles[1].startswith("STARSZA WERSJA")
    await p.call("ota.commit")


async def test_ota_bad_signature_and_wrong_chip():
    rig = Rig()
    p = await rig.start()
    t = ticket_for("3.0.1")
    other = img.make_signed("3.0.1", SIZE)
    t["sig"] = other["sig"]                               # podpis innego obrazu
    await p.ota_send(t["_image"], t)
    assert (await err_of(p.call("ota.commit"))).err == "E_SIG"
    assert (await p.call("ota.status"))["state"] == "idle"
    # zły chip -> RST E_IMAGE {detail:"chip"} na pierwszym bloku
    t2 = ticket_for("3.0.1", chip=0x0002)
    e = await err_of(p.ota_send(t2["_image"], t2))
    assert e.err == "E_IMAGE" and e.fields.get("detail") == "chip"
    # zła wersja w esp_app_desc
    t3 = ticket_for("3.0.1", desc_version="9.9.9")
    e = await err_of(p.ota_send(t3["_image"], t3))
    assert e.fields.get("detail") == "version"
    # SHA-256 obrazu != zadeklarowany
    t4 = ticket_for("3.0.1")
    t4["sha256"] = hashlib.sha256(b"inny").hexdigest()
    await p.ota_send(t4["_image"], t4)
    assert (await err_of(p.call("ota.commit"))).err == "E_HASH"
    await rig.stop()


async def test_ota_abort_and_battery_recheck_at_commit():
    rig = Rig()
    p = await rig.start()
    t = ticket_for("3.0.1")
    await p.ota_send(t["_image"], t)
    rig.dev.battery.update(mv=3500)
    assert (await err_of(p.call("ota.commit"))).err == "E_BATTERY"
    await p.call("ota.abort")
    assert (await p.call("ota.status"))["state"] == "idle"
    await rig.stop()


async def test_ota_with_faults_crc_nak_slow_flash_small_window():
    rig = Rig(faults=Faults(crc_error_rate=0.02, nak_rate=0.05, slow_flash_ms=2, window=4096,
                            ack_delay_ms=5), mtu=185)
    p = await rig.start()
    t = ticket_for("3.0.1")
    await p.ota_send(t["_image"], t, timeout=60)
    assert (await p.call("ota.commit"))["rebootInMs"] == 1500


async def test_fw_ticket_download_range_and_install(mock, tmp_path):
    s = img.make_signed("3.0.2", SIZE)
    mock.state.add_release("stable", "3.0.2", s["image"], s["sig"], "Poprawki")
    rig = Rig(mock=mock)
    rig.dev.wifi_online = False
    p = await rig.start()
    tk = await p.call("fw.ticket")                       # przez tunel (telefon online)
    assert tk["newer"] is True and tk["version"] == "3.0.2" and tk["size"] == SIZE
    reqs = [r for r in mock.state.requests if r["path"] == "/api/device/firmware/ticket"]
    assert reqs[-1]["headers"]["x-transport"] == "ble" and reqs[-1]["headers"]["x-fw-channel"] == "stable"
    dest = tmp_path / "fw.bin"
    await PhoneClient.download_firmware(tk["url"], dest, tk["size"], tk["sha256"], stop_after=100_000)
    assert dest.stat().st_size == 100_000                 # przerwane
    await PhoneClient.download_firmware(tk["url"], dest, tk["size"], tk["sha256"])   # Range: bytes=100000-
    assert dest.read_bytes() == s["image"]
    await p.ota_install(dest.read_bytes(), tk)
    await asyncio.wait_for(p.disconnected.wait(), 2)
    await asyncio.sleep(0.4)
    p = await rig.reconnect()
    await p.unlock("1234")
    await p.call("account.refresh")                     # HTTPS 200 przez tunel zatwierdza obraz
    assert (await p.call("fw.info"))["pendingValidation"] is False


async def test_ticket_beta_downgrade_flag(mock):
    st = img.make_signed("3.0.0", SIZE)
    be = img.make_signed("3.1.0", SIZE)
    mock.state.add_release("stable", "3.0.0", st["image"], st["sig"])
    mock.state.add_release("beta", "3.1.0", be["image"], be["sig"])
    rig = Rig(mock=mock)
    rig.dev.fw = "3.1.0"
    p = await rig.start()
    tk = await p.call("fw.ticket")
    assert tk["channel"] == "stable" and tk["downgrade"] is True and tk["newer"] is True
    await p.call("settings.set", values={"otaBeta": 1})
    tk = await p.call("fw.ticket")
    assert tk["channel"] == "beta" and tk["newer"] is False
    await rig.stop()
