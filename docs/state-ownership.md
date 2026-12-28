# State ownership

Who is allowed to write the night. Measured at `ae9e5cf` (2026-11-26); the rule came out of task #343,
which existed because six flows mutated `night` directly while the reducer existed to own them.

## The rule

| layer | owns | notes |
|---|---|---|
| **`src/lib/reducer.ts`** | every night **transition** | draws, skips, tokens, release, resume, games, end |
| **`App.svelte` `dispatch()`** | applying the reducer's result | mirrors the new night/fields into local state |
| **`persistNight()`** | **serialization** | writes the live state to localStorage; not a transition |
| **hydration** (`resume` loading a saved night) | seeding state from storage | also not a transition, but see the caveat below |

A transition is something that changes the night as a *consequence of the couple playing*. Reading
what was already saved, or writing to disk, is not.

## `dispatch()` IS VOID — never assign it

```js
// WRONG — dispatch returns nothing; this throws AFTER the state was already applied
const next = dispatch({ type: 'RELEASE_SPEND' });
night.release = next.night.release;

// RIGHT — dispatch mirrors the night itself; read it afterwards
dispatch({ type: 'RELEASE_SPEND' });
night.release = night.release; // or just use night.release where needed
```

This is not hypothetical. The wrong form shipped briefly on 2026-11-26: the spend **persisted**
(state applied by dispatch), `releaseUsed` stayed null, and the celebration silently lost its
`release-line`. Every state assertion passed; only `release.journey` caught it, on the celebration
copy. `tests/release-reducer.test.mjs` now asserts `= dispatch(` never appears in `App.svelte`, and that
check is mutation-proven (inject one assignment → FAIL → restore → PASS).

## What is reducer-owned today

`NEXT`, `SKIP`, `COMMAND`, `SOFTEN`, `RETIRE`, `RESUME` (token/turn/release triple), `START_NIGHT`,
`PTP_NEXT`, `PTP_DONE` (App `privateDone` dispatches it), `PTP_EXIT`, `END`, `RELEASE_SPEND`,
`RELEASE_GIFT`, plus the whole games layer (`SHOOT_*`, `CLOSER_*`,
`WHEEL_*`, `HOME`, `SET_STAGE_MODE`).

## What still writes `night` directly

| function | fields | verdict |
|---|---|---|
| `dispatch` | 16 | **correct** — this IS the mirror of the reducer's result |
| `persistNight` | 11 | **correct** — serialization |
| `begin` | 14 | **transition** — night creation from the setup choices; `START_NIGHT` exists but expects the state pre-reset, so `begin` writes the setup fields first. The honest fix is for the event to carry them. |
| `resume` | 8 | **hydration** — restoring `seen`/`loveCounts`/`drawIndex`/`lastBombIndex`/ceiling. Legitimate as hydration, but the reducer now owns the token/turn/release triple, so this function is half one and half the other: the split is the smell, not the writes. |
| `privateDone` | 0 | **reducer-owned** — dispatches `PTP_DONE` (night-lifecycle; App `onDone={privateDone}`); no direct night writes. |
| `nextPrivate` | 0 | **dispatcher** — `dispatch({ type: 'PTP_NEXT' })` only (night-lifecycle:131); the seeded private deal is reducer truth (#467). |

`finishPrivate` no longer exists (the private deal, its seed handling and the safeword hold moved
into the reducer, `dealPrivateCard` reducer.ts:153). The only interactive hold left is the
level>=7 safeword gate: the drawn card is HELD in `night.gatedCard` / `night.gatedFrom` by the
reducer and released by `SET_SAFEWORD` / `GATE_STAY_UNDER` / `GATE_ABANDON` (reducer.ts:113-172,
486-506) — no direct writes.

## Migrating a flow (the recipe that worked four times)

1. Add or find the event in the `Event` union (`src/lib/machine.ts`). **Check whether it is declared
   but unimplemented** — `RELEASE_SPEND`/`RELEASE_GIFT` had been declared for months with no reducer
   case and no dispatcher.
2. Implement the case in the reducer: guard the precondition (`if (screen.type !== 'play') return state`,
   `if (!held) return state`), return a **new** state, never mutate.
3. Replace the App-side writes with `dispatch({ type })` and read `night.*` afterwards. Do not assign
   the return value.
4. Test three things: the new behaviour, the **no-op guards**, and the **absence** of the old writes
   (`!app.includes("night.tokens =")`). The absence assertion is what stops the debt returning.
5. Gate: `npm test`, `npm run build`, then the relevant journey and the full suite.

## Why absence assertions

Every migration so far has been re-broken at least once during development, and twice the re-break was
silent — the state applied, one consumer read a stale value, and only a journey noticed. An assertion
that the old code is *gone* is cheap; discovering it came back is not.
