"""CLI: mkimage, kmctl conformance --target sim (podproces)."""
import json
import os
import subprocess
import sys
from pathlib import Path

from kmsim import image as img

ROOT = Path(__file__).resolve().parent.parent


def test_mkimage(tmp_path):
    out = tmp_path / "v3.0.9.bin"
    r = subprocess.run([sys.executable, "-m", "kmsim", "mkimage", "--version", "3.0.9", "--size", "70000",
                        "--out", str(out)], cwd=ROOT, capture_output=True, text=True, check=True)
    t = json.loads(r.stdout)
    data = out.read_bytes()
    assert t["size"] == len(data) == 70000 and (tmp_path / "v3.0.9.bin.sig").read_text() == t["sig"]
    assert img.check_first_block(data[:4096], "3.0.9") is None


def test_kmctl_conformance_sim(tmp_path):
    env = dict(os.environ, KMMOCK_CERTDIR=str(tmp_path / "certs"))
    r = subprocess.run([sys.executable, "-m", "kmctl", "conformance", "--target", "sim", "--only", "hello"],
                       cwd=ROOT, capture_output=True, text=True, env=env, timeout=120)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "0 FAIL" in r.stdout
