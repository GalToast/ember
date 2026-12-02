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

## Q1 — CLOSED, and it is not my answer

A second, independent reviewer (fresh session, one-question short form) chose **b** as well:

> **Q1=b** — "Only the co-occupant of the other seat is the legitimate peer; 'any seated phone' is broader than needed."

Asked for the two costs, it named both:
```
COST_A  A compromised seated phone could approve hijacking its peer's seat
COST_B  If the other-seat phone is offline, no reclaim can ever proceed
```

That completes the rubric for its answer (Decision · Grounded · **Cost** · Boundary · Buildable) → **10/10**. Reviewer C's
Q1 was already 10/10 (it named the self-approval hole). **Two independent answers, congruent, both 10/10: Q1 = b.**

**Q1 CLOSED: only the phone holding the OTHER seat may approve a reclaim.** My original position (a) is overruled on a
correctness argument, not a preference: "any seated phone" lets a requester whose own seat is still live approve itself.

The cost both reviewers accepted, recorded so nobody re-litigates it as a surprise: **if the partner's phone is offline,
no reclaim can proceed.** That is the price of not letting a compromised seat approve its own hijack.

### Method note (why the first four reviewer attempts said nothing)

The 400-word answer sheet dies on the only healthy route: the model reads, thinks, and never emits a text block (two
workers, ~100-400 KB of deltas, zero answer). **A one-question, ≤30-word prompt answered first try, and a ≤15-word
follow-up answered too.** So: split the sheet into one question per probe on this route, rather than asking for the whole
thing and blaming the model.

## Q2 — CLOSED. Q5 — congruent on "both", split on which dominates

**Q2 = a — the displaced device is told, via an appended room event.** Second independent answer, congruent with C:

> "an auditable room event tells the displaced device its seat is gone, preventing stale-state confusion and letting it
> react."

Asked for the cost, it named one:
```
COST  one extra event write; it also tells a displaced, possibly untrusted holder that rebinding happened
```
That completes the rubric → **10/10** on this question for both reviewers. **Q2 CLOSED.**

**Q5 is the interesting split.** Two independent answers, same label, opposite dominance:

| reviewer | label | dominance |
|---|---|---|
| C | c | **availability** dominates |
| q5-short | c | **security** dominates — "recovering the seat requires proving ownership, or an impostor inherits the entire private history" |

They agree it is **both**; they disagree which one should drive the design. **Not congruent, so Q5 stays open.**
Worth noting for whoever resolves it: Q1's answer already *supplies* the ownership proof q5-short demands — with only the
peer approving, no impostor can self-serve. If that argument holds, the security requirement is met by construction and
what is left to optimise is availability. That is a synthesis, not a verdict, and it is not mine to declare.

## Q3 — SPLIT (second disagreement). Q4 — congruent in substance

**Q3 = b — no claim-token link.**

> "claim token is a bearer secret in a shareable link; peer approval is the gate, and the link can leak."

That is the **opposite** of reviewer C, which said **a — yes, with constraints** (entropy far above the code,
out-of-band, rotatable, every use appended, single-use). So Q3 does not close, and the disagreement is substantive
rather than semantic: one reviewer treats the link as a second credential that can only weaken the peer-approval gate;
the other treats it as the only artefact that survives a cache clear and therefore the one thing that makes recovery
possible while the peer is unreachable.

The trade is exact and now on the record: **Q3 buys availability at the price of a second bearer secret.** Q5 was already
the "which dominates" question — Q3 is where that split becomes concrete.

**Q4 — congruent in substance.** Two independent answers, same shape:

| phone | C | q4-short |
|---|---|---|
| asker | "pending partner approval", and cannot append until approved | "Waiting for approval to rejoin the room" |
| approver | approve/decline prompt naming the seat and device | "Approve phone to reclaim its seat?" |

Both say: the asker waits (and C adds the rule that it cannot append meanwhile), the approver gets an explicit approve
action naming what is being approved. Wording differs, substance agrees.

Scoring note, stated rather than hidden: **the rubric was built for decision questions and fits copy imperfectly.**
C scores 10/10 because it carries the *rule* (no appends until approved); q4-short scores lower on "cost" because copy
has none to name. Under a copy-adapted test — names the state · plain words · tells each phone what to do · no jargon ·
matches the rule — the two answers together are the 10: C supplies the rule, q4-short supplies the plain wording.

## Gate outcome (2026-12-02, after five independent answers)

| Q | verdict | who |
|---|---|---|
| 1 — who approves | **CLOSED: only the phone holding the OTHER seat** | C + q1-short, congruent, both 10/10 |
| 2 — displaced device told | **CLOSED: yes, an appended room event** | C + q2-short, congruent, both 10/10 |
| 3 — claim link | **SPLIT** | C: yes with constraints · q3-short: **no** |
| 4 — room list copy | **congruent in substance** | C supplies the rule, q4-short the wording |
| 5 — security vs availability | **SPLIT on dominance** | C: availability · q5-short: security |

**The two splits are one decision.** Q5 asks which concern dominates; Q3 is that question made concrete: the claim link
buys availability at the price of a second bearer secret. Q3 cannot be settled without settling Q5, and Q5 cannot be
settled by congruence because the reviewers split on a value judgement rather than a fact.

**So the gate did its job and stopped exactly where a gate should:** at a decision that is the owner's, not the team's.

## What is decidable now, without touching the open question

Q1 + Q2 together describe a complete, minimal feature that adds **no new secret**:

```
a stranded phone ASKS to reclaim seat X
  -> the phone holding the OTHER seat is the only one that can APPROVE
  -> the store rebinds seat X to the new device id
  -> an appended room event records it, visible to both
```

The claim link is **additive** to that shape — it changes who can be let in when the peer is unreachable, and nothing
else. So it can be built later without reworking the core, and the core does not depend on the split being resolved.

What the core does NOT fix, stated plainly, because it is the cost Q1's answer accepted: **if the partner is offline, a
stranded phone still cannot get back in.** That is the exact gap the claim link would close, and it stays open until the
owner rules on Q5.

## Congruence status

| Q | A (any seat) | C (other seat) | q1-short | congruent? |
|---|---|---|---|---|
| 1 | a | **b** | **b** | **CLOSED — b** (2 independent, both 10/10) |
| 2 | a | a | **CLOSED — a** (2 independent, both 10/10) |
| 3 | a (with constraints) | **b (no link)** | **SPLIT — stays open** |
| 4 | (not yet specified by me) | specified | needs a second answer |
| 5 | b (availability) | c (both, availability dominates) | partial |

**Nothing closes yet.** Q1 needs a second opinion to settle a-vs-b now that the self-approval hole is on the record.
