# Three decisions — answered 2026-12-18

The owner settled all three on 2026-12-18. This file keeps the reasoning and records what was done.

---

## 1. Where the room store lives — S21 as always-on host

**Decision:** host the store on the Samsung Galaxy S21 (Termux + tunnel) instead of relying on the laptop being
awake.

**Status:** the store is **already live** on the laptop's Tailscale Funnel
(`https://laptop-2qk2tqap.tail044567.ts.net`; `VITE_ROOMS_URL` repo var), and rooms are in use — this decision is
an upgrade to always-on hosting, not the first host. The phone setup is manual; the step-by-step guide is
`docs/rooms-store-s21.md` (with `deploy/ember-rooms-termux.sh`). Cutover waits on the phone's new hostname: set
`VITE_ROOMS_URL`, redeploy, verify with `deploy/rooms-smoke.mjs` (now seat-token aware and self-cleaning), then
retire the laptop funnel.

**Why:** room codes are stored on both phones, so the store needs a stable URL; a phone on the charger is always
on and needs no VPS bill.

---

## 2. Realtime rounds — abandon on silence

**Decision:** **A. Abandon on silence.** Miss two beats and the round ends, saying so. Nobody loses anything they
can see; a dropped connection is a joke, not a loss.

**Status:** implemented 2026-12-18. Store-stamped events, the `/room/:code/time` clock probe, pure Cascade/Pulse
room projections, both room surfaces, and the abandon rule are in place; the as-built spec is
`docs/realtime-games.md`.

**Why:** pausing on silence makes a dropped connection feel like a stuck app — the exact failure every async game
in the set avoids.

---

## 3. A Life — hide the numbers

**Decision:** **A. A story you happen to be spending.** Keep the resource mechanics, hide the numbers in the UI,
and let the epilogue and exposures do the work.

**Status:** implemented 2026-12-18 — resource meters removed from `Life.svelte`; objective texts and
resource-state exposures are now stated in words; count-based exposures keep their counts. Mechanics, endings and
the carry table are unchanged. Details: `docs/a-life-tone.md`.

**Why:** the critics split on tone, not mechanics; a visible spreadsheet pulls attention off the person opposite
you, which is the one thing the rest of the set avoids.

---

## Not decisions, just information

- Ember's gates are green at `HEAD 2befd30` (historical snapshot): `npm test` rc=0 (36 steps), `test:rooms` 7
  suites, `qa:rooms` 3/3.
- The H3 pilot is fully staged (every artefact byte-complete); it is blocked only on disk headroom, not on models.
- The disk-guard extension warns at session start if the harness drive drops below 3 GB.
