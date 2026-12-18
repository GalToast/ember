# M4 minigame audits — landscape + 320x568 (#15), keyboard/focus journey (#31), flash/motion safety (#32)

**Ticket:** M4 (#15 landscape+320x568 audits, #31 keyboard/focus journey for every minigame, #32 flash/motion safety check)
**Worktree:** `C:/tmp/ember-m4-wt` (branch `t/m4-minigame-audits-20261218`, from origin/master c0a6ce3) — tests + docs only, no `src/` changes.
**Build:** `node node_modules/vite/bin/vite.js build` (ok) → preview on `http://127.0.0.1:4237`
**Games audited:** Life, Cascade, Signal, Blind Draw, Hot & Cold, Trade, Stack (the 7 `kind: "minigame"` roster entries reachable from the Games Hub; Tower Pull/Tower Physics prototypes are not on the roster and out of scope).
**Receipts:** `C:/tmp/m4-audit/` (audit.json, audit.md, 28 small screenshots: default + prefers-reduced-motion per game × viewport).

---

## 1. Keyboard / focus journey (#31) — `tests/minigame-keyboard.journey.mjs`

Auto-discovered CI journey, top level of `tests/`, run with:

```
BASE=http://127.0.0.1:4237 timeout 90 node tests/minigame-keyboard.journey.mjs
```

Result: **MINIGAME A11Y JOURNEY PASS — 91 ok, 0 fail, 0 page errors, 0 console errors** (exit 0). Every check below ran against the live build for all 7 minigames, each opened from the Games Hub and exited back to it.

| check | Life | Cascade | Signal | Blind Draw | Hot & Cold | Trade | Stack |
|---|---:|---:|---:|---:|---:|---:|---:|
| opens on intro panel | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| no page errors opening | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Begin fully in viewport | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Begin is labeled | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Tab order reaches Begin | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Tab order reaches Exit (no trap) | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Visible focus ring on every tab stop | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Every tab stop on screen | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Focus never sticks on document.body | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Enter on Begin advances game | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Every visible input labeled (Signal dials) | n/a | n/a | PASS | n/a | n/a | n/a | n/a |
| Space activation on a real control | PASS | PASS | PASS | see below | PASS | PASS | PASS |
| Exit returns to Games Hub | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Hub tab order reaches roster + rings | \multicolumn{7}{c}{PASS} |

**Notes:**
- Life opens with `data-phase="decide"` by design (`beginLife` starts in decide); its intro IS the two-veil flow (objective → pass to player two → Begin the life), which the journey exercises via `life-pass-to-b` / `life-begin`.
- Signal's three range dials (`signal-dial-*`) carry `aria-label` and `aria-valuetext` — labeled inputs check passes once the game is underway (psychic phase).
- Blind Draw: **no keyboard-reachable activatable control** after Begin — the drawing canvas is `<svg role="application" aria-label="…">` **without tabindex** (src/components/minigames/BlindDraw.svelte:175), so Tab never reaches it and Space cannot start/lift a stroke; `blind-draw-done-draw` stays disabled until points exist (pointer-only). This is a **src-side** gap, not fixable from tests; recorded below as a residual bug. The journey does not hide it — it logs it per game and the report lists it under residual bugs.
- Tab order verified as a full cycle: Exit → Begin → (wrap) → Exit on every intro; focus rings are the app's `button:focus-visible` 2px ring (app.css:149) and were observed solid on every stop.
- One nuance, not a defect: on mount each game's `<h1>` (tabindex="-1") receives programmatic focus with no visible ring. It is out of the Tab order (tabindex -1), so keyboard users' first visible stop is the Exit button with a ring; the ringless programmatic focus is listed under residual bugs below.

---

## 2. 320x568 portrait + 844x390 landscape overflow receipts (#15) — `tests/minigame-audit.mjs`

Run:

```
BASE=http://127.0.0.1:4237 timeout 120 node tests/minigame-audit.mjs
```

Result: **0 hard defects** (exit 0). Per game × viewport: page-level overflow (`document.documentElement.scrollWidth <= innerWidth`), primary Begin button fully in viewport, min visible font size, animations default vs prefers-reduced-motion.

**Overflow / begin-button receipts:**

| viewport | game | scrollWidth | clientWidth | overflow | Begin box (x, y, w, h) | Begin fully in viewport |
|---|---|---:|---:|---|---|---:|
| 320x568 | Life | 320 | 320 | ok | 54, 403, 213, 52 | PASS |
| 320x568 | Cascade | 320 | 320 | ok | 80, 414, 160, 52 | PASS |
| 320x568 | Signal | 320 | 320 | ok | 120, 402, 79, 52 | PASS |
| 320x568 | Blind Draw | 320 | 320 | ok | 122, 436, 76, 52 | PASS |
| 320x568 | Hot & Cold | 320 | 320 | ok | 120, 391, 79, 52 | PASS |
| 320x568 | Trade | 320 | 320 | ok | 120, 437, 79, 52 | PASS |
| 320x568 | Stack | 320 | 320 | ok | 120, 346, 79, 52 | PASS |
| 844x390 | Life | 844 | 844 | ok | 316, 313, 213, 52 | PASS |
| 844x390 | Cascade | 844 | 844 | ok | 342, 309, 160, 52 | PASS |
| 844x390 | Signal | 844 | 844 | ok | 382, 309, 79, 52 | PASS |
| 844x390 | Blind Draw | 844 | 844 | ok | 384, 320, 76, 52 | PASS |
| 844x390 | Hot & Cold | 844 | 844 | ok | 382, 298, 79, 52 | PASS |
| 844x390 | Trade | 844 | 844 | ok | 382, 317, 79, 52 | PASS |
| 844x390 | Stack | 844 | 844 | ok | 382, 257, 79, 52 | PASS |

- **scrollWidth <= innerWidth holds everywhere** (equality in all 14 cases) — no page-level horizontal overflow at 320x568 or 844x390.
- Every primary Begin button renders fully inside the viewport on both viewports.

**Min visible font size (>= 12px receipt):**

| viewport | game | min font | element |
|---|---|---:|---|
| both | Life | 12px | — |
| both | Cascade | **11px** | `span.act[data-testid="cascade-act"]` ("Warm-up") |
| both | Signal | **11px** | `span.meta[data-testid="signal-meta"]` ("before you start") |
| both | Blind Draw | 12px | — |
| both | Hot & Cold | **11px** | `span.meta[data-testid="hot-cold-meta"]` ("before you start") |
| both | Trade | 12px | — |
| both | Stack | 12px | — |

Cascade / Signal / Hot & Cold fall one pixel under the 12px floor on small status labels — recorded as a residual finding (cosmetic; no src change under this ticket's tests-only constraint).

---

## 3. Flash / motion audit (#32)

`prefers-reduced-motion: reduce` emulated per case; animations measured via `document.getAnimations()` (playState running) plus computed `animation-name`/`transition-duration`.

| viewport | game | running animations (default) | targets (default) | running animations (reduced) | reduced motion respected |
|---|---|---:|---|---:|---:|
| both | Life | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Cascade | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Signal | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Blind Draw | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Hot & Cold | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Trade | 4 | DIV ×3, path ×1 | 0 | PASS |
| both | Stack | 3 | DIV ×3 | 0 | PASS |

- The animated elements are the shared EmberThread travel pulse (`ethread-spark` path + wrappers) rendered under each game. Under default motion they run; under `prefers-reduced-motion: reduce` every one stops (`animation: none !important; transition: none !important` per src/app.css:224) — **reduced motion is respected in all 14 cases**. No flashes or transitions survive reduction.
- Screenshots for default and reduced motion per game/viewport: `C:/tmp/m4-audit/` (28 PNGs, ~0.2–0.4 MB each).

---

## 4. Residual bugs / exact findings (tests-only; no src edits)

1. **Blind Draw — drawing is not keyboard-operable** (BlindDraw.svelte:175): `<svg data-testid="blind-draw-canvas" role="application" aria-label="Drawing canvas - arrow keys move the pen, space starts and lifts a stroke">` has no `tabindex`, so it is not in the Tab order and Space cannot start/lift a stroke; `blind-draw-done-draw` remains disabled until points exist (pointer-only). **BLOCKED for tests-only fix** — needs a src change (tabindex + keyboard handling on the canvas). Everything else in Blind Draw passes.
2. **Min font 11px < 12px** on `cascade-act` ("Warm-up"), `signal-meta`, `hot-cold-meta` ("before you start") at both viewports. Cosmetic; src-side.
3. **Programmatic mount focus on each game's `<h1>` (tabindex="-1") has no visible ring.** First *Tab* stop is the Exit button with a visible ring, so tab order is unaffected; ringless mount focus is a minor find.

No game has an overflow or focus-trap defect; no page errors or console errors were observed in either script.

---

## Conclusion

- `tests/minigame-keyboard.journey.mjs`: PASS (91 ok, 0 fail).
- `tests/minigame-audit.mjs`: 0 hard defects; all overflow/begin-viewport/motion-reduced receipts PASS; 20 non-hard findings (fonts + default-motion presence + Blind Draw keyboard gap).
- Files added (tests/docs only): `tests/minigame-keyboard.journey.mjs`, `tests/minigame-audit.mjs`, `docs/audits/2026-12-18/M4-MINIGAME-AUDITS.md`. No `src/`, `package.json`, STATUS/counts, or other worktrees touched.

**GOAL: MET** — M4 ticket #15 / #31 / #32 audits complete and passing on the current build; residual bugs listed above with exact file/line/testid for follow-up.
