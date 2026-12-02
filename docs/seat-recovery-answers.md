# Seat recovery — answers, scoring, congruence

Gate (owner's rule, 2026-12-02): a question closes only when **two or more independent answers agree** and **each
answer scores 10/10** on the rubric in `docs/seat-recovery-rubric.md`.

Rubric, 2 points each: **Decision named · Grounded in a principle · Cost named · Boundary stated · Buildable**.

## Reviewer C — first real answer (inherited-goal disabled, answered the sheet)

| Q | C's choice | note |
|---|---|---|
| 1 | **b — only the phone holding the OTHER seat** | "any seated phone degenerates when seat X's own holder is the seated one" |
| 2 | **a — yes, an appended room event** | "a silent rebind is indistinguishable from theft" |
| 3 | **a — yes, with constraints** | token entropy far above the 4-letter code, out-of-band, rotatable/revocable, every use appends an event |
| 4 | asker: "pending partner approval", no appends until approved · approver: normal + approve/decline naming the seat and device | |
| 5 | **c — both, availability dominates** | "the dead-id lockout is a pure availability failure… but option B turns the 4-letter code into a takeover primitive" |

C's attack on A+C: the claim token is a **second secret surface** and "a token in a URL is a standing bearer credential
if it leaks"; and A still blocks the pair whenever the partner is unreachable.

C's missed failure (mine too, and it is the sharpest thing anyone has said): **both phones lose storage at once** — no
live seat exists to approve (A fails) and the link may never have been saved off-device (C fails). There is no recovery
anchor outside the two phones.

Scoring C: Decision 2/2 · Grounded 2/2 · Cost 2/2 · Boundary 2/2 (explicit: the requester may not self-approve) ·
Buildable 1/2 (the `join()` snippet has no append/pending/token path — it names the need but assumes a store that the
snippet does not show). **9/10** — one point short on buildability, fixable by naming the store changes.

## My position (one data point, not the gate)

Q1 **a (any seated phone)** · Q2 a · Q3 a (single-use, expiring, revocable) · Q5 b (availability only).

**C disagrees with me on Q1 and Q5, and is right on Q1.** With seat X's holder alive, "any seated phone" lets the
requester approve its own reclaim; "the other seat" cannot. That is a correctness argument I missed, not a preference.

Q5 remains genuinely contested: C says both, availability dominates; I said availability only. Both agree availability
dominates, so the *choice* may already be congruent even though the label differs.

## Congruence status

| Q | A (any seat) | C (other seat) | congruent? |
|---|---|---|---|
| 1 | a | **b** | **NO — C is better reasoned** |
| 2 | a | a | needs a second answer |
| 3 | a | a | needs a second answer |
| 4 | (not yet specified by me) | specified | needs a second answer |
| 5 | b (availability) | c (both, availability dominates) | partial |

**Nothing closes yet.** Q1 needs a second opinion to settle a-vs-b now that the self-approval hole is on the record.
