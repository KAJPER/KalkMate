"""Peryferium GATT przez `bless` — prawdziwe radio BLE (Linux/BlueZ; macOS tylko --insecure).

Linux (BlueZ >= 5.66, platforma referencyjna):
- charakterystyki z flagami `encrypt-authenticated-*` (odczyt INFO bez bondu ->
  Insufficient Authentication -> telefon uruchamia parowanie),
- agent `DisplayOnly` (bluez_agent.py) — passkey 6 cyfr w terminalu („OLED”),
- `Pairable` adaptera tylko w oknie parowania (120 s) — poza nim nowe parowania odrzucane,
- własne ogłoszenia LEAdvertisement1: PAIRING (nazwa KalkMate-XXXX + UUID serwisu)
  / RECONNECT (bez nazwy i UUID) / OFF,
- `WriteValue/ReadValue` z opcjami BlueZ (`device`, `mtu`) -> tożsamość i MTU telefonu.
Ograniczenia względem kalkulatora: BlueZ nie daje peryferium Filter Accept List; RPA
wymaga `Privacy = device` w /etc/bluetooth/main.conf (README).
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import sys
from typing import Any

from kmproto import frame as fr

log = logging.getLogger("kmsim.ble")

_SEC_MAP = {
    "read": "encrypt-authenticated-read",
    "write": "encrypt-authenticated-write",
    "notify": "encrypt-authenticated-notify",
}


def _secure_flags(flags: list[str]) -> list[str]:
    out = []
    for f in flags:
        if f in ("read", "write"):
            out.append(_SEC_MAP[f])
        elif f == "write-without-response":
            out.append(f)
            if "encrypt-authenticated-write" not in flags:
                out.append("encrypt-authenticated-write")
        elif f == "notify":
            out.append(f)
            out.append(_SEC_MAP["notify"])
        else:
            out.append(f)
    # bez duplikatów, z zachowaniem kolejności
    return list(dict.fromkeys(out))


class BlessHost:
    def __init__(self, dev, *, adapter: str | None = None, insecure: bool = False):
        self.dev = dev
        self.adapter_name = adapter
        self.insecure = insecure
        self.linux = sys.platform.startswith("linux")
        self.server = None
        self.peer_path: str | None = None
        self.peer_mtu = 23
        self._q: asyncio.Queue = asyncio.Queue()
        self._adv_mode = "off"
        self._adv_obj = None
        self._bus = None

    # --- start --------------------------------------------------------------
    async def start(self):
        from bless import (BlessServer, GATTAttributePermissions as P,
                           GATTCharacteristicProperties as G)
        if self.linux:
            self._patch_bluez()
        loop = asyncio.get_running_loop()
        kw = {"adapter": self.adapter_name} if self.adapter_name else {}
        self.server = BlessServer(name=self.dev.name, loop=loop, **kw)
        self.server.read_request_func = self._bless_read
        self.server.write_request_func = self._bless_write
        await self.server.add_new_service(fr.SERVICE)
        enc_w = P.writeable | (P.write_encryption_required if not self.insecure else P.writeable)
        enc_r = P.readable | (P.read_encryption_required if not self.insecure else P.readable)
        chars = [(fr.CTRL_RX, G.write_without_response | G.write, enc_w),
                 (fr.CTRL_TX, G.notify, enc_r),
                 (fr.DATA_RX, G.write_without_response, enc_w),
                 (fr.DATA_TX, G.notify, enc_r),
                 (fr.INFO, G.read, enc_r)]
        for uuid, props, perms in chars:
            await self.server.add_new_characteristic(fr.SERVICE, uuid, props, None, perms)
        self.dev.host = self
        asyncio.ensure_future(self._pump())
        if self.linux:
            await self._bluez_start()
        else:
            await self.server.start()     # macOS: bless ogłasza nazwę + UUID (tryb --insecure)
            self._adv_mode = "pairing"
        log.info("kmsim BLE: %s gotowy", self.dev.name)

    def _patch_bluez(self):
        """Podmiana klasy charakterystyki bless: flagi bezpieczeństwa + opcje device/mtu."""
        from dbus_next.service import method
        import bless.backends.bluezdbus.dbus.service as bsvc
        from bless.backends.bluezdbus.dbus.characteristic import BlueZGattCharacteristic
        host = self

        class KmChar(BlueZGattCharacteristic):
            def __init__(self, uuid, flags, index, service):
                super().__init__(uuid, flags, index, service)
                if not host.insecure:
                    self._flags = _secure_flags(self._flags)

            @method()
            def ReadValue(self, options: "a{sv}") -> "ay":  # noqa: N802,F722,F821
                return host._read(self._uuid, options)

            @method()
            def WriteValue(self, value: "ay", options: "a{sv}"):  # noqa: N802,F722,F821
                host._write(self._uuid, bytes(value), options)

            @method()
            def StartNotify(self):  # noqa: N802
                host.dev.on_subscribe(self._uuid)

            @method()
            def StopNotify(self):  # noqa: N802
                pass

        bsvc.BlueZGattCharacteristic = KmChar

    # --- BlueZ: agent, adapter, sygnały --------------------------------------
    async def _bluez_start(self):
        from dbus_next import Message, Variant
        from .bluez_agent import addr_from_path, register_agent
        s = self.server
        await s.setup_task
        self._bus = s.bus
        self._adapter_path = s.adapter.path
        if not self.insecure:
            await register_agent("DisplayOnly", bus=self._bus,
                                 on_display=lambda dev, pk: self.dev.ui.passkey(pk))
        await self._set_adapter("Alias", Variant("s", self.dev.name))
        await self._set_adapter("Pairable", Variant("b", False))
        s.bus.export(s.app.path, s.app)
        await s.app.register(s.adapter)
        self._bus.add_message_handler(self._on_signal)
        await self._bus.call(Message(destination="org.freedesktop.DBus", path="/org/freedesktop/DBus",
                                     interface="org.freedesktop.DBus", member="AddMatch", signature="s",
                                     body=["type='signal',sender='org.bluez',interface='org.freedesktop.DBus.Properties'"]))
        # bondy z BlueZ -> lista bondów symulatora
        from .device import bond_id
        objs = await self._managed_objects()
        for path, ifaces in objs.items():
            d = ifaces.get("org.bluez.Device1")
            if d and path.startswith(self._adapter_path) and (d.get("Bonded") or d.get("Paired")):
                a = addr_from_path(path)
                if not any(b["id"] == bond_id(a) for b in self.dev.bonds):
                    self.dev.bonds.append({"id": bond_id(a), "addr": a,
                                           "name": d.get("Alias", Variant("s", "")).value, "lastSeen": 0})
        self.set_adv("reconnect" if self.dev.bonds else "off")

    async def _managed_objects(self) -> dict:
        from dbus_next import Message
        r = await self._bus.call(Message(destination="org.bluez", path="/",
                                         interface="org.freedesktop.DBus.ObjectManager",
                                         member="GetManagedObjects"))
        return {p: {i: {k: v for k, v in props.items()} for i, props in ifs.items()}
                for p, ifs in (r.body[0] if r.body else {}).items()}

    async def _set_adapter(self, prop: str, val):
        from dbus_next import Message
        await self._bus.call(Message(destination="org.bluez", path=self._adapter_path,
                                     interface="org.freedesktop.DBus.Properties", member="Set",
                                     signature="ssv", body=["org.bluez.Adapter1", prop, val]))

    def _on_signal(self, msg):
        from .bluez_agent import addr_from_path
        if msg.member != "PropertiesChanged" or not msg.path or "/dev_" not in msg.path:
            return
        iface, changed = msg.body[0], msg.body[1]
        if iface != "org.bluez.Device1":
            return
        if "Paired" in changed or "Bonded" in changed:
            v = changed.get("Bonded", changed.get("Paired")).value
            if v:
                self.dev.pairing_complete(addr_from_path(msg.path), True)
        if "Connected" in changed and not changed["Connected"].value and msg.path == self.peer_path:
            self.peer_path = None
            self.dev.on_disconnect()

    # --- GATT -----------------------------------------------------------------
    def _peer(self, options: dict) -> None:
        dev = options.get("device")
        mtu = options.get("mtu")
        path = dev.value if dev is not None else "unknown"
        if mtu is not None:
            self.peer_mtu = int(mtu.value)
        if path != self.peer_path:
            from .bluez_agent import addr_from_path
            self.peer_path = path
            self.dev.on_connect(addr_from_path(path), self.peer_mtu)

    def _read(self, uuid: str, options: dict) -> bytes:
        if uuid == fr.INFO:
            self._peer(options)
            return self.dev.info_bytes()
        return b""

    def _write(self, uuid: str, value: bytes, options: dict):
        self._peer(options)
        self._q.put_nowait((uuid, value))

    # wywołania bless (macOS / fallback): bez informacji o urządzeniu
    def _bless_read(self, characteristic, **kw) -> bytearray:
        uuid = str(characteristic.uuid).lower()
        if uuid == fr.INFO:
            self.peer_path = "central"
            self.dev.on_connect("00:00:00:00:00:00", 185)   # INFO = początek sesji (7.1)
            return bytearray(self.dev.info_bytes())
        return bytearray()

    def _bless_write(self, characteristic, value: Any, **kw):
        self._q.put_nowait((str(characteristic.uuid).lower(), bytes(value)))

    async def _pump(self):
        while True:
            uuid, value = await self._q.get()
            try:
                await self.dev.on_write(uuid, value)
            except Exception:
                log.exception("on_write")

    # --- PeripheralHost ----------------------------------------------------
    async def notify(self, char: str, data: bytes):
        c = self.server.get_characteristic(char)
        c.value = bytearray(data)
        self.server.update_value(fr.SERVICE, char)

    async def disconnect(self):
        path, self.peer_path = self.peer_path, None
        if self.linux and path and path.startswith("/org/bluez"):
            from dbus_next import Message
            await self._bus.call(Message(destination="org.bluez", path=path,
                                         interface="org.bluez.Device1", member="Disconnect"))
        self.dev.on_disconnect()

    async def remove_bond(self, addr: str):
        if not self.linux or not addr:
            return
        from dbus_next import Message
        path = f"{self._adapter_path}/dev_{addr.replace(':', '_').upper()}"
        await self._bus.call(Message(destination="org.bluez", path=self._adapter_path,
                                     interface="org.bluez.Adapter1", member="RemoveDevice",
                                     signature="o", body=[path]))

    def set_adv(self, mode: str):
        if mode == self._adv_mode and self._adv_obj is not None:
            return
        self._adv_mode = mode
        if self.linux and self._bus is not None:
            asyncio.ensure_future(self._apply_adv(mode))

    async def _apply_adv(self, mode: str):
        from dbus_next import Message, Variant
        from .bluez_adv import KmAdvertisement
        mgr = dict(destination="org.bluez", path=self._adapter_path, interface="org.bluez.LEAdvertisingManager1")
        if self._adv_obj is not None:
            with contextlib.suppress(Exception):
                await self._bus.call(Message(**mgr, member="UnregisterAdvertisement", signature="o",
                                             body=[self._adv_obj.path]))
            self._bus.unexport(self._adv_obj.path)
            self._adv_obj = None
        await self._set_adapter("Pairable", Variant("b", mode == "pairing"))
        if mode == "pairing":
            await self._set_adapter("PairableTimeout", Variant("u", 120))
        if mode == "off":
            log.info("advertising: OFF")
            return
        adv = KmAdvertisement(mode, self.dev.name, fr.SERVICE)
        self._bus.export(adv.path, adv)
        r = await self._bus.call(Message(**mgr, member="RegisterAdvertisement", signature="oa{sv}",
                                         body=[adv.path, {}]))
        if r.message_type.name == "ERROR":
            log.error("RegisterAdvertisement: %s %s", r.error_name, r.body)
            self._bus.unexport(adv.path)
            return
        self._adv_obj = adv
        log.info("advertising: %s", mode.upper())
