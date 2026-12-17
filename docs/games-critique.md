# The games, judged as games

Fred's read: *"some of our games could hardly be considered games, very low effort placeholders."* He is right
about four of the six, and the reason is measurable rather than aesthetic. This is the audit and the fix list.

## The four tests a game has to pass

1. **A decision that can be wrong.** Not "a choice exists" — a choice where being wrong costs something.
2. **A skill you could get better at.** Something a player can learn across rounds or sessions.
3. **Consequences that compound.** This round changes the state the next round starts from.
4. **A reason to look at each other.** The best moment happens off-screen.

A **prompt** passes none. An **activity** passes 1 and 4. A **game** passes 3 or 4 of them.

## The audit

| game | wrong-cost | skill | compounding | off-screen? | verdict |
|---|---|---|---|---|---|
| **A Life** | yes — resources, endings, missed objectives | yes — you learn which objectives conflict | **yes** — 14 chapters, cards, forced chapters, carry between lives | yes | **a game** |
| **Hot & Cold** | yes — 12 taps, coldest-first wastes them | yes — edges are hard, centre is obvious | partly — rounds alternate, tally accumulates | yes | **a game** (thin, but real) |
| **Cascade** | barely — a split resets a chain, but the *options themselves don't matter* | no — the skill is "guess what they'll pick" | no — each event is independent | yes | **an activity with a scoreboard** |
| **Signal** | weakly — points, not consequences | no — three arbitrary dials are a guess, not an inference | no | yes | **an activity** |
| **Blind Draw** | no — the retry forgives it, and warmth makes it easy | a little — you learn to feel for the line | no | yes | **a novelty** |
| **Trade** | no — "expired" is the only loss and it is soft | no — talking has no skill ceiling to speak of | no | yes | **a facilitated conversation** |

Four of six are activities. That is the criticism, and it lands.

## The root cause, in one sentence each

- **Cascade:** both options are equally free, so matching is *always* correct and the only question is "what will
  they press". A two-option guess is not a decision; it is a coin flip with a friend.
- **Signal:** the dials are not inferable from anything you can see, so the player is guessing their partner's
  taste, not reading evidence. Guessing is not skill.
- **Blind Draw:** the warmth field is so informative that the copy is easy, and the retry removes the cost of
  being wrong. Easy + forgiving = no stakes.
- **Trade:** the only mechanical decision is "which of three", and the 60 seconds is time to talk, not a resource.
  It is a good *conversation* and a bad *game*, and the two are not the same artefact.

## The fixes (mechanics, ordered by leverage per hour)

### 1. Cascade — stakes on the options (do this first, it is hours not days)

Today both options are free and the chain pays for agreement. Instead: every option carries a **stake**.

- **safe** option: matching = chain +1, no thread change. Splitting = chain 0, no thread lost.
- **bold** option: matching = chain **+2** and **+1 thread**. Splitting = chain 0 and **−1 thread**.

Now "we agree" is not automatically right. If you both want the chain to grow you have to go bold *together*;
if one of you hedges, the bold partner pays for the pair's caution. That is a coordination game with a real
tension, and it is the couples metaphor (safe, or do we both risk it?) in three rules.

**Cost:** `stake` on 36 options, one branch in `advance()`, ~10 new assertions, a small bold/safe mark on the
button. No new files.

### 2. Signal — make the dials an inference, not a guess

Give the two players **different evidence about the same thing**. A sees the prompt; B sees only one word of it.
Both set dials for "how this feels"; the score is not "did you match" but "did your dials land on the hidden
target the prompt implies". Agreement becomes a *consequence* of both reading the evidence well, not the goal.

**Cost:** a hidden target per prompt, an evidence split, and re-scored rounds. Medium; touches the reducer's
core so its 42 assertions get rewritten.

### 3. Blind Draw — give the seeker a resource

Three **glimpses**: each one shows A's stroke for 400 ms. Spend them and the copy gets easier; save them and the
score is honest. Now there is a decision with a cost, and a skill (when to spend).

**Cost:** small — a counter, a timer, one assertion set.

### 4. Trade — hidden value per player

Each player gets a **secret points table** for the three prompts. Agreeing on a prompt scores each player its own
hidden value, so the negotiation is real: you are trading your 5 for their 4 and both of you know it. The round's
shared pick still matters, but now "agreeing" has a price.

**Cost:** the largest — the reducer gains per-player values, and the surface must keep them hidden. Its 41
assertions mostly survive, a handful change.

## What I would not do

Rewrite all four at once. The audit's whole point is that "a game" needs a decision with a cost; adding stakes to
**Cascade** first proves the shape of the fix in a few hours, and the other three follow the same pattern rather
than a new design each time.

## Status

| game | state |
|---|---|
| A Life | a game; the standard the others are measured against |
| Hot & Cold | a game, thin |
| Cascade | **fixed** — options carry safe/bold stakes |
| Signal | **fixed** — the dials are now an inference from split evidence; each player is told two and must read the third |
| Blind Draw | **fixed** — spendable glimpses (A's line shows for 400 ms); 2026-12-17 restructure: three-shape run, supply shrinks 3 → 2 → 1 across acts, drawer-judged bands bank 0/1/2 points against a 4-read goal, win/lose named |
| Trade | **fixed** — each player has a secret value table, so agreeing has a price; 2026-12-17 restructure: bank 16 combined points across three acts (60s → 45s → 30s clocks), win/lose named, deciding round shown |
