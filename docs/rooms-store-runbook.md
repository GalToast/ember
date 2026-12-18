# Room store runbook (the funnel-facing server)

Last verified 2026-12-18 (cutover to `ember-work` code, 139 rooms loaded,
push active, `deploy/rooms-smoke.mjs` PASS).

## What runs

- Process: `node --experimental-strip-types --no-warnings server/rooms.mjs`
  launched by `C:/Users/HP/ember-rooms-data/start-room-store.cmd`
  (cwd `C:/Users/HP/ember-rooms-live`, log `C:/tmp/ember-rooms-store.log`).
- Live tree `C:/Users/HP/ember-rooms-live` is populated from
  `C:/Users/HP/repos/ember-work` (2026-12-18): `server/rooms.mjs`,
  `src/lib/net/room.ts`, and a minimal `node_modules` that includes
  `web-push` (push stays enabled; no "web-push is unavailable" warning).
- Env: `ROOM_HOST=127.0.0.1`, `ROOM_PORT=8891`,
  `ROOM_STORE=C:/Users/HP/ember-rooms-data` (one JSON per room code;
  canonical data, backed up under `ember-rooms-data/backups/`), VAPID keys
  from `ember-rooms-data/vapid.env` (canonical pair; the public half is the
  `VITE_VAPID_PUBLIC` repo var).
- Exposure: Tailscale Funnel `https://laptop-2qk2tqap.tail044567.ts.net`
  proxies to `127.0.0.1:8891` (`tailscale serve status` shows the mapping).
- A second stale node process may squat on another port (historically
  8995, Dec-10 vintage) — harmless but confusing; it is NOT the funnel target.

## The failure this prevents

2026-12-16: push delivery dead for hours. Root cause: the 8891 process
was serving a Dec-14 `rooms.mjs` (no `/subscribe` route → 404) while the
gate worktree had the route since `e83723b`. The launcher's cwd checkout
(`ember-rooms-live`) had drifted behind gate.

## Restart recipe (safe)

1. Sync code: copy `server/rooms.mjs` and `src/lib/net/room.ts` from
   `C:/Users/HP/repos/ember-work` into the same paths under
   `C:/Users/HP/ember-rooms-live/`. Keep the minimal `node_modules` in
   place (it supplies `web-push`). Verify with
   `grep -c "parts\[2\] === 'subscribe'"` ≥ 1.
2. Identify the listener exactly:
   `netstat -ano -p TCP | grep ':8891 ' | grep LISTENING` → PID; verify
   cmdline contains `server/rooms.mjs` before touching it.
3. Stop that PID only. Relaunch via `start-room-store.cmd`.
4. Verify: log shows `[rooms] listening ... rooms=N` with N > 0 (store
   loaded from disk), then route probe: `POST /room/<code>/subscribe` with
   `{"seat":"a","senderId":"probe","subscription":{"endpoint":"https://example.invalid/x","keys":{"p256dh":"k","auth":"a"}}}`
   → **401** = route alive (token-gated); a body without seat/senderId
   returns 400 before the token check. 404 = still stale code.
5. End-to-end: subscribe a real device, send a partner move, confirm a
   `NotificationRecord` tagged `ember-<CODE>` in
   `adb dumpsys notification`.

## Notes

- 2026-12-18 cutover: the stale chain serving `C:/Users/HP/repos/ember`
  (PIDs 15520/41096/46716: `nohup` → supervisor → old `server/rooms.mjs`)
  was stopped, and the store was relaunched via `start-room-store.cmd`.
  Before restart, the 12 real rooms from `repos/ember/.rooms` were merged
  into `ember-rooms-data` (backup `backups/20261218-pre-reconcile/`); the
  store now loads 139 rooms.

- Room state survives restarts (JSON files in ROOM_STORE); tokens are
  hashed at rest (`seatTokenHashes`), subscriptions persist with the room.
- Two node `rooms.mjs` processes with different cwds have bitten us twice
  (stale-code serving). If push breaks, check WHICH checkout the 8891
  process serves before debugging the client.
- `VITE_ROOMS_URL` repo var must match the funnel URL; push subscribe in
  the client is a no-op on loopback builds by design.
