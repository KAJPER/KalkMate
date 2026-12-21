"""Ogłoszenia LE dla BlueZ (org.bluez.LEAdvertisement1): tryby PAIRING / RECONNECT (4.2)."""
from __future__ import annotations

from dbus_next.constants import PropertyAccess
from dbus_next.service import ServiceInterface, dbus_property, method

_N = 0


class KmAdvertisement(ServiceInterface):
    def __init__(self, mode: str, name: str, service_uuid: str):
        global _N
        _N += 1
        super().__init__("org.bluez.LEAdvertisement1")
        self.path = f"/pl/kalkmate/adv{_N}"
        self.mode = mode
        self._name = name
        self._uuid = service_uuid

    @method()
    def Release(self):  # noqa: N802
        pass

    @dbus_property(access=PropertyAccess.READ)
    def Type(self) -> "s":  # noqa: N802,F821
        return "peripheral"

    @dbus_property(access=PropertyAccess.READ)
    def ServiceUUIDs(self) -> "as":  # noqa: N802,F821,F722
        # PAIRING: Complete List of 128-bit UUIDs; RECONNECT: bez UUID
        return [self._uuid] if self.mode == "pairing" else []

    @dbus_property(access=PropertyAccess.READ)
    def Includes(self) -> "as":  # noqa: N802,F821,F722
        # nazwa w scan response tylko w PAIRING
        return ["local-name"] if self.mode == "pairing" else []

    @dbus_property(access=PropertyAccess.READ)
    def LocalName(self) -> "s":  # noqa: N802,F821
        return self._name if self.mode == "pairing" else ""

    @dbus_property(access=PropertyAccess.READ)
    def Discoverable(self) -> "b":  # noqa: N802,F821
        return self.mode == "pairing"

    @dbus_property(access=PropertyAccess.READ)
    def MinInterval(self) -> "u":  # noqa: N802,F821  (eksperymentalne w BlueZ)
        return 30 if self.mode == "pairing" else 1000

    @dbus_property(access=PropertyAccess.READ)
    def MaxInterval(self) -> "u":  # noqa: N802,F821
        return 30 if self.mode == "pairing" else 1000
