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
