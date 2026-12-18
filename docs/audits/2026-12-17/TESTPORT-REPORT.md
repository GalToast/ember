# TESTPORT-REPORT — rooms-store-privacy ephemeral port

Branch: fix/net-test-port-8795-20261217 (from origin/ci/journey-gate 4b5dd26, node_modules symlinked)
Date: 2026-12-17

## Problem
`tests/rooms-store-privacy.test.mjs` hardcoded `const PORT = 8795;` — the documented dev
PHP API port (`php -S 127.0.0.1:8795 -t .`; Vite proxies /api* there). With anything (PHP
or otherwise) listening on 8795, `waitForServer()` saw the foreign 404 as "server boots",
then POST /room hit that foreign server -> `Not found: /room` -> JSON.parse SyntaxError +
Node crash (measured class, 22:33Z during `npm test`).

## Fix (one test file, minimal)
`tests/rooms-store-privacy.test.mjs`:
- Import `createServer` from `node:net`.
- Added `freePort()` helper — `listen(0)` on 127.0.0.1, close, resolves the ephemeral port
  (mirrors the in-house pattern in `tests/net/seat-auth.test.mjs`).
- `const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();`
- Added comment block explaining why 8795 is reserved.
- All other assertions unchanged. `git diff --stat`: 1 file, +13/-1. CRLF line endings preserved
  (no whole-file churn, `git diff --check` clean).

## Grep audit (tests/*.test.mjs + tests/net/*.test.mjs) — ports in use
- tests/rooms-store-privacy.test.mjs: was 8795 (**fixed** → ephemeral)
- tests/rooms-hardening.test.mjs: 8799 (not a documented dev port; **left as-is**, reported)
- tests/rooms-push.test.mjs: 8797 (not a documented dev port; **left as-is**, reported)
- tests/net/rooms-ttl-sweep.test.mjs: 8899 (not a documented dev port; **left as-is**, reported)
- tests/net/rooms.server.test.mjs: env-driven ROOM_URL (default 8891), requires external server — not hermetic/spawned, **left as-is**, reported
- tests/net/seat-auth.test.mjs: already ephemeral via `freePort()` — no issue
- No other test hardcodes 8795 / 4173 / 8788 / 8788-key-router / dev ports.

Same-class bug (fixed port colliding with a documented dev port): only rooms-store-privacy — **fixed**.
The 8797/8799/8899 hardcodes are fixed-port tests but NOT on documented dev ports and not provably
colliding; fix-deferred deliberately (minimal change), reported for a follow-up if desired.

## Verification (commands + results)
1. `node tests/rooms-store-privacy.test.mjs` → rc 0, **15/15 checks PASS** (server boots … old token does not delete another room)
2. Isolation while 8795 is occupied: 8795 was held by PID 20580 — another lane's
   `qa-server.mjs start` (C:\Users\HP\repos\semantic-explorer\scripts, parent PID 31488; NOT PHP).
   Per protocol this was left untouched (PROVE BEFORE KILL — never kill another lane's process).
   The naive dummy-listener step from the task (`node -e` net server on 8795) was **impossible**:
   binding failed with `EADDRINUSE`. Instead, the existing occupant proves the isolation —
   rerunning the test right after that attempt → **15/15 PASS, rc 0**. (If the test were still
   binding 8795, rooms.mjs would fail to listen or the test would talk to the qa-server and crash.)
   Positive proof the port flows: `ROOM_TEST_PORT=8795 node tests/rooms-store-privacy.test.mjs`
   reproduces the exact original failure (foreign 404 → POST → JSON.parse SyntaxError → Node crash) —
   confirming ROOM_TEST_PORT actually reaches PORT/BASE/ROOM_PORT and that the default path is the fix.
3. `node --experimental-strip-types --no-warnings tests/net/trade-room.test.mjs` → **42 passed, 0 failed**, rc 0
4. Rooms trio (companion tests, one at a time):
   - `node tests/rooms-store-privacy.test.mjs` → **ROOMS STORE PRIVACY PASS (15 checks)**, rc 0
   - `node tests/rooms-hardening.test.mjs` → **ROOMS HARDENING PASS (7 checks)**, rc 0
   - `node tests/rooms-push.test.mjs` → **ROOMS PUSH PASS (12 checks)**, rc 0
5. `git diff --stat` → 1 file, +13/-1; `git diff --check` → clean.

## Notes / open threads
- 8795 remains held by the semantic-explorer `qa-server.mjs` (PID 20580, parent 31488) — left alone.
- Dummy-listener step could not be run (port already occupied by another lane's process); the
  occupant itself is the isolation proof, and no `node -e` dummy was started or killed.
- 8797/8799/8899 hardcodes reported above, intentionally not changed.
