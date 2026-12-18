# R4 — room reconnect / expiry UX (#7) — 2026-12-18

Worker `r4-room-reconnect` produced the room/session changes and `tests/rooms-reconnect.journey.mjs`
but ended at the 8 MB stdout cap without a commit or report. Main lane removed its four temporary
debug scripts, reviewed the scoped diff, and verified it.

## Delivered
- `src/lib/net/session.ts` + `Rooms.svelte` / `TradeRoom.svelte` / `BlindDrawRoom.svelte`:
  honest reconnect state. An offline/failing focus refresh no longer claims “up to date”; it keeps
  the last known room visible and shows an unreachable-store status. A successful focus refresh
  catches the phone up to the partner’s latest move and shows a resync cue. Room deletion is handled
  as an ended-room panel with an honest remove action for the stale local entry; unknown/dead codes
  get friendly “This room ended…” copy and a new-room action instead of a raw 404/error code.
- `tests/rooms-reconnect.journey.mjs`: two isolated browser contexts over a real store and an
  env-built preview cover offline honesty, reconnect resync, store deletion/ended-room handling,
  local-entry removal, and unknown-code join/link copy; expected browser network noise is filtered,
  other errors fail.

## Verification
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0 errors / 0 warnings;
  `vite build` rc0 (including the `VITE_ROOMS_URL` env build).
- Net suites: room 38/0, trade-room 48/0, blind-draw-room 43/0, room-reset 33/0.
- With isolated store on :8899 and preview on an ephemeral `--strictPort` port:
  `tests/rooms-reconnect.journey.mjs` → **ROOMS RECONNECT JOURNEY PASS (21 ok, 0 fail)**;
  existing `tests/rooms.journey.mjs` → **ROOMS JOURNEY PASS (48 ok, 0 fail)**.
- Preview/store were stopped by their exact recorded pids; the temporary store directory was removed.

## Residual
- The journey exercises Trade; Blind Draw shares the same session/reconnect path but has no separate
  reconnect journey. Presence is not invented; the existing deliberately presence-free lobby remains.
