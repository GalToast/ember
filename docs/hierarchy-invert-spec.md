# Hierarchy Inversion Spec — choose tonight's load, games are the verbs
**Status:** spec v1, main-lane (worker admission wedged 14/12 dup-count; authored from repo evidence directly). **Date:** 2026-12-16. **Companion:** `docs/jenga-redesign-20261216.md` §1/§4/§9, `C:/tmp/jenga-critique-alt.md`.

## 1. Current hierarchy (evidence)

Tonight's flow: **Setup** (heat ceiling, strike-outs, names) → **Cards** (deal/read/answer loop, the bulk of session time) → **Closer/minigames** (palette cleanser) → **Awards/ending**.

Where shallowness enters, per §1 postmortem causes applied to stages:
- **Setup asks for abstraction before experience.** Ceiling numbers and strike-out lists are negotiated cold — no felt referent yet. Consent as paperwork instead of physics.
- **Cards are the game, but card-answering has no shared object.** Each prompt evaporates; nothing accumulates except the night log. Parallel solos with a shared deck.
- **Minigames arrive as dessert**, disconnected from the night's stakes — winning/losing them changes nothing about the cards before/after.
- **Ending is a recap**, not a consequence: the night's accumulated state (heat spent, topics touched) doesn't visibly *become* anything.

## 2. Inverted flow

**Tonight = choose a load → play the tower → the tower keeps the score of care.**

1. **Choose the load (30s):** ceiling (heat budget = tower height budget), themes (which block faces exist tonight), intent (one repair skill you're practicing — name-the-tension / steady-ask / rebuild-after-fall — picked from the shelf's suggestion, never assigned).
2. **The tower is the night:** blocks ARE cards. Pulling a block = drawing that card aloud (its prompt original wording, heat = its risk). Placing it on top = the answer becomes structure both partners now live with — visible, accumulable, collapsible.
3. **Verbs from the night:** pull (draw+answer under tremble), cool (soften a topic before touching it: swap to a lighter prompt — still counts, still honest), steady (partner steadies your pull/answer), pause (safeword repair beat mid-answer, modeled), collapse (topic got too hot — fall pile review = the repair conversation, structured), rebuild (re-place fallen topics alternating, lighter framings).
4. **Shelf closes the night:** tonight's tower (height, scars, fall pile) persists as the couple artifact (§ shelf-spec). The ending isn't a recap — it's *looking at what you built*, with the fall pile as the discussion list that actually happened.

Consent remap: ceiling→tower budget (physical, felt), strike-outs→blocks removed from tonight's deck before play (visible absence, both see the holes), safeword→controlled topple/pause (care, not failure), soften→cool verb (negotiate load in the moment, not just at setup).

## 3. Surface verdicts

| Surface | Verdict | Cost |
|---|---|---|
| Setup | **Demote** to load-picker (ceiling/them/intent chips); strike-outs move into tower-prep visual | S |
| Cards | **Merge into blocks** — card content/faces/art reused 1:1 as block faces; answer loop becomes pull verb | M |
| Closer prompts | **Absorb**: closer lines become summit/fall beats (existing D2 award framing wraps tower endings) | S |
| Minigames roster | **Demote to verb library**: surviving mechanics (Cascade stakes, Hot&Cold edges) become pull variants; prompt-timer shells retired | M–L |
| GamesHub prototype mount | **Promote**: Tower Pull becomes the night's home surface, roster-registered via games.json+GAME_IDS+registry once journey passes | S |

## 4. Risks (honest)

- **Card-ritual lovers:** some couples' core ritual IS reading cards in bed. Inverted flow must keep a pure-read mode (blocks facedown = deck; pull without tremble timer = deal). Killing the ritual to save the game would be a worse product.
- **Onboarding:** "choose your load" is less legible than "press start." Mitigate: presets (worknight / date-night / heavy-talk) + last-night's load as default.
- **Content coupling:** block faces need heat weights per card (have them: deck heat exists) + pull-text variants per verb (answer/cool/steady lines) — writing cost M.

## 5. Cheapest falsifiable slice (one evening)

Block-face prototype: Tower Pull where each block's face shows its card prompt on tap-select (existing deck data), pull = read aloud, COOL = swap for a lighter prompt (heat−2 block already modeled!), fall pile = topics to revisit. No hierarchy surgery — just faces on blocks in the existing prototype. **Kill criterion:** if couples report the prompts feel *interrupted* by mechanics rather than carried by them in playtest, inversion is wrong — keep hierarchy, ship tower as standalone game.

## 6. Verdict

**Hybrid, staged:** (a) faces-on-blocks slice now (cheap, falsifiable); (b) load-picker demotes Setup; (c) only invert fully if playtest says interruptions feel like carrying. Full inversion on spec alone would be exactly the unmeasured-taste failure §1 of the shortfall map warns about.

*Provenance: main-lane spec, evidence from §1 postmortem + critique memo + landed tower engine/UI (add652d/eeec060/25c1b84). Worker dispatch attempted ×2, admission-blocked (14/12 dup-count) — authored directly.*
