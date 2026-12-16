# Jenga Redesign — heavy-hitting minigames for Ember (2026-12-16)

**Frame (Fred):** physics, psychology, rebuilding. Couples need to repair
sometimes — games should teach the tools and skills for repair through play,
the way a real studio would build them. **Status:** v1 main-lane synthesis;
two concept workers (dexterity pulls / cooperative builders) still running
with the repair frame steered in — their concepts fold into v2.

## 1. Postmortem: why shipped minigames feel shallow

Evidence from code (`src/lib/minigames/`, `Closer.svelte` stages) + today's
audits. The pattern across the roster:

| Game | Core verb | Shared object? | Tension curve | Fail moment | Partner presence |
|---|---|---|---|---|---|
| Closer prompts | answer timed prompts, tap rally | none — prompt text only | flat (timer only) | none (skip free) | both see same prompt |
| Cascade | pick category options | anchors from history (counts) | mild (anchor weighting) | none | parallel picks, compared after |
| Life (SoulCycle) | choose era options | life state (yours) | narrative chapters | story ends | mostly solo text |
| Signal | set 3 dials blind | hidden dials, reveal compare | one-shot reveal | mismatch reveal | blind — no watching |
| Blind Draw | draw/copy a shape | the shape (one draws, one guesses) | flat timer | reveal mismatch | asymmetric roles |
| Trade | rank 3 prompts | rankings, compared | flat timer | none | parallel solos |
| Hot & Cold | guess proximity | hidden warmer/colder signal | rising within a round | timeout | guesser vs hider split |
| Shoot | tap targets | targets (yours) | flat timer | none | solo dexterity |

**The five shallowness causes (roster-wide):**
1. **No persistent shared object.** State lives inside one player's screen or
   evaporates per round — nothing accumulates that both players watch change.
2. **Flat tension.** Timers are uniform; move 1 and move 10 ask the same of you.
3. **No legible collapse.** Losing is a score/reveal, never a physical event
   both players witness together.
4. **Parallel solos dressed as multiplayer.** Signal/Trade/Cascade ask both
   players the same question independently — you never watch your partner *act*
   under load, so there's nothing to read, trust, or repair.
5. **No rebuild loop.** Rounds reset; nothing teaches recovering together
   because nothing ever actually breaks.

## 2. The Jenga frame (physics · psychology · rebuilding)

1. **Physics** — one shared visible object; every move changes it for both;
   consequences are immediate and legible (wobble you can *see*).
2. **Psychology** — turn-taking under load: you watch your partner's hands
   shake; you decide whether to pull, steady, or pass. Reading intent and
   timing *is* the game.
3. **Rebuilding** — collapse is information, not failure. The loop after the
   fall (rebuild turn-by-turn, no blame) is where the relationship skill is
   actually practiced. The tower falling is the highlight, not the punishment.

Ember mapping: **heat ceiling = tower budget** (how tall you're allowed to
build), **card heat = block position risk**, **timer = trembling**,
**soften = asking for a steadying hand**, **strike-out = blocks removed from
the shared wall before play starts** (consent shaping the structure).

## 3. Core loop v1 (to be refined by concept receipts)

**30-second loop (one pull):** your turn → tower state shown with current
wobble → choose a block to pull (each block is a card/flavor: pull a *safe*
low-heat block or a *risky* high-heat one for more points/closeness) →
timed extraction (tremble meter rises; hold steady or commit) → block lands
on top → partner watches it settle (or not).

**3-minute session acts:**
1. **Build** (0–60s): low layers, safe pulls, learning each other's hands.
2. **Strain** (60–150s): layers shrink; wobble transfer between moves grows;
   timers shorten; steadying asks become valuable.
3. **Collapse or summit** (150–180s): either the tower falls (both rebuild
   immediately — no score, just "again, slower") or you hit the heat-ceiling
   story beat and the tower converts to an award deal (D2 framing).

**Tension math (sketch, to tune in prototype):**
`risk(move) = base × heightFactor(layer) × wobbleInheritance(previous move)`
- heightFactor grows ~1.0 → 2.5 across layers
- wobbleInheritance: a shaky pull by partner A raises B's first extraction
  difficulty (and vice versa) — the *transfer* is the psychology.
- Collapse probability per pull stays <15% until final third, then climbs
  steep — sessions should mostly end in summit-or-late-collapse, rarely early.

**Economy:** pulls are free; *steadying* (asking partner to hold, or spending
a soften) costs a token — scarcity makes the ask meaningful. Skipping your
pull (pass) is always free but lets wobble decay 50% — avoidance has a price
(positions get worse), never a punishment.

