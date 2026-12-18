# Stack — alternating taps, shared tower, timing

**Replaces:** `slow-dance` + `in-sync` (group: togetherness)  
**Players:** 2, one device  
**Duration:** 90 seconds  
**Kind:** minigame

## Why it replaces slow-dance + in-sync

`slow-dance` (90 s, "A soft pulse sets the sway. Hold each other and move at 60 BPM.") is a single-player timing game with no decision space and no hidden state — the player simply holds a beat. `in-sync` (30 s, "Both phones show a shared 3-2-1 countdown. Tap when you feel the moment.") is two‑player but uses separate devices and has no shared state either — each phone counts independently.

**Stack** gives both games a shared mechanic: two players, one device, alternating taps on a **shared tower**. The tower is the decision space — each successful tap builds it, each miss erodes it. The tension of *whose turn it is* and *whether the tower holds* creates the game. Timing windows narrow across three acts, so the pressure escalates just as in `slow-dance`, but now the pair must coordinate across turns.

## Exact rules

**Run structure** — three acts, each 30 s. The timer runs shared across the whole run; taps from any act draw from the same tower budget.

| Act | Duration | BPM (click interval) | Tolerance (ms) | Tower start | Tower penalty for miss |
|---|---|---|---|---|---|
| 1 | 30 s | 80 BPMSteady (750 ms) | ±120 ms | 10 levels | –1 level |
| 2 | 30 s | 104 BPMPush (577 ms) | ±90 ms | 10 levels | –2 levels |
| 3 | 30 s | 128 BPMHold on (469 ms) | ±60 ms | 10 levels | –3 levels |

**Goal:** Keep the tower from reaching 0 levels across all three acts. If the tower survives to the end of act 3, the pair **wins**. If it hits 0, they **lose**.

**Tap flow:**

1. **Act begins.** A beat click sounds. The tower shows its current level (10 at start of act).
2. **Player A taps.** Tap is recorded against the current beat’s click. If within tolerance, the tower gains **+1 level**. If outside tolerance, the tower loses the act’s penalty.
3. **Player B taps.** Same rule, same beat. The tower accumulates gains/losses from both players.
4. **Beat resolves.** If both tapped within tolerance on the same beat, a **"together"** bonus of +1 level is awarded (stacking is capped at the act’s start level + 2).
5. **Next beat.** The interval follows the act’s BPM. The process repeats until 30 s elapse.
6. **Act ends.** The tower level carries over to the next act (un-capped at 10, but cannot exceed the start level of the next act + 2).

**Missed / early tap behavior:**
- A tap outside the tolerance window is a **miss**: the tower loses the act’s penalty count, and no gain is awarded.
- A tap **early** (before the click) is recorded but counts as a miss unless it falls within the tolerance window relative to the upcoming click.
- Two consecutive misses by the **same player** do not immediately end the game, but the tower level is decremented accordingly.
- If the tower reaches 0 at any point, the game immediately transitions to the **lose** state — remaining beats are not played.

**Edge cases:**
- If a player fails to tap before the beat expires, their tap is recorded as `null` for that beat — no gain, no extra penalty beyond the normal miss rule.
- The tower cannot go below 0; if a penalty would take it below 0, it stays at 0 and the game ends in a loss.
- Deterministic: the reducer receives timestamps **passed in** from the caller; `Date.now()` is never used inside the reducer. Seeded replay is supported by passing a deterministic time series.

## Reducer design

**State shape** (pure, no DOM, no storage):

