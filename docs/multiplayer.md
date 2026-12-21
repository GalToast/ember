# Two phones: realtime and async

Fred's requirement, 2026-11-30: *"we do need multiplayer games that two partners who both have the app can also
play together"*, and *"some should be real time so you play when you're both on, but some should be async so
couples can play when either is free and the other can get to it."*

That is two modes, and the important design decision is that **they are the same protocol with a different cursor
speed**, not two features.

## The one idea

A room is an ordered log of events. A phone holds a **cursor**: the number of events it has seen.

| | cursor advances | what the player sees |
|---|---|---|
| **realtime** | while they watch (socket pushes each new seq) | the partner's move lands in ~100 ms |
| **async** | when they next open the app (HTTP `GET ?since=N`) | "3 unread · your move" on the home screen |

Every game is written against the same reducer over that log, so a game does not know which mode it runs in. That
is what stops us building two of everything.

## The property everything else rests on

**Redaction happens at the wire, not in the UI.** A phone is never *sent* the thing it must not know.

```ts
viewFor(room, seat)   // other seats' `secret` events become { payload: '[hidden]' }
```

Any "hide it in the view" scheme is one devtools panel from being a lie, and this app is a couple's private thing
— reading your partner's secret out of a devtools console is exactly the failure that would end trust in it. So
the rule is structural: the transport sends `viewFor`, never `room.log`.

The envelope survives redaction (`type: 'secret'`, `seat: 'a'`), so the other phone can still say *"they have
chosen"* — presence without content. A `reveal` event publishes a seat's secrets for good; that is the payoff
moment and it is a deliberate, logged act.

**A seat is a credential, not a query parameter.** Joining issues a per-seat token; the store keeps only its
sha256 hash and strips it from every view. Poll, stream, and event append all require it (`x-room-token`
header; the SSE stream takes it as a query param because `EventSource` cannot set headers) — knowing the
four-letter code and asking for `?seat=<partner>` returns 401, and reclaiming a seat requires its current
token (which rotates on reclaim). The tradeoff is deliberate: a phone that loses its local record has lost
the token too, so the seat stays held until the room expires — the recovery flow is now resolved by D3 (A2
host re-seat token), as documented in `docs/seat-recovery.md`.

## What is built and proven (`src/lib/net/room.ts`, `tests/net/room.test.mjs`, 38 assertions)

- seat claim, refusal to steal a seat, refusal for one device to hold both, reconnect reclaim
- **authorisation**: a connection cannot move for the other seat, cannot move out of turn, cannot jump the order
- **privacy**: the author sees their own secret, the other seat receives `[hidden]`, the real log is untouched,
  reveal publishes it (author seat only, current round only), revealing a seat with no current-round secret is refused;
  a reset re-redacts every pre-reset secret permanently and withholds a pre-reset `reveal` payload from the other
  seat too (view, `watch()` and `since(view, 0)` catch-up; the author keeps its own) — real Signal, Hot & Cold and
  Blind Draw reveal shapes are pinned; `adopt()` merges a redacted wire view (tombstoned secrets and pre-reset
  reveals) under the same authorisation rules and treats a tombstoned reveal as authorization-neutral (recorded
  in the log, never added to `revealedSeats`, so it cannot publish a current-round secret), while `append()` stays
  strict for live events (`tests/net/room-redaction-fuzz.test.mjs`, 226 assertions; reset wire coverage in
  `tests/net/room-reset.test.mjs`, 79 assertions)
- **seat auth**: join issues a per-seat token (hash-only at rest, stripped from every view); poll/stream/events
  401 without it — code + `?seat=` alone reads nothing; reclaim rotates; pre-token persisted seats release on load (`tests/net/seat-auth.test.mjs`)
- **async**: `since(cursor)` catch-up after days away, `watch()` answers "is it on me or on them", unread counts
  never leak a payload, `staleness()` flags two days of silence without ever costing a player a turn
- **convergence**: two devices adopt each other's events (including a redacted wire view with tombstoned secrets and pre-reset reveals; tombstoned reveals stay authorization-neutral) and agree on `digest()`; replay is idempotent per seq
- codes are 4 characters with no ambiguous letters — someone will read one aloud across a room

## Which games work in which mode

The mode is a property of the *decision structure*, not of the code:

