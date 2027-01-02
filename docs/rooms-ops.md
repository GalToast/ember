# Rooms ops — rate limits, funnel, Web Push (2026-12-18)

Operational reference for `server/rooms.mjs` (the zero-dependency room store on :8891).
Complements `docs/multiplayer.md` (protocol) — this file is the ops surface.

## Rate limiting (#16)
`ROOM_RATE_LIMIT_PER_MIN` (default 120) is a per-IP fixed window on writes.
- Couple-scale deploy: leave 120. Normal play never approaches it.
- Test/CI scale: set `ROOM_RATE_LIMIT_PER_MIN=0` to disable (the store treats 0 as disabled).
- The window map self-trims above 10,000 IPs; no operator action needed.
- 429 responses carry `{error: "rate limited — try again in a minute"}`; clients should
  surface it, not retry-storm.

## Storage & TTL
- One JSON file per room under `ROOM_STORE` (default `.rooms/`), atomic tmp+rename writes.
- Boot sweep deletes rooms older than `ROOM_TTL_MS` (default 30d) — expired files are
  unlinked, not skipped, so the store dir cannot grow unbounded across boots.
- Pre-token rooms (persisted before seat auth) release held seats on boot; partners rejoin
  and get fresh tokens. This closes the impersonation hole for legacy rooms on purpose.

## Funnel (public path) (#19)
- Public exposure is Tailscale Funnel proxying `/` -> `http://127.0.0.1:8891`.
- Read-only health check: `bash C:/tmp/funnel-check.sh` (prints the live mapping and warns
  if it is not pointing at the rooms store). NEVER toggles funnel from automation.
- Revert runbook (owner-only action):
  1. `tailscale funnel off` (or `tailscale funnel reset` to clear all mappings).
  2. Re-verify: `tailscale funnel status` shows no mappings; local :8891 still serves.
  3. Re-expose when wanted: `tailscale funnel 8891:https` (or the host's configured form).
- Never automate funnel toggles: it is an internet-exposure decision, owner-gated by design.

## Web Push (#20)
- VAPID keys come from env: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Without keys, subscriptions are still stored but nothing is transmitted (honest no-push).
- Generate keys: `npx web-push generate-vapid-keys` (store the private key in env only;
  never in the repo or a receipt).
- Rotation runbook: generate new pair -> set env -> restart rooms -> existing subscriptions
  keep working until the old keys expire upstream; re-subscribe clients on next open.
- 410/404 responses prune dead subscriptions on notify (already implemented).

## Seat tokens (pointer)
- Tokens are sha256-hashed in room state; plaintext never enters a view or persist echo.
- Rotation UX (#17, pending) and export encryption-at-rest (#18, pending) are tracked as
  code items; do them in a dedicated worktree, not the shared tree.