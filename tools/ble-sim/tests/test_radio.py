"""T1/T4 z radiem: zestaw zgodności przez bleak. Pomijane bez KMCTL_BLE_TARGET (tu nie ma adaptera BLE).

  KMCTL_BLE_TARGET=AA:BB:CC:DD:EE:FF KMCTL_CODE=1234 python -m pytest -m radio
"""
import os

import pytest

pytestmark = pytest.mark.radio
TARGET = os.environ.get("KMCTL_BLE_TARGET")


@pytest.mark.skipif(not TARGET, reason="brak KMCTL_BLE_TARGET (adres kmsim albo PCB v4)")
async def test_conformance_over_ble():
    from kmctl import conformance as C
    from kmctl.ble_bleak import BleakCentral
    from kmctl.phone import PhoneClient

    async def connect(hello=True):
        p = PhoneClient(BleakCentral(TARGET, adapter=os.environ.get("KMCTL_ADAPTER")))
        await p.connect(do_hello=hello)
        return p
    ok, fail = await C.run(C.Ctx(connect, lambda: connect(False), os.environ.get("KMCTL_CODE", "1234")),
                           include_sim_only=False)
    assert fail == 0
