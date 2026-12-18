# R1 — room delete/export UI + store ops (#37, #39) — 2026-12-18

Worker `r1-room-privacy-ops` (nvidia inkling-2-mini) worked ~10 min then went quiet at 02:33:42Z
(no stdout for 14 min); canceled via worker id. Its uncommitted `Rooms.svelte` work (129 insertions,
9 deletions) was preserved in `C:/tmp/ember-r1-wt` and salvaged/verified by main lane.

## Landed (#37)
`src/components/Rooms.svelte`:
- Per-room ops row under each room: server mode (`!isLoopback()`): **Export** (fetch
  `/room/:code/export?seat=..` with stored seat `x-room-token`, download JSON blob, inline status);
  **Delete** → two-step confirm (`Keep it` focused first / `Confirm delete`) calling
  `DELETE /room/:code?seat=..` with token, 404 treated as already-gone, clears local identity via
  `forgetRoomEverywhere`, announces both phones locked out; honest inline error statuses for
  missing token / unreachable / HTTP failure.
- Loopback mode: **Forget local room** (device-only copy; states nothing was stored on a server).
- Accessibility: `role=status aria-live=polite` status/notice, 44px min targets, `.danger` token
  color for delete, focus management on arm/cancel, existing testids preserved.

## Landed (#39)
- `docs/rooms-store-ops.md` — runbook: env vars/defaults (ROOM_PORT 8891, ROOM_STORE .rooms,
  ROOM_TTL_MS 30d, RATE_LIMIT_PER_MIN 120, VAPID*, build-time VITE_ROOMS_URL), data/privacy,
  backup/restore, retention sweep, and the exact drill commands (existing suites, no duplicate
  test invented; `rooms-ttl-sweep` lives at `tests/net/rooms-ttl-sweep.test.mjs`).
- Existing drills verified on the R1 tree: rooms-hardening PASS (7), rooms-store-privacy PASS (15),
  room-store-backup ALL PASS, rooms.journey PASS (48 ok, 0 fail).

## Verification
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0/0;
  `node node_modules/vite/bin/vite.js build` rc0; `BASE=... node tests/rooms.journey.mjs` PASS 48/0.
- Note: export/delete button behavior itself is exercised by code path + existing privacy net tests
  (server API); no new browser journey step added in this salvage.
