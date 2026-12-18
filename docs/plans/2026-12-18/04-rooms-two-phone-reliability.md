# 04 — Two-phone rooms reliability plan

_2026-12-18 · branch `work/next-20261218` · scope: seat recovery, store durability, S21 cutover, push, limits, APK/PWA parity. Planning only._

**Labels:** **Verified** = read/recomputed from the cited file or receipt. **PROPOSAL** = recommendation. **UNKNOWN** = not verified here. **Decision (2026-12-18):** D3 = A2 host re-seat (host-authenticated, single-use, short-TTL, expiring token; A1 honest copy as fallback); D4 = bridge repopulate now + S21 cutover when the hostname lands — see [07-decisions.md](07-decisions.md).

## 0. What is already settled (verified)

| Item | State | Evidence |
|---|---|---|
| Room store host | **Decided:** S21 always-on (Termux + tunnel) instead of laptop-awake; store is already live on the laptop's Tailscale Funnel `https://laptop-2qk2tqap.tail044567.ts.net` (`VITE_ROOMS_URL` repo var); cutover waits on the phone's new hostname | `docs/OPEN-DECISIONS.md:7-18` |
| Realtime rounds | **Decided + implemented:** abandon on silence (two missed beats); store-stamped events, `/room/:code/time`, Cascade/Pulseroom projections + surfaces | `docs/OPEN-DECISIONS.md:21-27`, `docs/realtime-games.md` |
| Push | **Decided: FINISH.** Client opt-in, SW `push`/`notificationclick`, server `/subscribe`/`/unsubscribe`, VAPID canonical public key, `web-push` dep; device-proven room R7DQ | `docs/audits/2026-12-18/R5-PUSH-DECISION.md` |
| In-room restart | `reset` room event; Again restarts same room for both phones | `docs/audits/2026-12-18/R2-ROOM-RESET.md`, `tests/net/room-reset` |
| Reconnect honesty | Offline cue, focus resync, ended-room panel, unknown-code copy in `session.ts` / `Rooms.svelte` / `TradeRoom.svelte` / `BlindDrawRoom.svelte`; journeys pass 21/21 each | `docs/audits/2026-12-18/R4-ROOM-RECONNECT.md`, `R4-BLINDDRAW-RECONNECT.md` |
| Room privacy UI | Export / two-step Delete with seat token; loopback "Forget local room" | `docs/audits/2026-12-18/R1-ROOMS-PRIVACY.md`, `src/components/Rooms.svelte` |
| Store defaults | `ROOM_PORT=8891`, `ROOM_HOST=0.0.0.0`, `ROOM_STORE=./.rooms`, `ROOM_TTL_MS=30d`, `ROOM_RATE_LIMIT_PER_MIN=120`; VAPID keys unset = push dormant | `docs/rooms-store-ops.md:10-25` |
| Store drills | Hardening (7), store privacy (15), backup/restore, TTL sweep, `rooms-push.test.mjs` (16), `rooms.journey.mjs` (48) | `docs/rooms-store-ops.md:37-46`, `R5-PUSH-DECISION.md` |

## 1. P0 operational risks (verified residuals)

1. **Live room tree is empty.** `C:/Users/HP/ember-rooms-live` is EMPTY (verified 2026-12-18 in R5) while the funnel target PID on :8891 keeps serving from memory. The next restart will fail to find `server/rooms.mjs` there. The restart recipe in `docs/rooms-store-runbook.md` must be re-run from a healthy tree, with `npm install --omit=dev` so `web-push` resolves (otherwise push silently stays dormant behind the new warning).
2. **Dockerfile gap.** It copies `package.json` but never installs deps, so container images run push-dormant even with keys set. Either fix the image or mark the container path unsupported in `docs/deploy-store.md`.
3. **Parity checklist unproven.** All 9 rows of `docs/apk-pwa-parity.md` are UNVERIFIED (authored 2026-12-16); devices are the S21 spare and OnePlus 7T Pro HD1907.
4. **Seat recovery is still undecided** — reconnect honesty covers refresh/offline, not loss of the device-local seat identity (cache clear / new device / storage eviction). `src/lib/net/session.ts` treats storage as best-effort (`webStore.get/set` catch → session-only) and identity lives in `src/lib/net/identity.ts`. No server-side reclaim model exists.

