# M2 — Stack win-path journey (#2) — 2026-12-18

Worker `m2-stack-win` (nvidia lightning) worked ~16 min on a `timeScale` rAF multiplier approach
(3x clock) whose journey could not reliably land taps inside scaled tolerance and hit the 8 MB
stdout cap while debugging; canceled (killed_runner/child true). Main lane implemented a
deterministic manual-clock seam instead and finished the journey.

## Seam (`src/components/minigames/Stack.svelte`)
- Opt-in query param `?stackTestClock=1`: disables the requestAnimationFrame auto-loop and exposes
  `window.__emberStackTestClock = { advance(ms), state() }` while the component is mounted (removed
  on unmount). `advance(ms)` feeds the real pure `tick(stack, ms)` reducer; `state()` reads the
  live component state (`t`, `actIndex`, `beatIndex`, `phase`, `outcome`, `tower`, `bestTogether`,
  `beats`). Production behavior when the param is absent is byte-for-byte the same rAF path as
  before; the normal journey asserts `__emberStackTestClock` is absent.

## Journey (`tests/stack.journey.mjs`)
- Existing lose path on the real clock (8 missed beats ≈ 6.2 s) unchanged; Again/exit checks kept.
- New second page at `?stackTestClock=1`: opens Games → Stack → Begin, then one `page.evaluate`
  drives the full 90 s run using the real DOM tap buttons (`stack-tap-a`/`stack-tap-b`):
  for each of the 39 + 51 + 63 beats it advances virtual time to `stackBeatTarget`, clicks A then
  B (together: +3, tower capped at 12), and advances to the next act boundary / 90 s goal at the
  end. Asserts reducer state (`phase=end`, `outcome=won`, `t=90000`, `beats=153`, `tower=12`,
  `bestTogether=153`), win heading `You kept it standing`, closing line `The tower stood 12 high …
  best together streak 153`, best-streak text, zero page errors.
- Run time: ~6 s lose path + <1 s evaluated 153 beats.

## Verification
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0/0;
  `node node_modules/vite/bin/vite.js build` rc0;
  `BASE=http://127.0.0.1:4234 node tests/stack.journey.mjs` → **STACK JOURNEY PASS** (all checks;
  see landing run output).