| game | async | realtime | why |
|---|---|---|---|
| **A Life** | ✅ best fit | ✅ | one decision per act; days apart is thematically right |
| **Trade** | ✅ | ✅ | both rank privately, then one reveal — the 60 s clock is realtime-only |
| **Signal** | ✅ | ✅ | psychic sets, partner reads; the two-screen split makes the asymmetry real |
| **Hot & Cold** | ✅ | ✅ | hide / seek, one move each |
| **Blind Draw** | ✅ | ✅ | draw, copy BLIND, judge — the drawer is the judge, so no warmth feedback is needed |
| **Cascade** | ❌ | ✅ | simultaneous taps; its stakes need to be *live* to bite |
| **Pulse** | ❌ | ✅ | rhythm is the game |

The realtime-only two are also the two the critics ranked highest on tension (Cascade 7.8, Pulse 7.0 on that
axis). That is not a coincidence: **tension comes from simultaneity**, and async cannot fake it.

## The asymmetry problem, solved by two screens

The outside critics' central finding was that every hidden thing was hidden by the app, never by a player. Two
phones change what is possible:

- **Signal**: the psychic's phone sets the target; the partner's phone literally does not receive it. Before, the
  app held it and the pair co-guessed a stranger.
- **Cascade**: the asymmetry fix a critic asked for is *impossible* on one screen — you cannot hide a marker from
  one player looking at the same phone. With two screens it becomes trivial. This is the strongest argument for
  multiplayer beyond convenience.
- **Trade**: both rank on their own phone, so no one can see the partner's ranking by glancing.

## Current state (measured 2026-11-30)

| piece | where | proof |
|---|---|---|
| protocol (seats, append, redaction, cursor, reveal) | `src/lib/net/room.ts` | `tests/net/room.test.mjs` 38 |
| client (loopback + http/SSE, RoomClient) | `src/lib/net/transport.ts` | `tests/net/transport.test.mjs` 22 |
| what a phone remembers (identity, room list, copy) | `src/lib/net/identity.ts` | `tests/net/identity.test.mjs` 36 |
| deep links (`?room=ABCD`) | `src/lib/net/deeplink.ts` | `tests/net/deeplink.test.mjs` 12 |
| store (HTTP + SSE + JSON files) | `server/rooms.mjs` | `tests/net/rooms.server.test.mjs` 21 |
| **Signal** | `games/signal-room.ts` + `SignalRoom.svelte` | adapter 32 · two-phone 24 |
| **Hot & Cold** | `games/hot-cold-room.ts` + `HotColdRoom.svelte` | adapter 24 · two-phone 15 |
| **Trade** | `games/trade-room.ts` + `TradeRoom.svelte` | adapter 24 · two-phone 12 |
| **Blind Draw** | `games/blind-draw-room.ts` + `BlindDrawRoom.svelte` | adapter 25 · two-phone 12 |

## Seat recovery (D3 decision, 2026-12-18)

**The gap:** a phone that loses its local record (cache clear, reinstall, new device) cannot reclaim its seat — the store
identifies seats by device id, so a cleared cache/reinstall orphans the old seat and the room answers *"seat a is taken"**.
For a couple who keeps one room for weeks this matters.

**D3 decision:** A2 = host-authenticated, single-use, short-TTL re-seat token.

- **A2. Host re-seat:** The current seat-holder can mint a re-seat token via `POST /room/:code/reseat-mint`. The token:
  - Is single-use: consumed on claim
  - Has a short TTL: 24 hours from mint (expires after)
  - Contains no PII: the mint receipt is just the token string
  - Stores only its sha256 hash: never the plaintext token in room state or views
  - Allows a stranded phone to reclaim the seat via `POST /room/:code/reseat-claim`
- **A1. Honest copy fallback:** If a seat can't be recovered (no valid re-seat token), the UI shows honest copy:
  "If a seat can't be recovered (storage cleared, token expired), start a new room — the honest fallback. No false
  promise that a seat can always be reclaimed." This is the fallback state when no host action happens.

**Related:** `docs/seat-recovery.md` — detailed decision document; `server/rooms.mjs` — re-seat token endpoint implementation.