```typescript
export interface TowerLevel {
  act: 1 | 2 | 3;
  levels: number; // 0–10, carries across acts, capped at start-of-act+2
}

export interface BeatRecord {
  index: number;
  aTapMs: number | null;   // time of player A's tap relative to act start
  bTapMs: number | null;   // time of player B's tap relative to act start
  aInTolerance: boolean;
  bInTolerance: boolean;
  togetherBonus: boolean;
}

export interface StackState {
  phase: 'intro' | 'run' | 'result';
  t: number; // ms since run start, passed in from caller
  actIndex: 0 | 1 | 2; // which act we're in (0=act1, 1=act2, 2=act3)
  actStartT: number; // ms when current act began
  tower: number; // current level (0–10)
  beats: BeatRecord[];
  streak: number; // consecutive beats with together bonus
  best: number; // best streak so far
  missedThisAct: number; // for the "two consecutive misses" tracking
  won: boolean;
  lost: boolean;
}
```

**Exported helpers** (all pure — no $state, no DOM):

| Helper | Signature | Description |
|---|---|---|
| `initStack()` | → `StackState` | Reset state to intro, tower=10, actIndex=0 |
| `beginStack(state)` | → `StackState` | Transition to `'run'`, set actStartT, reset beats |
| `tap(state, player: 'a' | 'b', at: number)` | → `StackState` | Record a tap at `at` ms since act start; returns new state |
| `resolveBeat(state)` | → `StackState` | Judge the current beat, update tower, streak, best, missedThisAct; advance to next beat or end act |
| `tick(state, dtMs: number)` | → `StackState` | Advance `t` by `dtMs`, resolve any beats whose click has passed, advance act or end run |
| `outcome(state)` | → `'win' \| 'lose' \| 'running'` | Return result after the run ends |
| `closingLine(state)` | → `string` | A peak‑end line, never a verdict — e.g. `"The tower stood at 3 levels."` |

**Scoring / win-lose:**
- **Win:** `t >= 90000` (90 s total) **and** `tower > 0` after the final beat of act 3.
- **Lose:** `tower === 0` at any point, or `t >= 90000` with `tower === 0`.
- **Best streak:** the longest consecutive beat run where `togetherBonus` was true; displayed in the closing line.

## UI / a11y

**Layout concept** — 360 × 780 px portrait. Centered tower meter at top, beat indicator below, tap zones for player A (left) and player B (right).

**Phases and data-testids:**

| Phase | data-testid | UI |
|---|---|---|
| `intro` | `stack-intro` | `<h1>Stack</h1>` `<p>` alternating taps keep the tower standing. 3 acts, 30 s each. tap together for bonus.`</p>` `<button data-testid="stack-begin">Begin</button>` |
| `run` | `stack-run` | `<h2 data-testid="stack-act">Act 1 of 3</h2>` `<div data-testid="stack-tower" role="progressbar" aria-valuemin="0" aria-valuemax="10" aria-valuenow={tower}>` `<span data-testid="stack-tower-level">{tower}</span>` `<p data-testid="stack-beat">Beat {beatIndex + 1} of {totalBeats}</p>` `<div data-testid="stack-tap-a" role="button" tabindex="0" aria-label="Player A tap (left)">` `<div data-testid="stack-tap-b" role="button" tabindex="0" aria-label="Player B tap (right)">` |
| `result` | `stack-result` | `<p data-testid="stack-outcome">{outcome}</p>` `<p data-testid="stack-best">{best} together streak</p>` `<button data-testid="stack-again" onclick={again}>Again</button>` `<button data-testid="stack-exit" onclick={exit}>Back</button>` |

**Accessibility:**
- `role=status` `aria-live="polite"` region announcing phase changes and tower updates.
- **12px text floor** — no element uses font-size below 12 px (enforced by the style sheet).
- **Reduced motion:** if `prefers-reduced-motion` is set, the tower level animates instantly (no smooth transition); beat intervals are still played but without the contracting-ring effect.
- **Touch + keyboard:** tap zones are min 44 × 44 px. Keyboard (Enter/Space) triggers the tap for the active player. Focus moves A → B across beats.

## Test plan

### Unit assertions (~35)