## 2. Workstream A — seat recovery decision (decided: D3 = A2)

Options, honestly:

| Option | Behaviour | Cost |
|---|---|---|
| **A1. Accept loss + honest copy (recommended smallest)** | If identity is gone, show "this seat's key is gone — start a new room" and keep the partner's view honest; no protocol change | Small copy + journey; relies on R4 ended/unknown copy |
| **A2. Host re-seat (bounded recovery) — D3** | Host mints a host-authenticated, single-use, short-TTL, expiring re-seat token for the other seat; new device joins with it; no PII in the mint receipt | Protocol + token route + tests |
| **A3. Durable identity cookie** | Long-lived token in store/cookie survives clears less often | Does not survive real clear/new device; security surface |

**Call (D3, 2026-12-18): A2 host re-seat.** Host-authenticated, single-use, short TTL, expiring token; no PII in the mint receipt. A1 honest copy remains the fallback state when no host action happens. Do not ship an implicit A3. Acceptance: token-gated unit + two-context journey + privacy doc update, plus a cleared-storage journey proving the A1 copy and honest partner view.

## 3. Workstream B — store durability (P1)

1. **Repopulate the live tree now** (or complete S21 cutover): copy `server/rooms.mjs` (+ `server/room.ts` if changed) into `C:/Users/HP/ember-rooms-live/server/`, install `web-push`, restart per runbook steps 2-5, verify log `rooms=N > 0` and `POST /room/<code>/subscribe` → 401 (route alive).
2. **Restore drill:** copy `ROOM_STORE` while stopped → restore → boot; automated proof is `tests/room-store-backup.test.mjs`. Record a dated receipt in `docs/rooms-store-ops.md`.
3. **Retention:** `ROOM_TTL_MS` 30 days boot sweep is tested (`tests/net/rooms-ttl-sweep.test.mjs`); confirm the S21 copy keeps the same default and the data dir persists across Termux restarts.
4. **Dockerfile:** install production deps (or remove the container option from docs). Never claim push works from a container until tested.

## 4. Workstream C — S21 cutover (D4: bridge now, cut over when the hostname lands)

Follow `docs/rooms-store-s21.md`; do not invent a new runbook. Verified steps in that doc: Termux + Termux:Boot (F-Droid), Node ≥22.6, `npm install --omit=dev`, copy room JSON + same `vapid.env` (same VAPID keeps existing subscriptions valid), `deploy/ember-rooms-termux.sh`, Tailscale Funnel on 8891, laptop cutover sets `VITE_ROOMS_URL`, redeploys, verifies with `deploy/rooms-smoke.mjs` (seat-token aware, self-cleaning), then retires the laptop funnel.

**Go/No-go checklist (PROPOSAL):** phone on charger + battery unrestricted; funnel URL answers; room JSON copied and count matches; push subscription survives; smoke pass; laptop funnel left running until smoke passes (rollback = flip `VITE_ROOMS_URL` back and redeploy). **Exit:** receipt + updated `OPEN-DECISIONS.md` status line.

## 5. Workstream D — push, limits, tests

- **Push:** ensure `web-push` is installed on whichever host serves :8891; run the runbook end-to-end check (subscribe real device, partner move, `adb dumpsys notification` shows `ember-<CODE>`); receipt parity row 4.
- **Limits:** `ROOM_RATE_LIMIT_PER_MIN=120` is per-IP per `docs/rooms-store-ops.md`; **UNKNOWN** whether the funnel preserves a meaningful client IP for per-IP limiting — verify with a rate-limit probe through the funnel before changing the number. Do not lower/raise limits without a measured reason.
- **Tests (real commands):**
  ```bash
  npm run test:rooms        # net + room projection suites
  npm run qa:rooms          # rooms QA journeys (incl. cascade/pulse two-phones)
  node tests/rooms-reconnect.journey.mjs          # needs isolated store + preview
  node tests/blind-draw-reconnect.journey.mjs     # needs isolated store + preview
  node tests/rooms.journey.mjs                    # BASE=... 48 checks
  node --experimental-strip-types --no-warnings tests/rooms-push.test.mjs
  ```
