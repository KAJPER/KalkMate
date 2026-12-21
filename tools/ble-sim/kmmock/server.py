"""kmmock — atrapa `api.kalkmate.pl` dla symulatora i testów (rozdz. 17, 19.1).

Endpointy: POST /api/device/solve (x-resp-stream: 2, idempotencja x-request-id),
POST /api/device/firmware/ticket, GET /api/app/firmware/v<X.Y.Z>.bin?t= (Range/ETag),
GET/POST/PUT/DELETE /api/device/notes, GET /api/device/tests,
GET /api/device/account-status, POST /api/device/register.
Sterowanie testami: GET /__mock/requests, POST /__mock/fail {status, count, path?}.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import ssl
import time
from dataclasses import dataclass, field
from pathlib import Path

from aiohttp import web

from .certs import ensure_certs

STX, ETX, SYN = "\x02", "\x03", "\x16"


def _b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _b64u_dec(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _ver(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in v.split("."))


def _u16(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


@dataclass
class Release:
    version: str
    image: bytes
    sig: str | None
    notes: str = ""

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.image).hexdigest()


@dataclass
class MockState:
    device_id: str = "68FE71E43B94"
    api_key: str = "test-fleet-key"
    device_token: str = "test-device-token-0001"
    claimed: bool = True
    email: str = "kasia@example.com"
    token_balance: int = 5000
    public_url: str = "https://api.kalkmate.pl"
    ticket_secret: bytes = field(default_factory=lambda: secrets.token_bytes(32))
    releases: dict[str, Release] = field(default_factory=dict)   # kanał -> wydanie
    notes: list[dict] = field(default_factory=list)
    tests: list[dict] = field(default_factory=list)
    requests: list[dict] = field(default_factory=list)
    fails: list[dict] = field(default_factory=list)
    solve_cache: dict[str, str] = field(default_factory=dict)
    solve_charged: int = 0
    keepalive_s: float = 0.2
    chunk_delay_s: float = 0.01
    ticket_downloads: dict[str, int] = field(default_factory=dict)

    def take_fail(self, path: str) -> dict | None:
        for f in self.fails:
            if f.get("path") and not path.startswith(f["path"]):
                continue
            if f["count"] > 0:
                f["count"] -= 1
                return f
        return None

    def add_release(self, channel: str, version: str, image: bytes, sig: str | None, notes=""):
        self.releases[channel] = Release(version, image, sig, notes)


def _auth(st: MockState, req: web.Request, token_required: bool = True) -> web.Response | None:
    h = req.headers
    if h.get("x-api-key") != st.api_key or h.get("x-device-id", "").upper() != st.device_id:
        return web.json_response({"ok": False, "error": "Unauthorized"}, status=401)
    if token_required and not hmac.compare_digest(h.get("x-device-token", ""), st.device_token):
        return web.json_response({"ok": False, "error": "Bad device token"}, status=401)
    return None


def make_app(st: MockState, *, app_only: bool = False) -> web.Application:
    app = web.Application(client_max_size=12 * 1024 * 1024)

    @web.middleware
    async def record(req: web.Request, handler):
        if not req.path.startswith("/__mock"):
            st.requests.append({"method": req.method, "path": req.path,
                                "headers": {k.lower(): v for k, v in req.headers.items()},
                                "t": time.time(), "version": f"{req.version.major}.{req.version.minor}"})
            f = st.take_fail(req.path)
            if f:
                return web.json_response({"ok": False, "error": f"mock {f['status']}"}, status=f["status"])
        return await handler(req)

    app.middlewares.append(record)

    # --- firmware dla aplikacji (17.2) -------------------------------------
    async def app_fw(req: web.Request):
        m = re.match(r"^v(\d+\.\d+\.\d+)\.bin$", req.match_info["name"])
        if not m:
            return web.Response(status=404)
        ver = m.group(1)
        t = req.query.get("t", "")
        try:
            p1, p2 = t.split(".")
            good = hmac.new(st.ticket_secret, p1.encode(), hashlib.sha256).digest()
            if not hmac.compare_digest(_b64u_dec(p2), good):
                raise ValueError
            body = json.loads(_b64u_dec(p1))
            if body["e"] < time.time() or body["v"] != ver:
                raise ValueError
        except Exception:
            return web.Response(status=403, text="bad ticket")
        st.ticket_downloads[t] = st.ticket_downloads.get(t, 0) + 1
        if st.ticket_downloads[t] > 10:
            return web.Response(status=429)
        rel = next((r for r in st.releases.values() if r.version == ver), None)
        if rel is None:
            return web.Response(status=404)
        data = rel.image
        hdrs = {"ETag": f'"{rel.sha256}"', "Accept-Ranges": "bytes",
                "Cache-Control": "no-store", "Content-Type": "application/octet-stream"}
        rng = req.headers.get("Range")
        if rng:
            mm = re.match(r"^bytes=(\d+)-(\d*)$", rng.strip())
            if not mm:
                return web.Response(status=416, headers={"Content-Range": f"bytes */{len(data)}"})
            a = int(mm.group(1))
            b = int(mm.group(2)) if mm.group(2) else len(data) - 1
            if a >= len(data) or b < a:
                return web.Response(status=416, headers={"Content-Range": f"bytes */{len(data)}"})
            b = min(b, len(data) - 1)
            hdrs["Content-Range"] = f"bytes {a}-{b}/{len(data)}"
            return web.Response(status=206, body=data[a:b + 1], headers=hdrs)
        return web.Response(status=200, body=data, headers=hdrs)

    app.router.add_get("/api/app/firmware/{name}", app_fw)
    if app_only:
        return app

    # --- solve ----------------------------------------------------------------
    async def solve(req: web.Request):
        bad = _auth(st, req)
        if bad:
            return bad
        ctype = req.headers.get("Content-Type", "")
        rid = req.headers.get("x-request-id", "")
        if ctype.startswith("multipart/form-data"):
            reader = await req.multipart()
            size = 0
            async for part in reader:
                if part.name == "image":
                    size = len(await part.read())
            question = f"[Zdjecie {size} B]"
        else:
            try:
                body = await req.json()
            except Exception:
                return web.json_response({"ok": False, "error": "Bad JSON"}, status=400)
            if body.get("mode") != "text" or not body.get("text"):
                return web.json_response({"ok": False, "error": "Brak tresci"}, status=400)
            question = body["text"]
        if rid and rid in st.solve_cache:
            solution = st.solve_cache[rid]           # idempotencja — bez ponownego obciążenia
        else:
            st.solve_charged += 1
            solution = f"Rozwiązanie (mock): {question}\nKrok 1: $x^2 = 4$\nWynik: $x = 2$"
            if rid:
                st.solve_cache[rid] = solution
        if req.headers.get("x-resp-stream", "").strip() != "2":
            return web.json_response({"ok": True, "solution": solution})
        resp = web.StreamResponse(status=200, headers={"Content-Type": "text/plain; charset=utf-8",
                                                       "X-Accel-Buffering": "no"})
        await resp.prepare(req)
        await resp.write(b" ")
        await asyncio.sleep(st.keepalive_s)
        await resp.write(b" ")
        await resp.write(STX.encode())
        for i, line in enumerate(solution.split("\n")):
            if i:
                await resp.write(SYN.encode())
                await resp.write(b"\n")
            await resp.write(line.encode())
            await asyncio.sleep(st.chunk_delay_s)
        await resp.write(ETX.encode())
        await resp.write(json.dumps({"ok": True, "status": 200, "streamed": True}).encode())
        await resp.write_eof()
        return resp

    # --- bilet firmware (17.2) --------------------------------------------
    async def ticket(req: web.Request):
        bad = _auth(st, req, token_required=True)
        if bad:
            return bad
        ch = req.headers.get("x-fw-channel", "stable")
        cur = req.headers.get("x-fw-version", "0.0.0")
        rel = st.releases.get(ch) or st.releases.get("stable")
        if rel is None:
            return web.json_response({"ok": False, "error": "Brak wydania"}, status=404)
        if not rel.sig:
            return web.json_response({"ok": False, "error": "Brak podpisu"}, status=409)
        downgrade = ch == "stable" and _ver(rel.version) < _ver(cur)
        exp = int(time.time()) + 24 * 3600
        p1 = _b64u(json.dumps({"d": st.device_id, "v": rel.version, "e": exp}).encode())
        p2 = _b64u(hmac.new(st.ticket_secret, p1.encode(), hashlib.sha256).digest())
        return web.json_response({
            "ok": True, "version": rel.version, "channel": ch, "downgrade": downgrade,
            "notes": rel.notes, "size": len(rel.image), "sha256": rel.sha256, "sig": rel.sig,
            "url": f"{st.public_url}/api/app/firmware/v{rel.version}.bin?t={p1}.{p2}",
            "expiresAt": exp})

    # --- notatki (17.3) --------------------------------------------------------
    def _notes_ok(notes: list[dict]) -> str | None:
        if len(notes) > 50:
            return "Limit 50 notatek"
        if sum(_u16(n["title"]) + _u16(n["content"]) for n in notes) > 50 * 1024:
            return "Limit 50 KB notatek"
        return None

    async def notes_get(req):
        bad = _auth(st, req, token_required=False)
        if bad:
            return bad
        if not st.claimed:
            return web.json_response({"ok": True, "notes": [], "userClaimed": False})
        return web.json_response({"ok": True, "notes": st.notes, "userClaimed": True})

    async def notes_write(req: web.Request):
        bad = _auth(st, req)
        if bad:
            return bad
        if not st.claimed:
            return web.json_response({"ok": False, "error": "Urzadzenie niepolaczone z kontem"}, status=409)
        if req.method == "DELETE":
            nid = req.query.get("id")
            n = next((x for x in st.notes if x["id"] == nid), None)
            if not n:
                return web.json_response({"ok": False, "error": "Nie znaleziono"}, status=404)
            st.notes.remove(n)
            return web.json_response({"ok": True})
        body = await req.json()
        if req.method == "POST":
            n = {"id": "clx" + secrets.token_hex(8), "title": body.get("title", ""),
                 "content": body.get("content", ""), "position": len(st.notes),
                 "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
            new = st.notes + [n]
        else:
            old = next((x for x in st.notes if x["id"] == body.get("id")), None)
            if not old:
                return web.json_response({"ok": False, "error": "Nie znaleziono"}, status=404)
            n = dict(old)
            for k in ("title", "content"):
                if k in body:
                    n[k] = body[k]
            new = [n if x is old else x for x in st.notes]
        if _u16(n["title"]) > 60 or _u16(n["content"]) > 4000:
            return web.json_response({"ok": False, "error": "Za dluga notatka"}, status=400)
        err = _notes_ok(new)
        if err:
            return web.json_response({"ok": False, "error": err}, status=400)
        st.notes[:] = new
        return web.json_response({"ok": True, "note": n})

    async def tests_get(req):
        bad = _auth(st, req, token_required=False)
        if bad:
            return bad
        if not st.claimed:
            return web.json_response({"ok": True, "tests": [], "userClaimed": False})
        return web.json_response({"ok": True, "tests": st.tests, "userClaimed": True})

    async def account(req):
        bad = _auth(st, req, token_required=False)
        if bad:
            return bad
        if not st.claimed:
            return web.json_response({"ok": True, "paired": False, "userEmail": None, "license": None})
        return web.json_response({"ok": True, "paired": True, "userEmail": st.email,
                                  "license": {"code": "(tokens)", "status": "active" if st.token_balance > 0 else "expired",
                                              "daysLeft": -1, "durationDays": None},
                                  "tokenBalance": st.token_balance})

    async def register(req):
        bad = _auth(st, req, token_required=False)
        if bad:
            return bad
        return web.json_response({"ok": True, "paired": st.claimed})

    # --- sterowanie -----------------------------------------------------------
    async def m_requests(req):
        return web.json_response(st.requests)

    async def m_fail(req):
        b = await req.json()
        st.fails.append({"status": int(b["status"]), "count": int(b.get("count", 1)),
                         "path": b.get("path")})
        return web.json_response({"ok": True})

    r = app.router
    r.add_post("/api/device/solve", solve)
    r.add_post("/api/device/firmware/ticket", ticket)
    r.add_get("/api/device/notes", notes_get)
    r.add_post("/api/device/notes", notes_write)
    r.add_put("/api/device/notes", notes_write)
    r.add_delete("/api/device/notes", notes_write)
    r.add_get("/api/device/tests", tests_get)
    r.add_get("/api/device/account-status", account)
    r.add_post("/api/device/register", register)
    r.add_get("/__mock/requests", m_requests)
    r.add_post("/__mock/fail", m_fail)
    return app


class MockServer:
    """Uruchamia HTTPS (testowe CA) i opcjonalnie HTTP tylko dla /api/app/firmware."""

    def __init__(self, state: MockState | None = None, *, host="127.0.0.1", port=0,
                 http_port: int | None = None, certdir: Path | None = None):
        self.state = state or MockState()
        self.host, self.port, self.http_port = host, port, http_port
        self.certdir = certdir or Path(os.environ.get("KMMOCK_CERTDIR", Path.home() / ".cache" / "kmmock"))
        self._runners: list[web.AppRunner] = []
        self.ca_path: Path | None = None

    async def start(self) -> "MockServer":
        ca, crt, key = ensure_certs(self.certdir)
        self.ca_path = ca
        ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
        ctx.load_cert_chain(crt, key)
        runner = web.AppRunner(make_app(self.state), access_log=None)
        await runner.setup()
        site = web.TCPSite(runner, self.host, self.port, ssl_context=ctx)
        await site.start()
        self.port = site._server.sockets[0].getsockname()[1]
        self._runners.append(runner)
        if self.http_port is not None:
            r2 = web.AppRunner(make_app(self.state, app_only=True), access_log=None)
            await r2.setup()
            s2 = web.TCPSite(r2, self.host, self.http_port)
            await s2.start()
            self.http_port = s2._server.sockets[0].getsockname()[1]
            self._runners.append(r2)
        return self

    async def stop(self):
        for r in self._runners:
            await r.cleanup()
        self._runners.clear()