Gates: `npm run test:rooms` (adapters, no store needed) and **`npm run qa:rooms`** (the six two-phone journeys; it
refuses to run unless a store answers *and* the build carries `VITE_ROOMS_URL` — without both the app silently falls
back to loopback and the journeys test nothing about the wire).

## Adding a fourth two-phone game

The three that exist all follow the same shape, and the shape is the point:

1. **An adapter, pure and testable** — `src/lib/net/games/<game>-room.ts`. It maps the game's rounds onto room
   events and projects a seat's view back. No DOM, no transport, no clock.
2. **The private thing must belong to a PLAYER, not the app.** Signal's target, Hot & Cold's spot, Trade's ranking:
   each is held by one phone and the other never receives it. If the app holds it, the couple is co-playing a
   machine — which is the defect all three were built to fix.
3. **Two events when one value is both private and necessary.** A hidden secret reaches the other phone as a
   tombstone, and a tombstone cannot say *what* it was. If the partner must know something happened (a pick was made,
   a rung was chosen), publish a small PUBLIC marker beside the private value.
4. **A reveal carries its payload.** The wire is append-only, so an event the partner already received can never be
   un-redacted. Publishing means a NEW event carrying the value — not a flag on the old one.
   **And a reveal publishes a whole SEAT for the current round, not one event:** `revealedSeats` un-redacts *every*
   secret that seat sent since the last reset. Only the authoring seat may reveal itself, and only when it has a
   secret in the current round; a reset makes pre-reset secrets unrevealable and they stay tombstones permanently.
   Because a reveal event carries the value itself (Signal's `target`, Hot & Cold's `point`, Blind Draw's `stroke`),
   `viewFor` also replaces a pre-reset reveal's payload with `[hidden]` for the other seat — the view, `watch()` and
   any `since(view, 0)` catch-up scan carry no old-round token; the author still sees its own payloads. A reset does
   not erase what a phone already saw while the round was live, so a partner catching up from a cursor at or before
   the reset only ever receives the tombstone. If a game has two secret kinds, publish with a public `move` carrying
   the value instead of revealing the seat — Trade does exactly this, because revealing the pick would have handed
   over the private ranking. The failure mode is silent: the partner's phone simply receives the second secret in
   full, with no error anywhere.
5. **Whoever holds the secret adjudicates, when feedback depends on it.** Hot & Cold's temperature is a function of
   the spot; Blind Draw's score is a function of the stroke. Rather than the app computing either, the phone that
   holds the secret answers — temperature as a band per tap, the copy as one of three verdicts. This is also where the
   outside critics' fix and the privacy model become the same change: Blind Draw's fault was "an automatic grader",
   and letting the drawer judge is exactly what removes the machine from the loop.
6. **A surface** — `src/components/<Game>Room.svelte`, routed by `room.game` in `GamesHub`, with a `data-phase`
   attribute (every journey asserts on it) and every send going through a checked helper: **`RoomClient.send` returns
   `{ok:false}` instead of throwing, and an unchecked send fails silently.**
7. **Never write the identity by hand.** Every mutation goes through the queue
   (`src/lib/net/identity-write-queue.ts` via `rememberRoom` / `syncRoomTurn`), and the patch names the fields it
   changes — never `{ ...stored }`. Two read-modify-writes against the whole identity is how the same lost update
   shipped three times: the turn you set is silently put back by a cursor write that read the record earlier. The
   queue computes from the CURRENT record, and a test with a CONTROL case fails if that property is removed.
8. **A two-phone journey** in `tests/net/`, then add it to `scripts/rooms-qa.mjs`.

Realtime games (Cascade, Pulse) cannot follow this path — their tension is simultaneity. See `docs/realtime-games.md`.

## Honest limits

- Nothing here is networked yet: this is the protocol and the proof that it protects secrets. The store, the SSE
  stream, and the adapters are all still to come.
- WebRTC is deliberately **not** the first transport: manual signalling (paste a code) is a worse experience than
  a 4-letter room code, and the rooms need a durable store for async anyway, so a tiny HTTP service is the thing
  that serves both modes. Peer-to-peer only becomes interesting if we want zero infrastructure.
- Async has a real product hazard: a couple can drift. `staleness` names it; the design must not make it feel like
  a chore ("you owe me a move"), so nudges live on the home screen and never in a notification that shames.