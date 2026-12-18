# Stack — alternating taps, shared tower, timing

**Replaces:** `slow-dance` + `in-sync` (both removed from `content/games.json`; total games 12 → 11)
**Players:** 2, one device · **Run:** 90 s (3 acts × 30 s) · **Kind:** `minigame`
**Status:** implementation spec (corrected 2026-12-18; supersedes the draft landed in `a1243dd`)

This spec follows `docs/minigames.md`: a run template (goal → announced acts → per-beat feedback →
named win/lose), a pure reducer, no `Date.now()` inside the reducer, and the shared rules for
leave/again, reduced motion, 12px text floor and headings.

## 1. Why it replaces slow-dance + in-sync

`slow-dance` and `in-sync` are both single-moment timing instructions in the `togetherness` group —
they ask the couple to feel a beat, but there is no state to win, lose, choose or remember.
**Stack** keeps their soul (a shared pulse, moving together) and gives it the run template: a
**shared tower** that two players keep standing by tapping the beat together across three acts
that get faster. Decisions are real (when to tap, how tight), feedback is per beat, the end is a
named win/lose, and "Again" is a rematch.

## 2. Rules (single source of truth)

The clock starts at Begin and runs continuously (no pauses). `t` is milliseconds since run start.

| Act | Window | BPM | Beat interval (ms) | Tolerance | Miss penalty |
|---|---|---|---|---|---|
| 1 | 0 – 30 000 | 80 | 750 | ±120 ms | −1 |
| 2 | 30 000 – 60 000 | 104 | 577 | ±90 ms | −2 |
| 3 | 60 000 – 90 000 | 128 | 469 | ±60 ms | −3 |

- **Tower:** starts at **8** levels; minimum 0; maximum **12** (cap). It carries across acts.
- **Beats:** in each act, beat *k* (k = 0, 1, 2, …) targets `actStart + (k + 1) × interval`.
  A beat is resolved when `t` passes `target + tolerance` (or immediately on the second player's
  tap when both have tapped). The number of beats per act is the largest count with its last
  target strictly before the act end (`floor((end - start - 1) / interval)`):
  **act 1: 39, act 2: 51, act 3: 63** (target 40×750 = 30 000 equals the act end, so it is not a beat).
- **Tapping:** each player (A, B) may tap once per beat. A tap is **early** if it lands before
  `target − tolerance` → that beat's tap counts as a miss for that player; it is ignored for the
  next beat. Taps outside the current beat window after it resolved go to the next beat.
- **Beat scoring (resolved once per beat):**
  - player in tolerance → **+1** tower (per player; both in tolerance → +2 total)
  - **together bonus:** both A and B in tolerance on the same beat → **+1** extra
  - **miss (whole beat):** neither player in tolerance → **−penalty** for the act (once per beat,
    not doubled)
  - one player in, one out → +1 only (no penalty)
  - tower changes are applied in order, clamped to `[0, 12]`; a together beat resets nothing by
    itself (no other state depends on streaks), streaks are only recorded.
- **Together streak:** consecutive beats where both players were in tolerance; `bestTogether`
  is the max. Shown on the end screen; **not** part of win/lose.
- **Lose:** tower reaches **0** at any moment (resolution stops immediately; remaining beats are
  not played).
- **Win:** reach `t ≥ 90 000` with tower > 0 after the last beat of act 3 resolves.
- **End:** `phase: 'end'`, `outcome(state)` returns `'won'` / `'lost'` / `'running'`.
- **Edge cases:** `tick` with `dtMs ≤ 0` is a no-op; `tap` outside `run` is a no-op; second tap
  by the same player in one beat is ignored; `tick` may skip multiple beats at once (resolves
  them in order with no taps). Deterministic: all time comes from `tick(t)` / `tap(..., atMs)`.

## 3. Reducer — `src/lib/minigames/stack.ts` (pure, no DOM, no storage)

