# Games 10/10 — the audit and the 2026-12-23 overhaul

Owner brief: *"Ok let's get these games to 10/10 each."* This is the record: what was wrong, what changed,
and the evidence. It follows `docs/games-critique.md` (why they felt like activities), `docs/games-structure.md`
(the run template) and `docs/games-critique-external.md` (the outside critics: *the phone is the oracle*).

## What 10/10 means here

A game is at 10/10 only if it passes all five, on evidence from code + tests:

1. **A decision with a wrong-cost.** One can be right or wrong; being wrong costs something real.
2. **A learnable skill.** Practice or reading your partner makes you better; no strictly dominant move.
3. **Compounding consequences.** This beat changes the state the next beat/act starts from.
4. **A reason to look at each other.** The hidden information, stake or judgement belongs to a player, not
   to the app.
5. **A run shape.** A goal that can be missed, announced acts, per-beat feedback, a named win/lose that
   never shames the pair.

Plus the rails in `docs/minigames.md` (consent upstream, exits work, 44 px floor, colour never the only
signal, reduced motion, pure reducers, resumable, one device first).

## The table after this pass

| game | 1 decision (cost) | 2 skill | 3 compounding | 4 partner asymmetry | 5 run shape | verdict |
|---|---|---|---|---|---|---|
| **A Life** | chapter choices, split at half + friction, resources bottom out | reading the partner's objective tendencies; resources | 4 resources + entropy + chapters + between-lives carry | secret objectives, Tension pairs; partner's absent from DOM | goal/endings, 14 chapters, per-chapter feedback; stages not labelled (residual) | **a game** — the bar |
| **Cascade** | match the option; split costs 2 threads (bold failure priced) | predicting bold/safe on the prompt | chain, shared thread bank, anchors | two picks, private tap | chain goal 8, 3 announced acts, beat shows both, win/lose | **a game** |
| **Signal** | psychic sets meaning; guesser infers hidden dials (0/2/3) | reading the partner's meaning; the 2 dials→1 progression | rounds 3–4 re-deal rounds 1–2's prompts with fewer hints | the psychic alone holds the meaning; told dials only | goal 12 of 18, acts announced, reveal per dial, win/lose | **a game** |
| **Blind Draw** | draw / copy / spend glimpses; the drawer's band | warmth field + glimpse economy | points banked per shape; glimpse supply 3→2→1 shared across a retry | A's stroke absent during copy; the drawer judges | 4-read goal, 3 announced acts, reveal + capped-band feedback, win/lose | **a game** (top band gated at 40% overlap) |
| **Hot & Cold** | hider's rung (tight pays more, costs the shared pocket) + seeker's taps | bisection by named bands + closer/farther | shared 18-tap pocket across 3 rounds; rung payouts | hidden point absent from DOM; hider holds it | find-all-three goal, reveal shows rung + payout, win/lose | **a game** |
| **Trade** | which prompt to settle on; private 1–5 values | negotiation; reading partner's values | banked combined points across 3 rounds against goal 16 | private orderings + private per-player values | 3 acts with shrinking 60/45/30 s clocks (on the button), per-round feedback, win/lose | **a game** |
| **Stack** | hidden simultaneous steady/bold stake before each act | reading the partner's nerve vs the tempo | tower and together-streak carry; act N's stake sets act N+1's tower | neither sees the other's pick; both live with the resolution | 3×30 s acts, ×2 / ×1 badges, tower 8→12, lose at 0 / win at 90 s | **a game** |
| **Compliment Rally** | writer adds a line; the PARTNER rates it 1–3 (= points) | noticing what the partner warms to | score accumulates; rater becomes the next writer | the writer never rates their own line | 12 points in 60 s, 3 announced acts, partner-rating feedback, win/lose | **a game** |
| **Tower Pull** | which block (value vs heat/depth risk) and hold-length wager | reading risk; short holds on hot blocks, long on cool; tokens | points banked, wobble, hollowing, 30-pull budget, collapse takes 8 points | read-aloud faces, steady/admit partner verbs | 60-point summit in 30 pulls, points meter, ×charge readout, win / exhausted | **a game** |
| **Pulse** | push during the window (double or nothing on the next beat) | timing + calling when to push | streak/slips across beamed beats; one push per run | either phone can call the push; the pair lives with it | 12-together goal, 3 tempos (80/104/128), verdict per beat, win/lose | **a game** (two-phone room) |

