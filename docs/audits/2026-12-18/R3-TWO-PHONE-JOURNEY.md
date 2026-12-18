# R3 — two-phone browser journey into CI discovery (#4) — 2026-12-18

Ticket R3: bring a real two-phone browser journey into CI discovery (top-level
`tests/*.journey.mjs`). The two-phone net journeys (`trade-two-phones.journey.mjs`,
`blind-draw-two-phones.journey.mjs`, `two-phones.journey.mjs`, …) run only under
`npm run qa:rooms` with an explicit hand-passed list; this ticket moves the same class of
end-to-end proof to the auto-discovered top-level suite, which lands in a CI shard via
`npm run test:journeys -- --shard=N/4`.

## What shipped

**New file: `tests/two-phone-rooms.journey.mjs`** (top-level, auto-discovered).

Flow (two isolated browser contexts — two devices, two identities, separate localStorage —
over a real room store and a build with `VITE_ROOMS_URL` pointing at it):

1. Boot both phones to the hub (`?nodemo&staticDev=1` → splash → `games-open`).
2. Phone A creates a Trade room **through the hub** (`rooms-new` → `rooms-new-trade`);
   the room opens in the veil, `trade-room` mounts.
3. Phone B joins with the four letters through the hub (`rooms-code` fill + `rooms-join`);
   the same room opens on B.
4. Play all **three** rounds to the end state on **both** phones:
   - both phones rank in the default order (`trade-room-rank-done`), take the same top prompt
     (`trade-room-pick-<id>`), publish (`trade-room-publish`; the first revealer is A on
     rounds 1/3, B on round 2), and the page turns (`trade-room-next`).
   - Every transition is a state-based `waitForFunction` on `data-phase`/`data-round`; no
     sleeps, no fixed timers.
5. At the end panel: assert `trade-room-end` on both phones, equal verdicts
   ("You did it" — each phone banks 24 against the goal of 16), equal banked totals in the
   goal line, equal room code, and all three rounds shown as `agreed` in both histories.
6. Click **Again** on phone A; assert **the SAME room code** resets to a fresh round
   **for both phones**: `data-phase="rank"`, `data-round="0"`, code match, end panel gone,
   no `agreed` rows leaked in from the old run.
7. Click **Back** on both phones; assert both return to the hub with no room mounted and no
   page/console errors in either phone.

The run is deterministic (both phones rank identically and pick identically → every round is
agreed: +8 per round for both seats, 24 total, win) and bounded: measured ~19 s
(~22 s through the full `run-journeys.mjs` entry point).

## Assertions

26 checks (ok / fail printed inline). Headlines:

- room created via UI, code `^[A-Z2-9]{4}$`, Trade surface mounted, Round 1 `rank` on both.
- per round: both phones settle `resolved` with the same room code.
- end state: both phones in `end`, "You did it" on both, "banked 24 of 16" on both,
  history rows r1/r2/r3 all `agreed` on both.
- reset: same code, `rank`/`0` on both, no end panel, no leaked `agreed` history.
- exit: both phones back at the hub, zero console/page errors.

## Commands and results (local, 2026-12-18)

- Isolated store: `ROOM_PORT=8895 ROOM_STORE=C:/tmp/r3-rooms node --experimental-strip-types --no-warnings server/rooms.mjs` (pid 45252) — answering on :8895.
- Build: `VITE_ROOMS_URL=http://127.0.0.1:8895 node node_modules/vite/bin/vite.js build` — rc0, chunks emitted.
- Preview: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4238 --strictPort` (pid 42228) — responding on :4238.
- Journey (three consecutive runs + one timed run + one through `run-journeys.mjs --only=two-phone-rooms`):
  `BASE=http://127.0.0.1:4238 ROOMS_URL=http://127.0.0.1:8895 timeout 90 node tests/two-phone-rooms.journey.mjs`
  → **TWO PHONE ROOMS JOURNEY PASS (26 ok, 0 fail)**, all four runs green (~19 s each).
- Cleanup: both exact pids stopped; :8895 and :4238 confirmed closed.

## Residual risk

- **CI shard placement / counts-registry drift.** The suite is auto-discovered
  (`readdirSync(tests/*.journey.mjs)`), so it lands in one of the four CI shards automatically
  — but `docs/counts-registry.json` still pins `tests.journey: 63` and
  `tests/journey-orphan-guard.test.mjs` asserts disk === registry. Adding this suite without
  regenerating the registry makes that unit test fail locally and in the gates job.
  The ticket forbids touching counts/STATUS/root md, so the registry was left alone —
  **the counts regeneration (`node scripts/count-registry.mjs --write`) is a required follow-up
  after this lands** (it is exactly one command and touches only the generated file).
- **CI timeouts.** The whole journey runs ~19 s locally; per-suite budget in CI is 300 s
  (`JOURNEY_TIMEOUT_MS`), so headroom is ample. The store is started by the journeys job on
  :8891 before the preview (same contract as `qa:rooms`), and the suite defaults
  `BASE=http://127.0.0.1:4173` / `ROOMS_URL=http://127.0.0.1:8891` to match.
- **Flakiness surface.** Boot and SSE propagation are the classic two-phone failure points.
  Three consecutive local runs (plus a fourth via the runner) were green; state-based waits
  with 20 s budgets are used throughout, so a slow CI runner has generous headroom. If a
  future shard ever times out, the first suspicion should be SSE delivery, not the product.
- **`qa:rooms` does not include this suite** — the rooms job's explicit hand-passed list is
  unchanged (it tests different flows). This suite is deliberately top-level and is run by the
  shards; duplicating it into `rooms-qa.mjs` was not done.
- **No src changes** were needed — the R2 reset protocol (`Again` → `reset` event → fresh
  round on both phones) already worked end to end; the journey only had to drive it.
- The local build used the direct vite invocation, so `dist/.build-info.json` was not
  stamped (the `npm run build` postbuild path was not run). CI uses `npm run build` and stamps
  it, so no CI impact.

## Net journeys (out of the ticket's edit scope)

`tests/net/trade-two-phones.journey.mjs` and others were not edited. They already cover the
1-round, toy-ranked Trade happy path; this suite deliberately adds the **end-to-end to
verdict + reset** coverage they do not have.