- **Cascade/Pulse as-built notes:** `docs/realtime-games.md` records the abandon rule and a stated non-goal: two-phone realtime rounds' `Again` returns to the hub (no in-place reset) and push beyond existing room mechanics is not added. Treat as accepted scope unless the owner reopens it.

## 6. Workstream E — APK/PWA parity receipts (P2)

`docs/apk-pwa-parity.md` rows, in priority order: **4** push subscribe/error visibility, **8** storage persistence/seat loss (pairs with A), **2** SW/update path, **5** safe-area insets, **1** system font scale 1.3; then 3 (share sheets), 6 (keyboard viewport), 7 (back button), 9 (deep links). Receipt each row with device + date + pass/fail; fix or document any divergence.

## 7. Sequence and exit criteria

- **P0:** repopulate live tree + `npm install --omit=dev` + restart receipt (after disk reclaim, ownership locked); apply D3 (A2 token rails); S21 preflight (phone hostname/funnel reachable).
- **P1:** S21 cutover + smoke + retire 
the laptop funnel only after smoke passes; repopulate live tree + `npm install --omit=dev` if S21 has not cut over; Dockerfile fix or doc restriction; parity rows 4 and 8.
- **P2:** remaining parity rows in priority order (2, 5, 1, 3, 6, 7, 9); connect push and rate-limit probe findings into `docs/rooms-store-ops.md`.

**Exit criteria:**

- Live tree repopulated (or S21 live) with `web-push` installed and a dated restart receipt.
- Seat-recovery choice recorded in `docs/OPEN-DECISIONS.md` and implemented with its acceptance test.
- S21 go/no-go checklist complete; `deploy/rooms-smoke.mjs` passes through the new funnel; laptop funnel retired only after the pass.
- Every `docs/apk-pwa-parity.md` row has a dated receipt or a documented reason it stays open.
- `npm run test:rooms` and `npm run qa:rooms` green.

## 8. Risks

- **Laptop funnel dies before S21 is ready** → no rooms for the night. Mitigation: keep laptop funnel until smoke passes; copy room JSON and `vapid.env` first.
- **VAPID mismatch** on cutover invalidates existing push subscriptions. Mitigation: same `vapid.env`; record subscription survival in the smoke receipt.
- **Push silent dormancy** when `web-push` is absent (live tree empty, Dockerfile installs nothing). Mitigation: install on host and hit `/subscribe` before claiming push works.
- **Seat loss:** D3 = A2 host re-seat; A1 honest copy is the fallback state. No implicit A3.
- **Rate limit behind funnel** is UNKNOWN — probe before changing `ROOM_RATE_LIMIT_PER_MIN`.

## 9. Links

`docs/OPEN-DECISIONS.md` · `docs/rooms-store-ops.md` · `docs/rooms-store-runbook.md` · `docs/rooms-store-s21.md` · `docs/apk-pwa-parity.md` · `docs/deploy-store.md` · `docs/realtime-games.md` · `docs/audits/2026-12-18/R1-ROOMS-PRIVACY.md` · `R2-ROOM-RESET.md` · `R3-TWO-PHONE-JOURNEY.md` · `R4-ROOM-RECONNECT.md` · `R4-BLINDDRAW-RECONNECT.md` · `R5-PUSH-DECISION.md` · `src/lib/net/session.ts` · `src/lib/net/identity.ts` · `deploy/ember-rooms-termux.sh` · `deploy/rooms-smoke.mjs` · plans 01, 05
