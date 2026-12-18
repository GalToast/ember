# Stack Slice 2+3 — component + wiring (2026-12-18 00:52Z)

**Branch:** `feat/stack-ui-wiring-20261218` (from gate `d8b8119`).
**Worker note:** `stack-ui-s2` (lightning) drafted Stack.svelte but shipped it uncompilable (plain
`//` comment in markup, duplicate `<script>` with `getFeedback`, double pointerdown/click tap
handlers resolving into the next beat, missing progressbar testid placement, layout tokens not
applied); cancelled and main lane rewrote the component + did the full wiring.

## Files
- **`src/components/minigames/Stack.svelte`** (new, ~250 lines) — intro/run/end; rAF tick loop
  (dt capped 250 ms) started by `$effect`, cleanup cancel; `stack-intro` h1, `stack-begin`;
  `stack-run` with `stack-act` h2, `stack-tower` role=progressbar aria-valuemin/max/now + fill,
  `stack-tower-level`, `stack-beat` (`Beat k of N`), real `<button>` taps `stack-tap-a/b` (click
  only — no double fire), `stack-feedback` role=status aria-live=polite; `stack-end` with
  `stack-outcome` h2, `stack-goal-line` (closingLine), `stack-best`, `stack-again` → beginStack
  (back in play), `stack-exit`; tokens-only colours, 12px floor, reduced-motion block, h1/h2.
- **`src/lib/minigames/registry.ts`** — import Stack + `stack` entry.
- **`src/lib/closer.ts`** — `GAME_IDS`: removed `in-sync` + `slow-dance`, added `stack`; `revealText`
  default (no reveal-staged game remains; explicit result or warm line).
- **`src/components/Closer.svelte`** — `TAP_GAMES = ['hot-cold']` (in-sync gone; Stack owns taps).
- **`content/games.json`** — `in-sync` + `slow-dance` replaced by one `stack` entry (players 1 device,
  90 s, togetherness, minigame) → **11 games (7 minigames + 4 prompts)**.
- **`docs/minigames.md`** — intro seven/eleven + remaining four prompts; table row 6 Stack SHIPPED;
  status table Stack row; prompt-games row updated.
- **Tests:** `closer.test.mjs` counts 11/7/4 + revealText default block; `coverage-recovery.test.mjs`
  revealText default assertion; `closer.journey.mjs` Test 7 = Stack opens from hub on its own
  surface + exit returns to night (reveal-staged in-sync is gone); `games-frame-audit.mjs` roster =
  four prompts (anchor shot/focus).
- **`tests/stack.journey.mjs`** (new) — hub lists Stack → intro h1 → begin → run h2/tower
  progressbar aria values/role=status feedback/text floor ≥12px → 8 missed beats → end phase
  outcome/closing/goal/best → Again returns to run with tower 8 → exit back to hub.
- **`docs/counts-registry.json` + `docs/STATUS.md`** regenerated (tests 61 journey / 92 unit / 14 net;
  art webp 800 live snapshot; decks 1820).

## Verification (all on `feat/stack-ui-wiring-20261218`)
| check | result |
|---|---|
| `node tests/stack.test.mjs` | **66 ok, 0 fail** |
| `BASE=http://127.0.0.1:4202 node tests/stack.journey.mjs` | **STACK JOURNEY PASS (15 ok, 0 fail)** |
| `BASE=http://127.0.0.1:4202 node tests/closer.journey.mjs` | **ALL JOURNEY TESTS PASS** (Test 7 = Stack hub→intro→exit) |
| `node tests/closer.test.mjs` | pass (counts 11/7/4) |
| `node tests/coverage-recovery.test.mjs` | 69 passed, 0 failed |
| `node tests/games-frame-contract.test.mjs` | pass |
| `node scripts/run-unit-tests.mjs --check` | ok, no orphans (96 suites) |
| `node scripts/check-svelte.mjs --strict` | **0 errors / 0 warnings** |
| `node scripts/check-types.mjs` | PASS: no new diagnostics |
| `node node_modules/vite/bin/vite.js build` | rc 0 |
| `npm run lint` | rc 0 |
| `npm run counts:check` | rc 0 (registry regenerated) |
| `node tests/status-md.test.mjs` + `check-status.mjs` | 14/14 pass; truthful at snapshot (live art staging may drift webp later) |

## Decisions / notes
- Content `players: 1` = devices (one device, two humans), matching hot-cold/trade convention
  (`CloserRound.players` means phones needed).
- Stack journey covers the lose path (~6.2 s: 8 missed beats); the 90 s win path is unit-covered
  (full perfect run → won, 153 beats) so CI stays fast.
- Exit from a hub-launched game returns to the night (hub closes), matching other minigames;
  journey updated accordingly.
