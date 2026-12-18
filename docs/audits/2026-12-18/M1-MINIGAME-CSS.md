# M1 Minigame CSS — shared minigame chrome + motion tokens

**Date:** 2026-12-18  
**Ticket:** M1 — items #12 (extract shared minigame CSS) + #14 (motion tokens + reduced-motion coverage)  
**Branch:** `t/m1-minigame-css-20261218` (from `origin/ci/journey-gate` 02eefd9)  
**Scope (allowed only):** `src/app.css`, new `src/components/minigames/minigame-shared.css`, the 7 minigame components (`Life`, `Cascade`, `Signal`, `BlindDraw`, `HotCold`, `Trade`, `Stack`), this report. Nothing else touched.

## What was done

### 1. Shared global CSS — `src/components/minigames/minigame-shared.css` (new)

One file, imported once from `src/app.css` (after the font `@import`s, per app.css convention). Canonical values copied verbatim from the scoped `<style>` blocks (authoritative components: Trade, BlindDraw, Stack, HotCold). Class names use the `mg-` prefix so nothing collides with scoped classes.

| Class | Canonical properties |
|---|---|
| `mg-shell` | `display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); min-height: 100%; box-sizing: border-box` |
| `mg-top` | `display: flex; align-items: center; justify-content: space-between` |
| `mg-exit` | `min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer` |
| `mg-meta` | `font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim)` |
| `mg-panel` | `display: flex; flex-direction: column; gap: 12px; align-items: center; text-align: center; justify-content: center; flex: 1` |
| `mg-primary` | `min-height: 52px; padding: 0 20px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer` |
| `mg-ghost` | `min-height: 52px; padding: 0 18px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer` |
| `mg-actions` | `display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px` |

Scoped classes are kept on the elements (`class="trade mg-shell"` etc.) and only the exact-duplicate scoped rules were deleted; scoped `:disabled`/`.small` variants that differ from the shared base were left in place.

### 2. Motion tokens — `src/app.css`

Added to `:root`:

```css
--motion-fast: 120ms;
--motion-med: 200ms;
--motion-ease: cubic-bezier(0.22, 1, 0.36, 1);
```

Stack's two `120ms` transitions now use `var(--motion-fast)` (`.tower-fill` width, `.tap-btn` background). The shared classes contain no transitions.

### 3. Reduced motion

Every animation/transition in the 7 components is disabled under `@media (prefers-reduced-motion: reduce)`:
- Global app.css rule `*, *::before, *::after { animation: none !important; transition: none !important; }` covers everything.
- Component-level overrides already existed and were left intact: BlindDraw `.warmth`, Cascade `.window-fill`, Stack `.tower-fill, .tap-btn`.
- No component lacked an override, so none had to be added.

## Touched vs skipped

| Component | Shared classes applied | Scoped rules deleted | Skipped / why |
|---|---|---|---|
| Trade | shell, top, exit, meta, panel, primary, ghost, actions | all 8 + their rules | — |
| BlindDraw | shell, top, exit, stage→meta, panel, primary, ghost | 7 rules | `.actions` (no `margin-top: 8px`, differs from canonical) |
| Signal | shell, top, exit, panel, primary, ghost, actions | 7 rules | `.meta` (`font-size: 11px`, differs) |
| HotCold | shell, top, exit, panel, primary, ghost, actions | 7 rules | `.meta` (`font-size: 11px`, differs) |
| Life | top, exit, ghost (end panel) | 3 rules | root (`gap: 12px`, width 640px, padding differ), panel-likes (`.veil` gap:10px, `.decide`/`.outcome` lack `align-items`/`text-align`), `.meta` (`.age` letter-spacing 0.08em), `.primary` (padding 18px), `.actions` (no justify-content/margin-top) |
| Cascade | stage→panel, exit2→ghost, actions | 3 rules | root (gap 14/640px), `.top` (gap:12px), header `.exit` (has scoped `.exit:hover` that must be preserved), `.begin` (min-width 160px/font-size 16px) |
| Stack | top, exit, meta, panel, actions | 5 rules | root (gap:12px), `.primary` (`color: var(--ink)` not `#fff`), `.ghost` (48px, `color: var(--ink)`, font-size 14px) |

Stack transitions use `--motion-fast`; its existing reduced-motion block covers them.

## Verification

```
node node_modules/vite/bin/vite.js build                              → rc=0
node scripts/check-svelte.mjs --strict                                → 0 errors / 0 warnings
node scripts/check-types.mjs                                          → PASS
node tests/games-frame-contract.test.mjs                              → all checks passed
BASE=http://127.0.0.1:4216 node tests/trade.journey.mjs               → PASS (50 ok, 0 fail)
BASE=http://127.0.0.1:4216 node tests/blind-draw.journey.mjs          → PASS (39 ok, 0 fail)
BASE=http://127.0.0.1:4216 node tests/stack.journey.mjs               → PASS (15 ok, 0 fail)
```

Preview: `nohup node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4216` (pid file `/tmp/m1-prev.pid`, pid 897574). Server served HTTP 200 and all three journeys passed against it. Note: after the journeys, pid 897574 was already gone; a separate `node.exe` (PID 13188, `C:\Program Files\nodejs\node.exe`, not spawned by this session) was found listening on 4216 and was deliberately **not** killed — no ownership evidence, different binary from the one this session launched. No preview process from this session remains.

## Commit

Plain `git commit` on `t/m1-minigame-css-20261218`, LF files, small diffstat (8 files, +83/−125 plus the new shared css). Push not performed (ticket forbids touching other worktrees; this branch is local only).

**GOAL: MET** — build, strict svelte check, types, frame contract, and all three journey tests pass; visual parity preserved by only deleting scoped rules whose values exactly match the shared canonicals, with differing components left untouched and reported above.
