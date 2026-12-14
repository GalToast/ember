# Receipt — safeword stay-under escape (uiux-stayunder, 2026-12-13)

Lane: pi-main-ember-uiux (main-lane implementation). Worktree
`C:/Users/HP/repos/ember-fanstay`, branch `uiux-stayunder`, base
origin `23d8ce4`. Awaiting ef1b/support sequencing.

Provenance: dispatched twice to subagent workers; both died on
provider transport failures (kimi mid-thinking, mistral after
retry timeouts) with zero edits landed. Per dispatch rules (two
routes failed → main-lane fallback), this slice was implemented
and verified by the main lane in the same worktree.

## What shipped

The safeword gate's second door, closing the v1 gap noted in the
safeword receipt: at the gate prompt a couple can now choose
**"Keep tonight under level 7"** instead of setting a safeword.

- Reducer `GATE_STAY_UNDER`: clears `gatedCard`, sets
  `heatCeiling = 6`, redeals via the normal `advanceNight` path
  (draw filter excludes ≥7 at ceiling 6). Count semantics: the
  replacement inherits the held card's already-counted slot; if
  the shallower pool is empty (Extreme-only), `drawWarmLanding`
  supplies the warm-close card into that same slot, and only the
  celebration branch un-counts (measured,.unit-asserted).
- App: secondary overlay button (`safeword-gate-under`); private
  path equivalent (local ceiling + night + persist, then redraw —
  held private card was never counted, so no un-count needed).
  Dispatch write-back now mirrors `heatCeiling` to the App local
  so `persistNight` cannot revert the lowering.
- Set-safeword path and END-from-gate unchanged.

## Evidence

- `tests/reducer-safeword.test.mjs`: **40 assertions PASS**
  (30 prior + stay-under: ceiling lowered, gate cleared, dealt
  level ≤6, count slot transfers exactly; extreme-only lands warm
  with count intact; no-gate no-op). One expectation corrected
  during verification: extreme-only stay-under lands warm
  (play+landing) rather than celebrating — `drawWarmLanding`
  ignores the ceiling, giving a real card instead of an empty-pool
  dead end. Better behavior than my first sketch; asserted as-is.
- `tests/safeword-gate.journey.mjs`: PASS incl. new stay-under
  segment (gate → stay-under → warm end, no safeword set).
- Focused: consent-release PASS (its hot segments now also pass
  through the stay-under-capable gate untouched).
- `check:svelte`: no new diagnostics beyond baseline.
- **Full battery: ALL 35 JOURNEY SUITES PASS (1 skipped:
  adult-art precondition), RC 0** at HEAD `1ca1518` (0 dirty,
  provenance exact, served == dist verified by chunk name).

## Sequencing notes

- Files: `src/lib/{machine,reducer}.ts`, `src/App.svelte`,
  the two safeword test files, this receipt + STATUS line.
  App.svelte overlap with support keep-set is already landed
  (base includes it) — expect clean.
- Deliberately unchanged: Setup field/hint, Card strip, END arm.
