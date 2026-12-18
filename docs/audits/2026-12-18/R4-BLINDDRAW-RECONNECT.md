# R4 — Blind Draw reconnect / expiry UX — 2026-12-18

Blind Draw got its own reconnect journey. The in-room behavior was already landed for Blind Draw in
`7c784df` (the same R4 #7 commit that covered Trade — verified via `git show`: `BlindDrawRoom.svelte` carries
the identical honest-resync logic — offline cue, focus/online resync cue, ended-room panel, presence line), so
this pass added the missing proof: a two-browser-context journey that exercises the exact same flows against
a real store, plus this report. No `src/` files were changed — nothing was missing to mirror.

## Delivered
- `tests/blind-draw-reconnect.journey.mjs`: two isolated browser contexts over a real room store and an
  env-built preview cover offline honesty, reconnect resync, store deletion / ended-room handling with the
  stale-local-entry removal, and unknown-code join/link copy; expected browser network noise is filtered,
  other errors fail.
- No `src/` or `tests/net/` changes. `session.ts` is unchanged, so the Trade/Rooms net suites were not
  re-run for this commit (the Blind Draw net suite was run as part of the default verification set and passed).

## Verification
- `node scripts/check-types.mjs` → PASS (0 errors/signatures/baseline/new).
- `node scripts/check-svelte.mjs --strict` → 0 errors / 0 warnings.
- `node node_modules/vite/bin/vite.js build` → rc0; env build with `VITE_ROOMS_URL=http://127.0.0.1:8898` → rc0.
- Net suites (`node --experimental-strip-types --no-warnings …`): blind-draw-room 43/0, room-reset 33/0, room 38/0.
- Isolated store on `ROOM_PORT=8898 ROOM_STORE=C:/tmp/r4bd-rooms`; preview on an ephemeral `--strictPort` port
  (4190, strictPort; neighbouring lanes' previews on 4173–4189 were left untouched):
  - `tests/blind-draw-reconnect.journey.mjs` → **BLIND DRAW RECONNECT JOURNEY PASS (21 ok, 0 fail)** —
    A creates a Blind Draw room and draws (phase advances past draw); B goes offline on focus — the honest
    "couldn't reach the room store" cue shows and the room stays visible, no false "up to date"; B returns —
    focus refresh catches B up (cue + presence line + copy phase absorbed A's move); A deletes the room on the
    store — B sees the ended-room panel, the stale board is gone (canvas zero), the stale local entry can be
    removed honestly from the hub; a never-joined link/join to a dead/unknown code shows "This room ended…"
    copy (link and hub join), no raw 404, and the new-room flow stays reachable; no errors surfaced anywhere.
  - `tests/blind-draw.journey.mjs` (existing single-phone journey) → **BLIND DRAW JOURNEY PASS (39 ok, 0 fail)**.
- Preview (pid 922062) and store (pid 921935) were stopped by exact pids afterwards; the temp store directory
  and log/pid files were removed.

## Residual
- The journey mirrors the Trade journey flow; Blind Draw's ended-room removal still happens in the hub list
  (`room-remove-CODE`, game-agnostic) rather than inside the room view — same as Trade, deliberately, rather
  than inventing a second cleanup path or presence the Copy does not have.
- The ended-room panel in the room view has no inline remove button (same as Trade); the hub is the removal path.
- Canvas-drawing geometry is not needed for the journey beyond a single short stroke; the gesture settles with
  the same 150 ms wait the existing blind-draw two-phones journey already uses.
