# Why they still don't feel like games

The first critique said the games were activities. I added a mechanic to each (stakes, inference, glimpses,
values) and the verdict has not changed: *"they still aren't structured or designed like games."* That is fair,
and this time the fault is **structure**, not mechanics. Adding a decision to a shape that has no arc produces a
game-shaped activity.

## What every one of the five has in common

| game | goal | arc | escalation | per-beat feedback | payoff |
|---|---|---|---|---|---|
| Cascade | longest chain (no target) | none — every beat identical | window shrinks (invisible) | a text line | "chain 7" |
| Signal | score (no target) | 3 identical rounds | none | the reveal | "6 of 9 readings" |
| Blind Draw | % (no target) | one stroke + optional retry | none | warmth | "78%" |
| Hot & Cold | taps (no target) | 3 identical rounds, alternating | none | warmth words | "11 taps" |
| Trade | values (no target) | 3 identical rounds | none | none until settle | "you took 11" |

**Five of five share four structural faults:**

1. **No target, therefore no winning.** Every one ends by *reporting a number*. A game ends by you either
   getting where you were going or not. "You got 78%" is a measurement; "you needed 85 to pass" is a game.
2. **Uniform beats.** Round 3 is round 1 again. Nothing about the session changes shape; there is no beginning,
   no middle, no end — just N repetitions and a total.
3. **No escalation the player can feel.** Cascade's window does shrink, but nothing announces it and nothing
   else follows it. The other four have no curve at all.
4. **Feedback arrives at the end, not at the beat.** The moment-after-the-moment is where a guessing game lives
   (the laugh, the "you what?"), and in Cascade the partner's choice is a sentence rather than a beat you watch.

A Life escapes all four — it has 14 chapters, resources that compound, hidden objectives, and an ending you can
lose — which is exactly why it is the only one you have not called a placeholder.

## The structural template: a run, not a tally

Every game gets the same five-part shape, and the shape is what makes it a game:

```
GOAL        one sentence the player could fail: "build a chain of 8", "land 9 of 12 reads"
ACTS        three acts with different pressure, announced when they change
ESCALATION  the pressure rises inside and between acts (time, or stake, or supply)
BEAT        every resolution shows BOTH choices for a moment — the payoff is the reaction, not the total
PAYOFF      win or lose, named: what you built, and the single beat that decided it
```

Applied to Cascade, concretely:

| | before | after |
|---|---|---|
| goal | none | **build a chain of 8** before the threads run out |
| acts | none | **Warm-up** (windows 2.4 s) → **Pressure** (1.6 s) → **Edge** (1.0 s), announced |
| beats | event resolves, next event appears | event resolves into a **beat**: both choices shown side by side, 900 ms, then the next event |
| end | "a chain of 3, then the first split" | **"You did it"** or **"It broke at 5"** + the beat that broke it |

The beat is the part I think we have been missing everywhere. A two-player guessing game is not fun because of
its score; it is fun because of the half-second where you find out your partner pressed the other button. We have
been spending that half-second on a text line and moving on.

## Scope and cost

Cascade first, because it is the simplest reducer and the template has to be proven before it is applied four
more times. Then, in this order: Hot & Cold (a target and three acts), Signal (a target and six quick beats
instead of three slow rounds), Trade (a target, and the negotiation as an act of its own), Blind Draw (a target,
and the glimpse as an escalating supply rather than a fixed three).

## Status

| game | state |
|---|---|
| Cascade | **restructured to the template** — goal, three acts, beat, win/lose; 2026-12-23: a split now costs 2 threads (bold failure is priced) |
| Hot & Cold | **restructured** — one shared tap pocket for the whole run, a goal (all three spots), closer/farther feedback, win or loss; 2026-12-23: rung payout shown at the reveal and end |
| Signal | **restructured** — four rounds, a goal (12 of 18 hidden reads), two acts where the evidence NARROWS (announced), and rounds 3–4 re-deal rounds 1–2's prompts so a gap is re-tested; win or lose |
| Trade, Blind Draw | **restructured** — Trade: bank 16 combined points across three acts (60 s → 45 s → 30 s clocks) with named win/lose; Blind Draw: three-shape run with shrinking glimpses (3 → 2 → 1, shared across a shape's retry) and a 4-read goal the drawer judges (top band gated on 40% overlap, 2026-12-23) |
| A Life | already structured like a game; untouched |

## 2026-12-23: the games audit follow-through (`docs/games-10x10.md`)

A code audit of all ten entries against the five tests (decision with wrong cost, learnable skill, compounding,
partner asymmetry, run shape) found and fixed: Pulse's unwired push, Compliment Rally's self-rated heat and
missing goal, Tower Pull's pure-cost hold, Stack's zero decisions, Cascade's unpriced split, Blind Draw's
uncosted drawer verdict and free retry, Hot & Cold's backwards risk copy and hidden payout, Signal's fresh
prompt every round (no compounding) and silent acts, and Trade's hard-coded 60 s button.
