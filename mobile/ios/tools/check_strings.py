#!/usr/bin/env python3
"""Sprawdza, czy każdy polski tekst UI ma tłumaczenie w en.lproj/Localizable.strings.

Szuka literałów w wywołaniach SwiftUI (Text, Button, Label, Toggle, Section, …) i L("…").
Interpolacje `\\(x)` w literałach SwiftUI zamienia na `%@` (napisy) — liczby formatujemy przez L().
Użycie: python3 tools/check_strings.py [--list]  (kod wyjścia 1, gdy brakuje tłumaczeń)."""
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "KalkMate")
EN = os.path.join(SRC, "Resources", "en.lproj", "Localizable.strings")

CALLS = r"(?:Text|Button|Label|Toggle|Section|navigationTitle|Picker|TextField|SecureField|ContentUnavailableView|confirmationDialog|codeField|Stepper|L|LocalizedStringKey)"
STR = r'"((?:[^"\\]|\\.)*)"'
pat = re.compile(CALLS + r"\(\s*" + STR)
named = re.compile(r"(?:title|text):\s*" + STR)  # Step(n:, text:), Feature(title:, text:)


def unescape(s):
    s = re.sub(r"\\\((?:[^()]|\([^()]*\))*\)", "%@", s)
    return s.replace('\\"', '"').replace("\\\\", "\\").replace("\\n", "\n")


def keys():
    out = {}
    for dp, _, files in os.walk(SRC):
        for f in files:
            if not f.endswith(".swift"):
                continue
            src = open(os.path.join(dp, f), encoding="utf-8").read()
            for m in list(pat.finditer(src)) + list(named.finditer(src)):
                k = unescape(m.group(1))
                if not re.search(r"[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]", k):
                    continue
                out.setdefault(k, f)
    return out


def parse_strings(path):
    d = {}
    if not os.path.exists(path):
        return d
    txt = open(path, encoding="utf-8").read()
    for m in re.finditer(r'^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)";', txt, re.M):
        d[m.group(1).replace('\\"', '"').replace("\\n", "\n").replace("\\\\", "\\")] = m.group(2)
    return d


def main():
    ks = keys()
    en = parse_strings(EN)
    # Nazwy własne / teksty identyczne w obu językach można pominąć.
    skip = {"KalkMate", "Device ID", "Wi-Fi", "E-mail", "OV2640", "OV5640", "15 min", "1 h"}
    missing = [k for k in sorted(ks) if k not in en and k not in skip]
    if "--list" in sys.argv:
        for k in sorted(ks):
            print(repr(k))
        return 0
    for k in missing:
        print(f"BRAK: {k!r}  ({ks[k]})")
    print(f"klucze: {len(ks)}, tłumaczenia en: {len(en)}, brakuje: {len(missing)}")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
