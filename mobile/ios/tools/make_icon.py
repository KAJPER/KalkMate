#!/usr/bin/env python3
"""Generuje ikonę aplikacji KalkMate (1024×1024, bez przezroczystości) i logo w aplikacji
(Assets.xcassets/Logo.imageset, szablon 1×/2×/3×) z logo marki ze strony
(`website/public/kalkmate_icon.svg`): limonkowy (#D8FF3D) znak na tle marki (#0B0B0B).

Użycie: `pip install cairosvg pillow && python3 tools/make_icon.py`"""
import io
import json
import os

import cairosvg
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = os.path.join(HERE, "..", "..", "..", "website", "public", "kalkmate_icon.svg")
ASSETS = os.path.join(HERE, "..", "KalkMate", "Resources", "Assets.xcassets")
S = 1024
BG = (0x0B, 0x0B, 0x0B)
LIME = (0xD8, 0xFF, 0x3D, 255)


def render(height):
    png = cairosvg.svg2png(url=SVG, output_height=height)
    im = Image.open(io.BytesIO(png)).convert("RGBA")
    return im.crop(im.getbbox())


def icon():
    logo = render(int(S * 0.66))
    alpha = logo.split()[3]
    mark = Image.new("RGBA", logo.size, LIME)
    mark.putalpha(alpha)
    img = Image.new("RGB", (S, S), BG)
    # Delikatna poświata pod znakiem (jak na kalkmate.pl).
    glow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(glow).ellipse([S * 0.18, S * 0.14, S * 0.82, S * 0.86], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    img = Image.composite(Image.new("RGB", (S, S), (0x2A, 0x33, 0x0C)), img, glow)
    img.paste(mark, ((S - logo.width) // 2, (S - logo.height) // 2), mark)
    out = os.path.join(ASSETS, "AppIcon.appiconset", "AppIcon.png")
    img.save(out, "PNG")
    print("zapisano", out)


def template_logo():
    d = os.path.join(ASSETS, "Logo.imageset")
    os.makedirs(d, exist_ok=True)
    images = []
    for scale in (1, 2, 3):
        logo = render(200 * scale)
        out = Image.new("RGBA", logo.size, (0, 0, 0, 0))
        out.putalpha(logo.split()[3])
        h = 120 * scale
        out = out.resize((round(out.width * h / out.height), h), Image.LANCZOS)
        name = "logo.png" if scale == 1 else f"logo@{scale}x.png"
        out.save(os.path.join(d, name), optimize=True)
        images.append({"filename": name, "idiom": "universal", "scale": f"{scale}x"})
    with open(os.path.join(d, "Contents.json"), "w") as f:
        json.dump({"images": images, "info": {"author": "xcode", "version": 1},
                   "properties": {"template-rendering-intent": "template"}}, f, indent=2)
    print("zapisano", d)


if __name__ == "__main__":
    icon()
    template_logo()
