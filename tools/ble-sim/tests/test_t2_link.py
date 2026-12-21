"""T2 (bez radia): parowanie kodem z ekranu, bondy, transport TCP, błędy warstwy łącza."""
import asyncio
import json

import pytest

from conftest import AI_CODE, Rig, fast_timing
from kmctl.phone import PhoneClient
from kmproto import frame as fr
from kmproto.commands import RpcError
from kmsim.device import Faults, SimDevice, load_config
from kmsim.links import PairingError, TcpCentral, TcpPeripheralServer


async def test_pairing_only_in_pairing_window_with_passkey():
    rig = Rig(bonded=False)
    with pytest.raises(PairingError):                  # poza trybem PAIRING — odmowa
        await rig.phone.connect()
    rig.dev.start_pairing_window(120)
    assert rig.link.adv == "pairing"
    rig.link = rig.new_link()
    rig.passkey = 111111 if rig.dev.passkey != 111111 else 222222   # zły kod
    rig.phone = rig.new_phone(rig.link)
    with pytest.raises(PairingError):
        await rig.phone.connect()
    assert rig.dev.bonds == []
    rig.passkey = None                                 # „użytkownik przepisuje kod z OLED”
    p = await rig.reconnect()
    assert len(rig.dev.bonds) == 1 and p.hello["bondId"] == rig.dev.bonds[0]["id"]
    assert ("show", "Sparowano") in rig.ui.log
    await rig.stop()


async def test_max_three_bonds():
    rig = Rig(bonded=False)
    rig.dev.bonds = [{"id": f"0000000{i}", "addr": f"A{i}", "name": f"T{i}", "lastSeen": 0} for i in range(3)]
    rig.dev.start_pairing_window()
    with pytest.raises(PairingError):
        await rig.phone.connect()
    assert any("Limit 3" in x[1] for x in rig.ui.log)


async def test_unbonded_writes_are_dropped():
    rig = Rig(bonded=False)
    await rig.link.connect()
    await rig.link.write(fr.CTRL_RX, fr.Frame.decode(bytes.fromhex(
        "01070000010000000000 0e00 7b22636d64223a2270696e67227d f00d01db".replace(" ", ""))).encode())
    await asyncio.sleep(0.05)
    assert rig.dev.sess.hello is False                # nic nie dotarło do RPC


async def test_bond_lost_fault_requires_new_pairing():
    cfg = load_config(None)
    rig = Rig(cfg=cfg, faults=Faults(bond_lost=True))
    assert rig.dev.bonds == []
    with pytest.raises(PairingError):
        await rig.phone.connect()


async def test_mtu_cap_fault():
    rig = Rig(faults=Faults(mtu_cap=100))
    with pytest.raises(RpcError) as e:
        await rig.start()
    assert e.value.err == "E_PROTO" and e.value.fields["detail"] == "mtu"
    rig = Rig(faults=Faults(mtu_cap=104), mtu=517)
    p = await rig.start()
    assert rig.dev.sess.ep.max_payload == 85
    _, data = await p.get_blob("hist.get", idx=0)       # notyfikacje <= 104-3
    assert json.loads(data)["upS"] == 1820
    await rig.stop()


async def test_ctrl_crc_error_retried_once():
    t = fast_timing()
    t.rpc_scale = 0.1
    rig = Rig(faults=Faults(crc_error_rate=0.1), timing=t)
    p = await rig.start(unlock=False)
    ok = 0
    for _ in range(40):
        try:
            await p.call("ping")
            ok += 1
        except RpcError as e:
            assert e.err in ("E_CRC", "E_TIMEOUT")
    assert ok >= 32                                    # większość dzięki ponowieniu po ERR E_CRC
    await rig.stop()


async def test_reassembly_timeout_on_device():
    rig = Rig()
    p = await rig.start(unlock=False)
    errs = []
    orig = p.ep._on_err

    async def spy(f):
        errs.append(json.loads(f.payload)["err"])
        await orig(f)
    p.ep._on_err = spy
    await p.central.write(fr.CTRL_RX, fr.Frame(fr.REQ, fr.FIRST, 0, 0x10, 0, b'{"cmd":"pi').encode())
    await asyncio.sleep(0.5)
    assert errs == ["E_REASM_TIMEOUT"]
    await rig.stop()


async def test_too_big_message():
    rig = Rig()
    p = await rig.start(unlock=False)
    with pytest.raises(RpcError) as e:
        await p.call("ping", pad="x" * 33000)
    assert e.value.err == "E_TOO_BIG"                  # lokalnie: > maxMsg odbiorcy
    # wymuszone wysłanie: kalkulator odpowiada ERR E_TOO_BIG
    p.ep.peer_max_msg = 10 ** 6
    with pytest.raises(RpcError) as e:
        await p.call("ping", pad="x" * 33000)
    assert e.value.err == "E_TOO_BIG"
    await p.call("ping")
    await rig.stop()


async def test_inflight_limit_and_seq_space():
    rig = Rig()
    p = await rig.start()
    res = await asyncio.gather(*[p.call("wifi.scan") for _ in range(10)])
    assert all("aps" in r for r in res)
    assert all(1 <= k[1] <= 0x7FFF for k in p.ep._sent if k[0] == fr.REQ)
    assert all(0x8000 <= k[1] <= 0xFFFE for k in rig.dev.sess.ep._sent if k[0] == fr.EVT)
    await rig.stop()


async def test_tcp_transport_end_to_end(mock):
    dev = SimDevice(load_config(None), timing=fast_timing(), server_addr=("127.0.0.1", mock.port),
                    ca_path=str(mock.ca_path))
    srv = await TcpPeripheralServer(dev, port=0).start()
    dev.start_pairing_window()

    async def provider():
        return dev.passkey
    c = TcpCentral("127.0.0.1", srv.port, mtu=247, passkey_provider=provider)
    p = PhoneClient(c, resolve={"api.kalkmate.pl": ("127.0.0.1", mock.port)}, timing=fast_timing())
    await p.connect()
    await p.unlock(AI_CODE)
    _, data = await p.get_blob("hist.get", idx=0)
    assert json.loads(data)["upS"] == 1820
    r = await dev.solve(text="tcp")
    assert r["result"] == "ok" and r["transport"] == "ble"
    # drugie połączenie odrzucone (maks. 1)
    c2 = TcpCentral("127.0.0.1", srv.port)
    await c2.connect()
    await asyncio.sleep(0.1)
    assert not c2.connected
    await p.close()
    await srv.stop()


async def test_insecure_mode_skips_pairing():
    dev = SimDevice(load_config(None), timing=fast_timing(), insecure=True)
    from kmsim.links import LoopbackLink
    p = PhoneClient(LoopbackLink(dev), timing=fast_timing())
    await p.connect()
    assert p.hello["locked"] is True