1. `initStack()` returns state with `phase: 'intro'`, `tower: 10`, `actIndex: 0`, `t: 0`, `beats: []`.
2. `beginStack(initStack())` transitions to `phase: 'run'`, sets `actIndex: 0`, `actStartT: 0`.
3. `tap(state, 'a', 100)` records `aTapMs: 100`, `bTapMs: null`, in `run` phase; ignores if `phase !== 'run'`.
4. `tap(state, 'b', 200)` records `bTapMs: 200`, marks beat for resolution.
5. `resolveBeat(state)` with both taps in tolerance → `tower: 11` → clamped to `10`, `streak: 1`, `best: 1`, `missedThisAct: 0`.
6. `resolveBeat(state)` with player A outside tolerance → `tower: 9` (penalty 1), `missedThisAct: 1`, `streak: 0`.
7. `resolveBeat(state)` with both outside tolerance → `tower: 8` (penalty 2), `missedThisAct: 2`.
8. `resolveBeat(state)` with two consecutive misses → `missedThisAct: 2`; a third tap resets it to 0.
9. `tick(state, 750)` in act 1 advances one beat at 80 BPM; `tick(state, 577)` in act 2 at 104 BPM.
10. `tick(state, 469)` in act 3 at 128 BPM advances one beat.
11. After 30 s of act 1 (`tick` cumulative 9000 ms), `actIndex` advances to 1, tower carries over.
12. `outcome(state)` with `tower > 0` after act 3 → `'win'`.
13. `outcome(state)` with `tower === 0` after act 3 → `'lose'`.
14. `closingLine(state)` with `best: 5` → `"The best streak was 5 together."`.
15. `closingLine(state)` with `best: 0` → `"You never landed a together. Which one of you was early?"`.
16. `tap` outside tolerance with `phase: 'intro'` → no state change (no-op).
17. Tower cannot go below 0: penalty when `tower: 1` reduces to `0`; game ends in loss on next `outcome` check.
18. Deterministic replay: same seed of timestamps produces identical state sequence.
19. `tick` with `dtMs = 0` returns state unchanged.
20. `tick` with negative `dtMs` clamps `t` to `max(0, t + dtMs)`.
21. `tap` when `taps[player]` already recorded for current beat → no-op (one tap per player per beat).
22. `resolveBeat` when no taps recorded → `tower` unchanged, `missedThisAct` incremented.
23. Together bonus +1 when both in tolerance on same beat, capped at `startLevel + 2` for the act.
24. Act 2 start: tower level carries from act 1, cannot exceed `carryover + 2` at start of act 2.
25. Act 3 start: same carryover rule, with act 2's level.
26. `pushWindow` / push mechanic not used in Stack (kept simple: only tap/tollerance/resolve).
27. `beatIndex` wraps after totalBeats limit (e.g., 12 beats per act × 3 acts = 36 max).
28. `best` is `Math.max(prevBest, newStreak)` after each beat.
29. `missedThisAct` resets to 0 on a successful together beat.
30. Single-player edge: `tap(state, 'a', ...)` with no player B tap still resolves the beat with B's data as `null`.
31. `outcome` returning `'running'` when `t < 90000` and `tower > 0`.
32. `outcome` returning `'lose'` when tower hits 0 mid-act (remaining ticks are no-ops).
33. `outcome` returning `'lose'` when `t >= 90000` and `tower === 0`.
34. Data-testid `stack-tower` always has `aria-valuenow` matching the current `tower` value.
35. Keyboard `Enter` on player A's zone triggers `tap(state, 'a', ...)` same as pointer down.

### Journey checks (full run)

36. **Full run to end:** Starting from intro, tapping in tolerance across all beats through 90 s → outcome `'win'`, closing line shows best streak.
37. **Again → back in play:** From result, pressing Again returns to intro, state resets via `initStack()`.
38. **Exit:** From result, pressing Exit returns to the games hub; no hidden-state leak (state is not persisted beyond the session).
39. **Reduced motion:** With `prefers-reduced-motion`, tower level updates instantly; animation frames are suppressed but logic unchanged.
40. **Two consecutive misses by same player:** After two misses, `missedThisAct: 2`; a successful together beat resets it to 0.

