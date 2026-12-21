"""Wspólne fixtures: symulator + telefon w pętli (bez radia) i atrapa serwera kmmock."""
from __future__ import annotations


import pytest

from kmproto.endpoint import Timing
from kmproto.stream import StreamTiming
from kmctl.phone import PhoneClient
from kmmock.server import MockServer, MockState
from kmsim.device import Faults, SimDevice, load_config
from kmsim.links import LoopbackLink
from kmsim.ui import ScriptUi

AI_CODE = "1234"


def fast_timing() -> Timing:
    return Timing(reasm_timeout=0.3, tick=0.01,
                  stream=StreamTiming(ack_timeout=0.3, max_timeouts=5, nak_interval=0.05,
                                      probe_interval=0.2))


@pytest.fixture
async def mock(tmp_path_factory):
    certdir = tmp_path_factory.getbasetemp() / "kmmock-certs"
    srv = MockServer(MockState(keepalive_s=0.01, chunk_delay_s=0.0), certdir=certdir, http_port=0)
    await srv.start()
    srv.state.public_url = f"http://127.0.0.1:{srv.http_port}"
    yield srv
    await srv.stop()


class Rig:
    """Kalkulator (kmsim) + telefon (PhoneClient) połączone LoopbackLink, opcjonalnie kmmock."""

    def __init__(self, mock: MockServer | None = None, faults: Faults | None = None,
                 cfg: dict | None = None, ui: ScriptUi | None = None, mtu: int = 185,
                 bonded: bool = True, timing: Timing | None = None, **devkw):
        self.mock = mock
        self.ui = ui or ScriptUi()
        self.timing = timing or fast_timing()
        cfg = cfg or load_config(None)
        self.addr = "F0:0D:00:00:00:01"
        if bonded:
            from kmsim.device import bond_id
            cfg["bonds"] = [{"id": bond_id(self.addr), "addr": self.addr, "name": "", "lastSeen": 0}]
        self.dev = SimDevice(cfg, ui=self.ui, faults=faults or Faults(), timing=self.timing,
                             server_addr=("127.0.0.1", mock.port) if mock else None,
                             ca_path=str(mock.ca_path) if mock else None, reboot_delay=0.2, **devkw)
        self.mtu = mtu
        self.passkey: int | None = None
        self.link = self.new_link()
        self.phone = self.new_phone(self.link)

    def new_link(self) -> LoopbackLink:
        async def provider():
            return self.dev.passkey if self.passkey is None else self.passkey
        return LoopbackLink(self.dev, mtu=self.mtu, addr=self.addr, passkey_provider=provider)

    def new_phone(self, link) -> PhoneClient:
        resolve = {"api.kalkmate.pl": ("127.0.0.1", self.mock.port)} if self.mock else {}
        return PhoneClient(link, app="ios/1.0.0", phone="iPhone Kasi", resolve=resolve,
                           timing=self.timing)

    async def reconnect(self) -> PhoneClient:
        self.link = self.new_link()
        self.phone = self.new_phone(self.link)
        await self.phone.connect()
        return self.phone

    async def start(self, unlock: bool = True) -> PhoneClient:
        await self.phone.connect()
        if unlock:
            await self.phone.unlock(AI_CODE)
        return self.phone

    async def stop(self):
        await self.phone.close()
