"""Testowe CA i certyfikat serwera dla kmmock (generowane przy starcie, nigdy produkcyjne)."""
from __future__ import annotations

import datetime as dt
import ipaddress
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

HOSTS = ["api.kalkmate.pl", "ca.kalkmate.pl", "kalkmate.pl", "localhost"]


def _name(cn: str) -> x509.Name:
    return x509.Name([x509.NameAttribute(NameOID.ORGANIZATION_NAME, "KalkMate TEST ONLY"),
                      x509.NameAttribute(NameOID.COMMON_NAME, cn)])


def ensure_certs(d: Path) -> tuple[Path, Path, Path]:
    """Tworzy (jeśli brak) ca.pem, server.pem, server.key w katalogu d. Zwraca ścieżki."""
    d.mkdir(parents=True, exist_ok=True)
    ca_p, crt_p, key_p = d / "kmmock-test-ca.pem", d / "server.pem", d / "server.key"
    if ca_p.exists() and crt_p.exists() and key_p.exists():
        return ca_p, crt_p, key_p
    now = dt.datetime.now(dt.timezone.utc)
    ca_key = ec.generate_private_key(ec.SECP256R1())
    ca = (x509.CertificateBuilder().subject_name(_name("KalkMate TEST CA (kmmock)"))
          .issuer_name(_name("KalkMate TEST CA (kmmock)"))
          .public_key(ca_key.public_key()).serial_number(x509.random_serial_number())
          .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=3650))
          .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
          .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=True, crl_sign=True,
                                       content_commitment=False, key_encipherment=False,
                                       data_encipherment=False, key_agreement=False,
                                       encipher_only=False, decipher_only=False), critical=True)
          .add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()), critical=False)
          .sign(ca_key, hashes.SHA256()))
    key = ec.generate_private_key(ec.SECP256R1())
    san = [x509.DNSName(h) for h in HOSTS] + [x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
    crt = (x509.CertificateBuilder().subject_name(_name("api.kalkmate.pl"))
           .issuer_name(ca.subject).public_key(key.public_key())
           .serial_number(x509.random_serial_number())
           .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=825))
           .add_extension(x509.SubjectAlternativeName(san), critical=False)
           .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
           .add_extension(x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
           .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
           .sign(ca_key, hashes.SHA256()))
    ca_p.write_bytes(ca.public_bytes(serialization.Encoding.PEM))
    crt_p.write_bytes(crt.public_bytes(serialization.Encoding.PEM))
    key_p.write_bytes(key.private_bytes(serialization.Encoding.PEM,
                                        serialization.PrivateFormat.PKCS8,
                                        serialization.NoEncryption()))
    return ca_p, crt_p, key_p