## What changed on 2026-12-23

- **Pulse** (`src/lib/minigames/pulse.ts`, `src/lib/net/games/pulse-room.ts`, `PulseRoom.svelte`):
  the dead `push` became a live bet. Push window at streak ≥ 3 (one per round): the next beat arrives at
  ×0.7 interval; together adds **+2** streak; a slip or skipped pushed beat costs **2 slips**. Never resets
  the streak. Both phones project the same push from the room log. Tests 45 → 66; net/pulse-room 80.
- **Compliment Rally** (`compliment-rally.ts`, `ComplimentRally.svelte`, new journey):
  self-rated heat replaced by a pass-the-phone partner rating; 1–3 = points; 12 points in 60 s wins
  immediately, the buzzer below 12 loses; three acts Warm-up/Rally/Blitz; rated log + feedback; pending line
  at the buzzer is unscored. 69 assertions + `tests/compliment-rally.journey.mjs`.
- **Tower Pull** (`tower-pull.ts`, `TowerPull.svelte`, `TowerPullAsync.svelte`, `tower-room.ts`,
  `tower-async.ts`): TUNING **v3** — goal **60 points / 30 pulls**; `blockValue` (1–4: heat tiers + bottom
  layer) × `chargeFor(heldMs)` (1–2.5) = points; tremble priced **0.1×–6.1×** (was 0.4×–1.6×) so hot blocks
  want short holds; drag overrun past 1.5 s adds tremble; a collapse takes **8** banked points; the pull
  budget ends `exhausted` (warm loss). `PullEvent.charge` recorded (absent = 1 legacy). Sim evidence:
  minhold 0% summit (median 30 = exhausted), maxhold 86.3% (907 hot collapses), midhold 91.0%,
  heat-aware 96.7% and median 18 moves (535 hot collapses) — `tests/tower-pull-sim.mjs` bands OK.
- **Stack** (`stack.ts`, `Stack.svelte`, tests + journey): act stakes — hidden simultaneous steady/bold
  picks before each act; both steady ×1, both bold ×2 on gains **and** penalties, mismatch ×1 + tower −1
  (can lose at the boundary); run clock frozen while picking; carry-over across acts. 99 assertions.
- **Cascade** (`cascade.ts`): a split costs **2 threads** (a bold option is always involved when the pair
  splits), sharpening the downside of the high-reward option. 46 assertions (+14 boost checks).
- **Signal** (`signal.ts`, `SignalRoom` projection, `Signal.svelte`): rounds 3–4 re-deal rounds 1–2's
  prompts (same order) so the first read becomes information; `actForRound` now rendered in the meta
  ("Warm-up · round 1 of 4" / "Bare hints · round 3 of 4"). 49 assertions.
- **Blind Draw** (`blind-draw.ts`, `BlindDraw.svelte`): the drawer still judges, but the top band
  ("you read my hand") only banks when the machine's overlap reaches `TOP_BAND_MIN_SCORE` 0.4 — below that
  it is capped to "close" (kills the 2+2+2 guaranteed win); `retry` keeps the spent glimpse supply
  (one 3/2/1 allowance per shape across both attempts). 92 assertions.
- **Hot & Cold** (`hot-cold.ts`, `HotCold.svelte`): the hider-decision comment now describes the real bet
  (a tight rung pays the hider more and costs the shared 18-tap pocket); the intro states the shared 18-tap
  budget; `payoutLine()` + `hc-payout` / `hc-totals` render who banked what and the rung at reveal/end.
  74 assertions.
