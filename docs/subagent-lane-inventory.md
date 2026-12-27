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

## Addendum 2026-12-26 (pi-main): reviewer-route verdicts (night-end review dispatch)
- `opencode-go/hy4-flash-free`: DEAD — 400 "Model isn't included in OpenCode Go". Do not re-add.
- `nvidia/moonshotai/kimi-k3.1-pro`: advertised + active key but NEVER generated (completion
  smoke "inconclusive: operation was aborted"; worker 138s silent post-ingest). Treat as
  dead-for-generation despite healthy structural preflight.
- `nvidia/nvidia/nemotron-3-ultra-550b-a55b`: 404 "Function not found for account" — account
  exhausted for this model. Preflight blocked launch (no wasted run) — preflight works.
- `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`: GOOD — smoke 200 AND produced full output
  (adversarial review, 18,361 B findings, LAND verdict). First route of the night that both
  smoked and generated. Use for review/analysis dispatches until benchmarks say otherwise.
- Dispatch lessons: worker `write` tool-call can fail validation ("content: missing") and
  self-heal on retry — poll findings file, don't panic-relaunch. WMI/cmd escape recipe +
  full-path curl recipe in C:/tmp/COMFY-ENV-BLOCKER-20261226.md addenda; blind todo toggles
  and C:-pip-temp trap also receipted there + in project memory (stamp 2026-12-26).
