# Seat recovery — when a phone loses its seat

**Status:** decided (D3, 2026-12-18). A2 = host-authenticated, single-use, short-TTL re-seat token; A1 = honest copy fallback when recovery is impossible.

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

## Decision (D3, 2026-12-18)

Two options, honestly:

| Option | Behaviour | Cost |
|---|---|---|
| **A1. Honest copy fallback** (recommended as fallback) | If identity is gone, show "this seat's key is gone — start a new room" and keep the partner's view honest; no protocol change | Small copy + journey; relies on R4 ended/unknown copy |
| **A2. Host re-seat (D3)** | Host mints a host-authenticated, single-use, short-TTL, expiring re-seat token for the other seat; new device joins with it; no PII in the mint receipt | Protocol + token route + tests |

**A1 remains the fallback state** when no host action happens. A2 is the active recovery path when the host mints a token. Do not ship an implicit A3 (durable identity cookie). Acceptance: token-gated unit + two-context journey + privacy doc update, plus a cleared-storage journey proving the A1 copy and honest partner view.

## Threat model

| attack | A1 | A2 |
|---|---|---|
| stranger guesses/holds the code, seat live | blocked (needs partner approval) | blocked (token required) |
| stranger holds the code, seat abandoned | blocked | blocked (single-use token) |
| hostile partner evicts the other | wins (they control approval) | wins (they can revoke token) |
| partner's phone offline | seat lost (no token to present) | seat lost (token expired) |
| link forwarded to a third party | no harm (link is a credential) | no harm (token single-use, TTL-limited) |
| cache clear / new device | **no recovery without token** | **recovery with valid re-seat token** |

No option defends against a hostile partner: they control their own seat and the approval. That is unavoidable and worth stating plainly.

## Options (on the record)

### A1. Honest copy fallback

If the phone's local record is lost (cache clear, reinstall, new device), the seat cannot be reclaimed through the app alone. The honest UI copy explains: "If a seat can't be recovered (storage cleared, token expired), start a new room — the honest fallback. No false promise that a seat can always be reclaimed." This is the default state; no protocol change required.

### A2. Host re-seat (D3 decision)

The host (current seat-holder) can mint a re-seat token via `POST /room/:code/reseat-mint`. The token:
- Is single-use: consumed on claim
- Has a short TTL: 15 minutes from mint (`ROOM_RESEAT_TTL_MS`, expires after)
- Contains no PII: the mint receipt is just the token string
- Stores only its sha256 hash: never the plaintext token in room state or views
- Allows a stranded phone to reclaim the seat via `POST /room/:code/reseat-claim`

Cost: a server-side endpoint (`POST /room/:code/reseat-mint`, `POST /room/:code/reseat-claim`), a request surface on the stranded phone, and an approval prompt on the partner's phone (optional, since the token proves hosthood).

## Open questions

1. **Who may mint the re-seat token?** The current seat-holder (who presents their valid seat token), or the partner (who holds the other seat). Either way, the server validates the requester holds the current seat token before minting.
2. **What is the TTL?** 15 minutes from mint (`ROOM_RESEAT_TTL_MS`) — short enough to bound a leaked token, long enough to move to the new phone.
3. **What does the room list say** while a re-seat is pending — or does the token flow happen entirely outside the room list UI?
4. **Should the partner be able to revoke the re-seat token?** Yes — the partner (who holds the other seat) can effectively revoke by minting a new token or deleting the room.

## Implementation (A2: host re-seat, server/rooms.mjs)

- `POST /room/:code/reseat-mint` — a current seat-holder (either seat) presents their seat token; server mints a single-use, 15-minute-TTL re-seat token (hash-only under `room.reSeatTokens`, no PII in receipt)
- `POST /room/:code/reseat-claim` — stranded phone presents the re-seat token + senderId; server releases the old seat assignment, assigns to the new senderId, issues a fresh regular seat token, consumes the re-seat token
- On success: the new device can join the room with a regular seat token; the old device's token is dead

The room log stays append-only: the old id's events remain attributed to the seat, and the reassignment is itself an event (if the game reducer chooses to emit one).

## Related

- `docs/multiplayer.md` — general multiplayer protocol
- `server/rooms.mjs` — re-seat token endpoint implementation
- `tests/net/seat-auth.test.mjs` — seat-token auth tests, now including re-seat token flow
- `tests/net/seat-recovery.test.mjs` — gap documentation, now with cleared-storage test coverage
- `docs/plans/2026-12-18/04-rooms-two-phone-reliability.md` — D3 decision anchor