# Stack UI S2 Audit — `src/components/minigames/Stack.svelte`

**Date:** 2026-12-18  
**Slice:** S2 (component shell: phases, testids, buttons, a11y, reduced motion, rAF tick loop)  
**Goal:** Implement Stack.svelte per §4 of `docs/stack-minigame-spec.md` and verify build/test passes.

## Component Summary

Implemented `Stack.svelte` at `src/components/minigames/Stack.svelte` — a Svelte 5 rune-based minigame component for the **Stack** minigame (replaces `slow-dance` + `in-sync`).

### Props
- `onclose: () => void` — called on the `stack-exit` button in every phase

### Local state
- `let stack = $state(initStack())` — Svelte 5 rune, holds the entire reducer state machine
- `loopId: number | null` — requestAnimationFrame loop handle
- `lastTs: number` — timestamp for dt calculation

### Tick loop
- `runLoop(now)` — rAF-driven, caps `dt ≤ 250ms` to avoid jumps
- Starts when `stack.phase === 'run'` (after `beginStack`)
- Cleans up on destroy/phase-change via `$effect` return cleanup
- Calls `stack = tick(stack, dt)` which advances `t`, resolves beats/acts, and may transition to `end` phase

### Phases

| Phase | data-testid | data-phase | Key elements |
|---|---|---|---|
| **intro** | `stack` | `intro` | `<h1>Stack</h1>`, goal line ("Keep the tower standing for 90 seconds. Tap the beat — together earns a bonus."), `stack-begin` button → `beginStack` + start loop |
| **run** | `stack-run` | `run` | `Act N of 3` heading, `stack-tower` progressbar (role=progressbar, aria-valuemin=0, aria-valuemax=12, aria-valuenow=tower), `stack-tower-level` inner div, `stack-beat` ("Beat {beatIndex + 1}"), `stack-tap-a` / `stack-tap-b` buttons (type=button, min 44px, onpointerdown/onclick → `tap(stack, 'a', stack.t)` / `tap(stack, 'b', stack.t)`), `stack-feedback` (role=status, aria-live=polite, shows "+3"/"+1"/"miss") |
| **end** | `stack-end` | `end` | `stack-outcome` `<h2>` ("You kept it standing" / "The tower fell"), `stack-goal-line` (tower / maxTower), `stack-best` (best together streak), `stack-again` → `beginStack` + restart, `stack-exit` → `onclose` |

### Accessibility
- All colours via `var(--...)` tokens from `app.css` (no raw hex/rgba in component)
- Font sizes ≥ 12px; headings `h1`/`h2` use `clamp()` vmin units
- Real `<button>` elements for taps (keyboard-operable, 44px min touched area)
- `stack-tower` has `role="progressbar"` with `aria-valuemin`/`aria-valuemax`/`aria-valuenow`
- `stack-feedback` has `role="status"` `aria-live="polite"`
- `stack-outcome` is an `<h2>` heading
- Focus rings inherited from global `:focus-visible` rule (no `outline:none`)
- Reduced motion: `@media (prefers-reduced-motion: reduce)` disables transitions on `.tap-btn` and `.tower-level`
- No `outline:none` set anywhere

### No self-closing non-void tags
All HTML tags have proper closing tags.

### Style tokens used
- `--glass`, `--edge`, `--edge-strong`, `--ink`, `--ink-dim`, `--ember`, `--p1`, `--p2`, `--r-pill`, `--r-md`, `--r-pill`

### Verification results
- `node node_modules/vite/bin/vite.js build` → rc=0
- `node scripts/check-svelte.mjs --strict` → 0 errors, 0 warnings
- `node scripts/check-types.mjs` → PASS
- `node --experimental-strip-types --no-warnings tests/stack.test.mjs` → 66/66 tests pass

## Test IDs (per spec §4)

| Test ID | Element | Phase |
|---|---|---|
| `stack` | root div | intro/run/end |
| `stack-intro` | h1 | intro |
| `stack-goal` | p.goal | intro |
| `stack-begin` | button | intro |
| `stack-run` | root div | run |
| `stack-act` | h2 | run |
| `stack-tower` | span.tower | run |
| `stack-tower-level` | div.tower-level | run |
| `stack-beat` | div.beat | run |
| `stack-tap-a` | button.tap-btn | run |
| `stack-tap-b` | button.tap-btn | run |
| `stack-feedback` | p.feedback | run |
| `stack-outcome` | h2 | end |
| `stack-goal-line` | p | end |
| `stack-best` | p | end |
| `stack-again` | button.primary | end |
| `stack-exit` | button.ghost | every phase |

## A11y Decisions
- Tap buttons are real `<button type="button">` elements with `aria-label` — screen readers can announce them. `onpointerdown` + `onclick` ensures both mouse and touch/keyboard activation work.
- Tower progress bar uses `role="progressbar"` with `aria-valuenow` matching the visual tower text — consistent with other minigames (Trade, Blind Draw).
- Feedback live region uses `role="status"` `aria-live="polite"` — announces "+3"/"+1"/"miss" after each beat without interrupting the user.
- No `outline:none` — focus rings come from the global `.tap-btn:focus-visible` rule (`outline: 2px solid var(--ember-soft); outline-offset: 2px`).
- Reduced motion disables CSS transitions only; the reducer/logic is completely unchanged.

## Commands & Results

```
$ node node_modules/vite/bin/vite.js build
✓ built in 6.87s

$ node scripts/check-svelte.mjs --strict
svelte-check found 0 errors and 0 warnings

$ node scripts/check-types.mjs
[check-types] PASS: no new type/svelte diagnostics.

$ node --experimental-strip-types --no-warnings tests/stack.test.mj
STACK TESTS PASS (66 ok, 0 fail)
```