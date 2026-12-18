# Receipt — room seat auth (uiux-roomseat-auth, 2026-12-13)

Lane: pi-main-ember-uiux. Worktree `C:/Users/HP/repos/ember-roomseat`,
branch `uiux-roomseat-auth`, base origin `743270c`. Claimed on the
board (…7911); main tree untouched. Awaiting ef1b/support sequencing.

## The hole (50-audit #2, verified before fixing)

`server/rooms.mjs` poll/stream took the seat from the query with no
credential, and `senderId` was self-asserted — and exposed in views.
Anyone who knew the four-letter code could:

- `GET ?seat=<partner>` and read the partner's redacted view **as them**
  (their secrets unredacted in that view), and
- reclaim/impersonate a seat by presenting the holder's senderId,
  read straight out of any poll response.

The README claim ("secrets are redacted at the wire… not possible" to
read via devtools) was therefore false as shipped.

## Fix

- **Server** (`server/rooms.mjs`): join issues a per-seat token
  (24 random bytes, base64url); only its sha256 hash is stored
  (`room.seatTokenHashes`, persisted with the room, stripped from
  every view by `redactFor`). Poll, SSE stream, and event append
  require it — `x-room-token` header, query param only for the
  stream (`EventSource` cannot set headers). Reclaim of your own
  seat requires the current token and ROTATES it; held-by-other
  stays 409. Pre-token persisted rooms: seats released on load
  (log kept, partners rejoin and get tokens) — no senderId-only
  grandfather path, so the hole does not survive deploy for
  in-flight rooms either.
- **Client** (`transport.ts`/`identity.ts`/`session.ts`): tokens
  captured from join responses into the transport's jar, persisted
  per room in the identity store (`StoredRoom.token`, preserved
  across upserts that don't carry one — the battery caught the
  hub remember-after-join ordering and the session layer now
  carries the jar's token into every remember), attached as headers
  (query only for SSE). Loopback transport unchanged (single
  device, no trust boundary).
- **Docs**: multiplayer.md + README now state the token model
  honestly, including the deliberate tradeoff (lost local record =
  lost credential/seat until room expiry; recovery flow stays the
  open `docs/seat-recovery.md` decision).

## Evidence

- `tests/net/seat-auth.test.mjs` (new, wired into `test:rooms`):
  spawns its own store; **red-first 13 FAILs** pre-fix (no token
  issued, unauthenticated polls 200). Green after: 27 assertions —
  partner-seat read denied, wrong/no token 401, rotation kills old
  token, hashes/plaintext absent from views, legacy migration.
- `npm run test:rooms` ALL PASS (10 suites incl. seat-auth).
- `rooms.server.test.mjs` (external store): 21/21 assertions PASS.
  Its process exit is flaky RC127 from a libuv teardown abort on
  the SSE-abort path — reproduced 2/2 on the *unmodified* base
  server after one clean run, i.e. pre-existing, not this change.
- Two-phone journeys over real HTTP (rooms-bound build + spawned
  store): two-phones PASS (25), hot-cold PASS (15), trade PASS
  (15), blind-draw PASS (12), room-link-join PASS (7),
  room-tap-floors PASS (12). Getting there also fixed pre-existing
  journey rot found on the way: all six boots clicked the dead
  `splash-cta` testid (splash-first rework) and timed out before
  any assertion — they now use `stepThroughSplash`; three
  journeys' raw joins capture the issued token into their injected
  identities, and trade's wire-check no longer reads a wiped
  `window.__STORE` after navigation. (The full `rooms-qa` script
  could not own port 4173 this session — support lane's preview
  was bound there — so journeys were run individually against an
  equivalent rooms-bound preview; same store/build conditions.)
- **Full battery: ALL 34 JOURNEY SUITES PASS (1 skipped:
  adult-art precondition), RC 0** on the tree at `91bbdf2` +
  the session token-carry edit (built dirty=1; that exact content
  is committed directly beneath this receipt, chunk verified
  served == dist).

## Sequencing notes

- Files: `server/rooms.mjs`, `src/lib/net/{room,identity,transport,session}.ts`,
  `tests/net/{seat-auth,new}`, `tests/net/rooms.server.test.mjs`,
  six `tests/net/*.journey.mjs` boot/token patches, `package.json`
  (test:rooms), docs. No main-tree files touched.
- Clients older than this build against a token-requiring store
  fail loudly (401) rather than silently insecure — same-couple
  same-build is the deployment reality; note for any staged rollout.
- `senderId` remains exposed in views (routing identity, not a
  credential — the token is). Masking it was considered and rejected
  for v1: client adopt/status logic reads seat occupancy by id.
