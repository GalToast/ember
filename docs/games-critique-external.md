# Outside critique: what game critics said

Five independent critics reviewed the seven games from `games-review-packet.md`. Same packet, no code, no access to
the repo's tests — they judged the **rules as written**.

| critic | lane / model |
|---|---|
| a | nvidia / nemotron-3-ultra-550b |
| b | tokenrouter / deepseek-v4.1-flash |
| c | openrouter / ernie-5.5-flash |
| d | logfare / auto |
| g | vercel / qwen-3-32b |

Raw reviews: `C:/tmp/ember-critic-{a,b,c,d,g}/REVIEW.md`.

## Scores (mean of the critics who scored the game, 1–10)

| game | decisions | skill | tension | social | novelty | replay | total |
|---|---|---|---|---|---|---|---|
| **Cascade** | 5.5 | 5.2 | **7.8** | 6.2 | 4.5 | 5.8 | **35.0** |
| **Trade** | **6.2** | 5.5 | 5.8 | 7.2 | 4.5 | 5.5 | **34.7** |
| **Signal** | **6.2** | 6.0 | 4.8 | 6.8 | 4.5 | 6.2 | **34.5** |
| **Pulse** | 2.5 | **7.5** | 7.0 | 5.8 | 3.2 | 5.5 | 31.5 |
| **Blind Draw** | 3.8 | 5.5 | 3.8 | 5.8 | 4.5 | 4.5 | 27.9 |
| **A Life** | 4.8 | 3.5 | 4.2 | 6.5 | 3.5 | 4.8 | 27.3 |
| **Hot & Cold** | 4.5 | 5.2 | 4.5 | 4.8 | **2.5** | 3.8 | 25.3 |

**Weakest axis across the whole set: novelty (3.9).** Strongest: social payoff (6.1). Tension (5.4) and decisions
(4.8) are what separate a game from an activity, and both sit below the shelf.

## The finding that matters more than any score

> "Every hidden thing in these seven is hidden **by the app**, never by a person. On the shelf the ambiguity is
> deliberately placed *between the two players* — the psychic's private meaning in Wavelength, the silent count
> in The Mind, the hand you cannot see in Hanabi. Ember's set inverts that: the phone is oracle and scorekeeper,
> so the couple spends the round facing the app sideways-on and the partner is a co-worker on a task, not a
> mystery to be solved." — critic b

That single observation explains the whole set's weakness. It is not a mechanic problem; it is a **direction of
information** problem. Every fix below is an application of it.

## Per game: consensus, dissent, and the one change

**Cascade** (35.0, best on tension) — *"a Mario Party 'tap together' minigame with a poker hand drawn on top"* (b);
*"the only one that feels like the shelf"* (a). Consensus fix: **give the payoff table teeth** — the bold/safe
stake is right but a split costs the same either way, so the strategic layer maths itself out. Dissent: d argues
it needs **asymmetry** (one of you knows something the other doesn't) before any polish.

**Trade** (34.7, best on decisions; *"a prompt deck with arithmetic"* — b) — **three of five critics named the
same killer: the clock has no teeth.** An expired round still plays the fallback *and still scores both sides*,
so the only real outcome of failing to agree is... the same as agreeing, one minute later. That is the top fix in
this whole document.

**Signal** (34.5) — *"Wavelength's clothes, Codenames Duet's structure, and neither game's source of truth"* (b).
**Already fixed** (this critique is what drove it): the app no longer holds the target; one player is the psychic
and the other reads them.

**Pulse** (31.5; best on skill, worst on decisions) — *"most physical tension, zero decisions; a QTE, not a game"*
(b). Consensus fix: **give the players a decision inside the timing** — e.g. a shared "push" that raises the
tempo, so the pair choose risk rather than only endure it.

**Blind Draw** (27.9) — the most-cut game: *"not a game; a graded toy"* (b), *"a shared activity with an automatic
grader"* (a). Consensus: the **automatic grader** is the problem, not the drawing. Fix: the *drawer* judges the
copy, or the couple score each other.

**A Life** (27.3; the most divided) — *"the only game with an arc, a secret, and an ending worth reaching"* (b, #1)
versus *"a relationship survey that asks you to optimize a marriage like a budget"* (d, #7). The split is about
**tone**, not structure: same mechanics read as meaningful or as a spreadsheet depending on framing. No change
recommended until the owner picks a side.

**Hot & Cold** (25.3; weakest novelty) — *"Battleship with the board erased"* (d), *"the hider is furniture"* (b).
Fix: **give the hider agency after hiding** — one relocation, or a score for a round the seeker fails.

## What to do, in the critics' order of leverage

1. **Trade: make expiry cost something.** Named by three critics as the single biggest structural weakness in the
   set. Small change, large effect.
2. **Cascade: make the stakes bite asymmetrically.** Either the split cost depends on the stake, or one player
   knows the deck (d's asymmetry note).
3. **Blind Draw: remove the machine grader.** Let the drawer judge the copy.
4. **Hot & Cold: give the hider a second decision.**
5. **Pulse: a decision inside the rhythm.**
6. **A Life: leave it alone until the owner says whether the tone is right.**

## Limits of this critique, stated

- Five critics, not a panel of experts; all five read **rules, not play**. A game that reads badly and plays well
  would be marked down here, and none of them could tell the difference.
- They disagree sharply on A Life (rank 1 vs rank 7) and on Blind Draw (keep vs cut), so treat per-game scores as
  *ranges with an argument inside them*, not verdicts.
- Two dispatched critics (cohere, cloudflare) never produced a review, and one (cloudflare) was a code model
  writing prose — its omission is not evidence of anything about the games.
