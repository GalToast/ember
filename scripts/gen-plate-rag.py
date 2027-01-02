#!/usr/bin/env python3
"""Generate the seamless cotton-rag fibre texture for the plate panel (deck-art program slice 1).

768x768 grayscale, tileable (every fibre is drawn at 9 wrap offsets). The
texture is a neutral mid-gray (mean ~128) so it can ride a soft-light layer:
long cellulose fibres (dark strands + pale slubs), small flecks, a soft
multi-scale mottle and fine grain. Deterministic (fixed seed).

Usage: python3 scripts/gen-plate-rag.py
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src", "textures", "plate-rag.webp")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

W = H = 768
SEED = 20270102


def strand_points(rng, cx, cy, length):
    """A gently curved fibre: 3-point polyline with a jittered mid point."""
    ang = rng.uniform(0, math.pi * 2)
    bend = rng.uniform(-0.5, 0.5)
    x0, y0 = cx - math.cos(ang) * length / 2, cy - math.sin(ang) * length / 2
    x1, y1 = cx + math.cos(ang + bend) * length / 2, cy + math.sin(ang + bend) * length / 2
    mx, my = (x0 + x1) / 2 + rng.uniform(-6, 6), (y0 + y1) / 2 + rng.uniform(-6, 6)
    return [(x0, y0), (mx, my), (x1, y1)]


def draw_wrapped(draw, pts, width, fill):
    """Draw the SAME polyline at the 9 wrap offsets so strands tile seamlessly."""
    for dx in (-W, 0, W):
        for dy in (-H, 0, H):
            draw.line([(x + dx, y + dy) for x, y in pts], fill=fill, width=width, joint="curve")


def main():
    rng = random.Random(SEED)
    np_rng = np.random.default_rng(SEED)

    # dark fibre layer + pale slub layer (drawn on transparent "L" canvases via RGBA masks)
    dark = Image.new("L", (W, H), 0)
    light = Image.new("L", (W, H), 0)
    dd, ld = ImageDraw.Draw(dark), ImageDraw.Draw(light)

    # r24 slice 2: heavier long-strand cotton rag so the stock reads as fibre at 1:1
    # (jurors: "uniform digital noise, no cotton fibre"). More strands, wider range,
    # more pale slubs and bark flecks.
    for _ in range(660):
        cx, cy = rng.uniform(0, W), rng.uniform(0, H)
        length = rng.uniform(40, 200)
        width = rng.choice([1, 1, 1, 2, 2])
        val = rng.randint(30, 118)
        draw_wrapped(dd, strand_points(rng, cx, cy, length), width, val)

    for _ in range(340):
        cx, cy = rng.uniform(0, W), rng.uniform(0, H)
        length = rng.uniform(20, 92)
        val = rng.randint(158, 238)
        draw_wrapped(ld, strand_points(rng, cx, cy, length), rng.choice([1, 1, 2]), val)

    # flecks: tiny dark specks (bark bits in rag paper)
    for _ in range(1500):
        cx, cy = rng.uniform(0, W), rng.uniform(0, H)
        r = rng.uniform(0.4, 1.7)
        val = rng.randint(28, 100)
        for dx in (-W, 0, W):
            for dy in (-H, 0, H):
                dd.ellipse([cx + dx - r, cy + dy - r, cx + dx + r, cy + dy + r], fill=val)

    dark_f = dark.filter(ImageFilter.GaussianBlur(0.55))
    light_f = light.filter(ImageFilter.GaussianBlur(0.6))

    # base: multi-scale mottle + fine grain (normalised to zero mean)
    def band(sigma):
        n = np_rng.normal(0, 1, (H, W)).astype(np.float32)
        im = Image.fromarray(((n - n.min()) / (n.max() - n.min()) * 255).astype(np.uint8))
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(sigma)), dtype=np.float32)
        a -= a.mean()
        return a / (a.std() + 1e-6)

    mottle = band(64) * 6.0 + band(26) * 12.0 + band(6) * 8.0 + band(0.8) * 10.0
    # Faint laid lines + chain lines: the formation marks of handmade laid paper.
    yy = np.arange(H, dtype=np.float32)[:, None]
    xx = np.arange(W, dtype=np.float32)[None, :]
    laid = 2.0 * np.sin(2 * np.pi * yy / 16.0) + 1.5 * np.cos(2 * np.pi * xx / 128.0)

    da = np.asarray(dark_f, dtype=np.float32) / 255.0
    la = np.asarray(light_f, dtype=np.float32) / 255.0
    out = 128.0 + mottle + laid - da * 66.0 + la * 46.0
    out = np.clip(out, 0, 255).astype(np.uint8)
    Image.fromarray(out, mode="L").save(OUT, "WEBP", quality=82, method=6)
    size = os.path.getsize(OUT)
    print(f"wrote {OUT} ({size} bytes) mean={out.mean():.1f} std={out.std():.1f}")


if __name__ == "__main__":
    main()