```ts
export type StackPhase = 'intro' | 'run' | 'end';
export type Seat = 'a' | 'b';
export interface BeatResult { index: number; aIn: boolean; bIn: boolean; together: boolean; delta: number; /* applied change after clamping */ }
export interface StackState {
  phase: StackPhase;
  t: number;                 // ms since run start (0 during intro; clamped to 90000 at end)
  actIndex: 0 | 1 | 2;
  beatIndex: number;         // next beat to resolve in the current act
  tower: number;             // 0..12
  maxTower: number;
  taps: { a: number | null; b: number | null }; // offsets (ms) from the current beat's target
  togetherStreak: number;
  bestTogether: number;
  beats: BeatResult[];
  outcome: 'running' | 'won' | 'lost';
}
export const STACK_GOAL_MS = 90_000;
export const STACK_START_TOWER = 8;
export const STACK_MAX_TOWER = 12;
export const STACK_ACTS = [
  { startMs: 0,     endMs: 30_000, intervalMs: 750, toleranceMs: 120, penalty: 1 },
  { startMs: 30_000, endMs: 60_000, intervalMs: 577, toleranceMs: 90,  penalty: 2 },
  { startMs: 60_000, endMs: 90_000, intervalMs: 469, toleranceMs: 60,  penalty: 3 },
] as const;
export function initStack(seed = 0): StackState;      // intro; deterministic seed kept for parity with other games
export function beginStack(state: StackState): StackState; // -> run, t=0, act 0, beat 0, tower=8
export function tap(state: StackState, seat: Seat, atMs: number): StackState; // stores offset to current beat target
export function tick(state: StackState, dtMs: number): StackState; // advances t; resolves beats/acts; may end run
export function outcome(state: StackState): 'running' | 'won' | 'lost';
export function closingLine(state: StackState): string; // e.g. "The tower stood 9 high — best together streak 6."
```

`tap(state, seat, atMs)` takes an **absolute** `atMs` (ms since run start) and internally converts
to the beat offset, so the UI can simply call `tap(s, 'a', state.t)` on pointer/keyboard. The UI is
responsible for ticking the clock (one `requestAnimationFrame` loop calling `tick(s, dt)`). No
randomness is needed; `seed` exists only so `initStack` matches the signature style of the other
minigames.

`closingLine` templates:
- win: `The tower stood {tower} high — best together streak {best}.`
- lose: `The tower fell in act {act} — best together streak {best}.`
(never a verdict word; the verdict lives in `stack-outcome`)

## 4. UI — `src/components/minigames/Stack.svelte`

Layout for 360×780 portrait: top bar (Back `stack-exit`, title), `<h1>Stack</h1>` on intro; act
heading during run; centered tower meter; beat cue; two large tap buttons (A left / B right);
status line; end panel.

| phase | data-testid | elements |
|---|---|---|
| intro | `stack` (`data-phase="intro"`), `stack-intro` | `<h1>Stack</h1>`, goal line (`Keep the tower standing for 90 seconds. Tap the beat — together earns a bonus.`), `stack-begin` button |
| run | `stack-run`, `stack-act` (`<h2>` `Act 1 of 3`), `stack-tower` (`role="progressbar"` `aria-valuemin="0"` `aria-valuemax="12"` `aria-valuenow={tower}`), `stack-tower-level`, `stack-beat` (`Beat 4`), buttons `stack-tap-a` / `stack-tap-b` (real `<button type="button">`, ≥44px), `stack-feedback` (`role="status" aria-live="polite"`, e.g. `together +3`, `miss −2`, `+1`) | tower meter + tap buttons |
| end | `stack-end`, `stack-outcome` (`<h2>` `You kept it standing` / `The tower fell`), `stack-goal-line` (`tower {tower} of {maxTower}`), `stack-best`, `stack-again` (`Again` → `beginStack`, back **in play**), `stack-exit` (`Back` → onclose) | end panel |

- **a11y:** real buttons for taps; `stack-tower` progressbar; `stack-feedback` polite live region;
  `stack-outcome` is a heading; text ≥ 12px; focus rings come from the global `:focus-visible` rule.
- **reduced motion:** when `prefers-reduced-motion: reduce`, no pulse/scale transitions on the
  meter or beat ring — the meter updates instantly and the beat cue is a static highlight; the
  reducer/logic is unchanged.
- **leave:** `stack-exit` available in every phase (`onclose`), matching the other minigames.
- **house rules:** all colours from `app.css` tokens (no raw hex/rgba in the component); no
  intervals left running after unmount (clear the rAF/timer on destroy).

## 5. Wiring checklist

| file | change |
|---|---|
| `src/lib/minigames/stack.ts` | create reducer (above) |
| `src/components/minigames/Stack.svelte` | create component (above) |
| `content/games.json` | remove `slow-dance` and `in-sync` entries; add `stack`: `{ "id":"stack","name":"Stack","group":"togetherness","kind":"minigame","players":2,"seconds":90, "intro":"Two players, one tower. Tap the beat together and keep it standing for ninety seconds.", "warm":"Steady hands.", ... }` (match existing minigame entry shape) |
| `src/lib/closer.ts` | add `'stack'` wherever minigame ids are listed (`GAME_IDS` / kind map — follow `trade`/`hot-cold`) |
| `src/App.svelte` | route `kind === 'minigame'` id `stack` to `Stack.svelte` (follow the `trade`/`hot-cold` branch) |
| `docs/minigames.md` | row 6 Stack → SHIPPED; update the "six games" tail to seven; add Stack to status table with test counts |
| `docs/counts-registry.json` | regenerate via `npm run counts` (game/test counts change) |
| tests | any test asserting 12 games or listing `slow-dance`/`in-sync` ids must be updated (grep `slow-dance`, `in-sync`, games length 12) |

