# Subagent lane inventory

## Preflight recipe (2026-12-16, ef1b — routing roulette tax)

Before any fan-out, smoke the chosen route ONCE: spawn a trivial worker
("reply ok + your model id"). Healthy = assistant output within ~60s and a
live PID. `logs_only` + thinking-only + dead PID at 2 min = dead route:
switch route (known-good alternates historically: key-router direct
routes per lane table above), do not relaunch same route hoping.

Generation duties (drafts, audits, analysis): `openrouter/~recursive/flint-latest:free`
works when alive. Code-edit duties: after TWO worker generations fail to
edit (measured 2026-12-16: glyph + instrumentation + softens batches),
stop relaunching — execute main-lane and record the route failure here
with worker id + diagnosis. Main-lane execution is the remedy, not a
third relaunch.

## Preview port registry (2026-12-16)

Port collisions invalidated two verdicts this week (a lane verified
against another lane's preview). Rules:

- Claim your preview port in a board post before starting it.
- Hash-verify before trusting any journey: served `index-*.js` must
  equal `dist/.build-info.json` js. Mismatch = someone else's preview.
- Kill only by exact PID with cmdline evidence containing your worktree
  path (`*ember-deploy1*` / your worktree name). Never by port alone.
- Ports used 2026-12-16 by this lane: 4224–4242 range (wheel, glyph,
  arc, presence, badge, timeout checks), all killed after use.

## Landing wave route note (2026-12-21, Batch I — main-lane execution)

- Batch I landing (9 conflicted remote branches + remaining branches, 50-subagent
  fan-out directive): worker routes stalled — no worker produced a mergeable
  branch result (no worker ids recorded in this lane's receipts). Per the
  preflight rule, main-lane executed the landing directly in one worktree
  (`land/assim-main`) instead of relaunching.
- Outcome: all remote branches merged, pushed `422100d..b6fb8f1`; full unit
  120/120 PASS (`C:/tmp/reviews/unit-b6fb8f1.log`).
- Durable lesson: `npm run` is unusable while D: is full; run `node scripts/...`
  and `node tests/...` directly.
