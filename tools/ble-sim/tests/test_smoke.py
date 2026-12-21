from conftest import Rig


async def test_hello_ping():
    rig = Rig()
    p = await rig.start(unlock=False)
    assert p.hello["locked"] is True and p.hello["name"] == "KalkMate-3B94"
    r = await p.call("ping")
    assert "upS" in r
    await rig.stop()
