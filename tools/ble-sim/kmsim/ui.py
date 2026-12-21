"""„OLED i klawiatura” symulatora: dialogi z rozdz. 9.4, 10, 11 (OK / C/CE / wpisanie kodu)."""
from __future__ import annotations

import asyncio
import sys

OK, CANCEL, TIMEOUT = "ok", "cancel", "timeout"


class Ui:
    """Interfejs dialogów. Wartości zwracane: OK/CANCEL/TIMEOUT albo wpisany tekst."""

    async def confirm(self, title: str, lines: list[str], timeout: float = 60) -> str:
        raise NotImplementedError

    async def enter_code(self, title: str, hint: str = "", timeout: float = 60) -> str:
        """Zwraca wpisany kod, CANCEL albo TIMEOUT."""
        raise NotImplementedError

    async def press_key(self, title: str, hint: str = "", timeout: float = 60) -> str:
        raise NotImplementedError

    def show(self, text: str) -> None:
        print(f"[OLED] {text}", file=sys.stderr, flush=True)

    def passkey(self, code: int) -> None:
        s = f"{code:06d}"
        big = f"{s[:3]} {s[3:]}"
        print("\n" + "=" * 34 + f"\n|   KOD PAROWANIA:  {big}    |\n|   Wpisz ten kod w telefonie    |\n|   Masz 30 s                    |\n" + "=" * 34,
              file=sys.stderr, flush=True)


class AutoUi(Ui):
    """--auto-confirm: zawsze OK, wpisuje oczekiwany kod / naciska oczekiwany klawisz."""

    def __init__(self, delay: float = 0.0):
        self.delay = delay
        self.log: list[tuple[str, str]] = []

    async def _wait(self):
        if self.delay:
            await asyncio.sleep(self.delay)

    async def confirm(self, title, lines, timeout=60):
        self.log.append(("confirm", title))
        await self._wait()
        return OK

    async def enter_code(self, title, hint="", timeout=60):
        self.log.append(("code", title))
        await self._wait()
        return hint

    async def press_key(self, title, hint="", timeout=60):
        self.log.append(("key", title))
        await self._wait()
        return hint

    def show(self, text):
        self.log.append(("show", text))


class ScriptUi(AutoUi):
    """Testy: kolejka odpowiedzi; gdy pusta — zachowanie AutoUi."""

    def __init__(self, answers: list[str] | None = None):
        super().__init__()
        self.answers = list(answers or [])

    async def _next(self, default):
        if self.answers:
            a = self.answers.pop(0)
            if a == "__hang__":
                await asyncio.sleep(3600)
            return a
        return default

    async def confirm(self, title, lines, timeout=60):
        self.log.append(("confirm", title))
        return await self._next(OK)

    async def enter_code(self, title, hint="", timeout=60):
        self.log.append(("code", title))
        return await self._next(hint)

    async def press_key(self, title, hint="", timeout=60):
        self.log.append(("key", title))
        return await self._next(hint)


class ConsoleUi(Ui):
    """TUI w terminalu: odpowiedzi wpisywane w konsoli symulatora (`ok`, `c`, `code 1234`, `key MU`)."""

    def __init__(self):
        self.q: asyncio.Queue[str] = asyncio.Queue()

    def feed(self, line: str) -> bool:
        """Konsola przekazuje linię; True = skonsumowana przez dialog."""
        self.q.put_nowait(line)
        return True

    async def _ask(self, prompt: str, timeout: float) -> str:
        print(f"\n[OLED] {prompt}", file=sys.stderr, flush=True)
        while not self.q.empty():
            self.q.get_nowait()
        try:
            return await asyncio.wait_for(self.q.get(), timeout)
        except asyncio.TimeoutError:
            return TIMEOUT

    async def confirm(self, title, lines, timeout=60):
        a = await self._ask(f"{title} | {' | '.join(lines)}   [ok = OK, c = C/CE]", timeout)
        return a if a == TIMEOUT else (OK if a.strip().lower() in ("ok", "o", "=") else CANCEL)

    async def enter_code(self, title, hint="", timeout=60):
        a = await self._ask(f"{title}   [code <cyfry> = wpisz i '=', c = C/CE]", timeout)
        if a == TIMEOUT:
            return a
        a = a.strip()
        if a.lower().startswith("code "):
            return a[5:].strip()
        return a if a.isdigit() else CANCEL

    async def press_key(self, title, hint="", timeout=60):
        a = await self._ask(f"{title}   [key <NAZWA>, c = C/CE]", timeout)
        if a == TIMEOUT:
            return a
        a = a.strip()
        return a[4:].strip().upper() if a.lower().startswith("key ") else CANCEL