## Wiring checklist

| File | Action |
|---|---|
| `src/lib/minigames/stack.ts` | Create — reducer, types, exported helpers (init/begin/tap/resolve/tick/outcome/closingLine) |
| `src/components/minigames/Stack.svelte` | Create — intro/run/result phases, data-testids, h1/h2 headings, role=status aria-live, 12px text floor, reduced-motion fallback, touch + keyboard |
| `content/games.json` | Add `stack` entry: `kind: "minigame"`, `group: "togetherness"`, `players: 2`, `seconds: 90`, intro/warm lines matching spec |
| `src/lib/closer.ts` | Add `'stack'` to `GAME_IDS` array; the registry derivation will pick it up from games.json |
| `src/lib/closer.ts GAME_LIST` | No manual edit needed — derived from games.json on import |
| `App.svelte` (branch) | Wire `stack` kind so the games hub renders `Stack.svelte` instead of the prompt runner |
| `docs/minigames.md` | Add Stack row to the status table (replace slow-dance + in-sync entries) |
| `docs/counts-registry.json` | Regen via `scripts/count-registry.mjs` after games.json edit |

## Implementation slices (3–5, in order)

1. **Slice 1 — Core reducer.** `stack.ts` with `initStack`, `beginStack`, `tap`, `resolveBeat`, `tick`, `outcome`, `closingLine`. Unit tests pass (assertions 1–35).
2. **Slice 2 — UI shell.** `Stack.svelte` with intro/run/result phases, tower meter, data-testids, basic a11y (role=status, 12px floor). Manual play-through: taps record, tower changes, acts advance.
3. **Slice 3 — Timing & acts.** BPM-driven beat clock (80 → 104 → 128 bpm), three 30 s acts, tower carryover, win/lose detection. End-to-end: full 90 s run produces win or loss.
4. **Slice 4 — a11y & edge cases.** `prefers-reduced-motion` fallback, keyboard support (Enter/Space), 44 px tap zones, reduced-motion animation suppression, tower-0 immediate stop.
5. **Slice 5 — Integration.** Add `stack` to `content/games.json`, add to `GAME_IDS`, wire in `App.svelte`, regenerate counts registry, update `docs/minigames.md`.

## Top risks

- **Timing drift:** BPM‑driven intervals must be deterministic and match the spec exactly; a off‑by‑1 ms tolerance shift changes win/lose outcomes.
- **Tower carryover logic:** carryover + 2 capping is easy to mis‑specify at act boundaries; wrong capping makes the game too easy or too hard.
- **Together bonus stacking:** the "both in tolerance on same beat" check must not double‑count if taps are recorded slightly offset; the reducer must use the *same* beat's tolerance window.
- **Reduced‑motion interaction:** suppressing CSS transitions does not break the reducer, but if the UI relies on visual cues for tolerance, the a11y fallback must still convey the result.
- **Touch vs keyboard parity:** ensuring Enter/Space on a player's zone produces the same reducer state as a pointer tap.

## Open questions (≤4, for owner)

1. **Tower start level:** should all acts start at 10, or should the first act begin at a lower level to make the game more approachable? *(owner to decide)*
2. **Together bonus cap:** the cap is `startLevel + 2` per act — should the `+2` be a fixed constant or scale with the act (e.g., `+1` act 1, `+2` act 2, `+3` act 3)? *(owner to decide)*
3. **Total beat count per act:** 12 beats at 80 BPM fits ~30 s (12 × 750 ms = 9 s + inter-beat gaps). Should the beat count be fixed or variable to fill exactly 30 s? *(owner to decide)*
4. **Closing line phrasing:** should the closing line name the final tower level, the best streak, or both? The template says "never a verdict", but the exact format is design‑level. *(owner to decide)*

---

**File location:** `docs/stack-minigame-spec.md` (260 lines)  
**Commit:** `git add docs/stack-minigame-spec.md && git commit -m "docs(games): Stack minigame implementation spec"`