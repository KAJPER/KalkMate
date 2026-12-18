"""Sprawdzanie przeznaczenia blokow kluczy eFuse (flasher_common.check_key_purposes).

Klucz FE 64 B (XTS-AES-256) zajmuje dwa bloki: BLOCK_KEY0 (XTS_AES_256_KEY_1) i
NASTEPNY WOLNY blok (XTS_AES_256_KEY_2) — zwykle BLOCK_KEY1, ale gdy byl zajety,
espefuse bierze np. BLOCK_KEY2 (przypadek 90DA7251296C, 2026-12-17).
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import flasher_common as fc  # noqa: E402


def summary(purposes):
    data = {
        "BLOCK_KEY0": {"value": "?", "readable": False},
        "SPI_BOOT_CRYPT_CNT": {"value": "Enable"},
        "DIS_DOWNLOAD_MANUAL_ENCRYPT": {"value": False},
    }
    for n, v in enumerate(purposes):
        data[f"KEY_PURPOSE_{n}"] = {"value": v}
    return "espefuse.py v4.7.0\n" + json.dumps(data)


class KeyPurposesTest(unittest.TestCase):
    def check(self, purposes):
        logs = []
        st = fc.parse_efuse_summary(summary(purposes))
        fc.check_key_purposes(st, lambda m, lvl="info": logs.append(m))
        return logs

    def test_standard_pair(self):
        self.check(["XTS_AES_256_KEY_1", "XTS_AES_256_KEY_2", "USER", "USER", "USER", "USER"])

    def test_second_half_in_block2(self):
        logs = self.check(["XTS_AES_256_KEY_1", "USER", "XTS_AES_256_KEY_2", "USER", "USER", "USER"])
        self.assertTrue(any("BLOCK_KEY2" in m for m in logs), logs)

    def test_second_half_missing(self):
        with self.assertRaises(RuntimeError):
            self.check(["XTS_AES_256_KEY_1", "USER", "USER", "USER", "USER", "USER"])

    def test_second_half_twice(self):
        with self.assertRaises(RuntimeError):
            self.check(["XTS_AES_256_KEY_1", "XTS_AES_256_KEY_2", "XTS_AES_256_KEY_2", "USER", "USER", "USER"])

    def test_old_128bit_series_rejected(self):
        with self.assertRaises(RuntimeError):
            self.check(["XTS_AES_128_KEY", "USER", "USER", "USER", "USER", "USER"])


if __name__ == "__main__":
    unittest.main()
