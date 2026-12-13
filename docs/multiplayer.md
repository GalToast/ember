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
the token too, so the seat stays held until the room expires — the recovery flow remains the open decision
in `docs/seat-recovery.md`, now with the token as its obvious carrier.

## What is built and proven (`src/lib/net/room.ts`, `tests/net/room.test.mjs`, 38 assertions)

- seat claim, refusal to steal a seat, refusal for one device to hold both, reconnect reclaim
- **authorisation**: a connection cannot move for the other seat, cannot move out of turn, cannot jump the order
- **privacy**: the author sees their own secret, the other seat receives `[hidden]`, the real log is untouched,
  reveal publishes it, revealing a seat with no secret is refused
- **seat auth**: join issues a per-seat token (hash-only at rest, stripped from every view); poll/stream/events
  401 without it — code + `?seat=` alone reads nothing; reclaim rotates; pre-token persisted seats release on load (`tests/net/seat-auth.test.mjs`)
- **async**: `since(cursor)` catch-up after days away, `watch()` answers "is it on me or on them", unread counts
  never leak a payload, `staleness()` flags two days of silence without ever costing a player a turn
- **convergence**: two devices adopt each other's events and agree on `digest()`; replay is idempotent per seq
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

## Where the room version must differ from one phone — stated, not drifted

**Trade's expired round has no fallback, and cannot have one.**

On one phone, an expired Trade round still plays the prompt that both players ranked highest in common
(`fallbackPick` in `src/lib/minigames/trade.ts`), so "the night never dead-ends". The room version shows the expiry and
moves on. That looks like drift and is not: computing that fallback requires **both private rankings on one device**,
which is the single thing this version exists to prevent. The one-phone engine can do it because the phone already holds
both tables; the room cannot, and asking the seats to publish rankings to enable it would undo the game.

So the room's expiry costs the round's value and says so, instead of substituting a shared pick. If a future revision
wants the one-phone behaviour here, it needs a rule that leaks ONE CELL (e.g. "you ranked their pick 5th") rather than
the list — a real design change with its own privacy argument, not a port.

## Tested on real phones (2026-12-01)

Both games' whole point is two devices, so a Chromium pair is evidence with a caveat. First real session:
**OnePlus 7T Pro (USB) + Samsung S23 (wireless adb)**, both on Chrome, Blind Draw played end to end — draw, blind copy,
judge, reveal, next round with the roles swapped.

**How they were wired (repeatable):**

```
ANDROID_ADB_SERVER_PORT=5038 ADB=C:/Users/HP/repos/platnew/platform-tools/adb.exe \
  node scripts/phone-pair.mjs --open [--room=ABCD]
```

That reverses both ports on every attached device, asks each PHONE to fetch the app, and reports per-device pass/fail
(non-zero exit if any fails). It exists because the manual version cost two debugging rounds — see below.

Underneath it is still:

```
adb reverse tcp:4173 tcp:4173      # app (vite preview)
adb reverse tcp:8891 tcp:8891      # the room store
am start -a android.intent.action.VIEW -d "http://127.0.0.1:4173/?nodemo&staticDev=1"
```

`adb reverse` is the trick: it tunnels each phone's loopback to this box over the existing adb link, so **no wifi
routing and no LAN IP** are involved. It is also where the first hour went:

- **`localhost` is not `127.0.0.1` on Android.** Chrome on the S23 resolved `localhost` to `::1`, and adb reverse binds
  IPv4 only → `ERR_CONNECTION_REFUSED`, while `curl localhost` on the same phone worked (IPv4). Use `127.0.0.1`.
- **A wireless adb transport silently drops its reverses** when it reconnects. `adb reverse --list` is the check; the
  probes returning 000 are the symptom.
- **The origin must stay stable.** `localhost` and `127.0.0.1` are different storage origins, so switching lost the
  phone's room binding and its device identity. In production this is one fixed origin.
- **`svc power stayon true`** on both, or the screens lock mid-game.

**Games played on hardware (2026-12-01):** Blind Draw (full round, both roles), Hot & Cold (hide, seek, answer), and
Signal (commit dials, read the hidden one, reveal). **Trade is still browser-only.** Signal also confirmed the phone can
rotate to landscape mid-game without losing the round.

**What only a real phone found:**

1. a copier in a room with **no events at all** was told *"waiting for them to judge"* — a judgement that could not
   exist yet. `waiting` is three states and the copy must say which (fixed, with a test).
2. the judge screen said **"you are drawing"** while asking for a verdict (fixed).
3. the status line was printed **twice** in the waiting panel (fixed).

**A room link now works on the phone that has never seen it.** `?room=ABCD` used to answer *"that room is not on this
phone any more"* — on exactly the phone the link was meant for. The router now joins the room (free seat, then
remembered), and the journey `tests/net/room-link-join.journey.mjs` fails without the fix (verified by reverting it:
the surface never appears) and passes with it. Two bugs had to be fixed for one feature: refusing instead of joining,
then asking for seat `a` first — held by the creator — and reporting *"that room is full"*.

**The gap it exposed (open, decision doc: `docs/seat-recovery.md`):** a phone that loses its local record cannot reclaim its seat — the store identifies seats
by device id, so a cleared cache/reinstall orphans the old seat and the room answers *"seat a is taken"*. For a couple
who keeps one room for weeks this matters. Options: a reclaim token in the room link, or letting a seat whose sender is
absent be taken over after a timeout. **Not decided — it is a product call about how much history a stranger with the
code could inherit.** Seat tokens (above) sharpen this by design: loss of the local record also loses the credential,
so any recovery flow must carry a reclaim path that does not reopen code-only access.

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
   **And a reveal publishes a whole SEAT, not one event:** `revealedSeats` un-redacts *every* secret that seat ever
   sent. If a game has two secret kinds, publish with a public `move` carrying the value instead of revealing the
   seat — Trade does exactly this, because revealing the pick would have handed over the private ranking. The failure
   mode is silent: the partner's phone simply receives the second secret in full, with no error anywhere.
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
