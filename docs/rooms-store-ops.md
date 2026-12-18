# Rooms store — operations runbook (#39)

Truth source: `server/rooms.mjs`, `src/lib/net/room.ts`, `src/lib/net/session.ts`. Verified
2026-12-18 against the current tree (see `docs/audits/2026-12-18/R1-ROOMS-PRIVACY.md`).

## Run

```bash
node --experimental-strip-types --no-warnings server/rooms.mjs
# or: npm run rooms   (same entry; Node ≥22.6 / 24 with strip-types)
```

| Env | Default | Meaning |
|---|---|---|
| `ROOM_PORT` | `8891` | Listen port (every doc/test expects 8891). |
| `ROOM_HOST` | `0.0.0.0` | Bind host. |
| `ROOM_STORE` | `./.rooms` | Directory of per-room JSON files (one file per room code). |
| `ROOM_TTL_MS` | `2592000000` (30 days) | Rooms stale longer than this are dropped by the boot sweep. |
| `ROOM_RATE_LIMIT_PER_MIN` | `120` | Per-IP write rate limit (`0` disables for local dev/tests). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | unset | Web Push keys; unset = push dormant (subscriptions still stored, nothing sent). With keys set the server also needs the `web-push` npm module installed; missing = one-time `[rooms]` warning and pings not sent. Push setup: `docs/deploy-store.md` § Web Push. |
| `VITE_ROOMS_URL` | unset (build-time) | Frontend room-store origin. Unset = loopback (phones don't sync). |

## Data, backup, retention

- Rooms live as JSON files under `ROOM_STORE` (default `.rooms/` in the process cwd). Treat the
  store directory as private data: it contains room state, seat tokens and push subscriptions.
- **Backup/restore**: copy the `ROOM_STORE` directory (or tar it) while the service is stopped;
  restore by placing the files back and starting the server. The automated drill is
  `tests/room-store-backup.test.mjs` (backup → restore → reload parity).
- **Retention**: on boot the store sweeps rooms whose last activity is older than `ROOM_TTL_MS`.
  Verified by `tests/net/rooms-ttl-sweep.test.mjs` (spawns the server with a short TTL).
- **Privacy**: a seat token (`x-room-token`) authorises `GET /room/:code/export?seat=a` (full JSON
  export of that seat's view) and `DELETE /room/:code?seat=a` (deletes the room for both phones).
  The UI actions live in `src/components/Rooms.svelte` (`Export`, `Delete` → `Keep it` /
  `Confirm delete`, plus `Forget local room` in loopback mode). Covered by
  `tests/rooms-store-privacy.test.mjs`.

## Drills (run from repo root)

```bash
node --experimental-strip-types --no-warnings tests/rooms-hardening.test.mjs       # 7 checks
node --experimental-strip-types --no-warnings tests/rooms-store-privacy.test.mjs  # 15 checks
node --experimental-strip-types --no-warnings tests/room-store-backup.test.mjs    # backup/restore
node --experimental-strip-types --no-warnings tests/net/rooms-ttl-sweep.test.mjs  # TTL sweep
BASE=http://127.0.0.1:4173 node tests/rooms.journey.mjs                            # 48-check UI journey
```

## Notes / open

- `tests/rooms.journey.mjs` passed (48 ok) against the R1 Rooms.svelte build on a local preview.
- Hosted-store deployment steps live in `docs/deploy-store.md`; push setup is documented there.
