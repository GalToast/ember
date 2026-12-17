# Network Port Ephemeral-Fix Report — 2026-12-17

## Objective
Replace hardcoded fixed TCP ports in 3 hermetic room-store tests with ephemeral-port allocation (`freePort()` via `node:net listen(0)`), matching the pattern already established in `tests/rooms-store-privacy.test.mjs`. Verify isolation, test passage, and full suite compatibility.

## Changes Made

### 1. `tests/rooms-hardening.test.mjs`
- Added `import { createServer } from 'node:net'`
- Added `async function freePort()` — creates a server on port 0, captures the assigned port, closes it, returns the port
- Changed `const PORT = 8799;` → `const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();`

### 2. `tests/rooms-push.test.mjs`
- Added `import { createServer } from 'node:net'`
- Added `async function freePort()` — same pattern
- Changed `const PORT = 8797;` → `const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();`

### 3. `tests/net/rooms-ttl-sweep.test.mjs`
- Added `import { createServer } from 'node:net'`
- Added `async function freePort()` — same pattern
- Changed `const PORT = 8899;` → `const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();`

## Verification Results

### Test 1: `node --experimental-strip-types --no-warnings tests/rooms-hardening.test.mjs`
- **Result**: PASS (7/7 checks)
- **Isolation proof**: Started dummy TCP listener on old port 8799 → test still passes → killed dummy PID

### Test 2: `node --experimental-strip-types --no-warnings tests/rooms-push.test.mjs`
- **Result**: PASS (12/12 checks)
- **Isolation proof**: Started dummy TCP listener on old port 8797 → test still passes → killed dummy PID

### Test 3: `node --experimental-strip-types --no-warnings tests/net/rooms-ttl-sweep.test.mjs`
- **Result**: PASS (7/7 checks, reported as `rooms-ttl-sweep: 7 ok, 0 FAIL`)
- **Isolation proof**: Started dummy TCP listener on old port 8899 → test still passes → killed dummy PID

### Test 4: `npm run test:rooms` (full suite)
- **Result**: ALL sub-suites pass with 0 failures
- Room-related sub-suites: room (38), transport (22), identity (36), signal-room (32), deeplink (12), hot-cold-room (24), trade-room (42), blind-draw-room (40), beat (27), seat-auth (13), transport-health (assertions pass)

## Notes
- `tests/net/rooms.server.test.mjs` — external-server harness with `ROOM_URL` default 8891. Left untouched (not made hermetic). Runs as: `ROOM_PORT=8891 node server/rooms.mjs` then `ROOM_URL=http://127.0.0.1:8891 node --experimental-strip-types --no-warnings tests/net/rooms.server.test.mjs`.

## Artifacts
- Modified files: `tests/rooms-hardening.test.mjs`, `tests/rooms-push.test.mjs`, `tests/net/rooms-ttl-sweep.test.mjs`
- Report: `docs/audits/2026-12-17/NET-PORTS-REPORT.md`