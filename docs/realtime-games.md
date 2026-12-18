# Realtime games: Cascade and Pulse across two phones

Six games play across two phones: Signal, Hot & Cold, Trade, Blind Draw, **Cascade**, and **Pulse**. The first four
are turn-based in disguise and work async. Cascade and Pulse are the simultaneous pair — their tension is landing
the same beat — so they need a shared clock, low-latency events, and a stated rule for a partner who disappears.
This note is the as-built record; the owner's rule decision is in `docs/OPEN-DECISIONS.md` §2.

## Decision: abandon on silence

When one seat misses **two consecutive rounds/beats** while the other seat tapped at least once during that
streak, the run ends on both phones and the screen says so:

- the missing seat sees `you missed two beats — the round ended.`
- the partner sees `they missed two beats — the round ended.`

The abandoning round's outcome is **not applied** (score, chain/thread or streak/slips do not change on that
round), so nothing visible is lost on the abandon moment. One miss alone does not end the run; a tap on the next
round resets the streak. Both phones derive the abandon locally from the same events and clock, so no phone has to
tell the other it gave up.

## Shared clock and event order

The store owns the clock and the order:

- `POST /room/:code/events` ignores the sender's `event.at`. The store stamps the appended event with its own
  `Date.now()` and returns `{ version, seq, head, at }` with that stamp.
- `GET /room/:code/time?seat=a|b&clientAt=N` (seat-token checked) echoes `clientAt` and adds `storeAt`.
- `RoomClient.syncClock()` sends three probes. `probeOffset()` (`src/lib/net/beat.ts`) picks the sample with the
  smallest round trip and estimates `offset = storeAt - (clientAt + receivedAt) / 2`; no usable sample keeps 0.
  `RoomClient.storeNow()` is `Date.now() + clockOffset`.
- `RoomClient.catchUp()` replaces a known sequence's optimistic event with the pulled copy, so a phone's own event
  gets the store's `at` as well. Events are ordered by `seq`, never by sender timestamps.
- Round origin is derived from data: Cascade uses the earliest store `at` among a round's events (duplicate opens
  converge on the minimum); Pulse uses the earliest store `at` among `{ kind: 'start' }` events.

Both phones receive the same log and project it with the same pure function, so views and deadlines match.

## Cascade (two-phone mode)

Pure projection: `src/lib/net/games/cascade-room.ts`; surface: `src/components/CascadeRoom.svelte`.

- Room code seeds a deterministic event sequence (`codeSeed`, FNV-1a); event `r` is
  `nextEvent({ ...initRun(), played: r }, seed, [])`. The single-device `anchors` option is omitted, so stale
  local anchors cannot split the phones.
- A round opens with a `move` payload `{ round, kind: 'open' }`, posted automatically once the projection reports
  `needOpen` (a round has no events yet). The round origin is the earliest store stamp in that round; window length
  follows the current act (`windowMs(chain)`: 2400 / 1600 / 1000 ms).
- Taps are `move` payloads `{ round, kind: 'tap', choice: 0 | 1, tappedAt }` where `tappedAt` is `storeNow()`.
  A tap counts only if it is the first valid tap for that seat in sequence order, has choice 0/1, has a finite
  `tappedAt` inside `[origin - 120 ms, deadline]`, and reached the store by `deadline + 500 ms`.
- A round resolves when both seats have valid taps (resolution time = later `tappedAt`) or at the deadline
  (`origin + window`). Scoring mirrors the single-device reducer: matching choices agree on the category and add
  1 to the chain (2 for a bold stake, restoring one thread up to 3); a split or silence resets the chain and
  removes one thread. A split where both tapped also records a divergence. Win at chain 8, loss at thread 0, cap
  24 played rounds.
- After resolution, a 900 ms beat window shows both choices (`the same` / `not the same`). During the run the
  other phone shows only `they tapped` or `waiting for them`; the partner's actual choice is not revealed early.
  After the beat, the next round opens.
- Abandon rule applies per resolved round. When triggered, `phase` becomes `result`, `abandoned` is true, and
  `absent` names the missing seat.

## Pulse (two-phone mode)

Pure projection: `src/lib/net/games/pulse-room.ts`; surface: `src/components/PulseRoom.svelte`.

- A run starts with a `move` payload `{ kind: 'start' }` (button on the intro screen). The origin is the earliest
  store stamp among start events; with no start event the view stays `intro` and `needStart` is true.
- Click schedule from the origin: beat 0 at `origin + 750 ms` (act 1, 80 bpm); from beat 8 the step is 60000/104 ms
  (act 2); from beat 16 it is 60000/128 ms (act 3). Beat `n` resolves at
  `clickAt(n) + BEAT_TOLERANCE_MS (90) + PULSE_RESOLVE_GRACE_MS (300)` = click + 390 ms.
- Taps are `move` payloads `{ beat, kind: 'tap', tappedAt }` (tap time from `storeNow()`). A tap is admissible
  for a seat/beat if it is the first in sequence order with finite `tappedAt` and its store `at` is no later than
  the beat deadline. Presence is any admissible tap, even an off-beat one, so a late tap still counts against
  abandon.
- `judgeBeat(click, a, b)` gives the verdict: `together` adds a streak and updates best; `slip` adds a slip and
  resets the streak; `skipped` resets the streak without a slip. Win at streak 12, loss at 3 slips, cap 48 beats.
- The single-device push mechanic is omitted in two-phone mode. The abandon rule (two beats without a tap while
  the partner tapped at least once) is checked before a beat's verdict is applied; the abandon beat is not added
  to history and does not change streak or slips.

## Limits and non-goals

- No WebRTC, no new transport: SSE nudge + cursor pull, with events carrying the store's stamps.
- No push for the realtime rounds beyond the existing room mechanics; no in-place reset — the end screen's
  `Again` returns to the hub, matching the other two-phone rooms.
- The async/loopback paths keep working; loopback exposes an immediate `probe()` and in-memory room timestamps so
  tests and local play exercise the same projection code.

## Verification

- Pure projections and clock helpers: `tests/net/cascade-room.test.mjs`, `tests/net/pulse-room.test.mjs`
  (part of `npm run test:rooms`).
- Two-phone browser journeys: `tests/net/cascade-two-phones.journey.mjs`,
  `tests/net/pulse-two-phones.journey.mjs` (part of `node scripts/rooms-qa.mjs`).
