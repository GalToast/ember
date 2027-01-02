#!/usr/bin/env python3
"""Deck-art program slice 1 — per-deck engine-turned (guilloche) plate linework.

Pure(deck): each deck gets its own interlaced guilloche ring around the
blind-deboss medallion (plus a small crown star at top centre), seeded from the
deck name. The linework is baked INTO the 24 authored engraved plates
(public/deck-faces/plate-{deck}-h{2,6,9}.svg) between
<!-- ornament:start --> / <!-- ornament:end --> markers, so it costs no
JavaScript and no CSS: it rides the plate's own foil filter, mask and heat
opacity as part of the engraving ("new plate linework"), not as a new layer.

Curves are Catmull-Rom -> cubic Bezier through 32 anchors (smooth at any size,
compact). Everything is combined into four <path> elements inside one <g> so
the h9 plates stay under the 600-element lint:art cap.

Usage: python3 scripts/gen-plate-ornaments.py
"""
import math
import os
import random
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FACES = os.path.join(ROOT, "public", "deck-faces")

DECKS = ["spark", "closer", "slowburn", "afterdark", "curious", "inferno", "extreme", "mindfuck"]
TIERS = (2, 6, 9)

W, H = 720, 680
CX, CY = 360.0, 232.0
STROKE = "#8a6a52"  # mid-tone: inversion + sepia turns it into warm foil
MARK_A = "<!-- ornament:start -->"
MARK_B = "<!-- ornament:end -->"


def params(deck):
    rng = random.Random("ember-ornament/" + deck)
    return dict(
        n=rng.choice([8, 10, 12, 14, 16]),              # lobes of the braid
        bands=rng.choice([8, 9, 10, 11]),               # interlaced curves
        rc=rng.choice([182.0, 188.0, 194.0]),           # ring centre radius
        amp=rng.choice([18.0, 22.0, 26.0]),             # outer amplitude
        harmonic=rng.choice([0.22, 0.3, 0.38]),         # second-harmonic weight
        twist=rng.choice([-0.22, 0.22, -0.32, 0.32]),   # amplitude ramp
        rays=rng.choice([7, 9, 11]),                    # crown star rays
    )


def closed_curve(pts):
    """Closed Catmull-Rom spline -> cubic Bezier path data (compact, smooth)."""
    n = len(pts)
    parts = [f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"]
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
        parts.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}")
    parts.append("Z")
    return "".join(parts)


def ring_curve(r):
    """A circle as a 4-segment Bezier-stroked path (k = 0.5523 cubic constant)."""
    k = 0.5523 * r
    cx, cy = CX, CY
    return (f"M{cx + r:.1f} {cy:.1f} "
            f"C{cx + r:.1f} {cy + k:.1f} {cx + k:.1f} {cy + r:.1f} {cx:.1f} {cy + r:.1f} "
            f"C{cx - k:.1f} {cy + r:.1f} {cx - r:.1f} {cy + k:.1f} {cx - r:.1f} {cy:.1f} "
            f"C{cx - r:.1f} {cy - k:.1f} {cx - k:.1f} {cy - r:.1f} {cx:.1f} {cy - r:.1f} "
            f"C{cx + k:.1f} {cy - r:.1f} {cx + r:.1f} {cy - k:.1f} {cx + r:.1f} {cy:.1f} Z")


def braid_path(deck, p):
    n, bands, rc, amp, h, twist = p["n"], p["bands"], p["rc"], p["amp"], p["harmonic"], p["twist"]
    rng = random.Random("ember-ornament-phase/" + deck)
    q = rng.uniform(0, math.pi * 2)
    anchors = 32
    subs = []
    for i in range(bands):
        k = i / (bands - 1)
        a = amp * (0.34 + 0.66 * k) * (1 + twist * (k - 0.5))
        off = rc + (k - 0.5) * (amp * 0.9 * twist / 0.22)
        phase = i * math.pi
        pts = []
        for s in range(anchors):
            t = 2 * math.pi * s / anchors
            r = off + a * math.cos(n * t + phase) + h * a * math.cos(2 * n * t + q + phase)
            pts.append((CX + r * math.cos(t), CY + r * math.sin(t)))
        subs.append(closed_curve(pts))
    return "".join(subs)


