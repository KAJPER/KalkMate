"""Wektory testowe z Załącznika A docs/ble-protocol.md (hex, little-endian)."""

A0_CRC_INPUT = b"123456789"
A0_CRC = 0xCBF43926

A1_PING_REQ = bytes.fromhex(
    "01 07 00 00 01 00 00 00 00 00 0e 00 7b 22 63 6d 64 22 3a 22 70 69 6e 67 22 7d f0 0d 01 db")
A1_PAYLOAD = b'{"cmd":"ping"}'
A1_CRC = 0xDB010DF0

A2_RESP = bytes.fromhex(
    "02 07 00 00 01 00 00 00 00 00 0b 00 7b 22 6f 6b 22 3a 74 72 75 65 7d 90 5f d4 a7")
A2_PAYLOAD = b'{"ok":true}'

A3_MSG = b'{"cmd":"wifi.scan","max":20}'
A3_CRC = 0x03C827D2
A3_FRAG1 = bytes.fromhex(
    "01 01 00 00 02 00 00 00 00 00 14 00 7b 22 63 6d 64 22 3a 22 77 69 66 69 2e 73 63 61 6e 22 2c 22")
# UWAGA (błąd w specyfikacji v1.0): w Załączniku A.3 ostatnie 4 bajty drugiego
# fragmentu to "d3 cc f6 16" = CRC32 samego drugiego fragmentu (0x16F6CCD3).
# Zgodnie z 6.4 (i z wartością podaną w tekście A.3: 0x03C827D2) CRC liczony jest
# z CAŁEJ wiadomości, więc poprawne bajty to "d2 27 c8 03".
A3_FRAG2 = bytes.fromhex(
    "01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d2 27 c8 03")
A3_FRAG2_AS_PRINTED_IN_SPEC = bytes.fromhex(
    "01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d3 cc f6 16")

A4_DATA = bytes.fromhex(
    "10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88")
A4_PAYLOAD = bytes(range(8))
A4_CRC = 0x88AA689F

A5_ACK = bytes.fromhex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00")

A6_HELLO_REQ = {"cmd": "hello", "p": 1, "pm": 1, "app": "ios/1.0.0", "phone": "iPhone Kasi",
                "os": "iOS 18.2", "mtu": 185, "time": 1766300000,
                "net": {"online": True, "kind": "cell"}, "caps": ["tun", "ota"]}
A6_HELLO_RESP = {"ok": True, "p": 1, "pm": 1, "fw": "3.0.0", "dev": "68FE71E43B94",
                 "name": "KalkMate-3B94", "hw": "s3",
                 "caps": ["tun", "ota", "notes.w", "hist", "tests", "wifi", "queue", "diag"],
                 "maxMsg": 32768, "block": 4096, "rxWindow": 16384, "locked": True,
                 "state": "menu", "bondId": "a1b2c3d4"}
