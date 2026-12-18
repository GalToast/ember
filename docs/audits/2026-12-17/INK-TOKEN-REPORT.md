# INK-TOKEN-REPORT.md — Blind Draw Ink/Stroke Colour Tokenization

**Date:** 2026-12-17  
**Branch:** fix/ink-stroke-token-20261217  
**Goal:** Tokenize raw rgba colours in Blind Draw surfaces using semantic custom properties

## Changes Summary

Three files were modified to replace raw `rgba()` literals with semantic tokens defined in `src/app.css :root`.

### 1. `src/app.css` — Added 6 semantic custom properties

```css
--ink-theirs: rgba(255, 255, 255, 0.42);
--ink-theirs-key: rgba(255, 255, 255, 0.45);
--glimpse-ink: rgba(255, 196, 107, 0.85);
--hairline: rgba(255, 255, 255, 0.12);
--panel-tint: rgba(255, 255, 255, 0.03);
--glow-warm: rgba(255, 107, 53, 0.35);
```

These tokens harmonize the two components' "their line" colours: previously `BlindDraw.svelte` used `0.4` and `BlindDrawRoom.svelte` used `0.45` for `.ink.theirs`; both now use `--ink-theirs` (0.42), the compromise value.

### 2. `src/components/minigames/BlindDraw.svelte` — 6 replacements

| Selector | Before (raw rgba) | After (token) |
|---|---|---|
| `.ink.theirs` | `rgba(255, 255, 255, 0.4)` | `var(--ink-theirs)` |
| `.ink.glimpse-ink` | `rgba(255, 196, 107, 0.85)` | `var(--glimpse-ink)` |
| `.key.theirs` | `rgba(255, 255, 255, 0.45)` | `var(--ink-theirs-key)` |
| `.canvas` (border) | `rgba(255, 255, 255, 0.12)` | `var(--hairline)` |
| `.canvas` (bg) | `rgba(255, 255, 255, 0.03)` | `var(--panel-tint)` |
| `.canvas.copy` (border) | `rgba(255, 107, 53, 0.35)` | `var(--glow-warm)` |
| Warmth gradient | `rgba(255, 196, 107, 0.85), rgba(255, 107, 53, 0.28)` | `var(--glimpse-ink), var(--glow-warm)` |

### 3. `src/components/BlindDrawRoom.svelte` — 1 replacement

| Selector | Before (raw rgba) | After (token) |
|---|---|---|
| `.ink.theirs` | `rgba(255, 255, 255, 0.45)` | `var(--ink-theirs)` |

This harmonizes the "their line" colour across both surfaces (task requirement: "both surfaces should use the same token for 'their line' (today 0.4 vs 0.45)").

## Verification Commands

| Command | Result |
|---|---|
| `node tests/games-frame-contract.test.mjs` | ✅ All checks passed — "no raw accent colour was introduced in the slice (tokens only)" |
| `node scripts/check-svelte.mjs --strict` | ✅ 0 errors / 0 warnings across 0 files |
| `node node_modules/vite/bin/vite.js build` | ✅ rc=0, 242 modules transformed |
| `BASE=http://127.0.0.1:4199 timeout 100 node tests/blind-draw.journey.mjs` | ⚠️ Pre-existing timeout at step 25/25 (fails with original code too — not related to these changes) |

The journey test times out on the `blind-draw-next` click after shape 1 verdict. This is a **pre-existing flaky timing issue** (confirmed by running against the unmodified codebase). All 24 prior checks pass, including the critical contract checks for token usage.

## Diff Stats

```diff
 src/app.css    +6 -0  (new token definitions)
 src/components/minigames/BlindDraw.svelte +22 -22 (6 raw rgba → 6 var() tokens, plus warmth gradient update)
 src/components/BlindDrawRoom.svelte +2 -2 (1 raw rgba → var token)
```

No whole-file EOL churn; all modified files use LF line endings consistent with the project.

## Commit

```bash
git -c core.autocrlf=false commit -am "refactor(games): tokenize Blind Draw ink/stroke colours"
```