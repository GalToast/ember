# A Life content report — CONTENT0 #33

**Ticket:** grow A Life content depth (EVENTS 60 -> 100)
**Branch:** t/alife-content-20261218 (from origin/ci/journey-gate 02eefd9)
**File changed:** src/lib/minigames/life.ts only (plus the count assertions in tests/life.test.mjs)
**Rule respected:** existing 60 events untouched; no other files touched; no full npm test run.

## What was added

40 new events, appended as a new "the forty new" section in EVENTS, 8 per stage so every stage stays balanced at 20 chapters:

| stage | before | added | now |
|-------|--------|-------|-----|
| together (under 30) | 12 | 8 | 20 |
| building (30s) | 12 | 8 | 20 |
| family (40s) | 12 | 8 | 20 |
| midlife (50s) | 12 | 8 | 20 |
| later (60+) | 12 | 8 | 20 |
| **total** | **60** | **40** | **100** |

New ids follow the existing kebab-case convention and are all unique (verified: 100 ids, 100 unique).

## Stage-specific textures included

- a first flat / moving in: `first-key` ("A flat with both your names on the lease, for the first time.") — `move-in` already covered this in the original deck.
- a diagnosis / health scare: `health-turn` (later), `health-watch` (midlife) — original deck already had `health-scare` and `health`.
- a parent's funeral: `parents-funeral` (later, family).
- a grandchild: `grandchild-birth` (later, family) — original deck already had `grandchild-care`.
- career rupture: `career-ends` (midlife, work).
- a quiet ordinary Tuesday: `ordinary-tuesday` (together), `quiet-tuesday-later` (later).
- a repair after conflict: `repair-after` (midlife, time).

## Voice and shape

- Imperative second person 'you' / couple plural, short sentences, grounded and warm, no melodrama — matching docs/a-life-tone.md and existing event voice.
- Every event keeps the LifeEvent schema: id, stage, category, text, options: [Option, Option].
- Every option has label, style, and effects; every effect magnitude is within +/-3; every text is under 120 characters (the constraints already asserted by tests/life.test.mjs).
- Deterministic seeded behavior untouched: `eventFor` / `stageOf` / AGES unchanged; no existing event text or id modified.

## Sample new texts

1. `first-key` (together/home): "A flat with both your names on the lease, for the first time."
2. `ordinary-tuesday` (together/time): "A Tuesday with nothing on it, and the evening is yours."
3. `career-ends` (midlife/work): "The job ends on a Tuesday, and there is no one to tell but each other."
4. `repair-after` (midlife/time): "The row is over, and something between you still needs fixing."
5. `parents-funeral` (later/family): "A parent dies, and there is a funeral to arrange between you."

## Commands and results

```
node --experimental-strip-types --no-warnings tests/life.test.mjs
-> 78 passed, 0 failed
```
(Includes new assertions: EVENTS.length === 100, unique ids, non-empty text, >=2 valid choices per event, 20 chapters per stage, and spot checks that the named texture ids are in the deck.)

```
node scripts/check-types.mjs
-> [check-types] PASS: no new type/svelte diagnostics.
```

```
node node_modules/vite/bin/vite.js build
-> ✓ built in 7.48s (rc 0; pre-existing chunk-size warnings only)
```

## Commit

Plain git commit on branch t/alife-content-20261218, LF line endings, no other branches or worktrees touched.

**GOAL: MET** — EVENTS is now 100 chapters with balanced stage coverage, all required textures added, tests/types/build all green.