def crown_paths(p):
    """Top-centre crown: odd-ray star + hub ring (one path), dashed halo (another)."""
    cx, cy = CX, 58.0
    rays = p["rays"]
    r_long, r_short = 22.0, 9.0
    pts = []
    for i in range(rays * 2):
        ang = -math.pi / 2 + i * math.pi / rays
        r = r_long if i % 2 == 0 else r_short
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    star = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
    ring = f"M{cx - 28:.1f} {cy:.1f} A28 28 0 1 0 {cx + 28:.1f} {cy:.1f} A28 28 0 1 0 {cx - 28:.1f} {cy:.1f} Z"
    hub = f"M{cx - 3.2:.1f} {cy:.1f} A3.2 3.2 0 1 0 {cx + 3.2:.1f} {cy:.1f} A3.2 3.2 0 1 0 {cx - 3.2:.1f} {cy:.1f} Z"
    halo = f"M{cx - 32:.1f} {cy:.1f} A32 32 0 1 0 {cx + 32:.1f} {cy:.1f} A32 32 0 1 0 {cx - 32:.1f} {cy:.1f} Z"
    return star + ring + hub, halo


def side_path(deck):
    """Small engraved scroll brackets either side of the ring (inside the portrait crop)."""
    rng = random.Random("ember-ornament-side/" + deck)
    parts = []
    for sx in (-1, 1):
        x = CX + sx * 246.0
        for k in range(3):
            r = 16.0 + k * 9.0
            y0 = CY - 46 + k * 14
            y1 = y0 + 44 - k * 8
            sweep = 1 if sx > 0 else 0
            parts.append(f"M{x + sx * 8:.1f} {y0:.1f} A{r:.1f} {r * 0.8:.1f} 0 0 {sweep} {x + sx * 8:.1f} {y1:.1f}")
    return "".join(parts)


def ornament(deck):
    p = params(deck)
    rc, amp = p["rc"], p["amp"]
    braid = braid_path(deck, p)
    rules = ring_curve(rc - amp - 15) + ring_curve(rc + amp + 15)
    dotted = ring_curve(rc + amp + 21)
    crown, halo = crown_paths(p)
    side = side_path(deck)
    # r24 slice 2: the ornament is no longer a clean vector stroke. A fractal
    # displacement filter roughens the lines (ink bleed / burin wobble), and two
    # <use> copies under the linework add a blind-emboss under-edge (down-right,
    # pale source that the dark plate's invert turns dark) and a lit lip (up-left,
    # dark source that the invert turns bright). Presentation-attribute filter only:
    # lint:art rejects CSS filter:, not filter="url(#...)".
    g = (
        f'{MARK_A}\n'
        f'<defs><filter id="orn-rough" x="-4%" y="-4%" width="108%" height="108%">'
        f'<feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="17" result="n"/>'
        f'<feDisplacementMap in="SourceGraphic" in2="n" scale="2" xChannelSelector="R" yChannelSelector="G"/>'
        f'</filter></defs>'
        f'<g id="orn-leaf" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'
        f'<path d="{braid}" stroke-width="1" opacity="0.5" />'
        f'<path d="{rules}" stroke-width="1.1" opacity="0.6" />'
        f'<path d="{dotted}" stroke-width="0.8" opacity="0.45" stroke-dasharray="1.5 3.5" />'
        f'<path d="{crown}" stroke-width="1" opacity="0.6" />'
        f'<path d="{halo}" stroke-width="0.8" opacity="0.45" stroke-dasharray="1.5 3.5" />'
        f'<path d="{side}" stroke-width="0.9" opacity="0.5" />'
        f'</g>'
        f'<use href="#orn-leaf" x="1.4" y="1.6" color="#d8c0a2" opacity="0.36" filter="url(#orn-rough)" />'
        f'<use href="#orn-leaf" x="-0.7" y="-0.7" color="#4a3222" opacity="0.32" />'
        f'<use href="#orn-leaf" color="{STROKE}" filter="url(#orn-rough)" />'
        f'\n{MARK_B}'
    )
    return g


def inject(svg, frag):
    if MARK_A in svg and MARK_B in svg:
        before, rest = svg.split(MARK_A, 1)
        _, after = rest.split(MARK_B, 1)
        return before + frag + after
    idx = svg.rfind("</svg>")
    if idx < 0:
        raise SystemExit("plate svg has no closing tag")
    return svg[:idx] + frag + "\n" + svg[idx:]


def main():
    total = 0
    for deck in DECKS:
        frag = ornament(deck)
        for t in TIERS:
            path = os.path.join(FACES, f"plate-{deck}-h{t}.svg")
            if not os.path.exists(path):
                raise SystemExit(f"missing plate {path}")
            svg = open(path, encoding="utf-8").read()
            new = inject(svg, frag)
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(new)
            total += len(new) - len(svg)
        print(f"{deck:10s} ornament={len(frag):6d}B  params={params(deck)}")
    print(f"injected into {len(DECKS) * len(TIERS)} plates, +{total}B")


if __name__ == "__main__":
    main()
