# Seat recovery — answer sheet and scoring rubric

The four questions in `docs/seat-recovery.md` close only when **the team's answers agree** and **each answer scores
10/10** against the rubric below. An answer that is merely consistent with mine is not congruence — congruence is
independent answers landing on the same choice for the same reasons.

## Rubric — what makes an answer 10/10

Each answer is scored on five criteria, 2 points each. A 10 requires all five.

| # | criterion | what it means |
|---|---|---|
| 1 | **Decision** | names one choice outright. "Depends" scores 0 unless it names the condition and the choice under each. |
| 2 | **Grounding** | ties the choice to a principle this product already runs on: consent is explicit · never block the pair · the record is the defence · history is private · the link is what survives. |
| 3 | **Cost named** | says what the choice gives up, or which failure it accepts. No free lunches. |
| 4 | **Boundary** | says what it explicitly does NOT do ("never lets a stranger self-serve"). |
| 5 | **Buildable** | works with the current room protocol (`join`/`append`/`reveal`), or names exactly what must change. |

## Question 1 — who approves a reclaim of seat X?

Choices: **(a)** any phone holding a seat · **(b)** only the phone holding the *other* seat.

## Question 2 — is the displaced device told it lost the seat?

Choices: **(a)** yes, an appended room event both can see · **(b)** no, it fails on its next action.

## Question 3 — does the claim-token link exist?

Choices: **(a)** yes, with constraints named · **(b)** no.

## Question 4 — what does each phone's room list say while a reclaim is pending?

Two lines, one per phone (the asker and the approver).

## Question 5 — is this a security problem here at all, or only availability?

Choices: **(a)** security (ownership of a private history) · **(b)** availability only (both partners already see
everything, both already append, so the only harm is being locked out) · **(c)** both, but one dominates — say which.

## Answer sheet — fill this in

```
Q1: <a|b> — reason (≤1 line):
Q2: <a|b> — reason:
Q3: <a|b> — constraints (if a):
Q4: asker says: …… | approver says: ……
Q5: <a|b|c> — reason:
Strongest argument AGAINST the leading proposal (A+C):
One failure mode the doc misses:
10/10 self-check: which criterion would you score yourself below 2 on, and why?
```

## Why the bar is this high

The room's `join` rule is the whole authorisation surface for a private history: `if (held && held !== id) return
{ ok: false, reason: 'seat X is taken' }`. Loosening it is a one-line change that is very hard to take back, and every
existing game depends on it. A quiet answer here becomes a quiet hole there.
