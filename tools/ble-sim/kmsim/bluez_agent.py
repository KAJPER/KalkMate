"""Agent parowania BlueZ (org.bluez.Agent1) przez D-Bus — tylko Linux.

- kmsim: capability `DisplayOnly` — BlueZ generuje losowy passkey, agent dostaje
  `DisplayPasskey` i pokazuje go na „OLED” (terminal). Tak jak kalkulator (4.3).
- kmctl: capability `KeyboardOnly` — `RequestPasskey` pyta o kod przepisany z OLED.
Numeric Comparison / Just Works są odrzucane (method confusion — 16, Z2).
"""
from __future__ import annotations

import asyncio
from typing import Awaitable, Callable

from dbus_next import BusType, DBusError, Message, MessageType
from dbus_next.aio import MessageBus
from dbus_next.service import ServiceInterface, method

AGENT_PATH = "/pl/kalkmate/agent"


class _Agent(ServiceInterface):
    def __init__(self, on_display: Callable[[str, int], None] | None,
                 on_request: Callable[[str], Awaitable[int | None]] | None):
        super().__init__("org.bluez.Agent1")
        self.on_display = on_display
        self.on_request = on_request

    @method()
    def Release(self):  # noqa: N802
        pass

    @method()
    def RequestPinCode(self, device: "o") -> "s":  # noqa: N802,F821
        raise DBusError("org.bluez.Error.Rejected", "PIN nieobsługiwany")

    @method()
    def DisplayPinCode(self, device: "o", pincode: "s"):  # noqa: N802,F821
        raise DBusError("org.bluez.Error.Rejected", "PIN nieobsługiwany")

    @method()
    async def RequestPasskey(self, device: "o") -> "u":  # noqa: N802,F821
        if not self.on_request:
            raise DBusError("org.bluez.Error.Rejected", "brak klawiatury")
        pk = await self.on_request(device)
        if pk is None:
            raise DBusError("org.bluez.Error.Canceled", "anulowano")
        return int(pk)

    @method()
    def DisplayPasskey(self, device: "o", passkey: "u", entered: "q"):  # noqa: N802,F821
        if self.on_display and entered == 0:
            self.on_display(device, passkey)

    @method()
    def RequestConfirmation(self, device: "o", passkey: "u"):  # noqa: N802,F821
        raise DBusError("org.bluez.Error.Rejected", "Numeric Comparison zabronione (tylko Passkey Entry)")

    @method()
    def RequestAuthorization(self, device: "o"):  # noqa: N802,F821
        raise DBusError("org.bluez.Error.Rejected", "Just Works zabronione")

    @method()
    def AuthorizeService(self, device: "o", uuid: "s"):  # noqa: N802,F821
        pass

    @method()
    def Cancel(self):  # noqa: N802
        pass


async def register_agent(capability: str, *, on_display=None, on_request=None,
                         bus: MessageBus | None = None) -> MessageBus:
    bus = bus or await MessageBus(bus_type=BusType.SYSTEM).connect()
    agent = _Agent(on_display, on_request)
    bus.export(AGENT_PATH, agent)
    for member, sig, body in (("RegisterAgent", "os", [AGENT_PATH, capability]),
                              ("RequestDefaultAgent", "o", [AGENT_PATH])):
        reply = await bus.call(Message(destination="org.bluez", path="/org/bluez",
                                       interface="org.bluez.AgentManager1", member=member,
                                       signature=sig, body=body))
        if reply.message_type == MessageType.ERROR:
            raise RuntimeError(f"BlueZ {member}: {reply.error_name} {reply.body}")
    return bus


def addr_from_path(path: str) -> str:
    """/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF -> AA:BB:CC:DD:EE:FF"""
    return path.rsplit("/dev_", 1)[-1].replace("_", ":")


async def ask_passkey_stdin(device: str) -> int | None:
    loop = asyncio.get_running_loop()
    s = await loop.run_in_executor(None, input, f"Kod z ekranu kalkulatora ({addr_from_path(device)}): ")
    s = s.strip().replace(" ", "")
    return int(s) if s.isdigit() else None
