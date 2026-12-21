"""kmctl — klient (central) do testowania kalkulatora i kmsim.

  python -m kmctl scan
  python -m kmctl conformance --target sim                    # w procesie, bez radia (T1)
  python -m kmctl conformance --target tcp:127.0.0.1:7777
  python -m kmctl conformance --target ble:AA:BB:CC:DD:EE:FF --code 1234   # T4: PCB v4
  python -m kmctl call --target ble:AA:.. --code 1234 settings.get
  python -m kmctl call --target tcp:127.0.0.1:7777 --code 1234 wifi.add '{"ssid":"Dom","pass":"12345678"}'
  python -m kmctl ota --target ... --code 1234 --image v3.0.1.bin --ticket ticket.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from pathlib import Path

from kmproto import frame as fr
from kmproto.commands import RpcError

from . import conformance as C
from .phone import PhoneClient


def _resolve(specs: list[str] | None) -> dict:
    out = {}
    for s in specs or []:
        host, _, hp = s.partition("=")
        h, _, p = hp.rpartition(":")
        out[host] = (h, int(p))
    return out


def _flog(direction, char, f, obj):
    name = fr.CHAR_NAMES.get(char, char[:8])
    print(f"  {direction} {name:7} " + (json.dumps(obj, ensure_ascii=False)[:300] if obj is not None else f.describe()),
          file=sys.stderr)


class Target:
    """Fabryka połączeń dla --target sim | tcp:H:P | ble:ADRES."""

    def __init__(self, a):
        self.a = a
        self.sim = None
        self.mock = None
        self.link = None

    async def setup(self):
        if self.a.target == "sim":
            from kmmock.server import MockServer, MockState
            from kmsim.device import SimDevice, bond_id, load_config
            self.mock = await MockServer(MockState()).start()
            cfg = load_config(None)
            cfg["bonds"] = [{"id": bond_id("F0:0D:00:00:00:01"), "addr": "F0:0D:00:00:00:01", "name": "", "lastSeen": 0}]
            self.sim = SimDevice(cfg, server_addr=("127.0.0.1", self.mock.port), ca_path=str(self.mock.ca_path))
            self.a.code = self.a.code or self.sim.ai_code
            self.a.resolve = (self.a.resolve or []) + [f"api.kalkmate.pl=127.0.0.1:{self.mock.port}"]

    def central(self):
        t = self.a.target
        if t == "sim":
            from kmsim.links import LoopbackLink
            return LoopbackLink(self.sim, mtu=self.a.mtu)
        if t.startswith("tcp:"):
            from kmsim.links import TcpCentral
            _, h, p = t.split(":")

            async def ask():
                from kmsim.bluez_agent import ask_passkey_stdin
                return await ask_passkey_stdin("/dev_TCP")
            return TcpCentral(h, int(p), mtu=self.a.mtu, passkey_provider=ask)
        if t.startswith("ble:"):
            from .ble_bleak import BleakCentral
            return BleakCentral(t[4:], adapter=self.a.adapter)
        raise SystemExit(f"nieznany target: {t}")

    def phone(self) -> PhoneClient:
        return PhoneClient(self.central(), app=self.a.app, phone="kmctl", resolve=_resolve(self.a.resolve),
                           frame_log=_flog if self.a.log_frames else None)

    async def connect(self, hello=True) -> PhoneClient:
        p = self.phone()
        await p.connect(do_hello=hello)
        return p


async def _main(a):
    if a.cmd == "scan":
        from .ble_bleak import scan
        for addr, name, rssi in await scan(a.timeout):
            print(f"{addr}  {name}  {rssi} dBm")
        return 0
    t = Target(a)
    await t.setup()
    if a.cmd == "conformance":
        ctx = C.Ctx(lambda: t.connect(), lambda: t.connect(hello=False), a.code, sim=t.sim, mock=t.mock)
        ok, fail = await C.run(ctx, include_sim_only=t.sim is not None, only=a.only)
        return 1 if fail else 0
    p = await t.connect()
    print(json.dumps(p.hello, ensure_ascii=False), file=sys.stderr)
    try:
        if a.code:
            await p.unlock(a.code)
        if a.cmd == "call":
            args = json.loads(a.args) if a.args else {}
            try:
                if a.command in ("hist.get", "tests.get", "diag.evlog"):
                    r, data = await p.get_blob(a.command, **args)
                    print(json.dumps(r, ensure_ascii=False))
                    sys.stdout.write(data.decode("utf-8", "replace") + "\n")
                else:
                    print(json.dumps(await p.call(a.command, **args), ensure_ascii=False, indent=1))
            except RpcError as e:
                print(json.dumps(e.to_resp(), ensure_ascii=False))
                return 2
        elif a.cmd == "ota":
            ticket = json.loads(Path(a.ticket).read_text())
            image = Path(a.image).read_bytes()
            print(json.dumps(await p.ota_install(image, ticket), ensure_ascii=False))
        elif a.cmd == "listen":
            print("Nasłuch zdarzeń i tunelu (Ctrl+C kończy)…", file=sys.stderr)
            await p.disconnected.wait()
    finally:
        await p.close()
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="kmctl", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan")
    s.add_argument("--timeout", type=float, default=8.0)
    for name in ("conformance", "call", "ota", "listen"):
        p = sub.add_parser(name)
        p.add_argument("--target", required=True, help="sim | tcp:HOST:PORT | ble:ADRES")
        p.add_argument("--code", help="kod AI (auth.unlock)")
        p.add_argument("--adapter")
        p.add_argument("--mtu", type=int, default=185, help="MTU dla sim/tcp")
        p.add_argument("--app", default="kmctl/1.0.0")
        p.add_argument("--resolve", action="append", metavar="HOST=IP:PORT",
                       help="mapowanie hostów tunelu, np. api.kalkmate.pl=127.0.0.1:8443")
        p.add_argument("--log-frames", action="store_true")
        if name == "conformance":
            p.add_argument("--only", help="tylko scenariusze zawierające ten tekst")
        if name == "call":
            p.add_argument("command")
            p.add_argument("args", nargs="?", help="argumenty JSON")
        if name == "ota":
            p.add_argument("--image", required=True)
            p.add_argument("--ticket", required=True, help="JSON z polami version,size,sha256,sig,channel,downgrade")
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.WARNING)
    try:
        sys.exit(asyncio.run(_main(a)))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
