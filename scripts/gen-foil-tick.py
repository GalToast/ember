#!/usr/bin/env python3
"""r23 stamped foil heat tick: src/textures/foil-tick.webp.

A 24x78 (2-3x of the 4x13 CSS px gauge tick) hot-foil leaf struck into the dark
slot: vertical ember-gold ramp, brushed horizontal grain, one diagonal specular
sweep, lit top-left bevel, burnished bottom-right wall and a few chipped edge
pixels so it never reads as a CSS gradient bar. Deterministic (seed 2217).

Run: python3 scripts/gen-foil-tick.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

W, H = 24, 78
OUT = Path(__file__).resolve().parent.parent / "src" / "textures" / "foil-tick.webp"
PREVIEW = Path("C:/tmp/foil-tick-preview.png")

rng = np.random.default_rng(2217)

ys = np.linspace(0.0, 1.0, H)
stops_y = [0.0, 0.22, 0.55, 0.82, 1.0]
stops_rgb = [(246, 178, 108), (226, 136, 74), (201, 106, 51), (158, 72, 32), (118, 50, 22)]
img = np.zeros((H, W, 3), dtype=np.float64)
for ch in range(3):
    col = np.interp(ys, stops_y, [c[ch] for c in stops_rgb])
    img[:, :, ch] = col[:, None]

# Brushed grain: row streaks (along the tick) + fine per-pixel tooth.
grain = 1.0 + rng.normal(0.0, 0.045, (H, 1)) + rng.normal(0.0, 0.018, (H, W))
img *= grain[:, :, None]
img += rng.normal(0.0, 5.0, (H, W, 1))

# One diagonal specular sweep across the upper half (hot-foil glint).
yy = np.linspace(0.0, 1.0, H)[:, None]
xx = np.linspace(0.0, 1.0, W)[None, :]
s = xx * 0.55 + yy * 0.85
spec = np.exp(-((s - 0.30) ** 2) / (2 * 0.085 ** 2)) * 0.50
hi = np.array([255, 236, 205], dtype=np.float64)
img = img + (hi - img) * spec[:, :, None]

# Bevel: lit top/left lip, burnished bottom/right wall and outer seat rim.
img[0, :, :] = img[0, :, :] + (np.array([255, 228, 184]) - img[0, :, :]) * 0.62
img[:, 0, :] = img[:, 0, :] + (np.array([255, 228, 184]) - img[:, 0, :]) * 0.30
img[-1, :, :] = img[-1, :, :] + (np.array([34, 12, 5]) - img[-1, :, :]) * 0.72
img[-2, :, :] = img[-2, :, :] + (np.array([34, 12, 5]) - img[-2, :, :]) * 0.34
img[:, -1, :] = img[:, -1, :] + (np.array([34, 12, 5]) - img[:, -1, :]) * 0.58
img[:, -2, :] = img[:, -2, :] + (np.array([34, 12, 5]) - img[:, -2, :]) * 0.22

# Chipped edges: a few nicks out of the foil on each side (not a clean vector bar).
for row in rng.integers(2, H - 2, size=7):
    img[row, 0 if rng.random() < 0.5 else -1, :] = (34, 14, 7)
for col in rng.integers(2, W - 2, size=3):
    img[0, col, :] = (60, 26, 10)

out = np.clip(img, 0, 255).astype(np.uint8)
im = Image.fromarray(out, "RGB")
im.save(OUT, "WEBP", quality=92, method=6)
im.resize((W * 8, H * 8), Image.NEAREST).save(PREVIEW)
print("wrote", OUT, OUT.stat().st_size, "bytes; preview", PREVIEW)
print("mean rgb", out.reshape(-1, 3).mean(axis=0).round(1))
