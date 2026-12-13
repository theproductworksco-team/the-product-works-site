"""Prepare web assets from the official TPW logo files.

The originals in brand-source/ are never modified. This script only removes
the flat dark background (so the logo can sit on any dark surface), crops to
the artwork, and exports web sizes. Shapes, proportions and colors of the
artwork itself are kept exactly as delivered.

Run from the project root:  python -I tools/prepare_assets.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "brand-source"
OUT = ROOT / "public" / "assets" / "brand"
OUT.mkdir(parents=True, exist_ok=True)


def remove_background(path: Path) -> Image.Image:
    """Turn the flat background of a dark logo file into transparency.

    For every pixel we find the nearest solid artwork color (white letters or
    the green cell) and compute how much of it is mixed with the background.
    Edges keep their anti-aliasing; solid areas keep their exact color.
    """
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float64)
    h, w, _ = rgb.shape
    corners = np.concatenate([
        rgb[:40, :40].reshape(-1, 3), rgb[:40, -40:].reshape(-1, 3),
        rgb[-40:, :40].reshape(-1, 3), rgb[-40:, -40:].reshape(-1, 3),
    ])
    bg = np.median(corners, axis=0)
    diff = rgb - bg
    dist = np.sqrt((diff ** 2).sum(axis=2))

    solid = ndimage.binary_erosion(dist > 120, structure=np.ones((5, 5)))
    _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
    fg = rgb[iy, ix]
    fdiff = fg - bg
    denom = np.maximum((fdiff ** 2).sum(axis=2), 1e-6)
    alpha = np.clip((diff * fdiff).sum(axis=2) / denom, 0, 1)
    alpha[solid] = 1.0
    alpha[dist < 14] = 0.0  # JPEG noise in the flat background

    color = np.where(solid[..., None], rgb, fg)
    rgba = np.dstack([color, alpha * 255]).round().clip(0, 255).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    return img.crop(img.getbbox()), tuple(int(v) for v in bg)


def save(img: Image.Image, name: str, width: int):
    ratio = width / img.width
    out = img.resize((width, round(img.height * ratio)), Image.LANCZOS)
    out.save(OUT / f"{name}.png", optimize=True)
    out.save(OUT / f"{name}.webp", quality=92, method=6)
    return out


wordmark, bg1 = remove_background(SRC / "TPW DARK LOGO.jpeg")
symbol, bg2 = remove_background(SRC / "TPW 1-1 DARK.jpeg")
print("background sampled:", bg1, bg2)
print("wordmark", wordmark.size, "symbol", symbol.size)

save(wordmark, "tpw-logo-dark", 480)
save(wordmark, "tpw-logo-dark@2x", 960)
save(symbol, "tpw-symbol", 256)

# Favicons: the official symbol on the brand navy, in a square.
NAVY = (16, 24, 40)
ICONS = ROOT / "public"


def square_icon(size: int, pad: float, rounded: bool) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), NAVY + (255,))
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=size // 5, fill=255)
        canvas.putalpha(mask)
    inner = int(size * (1 - 2 * pad))
    s = symbol.copy()
    s.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(s, ((size - s.width) // 2, (size - s.height) // 2))
    return canvas


square_icon(32, 0.12, True).save(ICONS / "favicon-32.png", optimize=True)
square_icon(180, 0.16, False).convert("RGB").save(ICONS / "apple-touch-icon.png", optimize=True)
square_icon(512, 0.18, False).save(ICONS / "icon-512.png", optimize=True)
square_icon(192, 0.18, False).save(ICONS / "icon-192.png", optimize=True)
square_icon(48, 0.1, True).save(ICONS / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

# Open Graph image, 1200x630: official wordmark + tagline on brand navy.
og = Image.new("RGBA", (1200, 630), NAVY + (255,))
wm = wordmark.copy()
wm.thumbnail((640, 300), Image.LANCZOS)
og.alpha_composite(wm, (96, 150))
draw = ImageDraw.Draw(og)
font_path = ROOT / "tools" / "Inter-SemiBold.ttf"
try:
    f_big = ImageFont.truetype(str(font_path), 44)
    f_small = ImageFont.truetype(str(font_path), 26)
except OSError:
    f_big = ImageFont.truetype("seguisb.ttf", 44)
    f_small = ImageFont.truetype("segoeui.ttf", 26)
draw.text((96, 150 + wm.height + 56), "Tools that make work better.", font=f_big, fill=(255, 255, 255))
draw.text((96, 150 + wm.height + 120), "Profit tracking for online stores, in Google Sheets.", font=f_small, fill=(170, 182, 198))
draw.rectangle([0, 622, 1200, 630], fill=(22, 163, 106))
og.convert("RGB").save(ROOT / "public" / "assets" / "og-image.png", optimize=True)
print("done")
