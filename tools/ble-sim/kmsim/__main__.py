"""kmsim — emulator kalkulatora KalkMate (peryferium BLE).

  python -m kmsim run --auto-confirm --mock --pair             # BLE (bless/BlueZ) + atrapa serwera
  python -m kmsim run --transport tcp:0.0.0.0:7777 --mock      # bez radia (GATT przez TCP)
  python -m kmsim mkimage --version 3.0.1 --out fw.bin         # testowy obraz podpisany kluczem TESTOWYM
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import socket
import sys
from pathlib import Path

from kmproto import frame as fr

from . import image as img
from .device import Faults, SimDevice, load_config
from .ui import AutoUi, ConsoleUi

HELP = """Komendy konsoli (klawiatura kalkulatora):
  pair                 Ustawienia -> Telefon -> Połącz z telefonem (okno 120 s)
  ok | c               OK / C/CE w bieżącym dialogu
  code 1234            wpisz kod na klawiaturze i '=' (dialog sec.setAiCode)
  key MU               naciśnij klawisz (dialog sec.setPanicKey)
  ai                   wpisanie kodu AI na klawiaturze (tryb AI, menu)
  state <stan>         calc|menu|phone|settings|solve|camera|busy
  solve <tekst>        rozwiąż zadanie tekstowe (Wi-Fi albo przez telefon)
  photo <plik.jpg>     rozwiąż zadanie ze zdjęcia
  panic                klawisz panic
  battery <mV> [usb]   stan baterii (bramka OTA 3700 mV)
  wifi on|off          czy symulowane Wi-Fi ma internet
  status               stan symulatora
  quit"""


def _frame_logger(direction, char, f, obj):
    name = fr.CHAR_NAMES.get(char, char[:8])
    if obj is not None:
        print(f"  {direction} {name:7} {json.dumps(obj, ensure_ascii=False)[:300]}", file=sys.stderr)
    else:
        crc_ok = ""
        if f.flags & fr.CRC and f.type == fr.DATA and f.flags & fr.BLOCK_END:
            crc_ok = " crc=blok"
        print(f"  {direction} {name:7} {f.describe()}{crc_ok}", file=sys.stderr)


def _lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 9))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


async def _console(dev: SimDevice, ui):
    loop = asyncio.get_running_loop()
    print(HELP, file=sys.stderr)
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            await asyncio.sleep(3600)
            continue
        cmd, _, arg = line.strip().partition(" ")
        try:
            if cmd in ("ok", "c", "code", "key", "o", "="):
                if isinstance(ui, ConsoleUi):
                    ui.feed(line.strip())
            elif cmd == "pair":
                dev.start_pairing_window()
            elif cmd == "ai":
                dev.enter_ai_mode()
            elif cmd == "state":
                await dev.set_state(arg)
            elif cmd == "solve":
                print(await dev.solve(text=arg or "2+2"), file=sys.stderr)
            elif cmd == "photo":
                print(await dev.solve(photo=Path(arg).read_bytes()), file=sys.stderr)
            elif cmd == "panic":
                await dev.panic()
            elif cmd == "battery":
                parts = arg.split()
                dev.battery["mv"] = int(parts[0])
                dev.battery["usb"] = "usb" in parts
                await dev._evt("battery", **dev.bat())
            elif cmd == "wifi":
                dev.wifi_online = arg == "on"
            elif cmd == "status":
                s = dev.sess
                print(json.dumps({"state": dev.state, "fw": dev.fw, "bonds": dev.bonds,
                                  "connected": bool(s), "unlocked": bool(s and s.unlocked),
                                  "queue": len(dev.queue), "ota": dev.ota and dev.ota.state},
                                 ensure_ascii=False, indent=1), file=sys.stderr)
            elif cmd in ("quit", "exit"):
                raise SystemExit(0)
            elif cmd:
                print(HELP, file=sys.stderr)
        except SystemExit:
            raise
        except Exception as e:      # konsola nie może wysypać symulatora
            print(f"błąd: {e!r}", file=sys.stderr)


async def _run(a):
    cfg = load_config(a.config)
    faults = Faults(mtu_cap=a.mtu_cap, drop_link_at=a.drop_link_at, crc_error_rate=a.crc_error_rate,
                    ack_delay_ms=a.ack_delay, nak_rate=a.nak_rate, window=a.window,
                    slow_flash_ms=a.slow_flash, busy_state=a.busy_state,
                    unlock_lockout=a.unlock_lockout, bond_lost=a.bond_lost)
    ui = AutoUi() if a.auto_confirm else ConsoleUi()
    server_addr, ca = None, a.ca
    if a.server:
        h, _, p = a.server.rpartition(":")
        server_addr = (h, int(p))
    mock = None
    if a.mock:
        from kmmock.server import MockServer, MockState
        mock = MockServer(MockState(device_id=cfg["deviceId"], api_key=cfg["apiKey"],
                                    device_token=cfg["deviceToken"], claimed=bool(cfg.get("claimed"))),
                          host=a.mock_host, port=a.mock_port, http_port=a.mock_http_port)
        await mock.start()
        mock.state.public_url = f"http://{_lan_ip()}:{mock.http_port}"
        for spec in a.fw_release or []:
            ch, _, ver = spec.partition(":")
            s = img.make_signed(ver, a.fw_size)
            mock.state.add_release(ch, ver, s["image"], s["sig"], f"Testowe wydanie {ver}")
        if a.server_error:
            mock.state.fails.append({"status": a.server_error, "count": a.server_error_count,
                                     "path": "/api/device/solve"})
        server_addr, ca = ("127.0.0.1", mock.port), str(mock.ca_path)
        print(f"kmmock: https://127.0.0.1:{mock.port} (CA: {mock.ca_path}), "
              f"firmware dla aplikacji: {mock.state.public_url}/api/app/firmware/…", file=sys.stderr)
    dev = SimDevice(cfg, ui=ui, faults=faults, server_addr=server_addr, ca_path=ca,
                    pubkey_path=a.pubkey, insecure=a.insecure,
                    frame_log=_frame_logger if a.log_frames else None)
    if a.transport == "ble":
        from .ble_bless import BlessHost
        host = BlessHost(dev, adapter=a.adapter, insecure=a.insecure)
        await host.start()
    else:
        from .links import TcpPeripheralServer
        _, h, p = a.transport.split(":")
        srv = await TcpPeripheralServer(dev, h, int(p)).start()
        print(f"kmsim: GATT przez TCP na {h}:{srv.port} (kmctl --target tcp:{h}:{srv.port})", file=sys.stderr)
    print(f"kmsim: {dev.name} fw {dev.fw}, kod AI {dev.ai_code} (TESTOWY), stan {dev.state}", file=sys.stderr)
    if a.pair:
        dev.start_pairing_window()
    await _console(dev, ui)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="kmsim", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="uruchom emulator")
    r.add_argument("--config", help="sim.yaml (domyślne wartości: kmsim/device.py DEFAULT_CONFIG)")
    r.add_argument("--transport", default="ble", help="ble | tcp:HOST:PORT")
    r.add_argument("--adapter", help="np. hci1 (Linux)")
    r.add_argument("--insecure", action="store_true", help="bez szyfrowania/parowania (tylko buildy z KM_ALLOW_INSECURE_SIM)")
    r.add_argument("--auto-confirm", action="store_true", help="dialogi OLED potwierdzane automatycznie")
    r.add_argument("--pair", action="store_true", help="od razu okno parowania 120 s")
    r.add_argument("--server", help="HOST:PORT serwera dla ścieżki Wi-Fi (np. staging)")
    r.add_argument("--ca", help="CA do weryfikacji serwera (domyślnie systemowe)")
    r.add_argument("--pubkey", help="klucz publiczny ECDSA dla OTA (domyślnie testkeys/ — TESTOWY)")
    r.add_argument("--mock", action="store_true", help="uruchom wbudowany kmmock i użyj go jako serwera")
    r.add_argument("--mock-host", default="0.0.0.0")
    r.add_argument("--mock-port", type=int, default=8443)
    r.add_argument("--mock-http-port", type=int, default=8080)
    r.add_argument("--fw-release", action="append", metavar="KANAŁ:WERSJA",
                   help="z --mock: testowe wydanie, np. stable:3.0.1 beta:3.1.0")
    r.add_argument("--fw-size", type=int, default=1_400_000)
    r.add_argument("--log-frames", action="store_true", help="log każdej ramki + JSON (stderr)")
    g = r.add_argument_group("wstrzykiwanie błędów (19.2)")
    g.add_argument("--mtu-cap", type=int)
    g.add_argument("--drop-link-at", help="ota:50%% | tun:10KB")
    g.add_argument("--crc-error-rate", type=float, default=0.0)
    g.add_argument("--ack-delay", type=int, default=0, metavar="MS")
    g.add_argument("--nak-rate", type=float, default=0.0)
    g.add_argument("--window", type=int)
    g.add_argument("--slow-flash", type=int, default=0, metavar="MS")
    g.add_argument("--busy-state")
    g.add_argument("--unlock-lockout", action="store_true")
    g.add_argument("--server-error", type=int, choices=[429, 502, 500, 503, 403])
    g.add_argument("--server-error-count", type=int, default=1)
    g.add_argument("--bond-lost", action="store_true")
    m = sub.add_parser("mkimage", help="testowy obraz firmware + podpis TESTOWYM kluczem")
    m.add_argument("--version", required=True)
    m.add_argument("--size", type=int, default=1_400_000)
    m.add_argument("--out", default=None)
    m.add_argument("--key", help="klucz prywatny PEM (domyślnie testkeys/ — TESTOWY)")
    m.add_argument("--chip", type=lambda x: int(x, 0), default=img.CHIP_ESP32S3)
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(name)s: %(message)s")
    if a.cmd == "mkimage":
        priv = img.load_private(a.key) if a.key else None
        s = img.make_signed(a.version, a.size, priv, chip=a.chip)
        out = Path(a.out or f"v{a.version}.bin")
        out.write_bytes(s["image"])
        Path(str(out) + ".sig").write_text(s["sig"])
        print(json.dumps({"version": a.version, "size": s["size"], "sha256": s["sha256"], "sig": s["sig"],
                          "channel": "stable", "downgrade": False, "file": str(out)}, indent=1))
        return
    try:
        asyncio.run(_run(a))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
