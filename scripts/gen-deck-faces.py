#!/usr/bin/env python3
"""Generate authored RASTER deck-face plates + paper/foil material texture.

Pure (deck) assets: no cardId/seed/card text, no explicit imagery — deck-specific
ornamental illustration only. Rendered at 2x (1440x1360) and downsampled to
720x680 for crisp antialiasing, then saved as WebP (PNG fallback).
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "deck-faces")
os.makedirs(OUT, exist_ok=True)

W, H = 720, 680
S = 2  # supersample
SW, SH = W * S, H * S

DECKS = {
    "spark":     dict(top=(92, 48, 30),  bot=(28, 15, 26),  gold=(255, 206, 122), tint=(255, 140, 70),  emblem="star"),
    "closer":    dict(top=(110, 40, 52), bot=(28, 12, 22),  gold=(255, 214, 168), tint=(235, 96, 118), emblem="rings"),
    "slowburn":  dict(top=(124, 52, 24), bot=(30, 14, 16),  gold=(255, 218, 150), tint=(255, 128, 56),  emblem="flame"),
    "afterdark": dict(top=(54, 44, 96),  bot=(16, 12, 30),  gold=(232, 214, 255), tint=(148, 118, 224), emblem="moon"),
    "curious":   dict(top=(26, 88, 88),  bot=(14, 24, 30),  gold=(248, 214, 150), tint=(72, 194, 180),  emblem="key"),
    "inferno":   dict(top=(138, 28, 36), bot=(28, 10, 16),  gold=(255, 208, 140), tint=(255, 74, 78),   emblem="shards"),
    "extreme":   dict(top=(118, 58, 22), bot=(22, 12, 16),  gold=(255, 226, 154), tint=(255, 116, 48),  emblem="bolt"),
    "mindfuck":  dict(top=(84, 38, 112), bot=(18, 10, 28),  gold=(238, 204, 255), tint=(176, 92, 232),  emblem="spiral"),
}


def lerp(a, b, t):
    return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(3))


def base_plate(cfg):
    """Rich gradient + radial glow + paper fiber grain (numpy)."""
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    yn = yy / SH
    xn = xx / SW
    top = np.array(cfg["top"], dtype=np.float32)
    bot = np.array(cfg["bot"], dtype=np.float32)
    img = top[None, None, :] * (1 - yn[:, :, None]) + bot[None, None, :] * yn[:, :, None]
    # Radial warm center glow
    d = np.sqrt(((xn - 0.5) * 1.15) ** 2 + ((yn - 0.32) * 1.35) ** 2)
    glow = np.clip(1 - d * 1.5, 0, 1) ** 2
    tint = np.array(cfg["tint"], dtype=np.float32)
    img += glow[:, :, None] * tint[None, None, :] * 0.34
    # Paper fiber noise + linen weave
    rng = np.random.default_rng(42)
    grain = rng.normal(0, 7.5, (SH, SW, 1)).astype(np.float32)
    weave = (np.sin(yy * 0.85) * 2.2 + np.sin(xx * 0.22) * 1.4)[:, :, None]
    img += grain + weave
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def draw_guilloche(d, cfg):
    """Dense engraved guilloché lattice + dot matrix (filled/high-contrast enough at 334px)."""
    gold = (*cfg["gold"], 34)
    gold2 = (*cfg["tint"], 26)
    for k in range(14):
        pts = []
        for x in range(0, SW + 8, 8):
            y = SH * (0.10 + k * 0.058) + math.sin(x * 0.011 + k * 0.55) * 22 + math.sin(x * 0.023 - k) * 8
            pts.append((x, y))
        d.line(pts, fill=gold if k % 2 == 0 else gold2, width=1 * S)
    for k in range(12):
        pts = []
        for y in range(0, SH + 8, 8):
            x = SW * (0.06 + k * 0.08) + math.sin(y * 0.013 + k * 0.6) * 18
            pts.append((x, y))
        d.line(pts, fill=gold2, width=1 * S)
    # Dot lattice
    for y in range(30, SH - 30, 24 * S):
        for x in range(30, SW - 30, 24 * S):
            d.ellipse((x - 1 * S, y - 1 * S, x + 1 * S, y + 1 * S), fill=(*cfg["gold"], 38))


def draw_frame(d, cfg):
    """Triple-rule ornamental frame + corner rosettes + side foil rails."""
    gold = cfg["gold"]
    m = 22 * S
    d.rectangle((m, m, SW - m, SH - m), outline=(*gold, 205), width=3 * S)
    d.rectangle((m + 10 * S, m + 10 * S, SW - m - 10 * S, SH - m - 10 * S), outline=(*gold, 110), width=1 * S)
    d.rectangle((m + 16 * S, m + 16 * S, SW - m - 16 * S, SH - m - 16 * S), outline=(*gold, 70), width=1 * S)
    # Corner rosettes (filled diamonds + halo)
    for cx, cy in [(m, m), (SW - m, m), (m, SH - m), (SW - m, SH - m)]:
        r = 9 * S
        d.ellipse((cx - r * 1.7, cy - r * 1.7, cx + r * 1.7, cy + r * 1.7), fill=(*gold, 40))
        d.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=(*gold, 235))
    # Side foil rails framing the hero
    for x in (46 * S, SW - 46 * S):
        d.line((x, 70 * S, x, SH - 120 * S), fill=(*gold, 95), width=2 * S)
        for y in range(96 * S, SH - 140 * S, 64 * S):
            d.polygon([(x, y - 7 * S), (x + 7 * S, y), (x, y + 7 * S), (x - 7 * S, y)], fill=(*gold, 130))


def emblem_polygons(kind, cx, cy, R, cfg):
    """Return list of filled polygon point-lists for a bold deck-specific emblem."""
    polys = []
    if kind == "star":
        for i in range(8):
            a = i * math.pi / 4
            r_out = R if i % 2 == 0 else R * 0.48
            w = 0.14 if i % 2 == 0 else 0.10
            p1 = (cx + math.cos(a - w) * R * 0.22, cy + math.sin(a - w) * R * 0.22)
            p2 = (cx + math.cos(a - w * 0.5) * r_out, cy + math.sin(a - w * 0.5) * r_out)
            p3 = (cx + math.cos(a + w * 0.5) * r_out, cy + math.sin(a + w * 0.5) * r_out)
            p4 = (cx + math.cos(a + w) * R * 0.22, cy + math.sin(a + w) * R * 0.22)
            polys.append([p1, p2, p3, p4])
    elif kind == "rings":
        # Two interlocking thick rings approximated by filled annulus polygons
        for ox in (-R * 0.34, R * 0.34):
            ring = []
            for i in range(72):
                a = i * 2 * math.pi / 72
                ring.append((cx + ox + math.cos(a) * R * 0.66, cy + math.sin(a) * R * 0.66))
            polys.append(ring)
        # inner cutout drawn separately by caller
    elif kind == "flame" or kind == "shards":
        n = 3 if kind == "shards" else 1
        for k in range(n):
            ox = (k - (n - 1) / 2) * R * 0.55
            hh = R * (1.0 if k == n // 2 else 0.72)
            pts = [(cx + ox, cy - hh), (cx + ox + R * 0.34, cy - hh * 0.1),
                   (cx + ox + R * 0.26, cy + hh * 0.65), (cx + ox, cy + hh * 0.9),
                   (cx + ox - R * 0.26, cy + hh * 0.65), (cx + ox - R * 0.34, cy - hh * 0.1)]
            polys.append(pts)
    elif kind == "moon":
        # Bold filled crescent
        pts = []
        for i in range(60):
            a = -math.pi * 0.62 + i * (math.pi * 1.24 / 59)
            pts.append((cx + math.cos(a) * R, cy + math.sin(a) * R))
        for i in range(60):
            a = math.pi * 0.62 - i * (math.pi * 1.24 / 59)
            pts.append((cx + R * 0.46 + math.cos(a) * R * 0.88, cy - R * 0.08 + math.sin(a) * R * 0.88))
        polys.append(pts)
    elif kind == "key":
        # Bow (filled ring) + stem + teeth
        bow = [(cx + math.cos(i * 2 * math.pi / 48) * R * 0.44, cy - R * 0.52 + math.sin(i * 2 * math.pi / 48) * R * 0.44) for i in range(48)]
        polys.append(bow)
        polys.append([(cx - R * 0.09, cy - R * 0.1), (cx + R * 0.09, cy - R * 0.1),
                      (cx + R * 0.09, cy + R * 0.95), (cx - R * 0.09, cy + R * 0.95)])
        polys.append([(cx + R * 0.09, cy + R * 0.48), (cx + R * 0.42, cy + R * 0.48),
                      (cx + R * 0.42, cy + R * 0.62), (cx + R * 0.09, cy + R * 0.62)])
        polys.append([(cx + R * 0.09, cy + R * 0.74), (cx + R * 0.34, cy + R * 0.74),
                      (cx + R * 0.34, cy + R * 0.88), (cx + R * 0.09, cy + R * 0.88)])
    elif kind == "bolt":
        polys.append([(cx + R * 0.14, cy - R), (cx - R * 0.56, cy + R * 0.08),
                      (cx - R * 0.04, cy + R * 0.08), (cx - R * 0.22, cy + R),
                      (cx + R * 0.56, cy - R * 0.14), (cx + R * 0.04, cy - R * 0.14)])
    elif kind == "spiral":
        # Faceted rosette with 12 petals
        for i in range(12):
            a = i * math.pi / 6
            pts = []
            for t in np.linspace(0.2, 1.0, 8):
                ang = a + t * 0.65
                rr = R * t
                pts.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr))
            for t in np.linspace(1.0, 0.2, 8):
                ang = a - t * 0.35 + 0.25
                rr = R * t
                pts.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr))
            polys.append(pts)
    return polys


def draw_hero(d, cfg):
    """Large FILLED foil-shaded deck emblem with emboss shadow + highlight."""
    cx, cy, R = SW // 2, int(SH * 0.36), 148 * S
    gold = cfg["gold"]
    tint = cfg["tint"]
    # Foil halo disc
    for i in range(6, 0, -1):
        rr = R * (1.35 + i * 0.09)
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=(*tint, 12))
    d.ellipse((cx - R * 1.32, cy - R * 1.32, cx + R * 1.32, cy + R * 1.32),
              outline=(*gold, 150), width=3 * S)
    d.ellipse((cx - R * 1.20, cy - R * 1.20, cx + R * 1.20, cy + R * 1.20),
              outline=(*gold, 70), width=1 * S)
    polys = emblem_polygons(cfg["emblem"], cx, cy, R, cfg)
    # Emboss shadow, dark base, foil fill, inner highlight
    for offset, color in [((6 * S, 8 * S), (0, 0, 0, 165)), ((0, 0), (24, 12, 16, 255)), ((-2 * S, -2 * S), (*gold, 240))]:
        for p in polys:
            d.polygon([(x + offset[0], y + offset[1]) for x, y in p], fill=color)
    # Cutouts for rings / key bow (dark inner hole + foil rim)
    if cfg["emblem"] == "rings":
        for ox in (-R * 0.34, R * 0.34):
            d.ellipse((cx + ox - R * 0.44, cy - R * 0.44, cx + ox + R * 0.44, cy + R * 0.44),
                      fill=(26, 12, 20, 255), outline=(*gold, 180), width=2 * S)
    elif cfg["emblem"] == "key":
        d.ellipse((cx - R * 0.22, cy - R * 0.74, cx + R * 0.22, cy - R * 0.30),
                  fill=(24, 16, 18, 255), outline=(*gold, 180), width=2 * S)
    # Center jewel
    d.polygon([(cx, cy - 12 * S), (cx + 12 * S, cy), (cx, cy + 12 * S), (cx - 12 * S, cy)], fill=(255, 238, 200, 235))


def draw_side_stamps(d, cfg):
    """Bold filled emblem stamps in the two side rails (fills lateral space with intent)."""
    gold = cfg["gold"]
    for side_x in (SW * 0.105, SW * 0.895):
        for i, cy in enumerate((SH * 0.20, SH * 0.36, SH * 0.52)):
            polys = emblem_polygons(cfg["emblem"], side_x, cy, 26 * S, cfg)
            for p in polys:
                d.polygon(p, fill=(*gold, 145 if i == 1 else 105))
        d.line((side_x, 80 * S, side_x, SH - 120 * S), fill=(*gold, 55), width=1 * S)


def draw_cartouche_band(d, cfg):
    """Foil masthead band (deck name is overlaid live by DeckPlate as HTML text)."""
    gold = cfg["gold"]
    y0, y1 = int(SH * 0.72), int(SH * 0.84)
    d.rectangle((46 * S, y0, SW - 46 * S, y1), fill=(18, 10, 14, 215), outline=(*gold, 210), width=2 * S)
    d.line((62 * S, y0 + 8 * S, SW - 62 * S, y0 + 8 * S), fill=(*gold, 100), width=1 * S)
    d.line((62 * S, y1 - 8 * S, SW - 62 * S, y1 - 8 * S), fill=(*gold, 100), width=1 * S)
    for x in (62 * S, SW - 62 * S):
        d.polygon([(x, (y0 + y1) / 2 - 7 * S), (x + 7 * S, (y0 + y1) / 2),
                   (x, (y0 + y1) / 2 + 7 * S), (x - 7 * S, (y0 + y1) / 2)], fill=(*gold, 230))
    # Heat ember bloom under cartouche (modulated by CSS --heat)
    for r in range(9, 0, -1):
        rr = r * 34 * S
        d.ellipse((SW // 2 - rr, int(SH * 0.93) - rr * 0.45, SW // 2 + rr, int(SH * 0.93) + rr * 0.45),
                  fill=(255, 120, 56, 8))


def make_plate(deck, cfg):
    img = base_plate(cfg)
    d = ImageDraw.Draw(img, "RGBA")
    draw_guilloche(d, cfg)
    draw_frame(d, cfg)
    draw_side_stamps(d, cfg)
    draw_hero(d, cfg)
    draw_cartouche_band(d, cfg)
    out = img.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    # Save lossless PNG + WebP (WebP preferred at runtime)
    out.save(os.path.join(OUT, f"{deck}.png"), optimize=True)
    out.save(os.path.join(OUT, f"{deck}.webp"), quality=90, method=6)
    return out


def make_foil_texture():
    """256x256 tileable paper/foil grain for the lower sheet material."""
    N = 256
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    rng = np.random.default_rng(7)
    base = 128 + rng.normal(0, 16, (N, N))
    weave = np.sin(xx * 0.55) * 7 + np.sin(yy * 1.1) * 4
    arr = np.clip(base + weave, 0, 255).astype(np.uint8)
    img = Image.fromarray(np.stack([arr, arr, arr], axis=-1), "RGB")
    # Blur slightly for seamless tile
    img = img.filter(ImageFilter.GaussianBlur(0.4))
    img.save(os.path.join(OUT, "paper-foil.png"), optimize=True)


if __name__ == "__main__":
    for deck, cfg in DECKS.items():
        make_plate(deck, cfg)
        print("generated", deck)
    make_foil_texture()
    print("generated paper-foil")
