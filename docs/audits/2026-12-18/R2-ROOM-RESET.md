# R2 — in-room restart protocol for two-phone rooms (#1) — 2026-12-18

Ticket R2: in-room restart protocol for two-phone rooms. `Again` in TradeRoom/BlindDrawRoom
called `onclose` (exit to hub) because the room protocol had no reset event. This ticket adds
a `reset` event type handled by the room projections, so **Again starts a fresh run on the same
room code for both phones**.

## Design

- **`reset` is a room-level event, not a game move** (`src/lib/net/room.ts`). It is appended to the log like
  any other event (same `appendAt`/`append` path, same seat-token auth, same 409/auth surfaces), so both
  transports (loopback and http) get it for free. The server (`server/rooms.mjs`) needed **no changes** —
  it relays/stores/validates events via `appendAt`, which validates the reset like any other event.
- **Append-only log, marker is the boundary.** The reset marker stays in the log (seq = its position), so the
  wire never rewinds, an async client with a stale cursor still learns about it, and `version` keeps bumping.
- **Room state cleared on reset.** `append` recognizes `reset`: `revealedSeats: []`, `turn: null` (either
  seat moves first), seats/code/game untouched. A reset needs no reveal and no prior secret; it is allowed on
  an off-turn (room-level op, not a game move) and by either held seat. `seq` is still strict (position must
  equal log length) and the sender still must hold the seat.
- **Projection filter, not log truncation.** A shared `liveEvents(events)` helper returns the events from the
  last reset marker onward. Both game projections (`trade-room.ts`, `blind-draw-room.ts`) filter through it
  at the top of `project()`, so every view — realtime or async — is exactly the fresh round. No game had to
  grow reset logic of its own; the fresh-state rule lives in one place next to the protocol.
- **Idempotent / concurrent.** The marker is the boundary either way: a double-tap sends two resets (or the
  busy flag blocks the second), and concurrent resets from both seats collapse to the same boundary — the new
  round is fresh regardless. Duplicate resets stay as markers (append-only), they never duplicate a game.
- **Privacy preserved.** Reset does not change the wire's redaction story: pre-reset secrets remain tombstones
  for the other seat (`viewFor` is untouched), and the reset clears `revealedSeats`, which actually re-redacts
  anything that had been revealed. Old events stay in the log server-side as the couple's own record (same
  as the existing export/DELETE contract) — they never feed the new round's views.

## Files

- `src/lib/net/room.ts` — `reset` added to `EventType`; `GameEventType` export (game send builders never
  produce `reset`); `append()` accepts `reset` (off-turn allowed, clears reveals/turn); `liveEvents()` helper.
- `src/lib/net/games/trade-room.ts`, `blind-draw-room.ts` — `project()` filters through `liveEvents()`;
  `Send` type uses `GameEventType`.
- `src/lib/net/games/signal-room.ts`, `hot-cold-room.ts` — `Send` type narrowed to `GameEventType` (same
  change, no behavioural impact; the room-level `reset` is not a game send).
- `src/components/TradeRoom.svelte`, `src/components/BlindDrawRoom.svelte` — `Again` sends a `reset` event
  (disabled while busy) and keeps the room open in its fresh state; `Back`/exit semantics unchanged.
- `tests/net/room-reset.test.mjs` — **new** (33 assertions): protocol edges (auth, off-turn, wrong seq, empty/double/
  concurrent resets, `liveEvents` boundaries), transport path (Trade: play → reset → both seats fresh + new run
  playable; blind-draw: play → reset → both seats fresh), stale-cursor catch-up, privacy across reset.
- `tests/net/trade-room.test.mjs`, `tests/net/blind-draw-room.test.mjs` — updated to cover
  create/join → play → reset → **both seats fresh** + the fresh run is actually playable.

## Verification (2026-12-18)

- `node scripts/check-types.mjs` — PASS (errors=0, new=0)
- `node scripts/check-svelte.mjs --strict` — PASS (0 errors/warnings)
- `node node_modules/vite/bin/vite.js build` — rc0
- `tests/net/room.test.mjs` 38/0; `trade-room.test.mjs` 48/0; `blind-draw-room.test.mjs` 43/0;
  `room-reset.test.mjs` 33/0; plus transport 22/0, signal-room 32/0, hot-cold-room 24/0, identity 36/0,
  beat 27/0, deeplink 12/0, seat-auth PASS, seat-recovery 13/0, transport-health PASS, rooms-ttl-sweep 7/0
- Preview 4231 + `BASE=http://127.0.0.1:4231 timeout 60 node tests/trade.journey.mjs` — PASS (50 ok, 0 fail);
  `BASE=http://127.0.0.1:4231 timeout 60 node tests/blind-draw.journey.mjs` — PASS (39 ok, 0 fail).
  Preview killed (pid 903884; port 4231 confirmed closed).

## Residual risk

- The two-phones journey tests (`trade-two-phones.journey.mjs`, `blind-draw-two-phones.journey.mjs`) were NOT
  re-run: they need the rooms server + a pair of browser contexts, and the verify list in the ticket does not
  include them. The room components changed in a way that cannot affect single-phone surfaces (Again now
  resets inside the room instead of exiting), and the net/room tests cover the reset path.
- `server/rooms.mjs` keeps pre-reset events in the log (and in the export payload). That is the existing
  export contract ("everything the store holds for this room"); the delete endpoint remains the full-wipe
  path. Export/delete semantics unchanged on purpose.
- Reset is accepted for any held seat with no marker dedupe; two resets landing back-to-back is structurally
  safe (the marker is the boundary either way) but the superset of events in the log grows by one marker per
  reset. Bounded by couple-sized use (one extra marker per restart); acceptable.