## 6. Test plan

**Unit — `tests/stack.test.mjs` (~34 assertions, node:test style like `trade.test.mjs`):**
1. `initStack()` → phase `intro`, tower 8, t 0, actIndex 0, beatIndex 0.
2. `tap` on intro is a no-op.
3. `beginStack` → phase `run`, t 0, tower 8, beats [].
4. `tap(s,'a',750)` stores offset 0 for beat 0; second `tap(s,'a',760)` same beat ignored.
5. `tap` after act boundary assigns to the correct act's beat.
6. Early tap (offset < −tol) counts as miss for that beat.
7. `tick(s, 750+120+1)` resolves beat 0 with no taps: tower 8−1 = 7, act 1 penalty 1.
8. Both in tolerance → tower +3 (cap 12 respected: from 11 → 12).
9. One in tolerance → +1, no penalty.
10. Both out of tolerance → tower −penalty.
11. Together streak increments on together beats, resets on any non-together beat; best keeps max.
12. `tick` over multiple beats resolves each in order.
13. Act rollover: after 30 000 ms actIndex 1, interval 577, tolerance 90, penalty 2.
14. Act rollover at 60 000 ms → actIndex 2, interval 469, tolerance 60, penalty 3.
15. Tower carries across acts.
16. Tower floors at 0; a penalty that would go below 0 leaves 0 and sets outcome `lost`.
17. Hitting 0 mid-run freezes (further `tick`s are no-ops, outcome stays `lost`).
18. Reaching 90 000 with tower > 0 → outcome `won`, further ticks no-op.
19. `outcome` is `running` before end with tower > 0.
20. `tick` with dt ≤ 0 is a no-op.
21. Same tap/tick sequence twice → identical state (determinism).
22. `tap` before tolerance window of next beat is early (miss) and does not credit the beat.
23. Beat count per act: act 1 = 39 beats, act 2 = 51, act 3 = 63 (targets < act end).
24. Cap at 12 never exceeded.
25. `closingLine` includes tower and best (won/lost templates).
26. `maxTower` tracks highest tower reached.
27–34. Direct branch checks: each tolerance boundary (±tol exactly = in, ±tol+1 = out), penalty
        values per act, last-beat-before-end handling, `beginStack` after end resets cleanly.

**Journey — `tests/stack.journey.mjs` (with preview; follow `trade.journey.mjs`):**
- hub lists Stack → open → intro has `<h1>Stack</h1>` → `stack-begin` → `run`.
- tap A/B on beat (drive via `stack-tap-a/b`; loop with page.waitForTimeout aligned to interval)
  → tower changes and `stack-feedback` announces `+1/+3/miss`.
- lose path: no taps → tower falls → `stack-end` outcome + goal line + best.
- win path (or shortened deterministic path if timing makes 90 s too slow for CI — cap by
  clicking in tolerance on every beat for 90 s; if too slow, mark separate slow journey) →
  `stack-end`, outcome, `stack-best`.
- `stack-again` returns to `run` (in play, phase run, tower 8); `stack-exit` → hub.
- a11y checks: `stack-tower` has role progressbar + aria-valuenow matching text; `stack-feedback`
  has role=status; text sizes ≥ 12px; no page errors.

## 7. Implementation slices

1. **S1 — reducer + unit tests** (pure, ~1 file + 1 test): the scoring table in §2, tests 1–34.
2. **S2 — component shell**: phases/testids/buttons/a11y/reduced-motion + rAF tick loop; manual play.
3. **S3 — wiring**: games.json swap, closer.ts, App.svelte, docs/minigames.md, counts regen.
4. **S4 — journey**: `tests/stack.journey.mjs`, a11y/journey pass, frame-audit addition.

## 8. Risks

- Timing logic off-by-one at window edges → unit tests pin exact ±tol boundaries.
- rAF throttling in background tabs drifts `t`; use elapsed-clock deltas and consider capping dt
  (e.g. ≤ 250 ms per tick) — document if done.
- 90 s journey runtime in CI → keep the journey quick by testing lose path + a shorter
  deterministic win path via injected ticks if the component allows a test hook (follow existing
  patterns; do not add production-only backdoors).
- games.json roster swap (2→1) may break tests hardcoding 12 games — grep before wiring.

## 9. Open owner questions (defaults chosen above)
1. Tower start/max (**default 8 / 12**) — tune for feel.
2. Miss penalty per act (**default −1 / −2 / −3**) and whether both-missed is once per beat (yes).
3. Together bonus **+1** on top of two taps (default yes).
4. Closing lines wording (defaults in §3) — owner can reword.
