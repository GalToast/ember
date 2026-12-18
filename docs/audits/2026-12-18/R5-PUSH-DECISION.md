# R5 #38 — Web Push stub: finish or remove?

Decision: **FINISH (keep), not remove.** 2026-12-18, t/r5-push-decision-20261218 @ 26871d4.

## TL;DR

A complete end-to-end push path already exists and was device-proven (runbook: delivery proof
room R7DQ, 2026-12-16). No credentials or paid service are required — VAPID keys are
self-generated (free), delivery rides the phone browser's free push service. What the ticket
calls "dormant" is two honesty gaps, both closed here:

1. `docs/deploy-store.md` claimed the store is "one Node file with no dependencies" and said
   nothing about push, while `docs/rooms-store-ops.md` pointed readers there for push setup
   (false referent). Fixed: new § Web Push in deploy-store.md; ops table now names the
   `web-push` dep requirement.
2. `server/rooms.mjs` silently no-op'd when VAPID keys were set but the `web-push` module was
   missing (bare checkout / no node_modules) — stored subscriptions looked like "push works".
   Now logs a one-time `[rooms]` warning.

## Evidence the path is complete (why keep, not remove)

- **Client opt-in exists**: `Rooms.svelte` "Notify me on my turn" toggle + primer, gated on
  `VITE_VAPID_PUBLIC` + hosted store; subscribe/unsubscribe/register-per-room fetches all carry
  `AbortSignal.timeout(5000)` wedging guards (device-proven 2026-12-16).
- **Service worker**: `public/sw.js` `push` + `notificationclick` handlers (shows the
  "your move" notification, focus-or-open on click).
- **Server**: `server/rooms.mjs` `POST /room/:code/subscribe` / `unsubscribe` (token-gated,
  deduped, capped at 4, stripped from views/exports), `notifyOtherSeat` fired on every event
  append (line ~317), 410/404 GC of dead subscriptions.
- **VAPID config usable, no new credentials**: canonical public key committed in
  `scripts/verify-live.mjs` (`CANONICAL_VAPID`); private half is machine-local
  (`C:\Users\HP\ember-rooms-data\vapid.env` — exists, never committed). Generation is free:
  `npx web-push generate-vapid-keys`. `web-push` is declared in `package.json` (^4.0.0); no
  paid service anywhere in the chain.
- **Hosted surface**: Tailscale funnel to `127.0.0.1:8891` (runbook), so the HTTPS requirement
  for push is already met.

## Residual risk (out of scope, flagged)

- **The live tree `C:\Users\HP\ember-rooms-live` is EMPTY** (verified 2026-12-18) yet the
  funnel target PID on :8891 (46716 at check time) keeps serving from memory. On next restart
  the launcher will fail to find `server/rooms.mjs` there. The restart recipe in
  `docs/rooms-store-runbook.md` must be re-run from a healthy tree (and `npm install` for
  `web-push`, else pings stay no-op with the new warning logged).
- **Dockerfile gap**: it copies `package.json` but never installs deps, so option-2 images run
  push-dormant even with keys set. Not fixable in this ticket (file forbidden here); documented
  in deploy-store.md § Web Push as a known gap.
- Other stale rooms.mjs listeners (8897/8995-era PIDs) remain — not this ticket.

## Changes (this commit)

- `server/rooms.mjs`: one-time `[rooms]` warning when VAPID set but `web-push` unresolvable.
- `docs/deploy-store.md`: "no required dependencies" + new § Web Push (keys, env, dep, dormant
  semantics, Dockerfile gap).
- `docs/rooms-store-ops.md`: VAPID env row now states the `web-push` dep requirement + no-op
  warning; push setup referent is now true.
- `tests/rooms-push.test.mjs`: +3 checks — VAPID-keyed boot, subscribe persists, event append
  works while the send path is a no-op (pins honest dormancy, does not weaken any existing check).

## Verification

| command | result |
|---|---|
| `node scripts/check-types.mjs` | PASS, 0 errors |
| `node scripts/check-svelte.mjs --strict` | 0 errors / 0 warnings |
| `node node_modules/vite/bin/vite.js build` | rc0 (3.9s) |
| `node tests/rooms-push.test.mjs` | PASS 16/16 (12 prior + 4 new, including the forced missing-module warning) |
| `node tests/rooms-hardening.test.mjs` | PASS 7/7 |
| `BASE=http://127.0.0.1:4201 node tests/rooms.journey.mjs` (isolated plain-build preview) | PASS 48/48 |
| env build (`VITE_ROOMS_URL=:8921`, `VITE_VAPID_PUBLIC`=canonical) + isolated store :8921 + preview :4202; `BASE=…:4202 ROOMS_URL=…:8921 node tests/net/rooms-push-fetch-timeout.journey.mjs` | PASS 2/2 — exercised, NOT skipped (toggle rendered, 30s-stalled register endpoint un-buses in <8s) |

Port discipline: isolated ports 4201/4202/8921 verified free first; default 4173 held by a
foreign preview was NOT touched (a default-port run graded the foreign build and failed 2
checks — expected, not this change; against the owned preview: 48/48). Killed exactly PIDs
45368/47652/23564 after cmdline ownership check; plain build restored afterward.

Final main-lane verification: the forced-loader test initially needed a Windows `file://` loader URL; after correcting that and triggering from the subscribed seat, **ROOMS PUSH PASS (16 checks)**. GOAL: MET
