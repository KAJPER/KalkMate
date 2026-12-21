"""kmmock — atrapa api.kalkmate.pl (HTTPS z testowym CA + HTTP dla pobierania firmware przez aplikację).

  python -m kmmock --port 8443 --http-port 8080 --release stable:3.0.1 --release beta:3.1.0
"""
from __future__ import annotations

import argparse
import asyncio
from pathlib import Path

from kmsim import image as img

from .server import MockServer, MockState


async def _run(a):
    st = MockState(device_id=a.device_id, api_key=a.api_key, device_token=a.device_token,
                   claimed=not a.unclaimed)
    srv = MockServer(st, host=a.host, port=a.port, http_port=a.http_port,
                     certdir=Path(a.certdir) if a.certdir else None)
    await srv.start()
    st.public_url = a.public_url or f"http://127.0.0.1:{srv.http_port}"
    for spec in a.release or []:
        ch, _, ver = spec.partition(":")
        s = img.make_signed(ver, a.fw_size)
        st.add_release(ch, ver, s["image"], s["sig"], f"Testowe wydanie {ver}")
    print(f"kmmock HTTPS :{srv.port} (CA testowe: {srv.ca_path}), HTTP :{srv.http_port}, "
          f"bilety -> {st.public_url}")
    await asyncio.Event().wait()


def main(argv=None):
    ap = argparse.ArgumentParser(prog="kmmock", description=__doc__)
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8443)
    ap.add_argument("--http-port", type=int, default=8080)
    ap.add_argument("--public-url", help="baza URL w biletach (adres widoczny z telefonu), np. http://192.168.1.10:8080")
    ap.add_argument("--certdir")
    ap.add_argument("--device-id", default="68FE71E43B94")
    ap.add_argument("--api-key", default="test-fleet-key")
    ap.add_argument("--device-token", default="test-device-token-0001")
    ap.add_argument("--unclaimed", action="store_true", help="urządzenie bez konta (409 przy zapisie notatek)")
    ap.add_argument("--release", action="append", metavar="KANAŁ:WERSJA")
    ap.add_argument("--fw-size", type=int, default=1_400_000)
    a = ap.parse_args(argv)
    try:
        asyncio.run(_run(a))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
