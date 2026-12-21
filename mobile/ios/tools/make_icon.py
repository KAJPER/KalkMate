#!/usr/bin/env python3
"""Generuje ikonę aplikacji KalkMate (1024×1024, bez przezroczystości) — `python3 tools/make_icon.py`.
Motyw: limonkowy kalkulator (#D8FF3D) z ekranem „AI” na tle marki (#0B0B0B)."""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

S = 1024
BG = (0x0B, 0x0B, 0x0B)
LIME = (0xD8, 0xFF, 0x3D)
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(__file__), "..", "KalkMate", "Resources", "Assets.xcassets", "AppIcon.appiconset", "AppIcon.png")

scale = 4  # rysujemy w 4× i zmniejszamy (antyaliasing)
W = S * scale
img = Image.new("RGB", (W, W), BG)
d = ImageDraw.Draw(img)
def r(x): return int(x * scale)

# Korpus kalkulatora
d.rounded_rectangle([r(262), r(150), r(762), r(874)], radius=r(86), fill=LIME)
# Ekran
d.rounded_rectangle([r(322), r(222), r(702), r(420)], radius=r(34), fill=BG)
font = None
for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"]:
    if os.path.exists(f):
        font = ImageFont.truetype(f, r(132))
        break
if font:
    d.text((r(662), r(323)), "AI", font=font, fill=LIME, anchor="rm")
# Kursor / pasek wyniku
d.rounded_rectangle([r(352), r(300), r(392), r(346)], radius=r(8), fill=LIME)
# Klawisze 3×3
kx, ky, kw, kh, gap = 322, 470, 106, 92, 31
for row in range(3):
    for col in range(3):
        x = kx + col * (kw + gap)
        y = ky + row * (kh + gap)
        d.rounded_rectangle([r(x), r(y), r(x + kw), r(y + kh)], radius=r(22), fill=BG)
img = img.resize((S, S), Image.LANCZOS)
os.makedirs(os.path.dirname(out), exist_ok=True)
img.save(out, "PNG")
print("zapisano", out)