## 4. Repair-skills map (expert lenses, design hypotheses)

Drawing on established couples-work concepts as *design lenses* (not clinical
claims): **repair attempts** (Gottman's term for bids to de-escalate),
**soft startup** (raising a hard thing gently), **flooding/pauses**
(physiological overwhelm → time-out), **accepting influence** (letting your
partner's steadying actually change your move).

| Skill | Jenga beat that trains it | Ember rail analog |
|---|---|---|
| Name the tension | "calling the wobble" — before pulling, player may flag a block as scary; naming it steadies (small bonus) | safeword/hint text normalizes naming |
| Ask for a steadying hand | spend token to have partner hold during your pull | Soften button = the ask |
| Tolerate partner's pace | your pull waits while partner extracts; rushing = extra wobble for both | turn timers are soft (wobble, not hard fail) |
| Admit your move shook things | after your pull, you choose: say "that was shaky" (honesty bonus) or stay silent (partner sees it anyway) | outcomes recording already exists (adaptive) |
| Collapse without blame | tower falls → both rebuild; the game's words frame it as information | ending warm (finale) as the model |
| Rebuild turn-by-turn | rebuild layers alternate strictly; no take-backs, no solo rescue | keeper/retire patterns |
| End warm after collapse | session always ends with one shared placement, whoever's turn | warm landing (D2 framing) |

**Anti-patterns to refuse (blueprint rails):** compatibility percentages,
winner/loser score framing, comparing couples, streaks/shame mechanics.
Themes-not-verdicts (D1) applies to games too: the tower records *counts*
of collapses/rebuilds, never a grade.

## 5. Systems sketch

- **Sync:** per-move events only (pull choice, extraction result, wobble
  value) — tiny payloads over the existing rooms transport; rival-player
  screen renders from the same event log (deterministic replay = free
  pass-and-play parity: same log, one device, hot-seat turns).
- **State:** tower layers + wobble + turn + tokens — all inside the existing
  NightState-adjacent store pattern; persisted like nights (resume-safe).
- **Consent rails map 1:1:** heat ceiling caps tower height; strike-out
  removes block types; safeword collapses the tower *safely* (controlled
  topple = the game's own pause mechanic, framed as care not failure);
  soften = steadying ask. The consent model stops being a gate and becomes
  the game's physics — that's the design thesis.
- **Build cost:** M–L for one polished game (shared-object render + wobble
  physics-lite + sync + pass-play). Prototype the 30-second loop first;
  kill criteria: if pull #5 doesn't feel different from pull #1, stop.

## 6. Open decisions (team, not Fred-gated)

1. Concept picks from workers A/B (dexterity pulls vs cooperative builders)
   + this loop spec — converge in synthesis v2.
2. Art direction (GD-C) and audio/haptics beats (GD-D) — swarm roles queued
   behind admission; haptics vocab already exists (`landed` pattern).
3. Playtest protocol (GD-F): cheapest honest signal first — remote couples
   via rooms (funnel live) with session-length + rematch-rate counters
   (Privacy diagnostics surface can carry counts, per D1 rails).
4. Replace or retire the shallowest shipped games once a Jenga title proves
   its loop? (Postmortem §1 is the evidence base for cut decisions.)

*Provenance: Fred frame #8901/#8903-adjacent; postmortem from code reads at
gate `0eb7b4f`+; repair lenses are design references (Gottman concepts named
in clinical literature), used as mechanic inspiration — no therapeutic claims
are made for the game.*

## 7. Art direction & juice (GD-C, main-lane 2026-12-16)

**Tower visual language.** Blocks are card-heat tiles: heat 1–3 reads warm
amber, 4–7 ember orange, 8–10 deep red edge — readable at 360px by color
alone (the heat-dot language couples already know). Lean is literal: the
whole tower group rotates by `wobble × 6°` around its base center, with a
contact shadow that stretches as lean grows — shadow length is the tension
readout you can feel peripherally while watching your partner.

**Motion juice table** (tokens exist: `--spring`, durations in Card.svelte):

| Beat | Motion | Duration | Easing |
|---|---|---|---|
| Pull start (grab) | block nudges 4px toward player, tower micro-shudder | 120ms | ease-out |
| Extraction struggle | block + tower shake ∝ wobble (2–10px), paper-creak rate scales | continuous | — |
| Success settle | block drops to top row, tower sway damped sine 1.5 cycles | 450ms | spring |
| Steady ask | partner's hand-glyph overlays block, wobble visibly decays | 300ms | ease-in-out |
| Collapse | top layers rotate-fall staggered 60ms apart, settle into fall pile | 700ms | ease-in (gravity) |
| Rebuild placement | block rises from fall pile, clicks into row | 350ms | spring |

**Tremble feedback.** Extraction struggle amplitude = `2px + wobble×8px` on
the tower group plus the held block at 1.5× — the player *sees* their own
risk before the roll resolves. Haptic mirror in §8.

**Dim-room legibility.** Blocks sit on the card's dark cavity (existing
`.card` surface); heat colors chosen at ≥4.5:1 against that surface at
font scale 1.3 (heat text is the existing `.lvl` treatment). No pure-white
text on block faces; block labels are icons (heat pips), never text.

**Reuse map.** Reuse: gold frame language from CardArt (tower sits in a
framed stage), heat tokens/dots, `--spring` motion tokens, `prefers-reduced-
motion` gates. New: tower renderer only (CSS transforms on <div> blocks —
no canvas/WebGL needed; 54 divs is nothing for the WebView). APK-safe by
construction. **Reduced motion:** lean capped at 1.5°, shake replaced by
opacity pulse, collapse becomes fade-to-pile (the information survives).

**Fidelity ladder:** (1) flat divs + lean only → (2) shake/juice table →
(3) collapse stagger + fall pile → (4) polish pass with playtest frames.

## 8. Audio & haptics beats (GD-D, main-lane 2026-12-16)

Existing vocab (`src/lib/haptics.ts` + audio engine): `landed` (18ms),
deal/bomb pulses, tick/chime. Tower beats extend, never replace:

| Beat | Sound | Haptic | Why |
|---|---|---|---|
| Grab | soft wood tick | 8ms tap | commitment acknowledged |
| Struggle (per second held) | creak, pitch rises with wobble | micro-pulse per second ∝ wobble | the tremble you can hear/feel |
| Settle | warm knock (landed) | `landed` 18ms | relief beat |
| Steady ask | gentle double-tap | 12ms ×2 | the ask is social, sound invites partner in |
| Collapse | cascade of ticks → soft thud pile | wave pulse | funny, not punishing — pitch falls, never alarms |
| Rebuild click | single soft knock per placement | 10ms | rhythm of repair |
| Summit | warm chord swell (existing chime family) | `landed` + sweep | earned, quiet |

Rules: no alarm sounds anywhere (collapse must stay funny); struggle audio
rate-capped (annoyance budget); mute switch honored globally (existing
`haptics` gating + audio mute read the same flag — verified pattern from
`94227ef`); reduced-motion users get haptics-forward variant (visual shake
off, pulse counts doubled). **Biggest audio risk:** creak fatigue over
3-minute sessions — cap struggle-sound duty cycle at 30%.

*GD-C/GD-D authored main-lane 2026-12-16: worker admission was wedged
(12/12 with duplicate-ID accounting) — specs written from repo tokens/
evidence directly; concept workers A/B fold in at v3.*

## 9. Adversarial critique & v3 patch plan (2026-12-16)

Source: `C:/tmp/jenga-critique-alt.md` (relaunch after concepts-A died of a
provider failure with no memo — checkpoint-first this time, file landed).
Concepts-B (`C:/tmp/jenga-concepts-B.md`) folded at §4/§5. Verdicts:

**Weakness 1 — extraction is tap+wait (ACCEPTED, evidence `TowerPull.svelte`
holdMs).** The hold duration scales with pre-computed risk but the player
inputs nothing during it; no skill expression, no decision-with-cost.
**Patch (Family A minimal):** sustained-input extraction — press-and-hold
the block; a tremble meter rises at a rate ∝ heat × (1+wobble); the player
must keep the pointer inside a shrinking "steady zone" (release early =
safe abort for half-placement credit, ride it out = full placement;
zone exit = scrape/collapse roll at current risk). Partner's steady token
damps tremble rate for that pull. Engine change: `pull()` gains a
`tremble` input (0..1 peak deviation) replacing the blind rng roll for the
*player-controlled* component — risk roll stays for the physics residue.
Determinism preserved: tremble value joins the move log (rooms-sync worker
schema already carries a per-pull value — the roll slot becomes tremble+roll).

**Weakness 2 — heat is color-only (ACCEPTED in part).** Heat feeds risk +
wobble growth but offers no negotiable surface. **Patch:** steady token
gains a second use — *cool* a block (heat −2, min 1) before pulling it:
spending on cooling vs damping is the decision-with-cost the critique asks
for, and it literalizes "soften before you pull" (repair skill: negotiate
the load, don't just endure it). Heat-ceiling interplay: cooled blocks
return no heat budget (ceiling = summitAt placements already; cooling
trades turns for safety).

**Weakness 3 — same-screen hot-seat, no asymmetric info (ACCEPTED for
prototype; rooms-sync in flight addresses it).** Two phones split the
views: puller sees tremble magnitude + steady zone; partner sees tower,
wobble, lean — and decides steady/cool offers. That asymmetry *is* the
"reason to look at each other" the §1 audit demands. Family B
(builder/puller role split) deferred: cost L, only if playtest shows role
conflict is wanted.

**Falsification test (pre-registered):** 3-round playtest of the tremble
patch; if playtesters report (a) input didn't matter, (b) tremble felt
decorative, (c) no felt difficulty difference heat 2 vs heat 8 — the
agency-during-extraction assumption is falsified and the verb gets
replaced (pure-timing identification), keeping collapse/repair/summit.
GD-F protocol (in flight) owns the instruments; kill thresholds there.

**Build order:** rooms-sync (running) → tremble+cool patch (engine +
UI, ~250 lines) → playtest (GD-F) → roster promotion decision.
Provenance: critique worker `ocw_b2ef856d` memo; concepts-B memo chain.

## 10. Synthesis v4 — spine decisions (2026-12-16, main-lane)

**Landed since §9** (all gate+master, journey-verified where noted):
tremble+cool engine `add652d` · tremble UI `eeec060` · rooms two-phone
sync `25c1b84` (+ main-lane repairs `6965c84`: masked type/runtime bugs in
the salvaged WIP fixed, replay test rewritten honest 30/30) · hero juice
`117946b` · faces-on-blocks `a507634` · journey spec PASS 18/18 (branch
`jenga-journey`, sequencer-ready). Disk forensic (`C:/tmp/disk-forensic-
20261216.md`): 3.4GB delta owner unidentified (worker-tree churn top
suspect, transient); reclaim list ~3.2GB to owner lane.

**Spine (shortfall map → decisions):**
1. **Async-first** — build in flight (tower-async: store-and-forward move
   log over rooms store; checkpoint-steered). Event-log architecture makes
   sync/async/hot-seat the same replay — one engine, three tempos.
2. **Persistent shelf** — spec landed (`C:/tmp/tower-shelf-spec.md`):
   `ember.shelf.v1` cap-24 counts-only store (never drop first entry),
   migration from nightly log, TowerPull event contract, record-screen
   surface, read-time rituals (anniversaries, collapse reframe). Build
   order P1 store → P5 migration → P2 events → P3 surface → P4 rituals.
   P1+P5 dispatched. D1 holds: no scores/streaks/verdicts anywhere.
3. **Hierarchy: hybrid-staged** (`docs/hierarchy-invert-spec.md`): demote
   Setup to load-picker, cards merge into blocks (faces slice LANDED),
   closer absorbs into summit/fall beats, roster demotes to verb library —
   full inversion ONLY if playtest says pumps carry rather than interrupt.
4. **Solo: Practice Tower stages** (`C:/tmp/solo-practice-spec.md`):
   base solo (own copy discipline — never "together" solo) → shelf-history
   wall → async partner-left prompts (per-prompt consent, 7-day expiry,
   heat-ceiling validated; the killer feature). Fake-partner simulation
   REFUSED explicitly (fabricated presence breaks the emotional contract).
   Note: spec's engine-gap list is stale — rng determinism + wobble
   inheritance landed with the tremble patch.
5. **Playtest: protocol v2 ready** (`C:/tmp/playtest-v2.md`): 5 couples,
   3 sessions/10 days (hot-seat → two-phone/async → preferred), §9
   falsification probes verbatim, THE metric = rebuild-after-collapse
   (num/den), kill K1–K4 / pivot P1–P3 pre-registered. Needs: session-
   counters tower instrumentation (dispatched) + Fred-side recruitment
   (hot-seat S1 needs one phone, no network — cheapest first couple).

**Top-50 mapping:** closed — tremble agency (#10 partial), rooms sync
(#18 partial), juice (#15), journey (#4/#45 partial), disk diagnosis
(#5 partial: reclaim picks open). Open P0s: async landing, shelf build,
playtest cohort, MTP re-bench, subscribe device proof.
