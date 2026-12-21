#!/usr/bin/env python3
"""Wycina z pelnego u8g2_fonts.c (38 MB) tylko czcionki uzywane w firmware.

Uzycie: python3 tools/trim_u8g2_fonts.py <pelny u8g2_fonts.c z biblioteki U8g2>
Szuka nazw u8g2_font_* w firmware-idf/main i ../src, zapisuje
components/u8g2/src/u8g2_fonts.c. Uruchom po dodaniu nowej czcionki w kodzie.
"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
src_full = pathlib.Path(sys.argv[1])
used = set()
for d in (root / "main", root.parent / "src"):
    for f in d.rglob("*"):
        if f.suffix in (".h", ".cpp", ".c"):
            used |= set(re.findall(r"u8g2_font_[A-Za-z0-9_]+", f.read_text(errors="ignore")))

lines = src_full.read_text(errors="ignore").splitlines(keepends=True)
head_end = next(i for i, l in enumerate(lines) if l.startswith("/*") and i + 1 < len(lines) and lines[i + 1].startswith("  Fontname:"))
head = "".join(lines[:head_end])
blocks = {}
i = 0
while i < len(lines):
    m = re.match(r"const uint8_t (u8g2_font_[A-Za-z0-9_]+)\[", lines[i])
    if not m:
        i += 1
        continue
    start = i  # dolacz komentarz /* Fontname ... */ nad deklaracja
    while start > 0 and not lines[start - 1].startswith("/*") and lines[start - 1].strip():
        start -= 1
    if start > 0 and lines[start - 1].startswith("/*"):
        start -= 1
    j = i + 1
    while not (lines[j].rstrip().endswith('";') and not lines[j].rstrip().endswith('\\";')):
        j += 1
    # Bez #ifdef U8G2_USE_LARGE_FONTS — bierzemy tylko uzywane czcionki.
    blocks[m.group(1)] = "".join(l for l in lines[start:j + 1] if not l.startswith("#"))
    i = j + 1
missing = sorted(n for n in used if n not in blocks)
if missing:
    sys.exit(f"Brak czcionek w zrodle: {missing}")
out = head + "".join(blocks[n] for n in sorted(used))
(root / "components/u8g2/src/u8g2_fonts.c").write_text(out)
print(f"{len(used)} czcionek, {len(out)//1024} KB")
