"""Obrazy firmware do testów OTA: generator (`mkimage`), kontrola nagłówka, podpis ECDSA P-256.

Format jak w ESP-IDF: esp_image_header_t (24 B: magic 0xE9, ..., chip_id u16 @12),
esp_image_segment_header_t (8 B), esp_app_desc_t @32 (magic 0xABCD5432, version[32] @48).
Podpis: ECDSA P-256 nad SHA-256 całego .bin, DER, base64 — tak jak `otaInstall`
(`mbedtls_pk_verify(MBEDTLS_MD_SHA256, hash)`).
"""
from __future__ import annotations

import base64
import hashlib
import os
import struct
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import Prehashed

IMAGE_MAGIC = 0xE9
CHIP_ESP32S3 = 0x0009
APP_DESC_MAGIC = 0xABCD5432
APP_DESC_OFF = 32
MIN_SIZE = 64 * 1024          # size musi być > 64 KiB
MAX_SIZE = 0x640000           # partycja app 6,25 MB

TESTKEYS = Path(__file__).resolve().parent.parent / "testkeys"
TEST_PRIV = TESTKEYS / "TEST_ONLY_fw_signing_private.pem"
TEST_PUB = TESTKEYS / "TEST_ONLY_fw_signing_public.pem"


def build_image(version: str, size: int = 200 * 1024, *, chip: int = CHIP_ESP32S3,
                magic: int = IMAGE_MAGIC, desc_magic: int = APP_DESC_MAGIC,
                desc_version: str | None = None, seed: bytes | None = None) -> bytes:
    """Obraz o poprawnym (domyślnie) nagłówku i losowej treści."""
    if size < 32 + 256:
        raise ValueError("za mały obraz")
    hdr = bytearray(24)
    hdr[0] = magic
    hdr[1] = 1            # liczba segmentów
    hdr[2] = 2            # SPI mode (DIO)
    hdr[3] = 0x4F         # 80 MHz / 16 MB
    struct.pack_into("<I", hdr, 4, 0x40378000)  # entry
    hdr[8] = 0xEE         # wp_pin
    struct.pack_into("<H", hdr, 12, chip)
    seg = struct.pack("<II", 0x3C000020, size - 32)
    desc = bytearray(256)
    struct.pack_into("<I", desc, 0, desc_magic)
    v = (desc_version if desc_version is not None else version).encode()[:31]
    desc[16:16 + len(v)] = v
    name = b"kalkmate"
    desc[48:48 + len(name)] = name
    body_len = size - 32 - 256
    if seed is None:
        body = os.urandom(body_len)
    else:  # deterministyczna treść (testy)
        out = bytearray()
        c = 0
        while len(out) < body_len:
            out += hashlib.sha256(seed + c.to_bytes(4, "little")).digest()
            c += 1
        body = bytes(out[:body_len])
    return bytes(hdr) + seg + bytes(desc) + body


def check_first_block(block: bytes, version: str) -> str | None:
    """Kontrola pierwszego bloku (11.3). Zwraca `detail` błędu albo None."""
    if len(block) < APP_DESC_OFF + 48:
        return "short"
    if block[0] != IMAGE_MAGIC:
        return "magic"
    if struct.unpack_from("<H", block, 12)[0] != CHIP_ESP32S3:
        return "chip"
    if struct.unpack_from("<I", block, APP_DESC_OFF)[0] != APP_DESC_MAGIC:
        return "app_desc"
    raw = block[APP_DESC_OFF + 16:APP_DESC_OFF + 48]
    v = raw.split(b"\0", 1)[0].decode("ascii", "replace")
    if v != version:
        return "version"
    return None


def load_private(path: Path | str = TEST_PRIV):
    return serialization.load_pem_private_key(Path(path).read_bytes(), password=None)


def load_public(path: Path | str = TEST_PUB):
    return serialization.load_pem_public_key(Path(path).read_bytes())


def sign(image: bytes, priv=None) -> str:
    priv = priv or load_private()
    digest = hashlib.sha256(image).digest()
    der = priv.sign(digest, ec.ECDSA(Prehashed(hashes.SHA256())))
    return base64.b64encode(der).decode()


def verify_digest(digest: bytes, sig_b64: str, pub=None) -> bool:
    pub = pub or load_public()
    try:
        der = base64.b64decode(sig_b64, validate=True)
        pub.verify(der, digest, ec.ECDSA(Prehashed(hashes.SHA256())))
        return True
    except (InvalidSignature, ValueError):
        return False


def make_signed(version: str, size: int = 200 * 1024, priv=None, **kw) -> dict:
    """Obraz + pola biletu: {image, size, sha256, sig, version}."""
    img = build_image(version, size, **kw)
    return {"image": img, "size": len(img), "sha256": hashlib.sha256(img).hexdigest(),
            "sig": sign(img, priv), "version": version}


def generate_keypair(priv_path: Path, pub_path: Path) -> None:
    k = ec.generate_private_key(ec.SECP256R1())
    priv_path.write_bytes(k.private_bytes(serialization.Encoding.PEM,
                                          serialization.PrivateFormat.PKCS8,
                                          serialization.NoEncryption()))
    pub_path.write_bytes(k.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
