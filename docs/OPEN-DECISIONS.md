# Three decisions waiting on you

Everything below is engineering-complete; these are the choices that are yours, not mine. Each has a recommendation
and a stated cost, so they can be settled in a few minutes rather than rediscovered next session.

---

## 1. Where the room store lives

**What it is:** two-phone play needs one small service (`server/rooms.mjs` — one Node file, JSON files, no database) so
both phones can meet. Nothing else in the app talks to it, and the app is fully playable without it.

| option | what you do | cost |
|---|---|---|
| **A. Small VPS / always-on box (recommended)** | `docker compose up -d --build`, or the systemd unit in `deploy/` | ~£3/mo, or free on a box you already leave on |
| B. Container host (Fly/Railway/Render) | deploy the Dockerfile, **attach a volume** | usually free tier; volume is mandatory or a redeploy forgets live games |
| C. Nothing yet | leave `VITE_ROOMS_URL` unset | two-phone play stays single-device (still fully private — pass-the-phone) |

**The one thing that decides it:** room codes are stored on both phones, so the store needs a **stable URL**. A host
that moves orphans every game in progress. That is the entire argument for (A).

**What I need from you:** a hostname. Then it is `VITE_ROOMS_URL=https://… npm run build` and done.

---

## 2. Realtime rounds: abandon or pause?

Cascade and Pulse cannot be async — their tension *is* simultaneity, so they stay single-device until this is decided
(`docs/realtime-games.md` has the full reasoning, including why the shared clock must live on the server).

- **A. Abandon on silence (recommended)** — miss two beats and the round ends, saying so. Nobody loses anything they
  can see; a dropped connection is a joke, not a loss.
- **B. Pause on silence** — wait for the partner. This makes a dropped connection feel like a **stuck app**, which is
  the exact failure every async game in the set was built to avoid.

**What I need from you:** A or B. Then Cascade and Pulse can be built on the existing protocol — no new transport, no
WebRTC, just the beat origin from the store's own timestamps.

---

## 3. A Life: are the numbers shown?

The critics split on this one, and the split is **tone, not mechanics** (`docs/a-life-tone.md` quotes both readings):
one ranked it first (*"an arc, a secret, and an ending worth reaching"*), another last (*"a relationship survey that
asks you to optimise a marriage like a budget"*).

- **A. A story you happen to be spending (recommended)** — keep the resources, hide the numbers, let the epilogue do
  the work. Fits the rest of the set, where the point is reading the person opposite you.
- **B. A negotiation with a shared budget** — show the numbers, make the game *about* the argument over scarce time.

**What I need from you:** A or B. Nothing in A Life has been touched, deliberately — a half-hidden ledger reads as a
bug, so it has to be one or the other.

---

## Not decisions, just information

- Ember's gates are green at `HEAD 2befd30`: `npm test` rc=0 (36 steps), `test:rooms` 7 suites, `qa:rooms` 3/3.
- The H3 pilot is fully staged (every artefact byte-complete); it is blocked only on disk headroom, not on models.
- The disk-guard extension now warns at session start if the harness drive drops below 3 GB — the failure that cost
  this box two incidents tonight (at zero bytes, session appends are lost and the session tree orphans).
