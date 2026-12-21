"""T3 (atrapa): kmmock zachowuje się jak api/device/* z rozdz. 17 — bilet, Range/ETag, auth, notatki."""
import ssl

import aiohttp

from kmsim import image as img


async def test_ticket_url_range_etag_and_errors(mock):
    s = img.make_signed("3.0.5", 100 * 1024)
    mock.state.add_release("stable", "3.0.5", s["image"], s["sig"])
    ctx = ssl.create_default_context(cafile=str(mock.ca_path))
    base = f"https://127.0.0.1:{mock.port}"
    h = {"x-api-key": "test-fleet-key", "x-device-id": "68FE71E43B94",
         "x-device-token": "test-device-token-0001", "x-fw-version": "3.0.0", "x-fw-channel": "stable"}
    async with aiohttp.ClientSession() as cs:
        async with cs.post(base + "/api/device/firmware/ticket", headers={**h, "x-device-token": "zly"}, ssl=ctx) as r:
            assert r.status == 401
        async with cs.post(base + "/api/device/firmware/ticket", headers=h, ssl=ctx) as r:
            tk = await r.json()
        assert tk["sha256"] == s["sha256"] and tk["downgrade"] is False and tk["expiresAt"] > 0
        url = tk["url"]
        async with cs.get(url, headers={"Range": "bytes=1000-1999"}) as r:
            assert r.status == 206 and r.headers["Content-Range"] == f"bytes 1000-1999/{len(s['image'])}"
            assert await r.read() == s["image"][1000:2000]
            assert r.headers["ETag"] == f'"{s["sha256"]}"' and r.headers["Accept-Ranges"] == "bytes"
            assert r.headers["Cache-Control"] == "no-store"
        async with cs.get(url, headers={"Range": f"bytes={len(s['image'])}-"}) as r:
            assert r.status == 416
        async with cs.get(url.replace("v3.0.5.bin", "v3.0.6.bin")) as r:
            assert r.status == 403                     # wersja z biletu != wersja z URL
        async with cs.get(url[:-3] + "AAA") as r:
            assert r.status == 403                     # zły HMAC
        async with cs.get(url.replace("v3.0.5.bin", "..%2Fetc.bin")) as r:
            assert r.status in (403, 404)
        mock.state.releases["stable"].sig = None
        async with cs.post(base + "/api/device/firmware/ticket", headers=h, ssl=ctx) as r:
            assert r.status == 409


async def test_notes_limits_and_409(mock):
    ctx = ssl.create_default_context(cafile=str(mock.ca_path))
    base = f"https://127.0.0.1:{mock.port}/api/device/notes"
    h = {"x-api-key": "test-fleet-key", "x-device-id": "68FE71E43B94",
         "x-device-token": "test-device-token-0001"}
    async with aiohttp.ClientSession() as cs:
        for i in range(50):
            async with cs.post(base, json={"title": f"n{i}", "content": "x"}, headers=h, ssl=ctx) as r:
                assert r.status == 200
        async with cs.post(base, json={"title": "51", "content": "x"}, headers=h, ssl=ctx) as r:
            assert r.status == 400
        async with cs.put(base, json={"id": "nie-ma", "title": "a"}, headers=h, ssl=ctx) as r:
            assert r.status == 404
        mock.state.claimed = False
        async with cs.post(base, json={"title": "a", "content": "b"}, headers=h, ssl=ctx) as r:
            assert r.status == 409
        async with cs.get(base, headers=h, ssl=ctx) as r:
            assert (await r.json()) == {"ok": True, "notes": [], "userClaimed": False}
