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
