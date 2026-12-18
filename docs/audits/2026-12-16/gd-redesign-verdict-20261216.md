# Game Design Verdict — Tower Pull loop audit + physics redesign
**Author:** pi-main (main-lane synthesis; designer subagents dispatched ×2 rounds, nemotron pool saturated by physics builds — memos to fold on arrival)
**Date:** 2026-12-16 · **Evidence:** engine constants + Monte-Carlo sims (tower-pull-sim), journey telemetry, critique memo (`C:/tmp/jenga-critique-alt.md`), postmortem §1.

## Verdict in one line
The loop has a real risk curve and a real rebuild beat, but the *verb* is still "wait while a number rolls" — the game becomes actual the moment extraction is a manipulated physical act with a skill gradient (drag in flight) and gravity stacks stop being dice (sandbox in flight).

## 1. Loop audit (as built, gate a2d8a33)
- **Verb today:** select → press-hold → release. The hold adds agency (peak tremble scales risk 0.4×–1.6×) but the *input* during hold is nil — you're a spectator to your own steadiness. Measured skill expression exists only via policy choice (rusher heat-10 picks collapse 94.7%; farmer heat-1 summits 69% — that's *selection* skill, not *manipulation* skill).
- **Session shape (sim, random policy):** median end 19–20 moves, early collapse 14%, summit 34%. Healthy bones: acts (build/strain/apex) emerge from heightGrowth 1.2 + hollow compounding. The curve is good; the moment-to-moment isn't.
- **Fail legibility:** collapse is real (fall pile renders) but *causally opaque* — player can't feel which wobble contribution killed them because wobble is invisible arithmetic (pips only). Drag-jerk fixes this: you FEEL the shake you caused.

## 2. Steals (concrete mechanics from shipped games)
1. **Angry Birds drag-release:** pull-band tension maps to launch power — ours: drag distance maps to extraction progress, jerk (accel spikes + reversals) maps to tremble. Steal the *elastic lag*: block trails pointer by ~80–120ms spring — lag is the danger feel.
2. **Stack (Ketchapp):** one-input timing with shrinking tolerance per layer — ours: steady-zone width shrinks with heat (already shipped in tremble UI zonePct) — validated steal.
3. **Overcooked (partner reading):** asymmetric info + time pressure on the *watcher's* decision (steady/cool offers). Ours partially: partner sees wobble, puller feels tremble. Full Family-B asymmetry deferred until drag lands (don't stack two new verbs at once).
4. **Tumblestone:** gravity refills + match physics — gravity sandbox already covers the stacking half.

## 3. Redesign (numbers)
**30-second loop (drag verb):** grab block (≤120ms lag spring k≈90/s² damping ζ≈0.55) → drag out along slot axis; progress = distance/70% width. Jerk metric: peak |Δvelocity|/dt normalized → tremble 0..1 (smooth steady drag ~0.2–0.4; yank >0.8). Release ≥70% commits with tremble-mapped risk (existing effectiveRisk curve unchanged 0.4+1.2t). Release <70% snaps back (spring 180ms) — abort is free but costs the *turn's nerve* (wobble +0.05 scrape — failed extractions must sting a little or abort-spam dominates). Keyboard hold remains as accessibility fallback (simulated noise walk, same mapping).
**Keep constants:** baseRisk .012, heightGrowth 1.2, hollowFactor 1.2, summitAt 24 — sim bands held under tremble policies (median 20, summit 34% random). Change only: scrape penalty on abort (0 → +0.05 wobble) to price cowardice without punishment framing.
**Rematch hook:** summit converts tower to shelf scar + instant "again, hotter deck" (heat ceiling +1 per summit streak *within the session only* — escalation without meta-progression guilt).

## 4. Skill expression (session 5 vs 1)
Selection skill exists (heat/layer reading). Drag adds manipulation skill: smooth-extraction lines (low jerk at high heat) become learnable in ~3 sessions (jerk distribution tightens — measurable via peak-tremble telemetry already in async logs: median peak tremble per session should FALL across sessions for returning couples; if flat after 3 sessions, drag isn't teaching → kill criterion below).

## 5. Gravity sandbox feel targets
Blocks: light 1u / mid 2u / heavy 3u mass; friction μ≈0.6 (settle without skate); drop damping restitution 0.05 (no bounce comedy); topple readable at lean >~12° (COM exits support span) with creak audio rising 200→600Hz across 8–16°; collapse cascade stagger 50–80ms/block. Height meter as pure visual (no numbers needed — the tower IS the score).

## 6. Multiplayer psychology (async verdict)
Symmetric now; asymmetry (Family B) ONLY after drag proves legible — two new verbs at once is how prototypes die. Async addressed-ness: the *prompt banner* (partner-planted) + shelf scars are the addressing devices; push ping is the knock. Anti-patterns held: no read-receipt pressure (pendingTurn is state, never shown as "waiting 3h"), no streaks.
Repair-skill honesty check (§4 seven): name-the-tension ✓ mechanic (journal damp) · steady-ask ✓ (token + mid-hold damp) · tolerate-pace ~partial (drag pace is self) · admit-shook ✓ (toggle eases next pull) · collapse-without-blame ✓ (fall pile + rebuild) · rebuild ✓ · end-warm ~label-only (session-end placement not enforced — CUT the claim or enforce: final placement before summit/redeal buttons enabled). **Cut end-warm from claims until mechanized.**

## 7. Kill criteria (pre-registered)
- Drag: if median peak-tremble doesn't drop ≥20% between session 1 and 3 for returning players → drag isn't a skill, revert to hold.
- Sandbox: if stacks self-stabilize >90% (physics too forgiving) or jitter >2px after settle → retune friction/damping before any UI polish.
- Loop: pull-#5-feels-different probe (playtest-v2 K2) remains the master gate.

## Top-3 changes ranked
1. Drag-extraction (in flight) — the verb.
2. Scrape-priced aborts (+0.05 wobble) — prices cowardice, kills abort-spam.
3. End-warm mechanized or claim cut — honesty of the skills map.
