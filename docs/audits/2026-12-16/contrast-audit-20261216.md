# Contrast audit (support #17, 2026-12-16, gate bb7989f)

WCAG ratios computed from source tokens (sRGB relative luminance).
Backgrounds: `--bg #0a0609`, `--bg-2 #120c18`, glass-over ≈ #171320.

## Token layer — all PASS AA (4.5:1 normal text)

| Pair | Ratio | AA normal |
|------|-------|-----------|
| --ink #f3f0fa / bg | 17.89 | PASS |
| --ink-dim #a49bb8 / bg | 7.63 | PASS |
| --ink-dim / glass-over | 6.92 | PASS |
| --gold #d4a574 / bg-2 | 8.64 | PASS |
| --good #7ec98a / bg-2 | 9.72 | PASS |
| --bad #ff8a7a / bg-2 | 8.40 | PASS |
| --ember-soft #ffc46b / bg-2 | 12.24 | PASS |
| --deck-inferno #ff5273 / bg-2 | 6.14 | PASS (minimum token pairing) |
| --deck-extreme #ff7a3d / bg-2 | 7.42 | PASS |

`--ink-dim` is the workhorse small-text color (11–14px `.dim` paths);
7.63:1 on bg / ~6.9:1 on glass clears AA normal with margin.

## Component-local raw hex `color:` values (11 unique)

Dark-on-darkbg failures are false alarms — each pairs with a light fill:

| Text | Background | Ratio |
|------|-----------|-------|
| #111 (Kept note button) | --ember #ff6b3d | 6.67 PASS |
| #2a0f06 (HeatMatrix badge, 11px 700) | radial #ffd9a8→#ff7a3d | 10.25–13.41 PASS |
| #aaa, #d4a45a, #ffb37a, #7ee2a8, #ffd79a, #ffd9a0, #efe6ff, #faf2e6 | dark bg | 8.67–18.13 PASS |

## Verdict

#17 done-signal met: ratio table above, zero AA failures at token or
component level. Residual risk is future raw-hex drift — the token layer
(`--good/--bad/--gold` comments already mark the consolidation direction)
is the place to add new text colors.