- **Trade** (`Trade.svelte`): the negotiate button reads the act's real clock (60 / 45 / 30 s), not a
  hard-coded 60 s.

## Verification (2026-12-23, branch `feat/games-10x10-20261223`)

- `npm test` — **ALL UNIT SUITES PASS — 128/128** in 191.6 s (at code commit `911052e`). The game suites: pulse 66, net/pulse-room 80,
  cascade 46 (+14 boost), signal 49, net/signal-room 32, blind-draw 92, net/blind-draw-room 43, hot-cold 74,
  net/hot-cold-room 24, trade 73, net/trade-room 48, stack 99, compliment-rally 69, tower-pull 67,
  tower-room-replay 33, tower-async-core 33, tower-async 31, tower-counters 10, gravity-tower pass.
- `tests/tower-pull-sim.mjs` — SIM BANDS OK (minhold 0% summit, maxhold 86.3%, riskaware 96.7% median 18;
  hot collapses 907 vs 535).
- `npm run check:types` — PASS (0 errors, 0 new). `npm run check:svelte` — 0 errors / 0 warnings across
  381 files. `npm run lint` — OK (one pinned lint-fit offender within baseline).
- `npm run build` — chunk budgets OK (final clean-tree build at `911052e`): index 199,018 B (budget 200,000); total JS
  1,336,923 B (budget 1,550,000); total CSS 199,350 B (budget 200,000 — the first build after the slices was
  200,993 B, 993 B over; the new game CSS was trimmed / reused instead of raising the budget); largest chunk
  312,118 B (budget 700,000).
- Journeys against the built bundle (all PASS): cascade 17 ok, signal 17 ok, blind-draw 39 ok, hot-cold
  51 ok, trade 50 ok, stack 36 ok, compliment-rally 18 ok (new journey), tower-pull, tower-solo,
  tower-async; `rooms-cascade-pulse` 16 ok; `tower-rooms`; and the two-phone QA gate
  (`node scripts/rooms-qa.mjs --build --spawn-store`): **ROOMS QA PASS — 10/10** in 165.7 s (two-phones 25,
  cascade 14, pulse 14, hot-cold 15, trade 15, blind-draw 12, room-link-join 7, room-tap-floors 12,
  rooms-double-submit 5, rooms-push-fetch-timeout 2).

> Note for re-runs on this box: the default preview port 4173 was held by another lane's preview and 8891 by
> a gateway proxy, so the QA gate was run with `ROOM_PORT=8895 PREVIEW_PORT=4210` (the script regenerates the
> room-bound build itself). The final committed dist is the plain `npm run build`.

## Residuals (stated, not hidden)

- **A Life**: its five life stages are not announced in the UI (they change silently at 30/38/50/66) and
  the J-curve death arrives unlabelled. Not changed: it is the strongest game and the stages are cosmetic
  against its structure; noted as a follow-up.
- **Signal**: the closing line is declarative, not the question older specs promised; rounds 3–4 re-deal
  the *same prompts*, not the same *cards* (no cards are dealt — D2 stays closed).
- **Trade**: values re-deal every round, so what compounds is the pair's banked total and the shrinking
  clock, not knowledge of each other's values across rounds.
- **Hot & Cold**: search memory across rounds (hider learns the partner's search pattern) is not stored;
  the rung is the hider's decision and the payout is now visible, but the seeker's history does not inform
  the next hide beyond the shared pocket.
- **Tower Pull**: partner verbs (`steady`, `admit`) remain support verbs (options, not a new source of
  hidden information); the informational asymmetry is the read-aloud face + tokens, not a hidden card.
  Legacy async logs replay with `charge = 1`; TUNING v1/v2 keep their old numbers, v3 is current.
- **Pulse**: the push is a shared decision (first push call wins); there is no per-player push choice.
