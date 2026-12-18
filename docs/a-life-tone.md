# A Life: the one game the critics could not agree on

Two of the five outside critics put **A Life** first; two put it near the bottom. That split is worth understanding
before touching the game, because the disagreement is not about mechanics — the mechanics are identical in both
readings. It is about **tone**, and tone is the owner's call.

## The two readings, in their own words

> **Ranked #1 (critic b):** *"the only game in the set with an arc, a secret, and an ending worth reaching — the
> acts build on each other and the final reveal reframes what you chose in act one."*

> **Ranked #7 (critic d):** *"a relationship survey that asks you to optimise a marriage like a budget — every
> choice is a tradeoff with a number attached, and the numbers are doing the emotional work that the writing
> should be doing."*

Same game. The difference is whether the numbers read as **consequences you live with** or as **a spreadsheet**.

## What that means concretely

A Life tracks resources across acts (time, closeness, money, energy) and spends them on choices. Two things are
true at once:

1. The tracking is what gives the arc its weight — an act-three choice lands because act one is still being paid
   for.
2. The tracking is also what makes the game legible as an optimisation problem, and a couple who optimises is not
   having the conversation the game wants.

## The question for Fred

**Which of these is A Life?**

- **(a) A story you happen to be spending.** Keep the resources, but stop showing the numbers. The consequences
  appear as lines in the epilogue ("you never had the money for the trip, and neither of you brought it up"),
  computed from the same state. Nothing is removed; the ledger becomes invisible.
- **(b) A negotiation with a shared budget.** Lean in. Show the numbers, make them a table the couple can point
  at, and let the game be about the argument over scarce time — which is a real thing couples do and rarely get to
  do playfully.

There is no third option that is not a fudge: a half-hidden ledger reads as a bug, and a fully-hidden one makes
the choices feel weightless.

## My read, if it helps

**(a)** fits what the set is for — the other six games are about reading each other, and a visible spreadsheet is
the one thing that pulls attention off the person opposite you. It also keeps the critics' #1 reading intact
without giving up the arc. But it is a real design change (the epilogue does more work, and the numbers stop being
a safety net for clarity), so it should be the owner's call rather than mine.

## Decision (2026-12-18)

The owner chose **(a) A story you happen to be spending.**

What changed:

- `src/components/minigames/Life.svelte` no longer renders resource meters in the chapter outcome or the record.
- `OBJECTIVES` texts state the goal in words ("money to spare", "little friction between you", "more than once");
  the thresholds stay in code and still decide met/missed.
- `profileOf()` says a resource ending in words ("You ended with friction still between you."). Count-based
  exposures keep their counts; the hidden ledger never shows a resource number.
- Mechanics, endings, the carry table and the record are unchanged.
