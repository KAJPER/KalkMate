"""T1: `kmctl conformance --target sim` — cały zestaw zgodności przeciw kmsim (pętla, bez radia)."""
from conftest import AI_CODE, Rig

from kmctl import conformance as C


async def test_conformance_suite_against_sim():
    rig = Rig()

    async def connect():
        return await rig.reconnect()

    async def connect_raw():
        rig.link = rig.new_link()
        rig.phone = rig.new_phone(rig.link)
        await rig.phone.connect(do_hello=False)
        return rig.phone

    lines = []
    ok, fail = await C.run(C.Ctx(connect, connect_raw, AI_CODE, sim=rig.dev),
                           include_sim_only=True, out=lines.append)
    print("\n".join(lines))
    assert fail == 0, "\n".join(lines)
    assert ok == len(C.SCENARIOS)
