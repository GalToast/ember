# Seat recovery — when a phone loses its seat

**Status:** proposal, needs the owner's call. Raised 2026-12-01 from a real failure on real hardware.
**Baseline locked by:** `tests/net/seat-recovery.test.mjs` (today's behaviour, so any change here is deliberate).

## The failure that raised it

A room seat is bound to the phone's **device id** (`identity.id`, a random id in `localStorage`). On the OnePlus, an
origin change (`localhost` → `127.0.0.1`) minted a new identity, and the phone could no longer enter its own room:

```
seat a is taken
```

The seat was held by the *old* id of the *same physical phone*. Nothing could release it. In production the origin is
fixed, so that exact route is a testing artefact — but the same state is one cleared cache, one "remove site data", one
reinstall, or one new phone away. For a couple keeping one room for weeks (the async model this app is built on), that
means **losing the room, the history, and the streak**, silently.

## What a seat actually controls

| capability | requires |
|---|---|
| read the room's full event log | the seat |
| append events as that seat | the seat **and** the same `senderId` the seat is bound to |
| un-redact that seat's secrets (`reveal`) | the seat, via the room's reveal contract |

So re-taking a seat is not "rejoining a game" — it is **inheriting everything that seat has said**. That is why this is
a product decision about trust rather than a bug fix.

## Options

### A. Partner-admitted reclaim *(recommended)*

The stranded phone asks; the **seat-holding partner approves**; the store rebinds the seat to the new `senderId` and
appends a room event recording it.

- Cost: a store capability (`POST /room/:code/reclaim` + `POST …/reclaim/:id/approve`), a request surface on the
  stranded phone, an approval prompt on the partner's, one new event type.
- Risk: none to a stranger — they cannot self-serve. The risk is only that a partner approves carelessly, which is the
  same trust the whole product already runs on.
- Fits the shape of everything else here: consent is explicit, dated, and on the record.

### B. Timeout takeover

Anyone holding the code may take a seat that has been silent for N minutes.

- Cost: small (a timer and a rule inside `join`).
- Risk: a stranger with the code inherits the seat's private history, and **an offline partner loses their seat in the
  middle of a night** — the exact "never block the pair" failure the async model exists to avoid. A phone in a bag for
  two hours would be evicted.

### C. Reclaim token in the link

`?room=ABCD&claim=<secret>`; the phone that opens the link proves it held the seat.

- Cost: small, and it makes *"tap the link in our thread"* a real recovery path — the link usually survives a cache
  clear (it is in their messages), which the token in `localStorage` does not.
- Risk: the link becomes a credential. Forwarding the link hands over the seat. Mitigation: single use, bound to the
  room, expiring, and revocable by the partner.

### D. No recovery (today)

A cleared cache orphans the seat permanently and the room is dead for that pair.

- Cost: zero.
- Risk: the failure is silent and total.

## Threat model

| attack | A | B | C |
|---|---|---|---|
| stranger guesses/holds the code, seat live | blocked (needs partner approval) | **wins after the timer** | blocked (no token) |
| stranger holds the code, seat abandoned | blocked | wins | blocked |
| hostile partner evicts the other | **wins** (they approve a takeover) | wins | wins |
| partner's phone offline | no harm | **seat lost** | no harm |
| link forwarded to a third party | no harm | no harm | **seat lost** unless single-use/expiring |

No option defends against a hostile *partner*: they control their own seat and the approval. That is unavoidable and
worth stating plainly rather than designing around.

## Recommendation

**A now, C as the fast path, never B for a seat that holds history.** A is the only option where the consent is
explicit and the record shows who let whom in. C is what makes it usable in one tap — the link is already in their text
thread — but it must be single-use and revocable, or it becomes option B with extra steps.

B might be defensible for a room with **no history at all** (a fresh room whose creator never returned), because there
is nothing to inherit. If we adopt it at all, scope it that narrowly and say so in the copy.

## Open questions for the owner

1. **Who may approve?** Both seats, or only the seat that is *not* the one being reclaimed? (I would say both — either
   phone is the pair.)
2. **Does a reclaim invalidate the old device?** Yes by definition — but should the stranded phone be told it lost the
   seat, or just fail on its next action? (I would append a visible room event: "seat a moved to a new phone".)
3. **Should C exist at all?** It is the difference between "your partner admitted you" and "you tapped the link in your
   own thread"; the second is faster and the risk is a forwarded link.
4. **What does the room list say** while a reclaim is pending — "waiting for them to admit your new phone"? That is a
   new state the home screen has never had.

## Implementation sketch (if A is approved)

```
POST /room/:code/reclaim      { senderId }          -> { ok, pending: true }      (no seat needed)
POST /room/:code/reclaim/ok   { senderId, seat }    -> rebind seat -> senderId    (approver must hold the other seat)
event: { type: 'state', payload: { seatMoved: 'a', at } }  -> in the room log, visible to both
```

The room log stays append-only: the old id's events remain, attributed to the seat, and the rebind is itself an event.
Nothing is rewritten — the same rule that makes `reveal` honest.
