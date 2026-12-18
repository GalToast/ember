# Shipping the room store

The store (`server/rooms.mjs`) is the only piece of Ember that needs to live somewhere other than a phone. It is
one Node file with no required dependencies, it persists to JSON files, and it serves both play modes:

- `GET /room/:code?since=N` — async catch-up (a couple plays days apart)
- `GET /room/:code/stream` — SSE, for when you are both on

Nothing else about the app changes when you point it at a host: the build takes `VITE_ROOMS_URL` and every game
asks for a `RoomClient`.

## What it must be

| requirement | why |
|---|---|
| reachable from both phones | the whole feature |
| **stable URL** | a room code is useless if the host moves; codes are stored on both phones |
| a writable volume | rooms are JSON files; without a volume a redeploy forgets every game in progress |
| ~64 MB RAM, no GPU | it is a few maps and a file write |
| HTTPS | the app is served over HTTPS, so an `http://` store is blocked as mixed content |

It does **not** need a database, a queue, auth, or a CDN. A room holds two device ids and a log of moves.

## The three real options

**1. A small VPS or a home machine with a tunnel (recommended for two people).**
`node server/rooms.mjs` under `systemd`/`pm2`, with a volume at `ROOM_STORE`, fronted by Caddy or Cloudflare
Tunnel for TLS. Cost: ~£3/mo or free if it is a box you already leave on. Latency: whatever your tunnel is, which
matters only for the realtime games.

**2. A container host (Fly.io / Railway / Render).**
The Dockerfile in this repo builds it. Fly needs a volume for `/data` or rooms vanish on deploy — that is the one
mistake worth naming twice. Set `ROOM_STORE=/data`.

**3. Nowhere yet.**
Loopback (`?rooms` unset) keeps the whole feature working on one device — two seats, one phone, real privacy
between them because the redaction is at the wire, not the UI. This is what a couple testing the app should use
until a store exists, and it is what the journeys run against.

## Web Push (move alerts)

The async "your move" ping is optional Web Push, on top of a hosted store. It needs no paid service and no
credentials you do not already hold — delivery rides the phone's browser push service (Chrome/Android is FCM),
and the VAPID key pair is self-generated and free:

```bash
npx web-push generate-vapid-keys   # print the public key, keep the private key machine-local
```

| where | what |
|---|---|
| build var `VITE_VAPID_PUBLIC` | the PUBLIC key, baked into the app (repo variable; the canonical one is `CANONICAL_VAPID` in `scripts/verify-live.mjs`). Without it the client hides the opt-in toggle entirely. |
| server env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | the key pair the store signs with. Unset = push dormant: subscriptions are still stored, nothing is transmitted. The private half lives in a machine-local env file (e.g. `ember-rooms-data/vapid.env`), never committed. |
| `web-push` (npm, declared in `package.json`) | the sender. A bare checkout without `node_modules` still boots and still stores; the server logs a one-time warning that pings are NOT sent until `npm install` provides it. |

Known gap, flag to the owner: the container path (`Dockerfile`, option 2) copies `package.json` but never
installs dependencies, so an image built as-is runs push-dormant even with VAPID keys set — until its Dockerfile
adds a `RUN npm i --omit=dev` step. The systemd/VPS path (option 1) works from any checkout where `npm install`
was run.

Opt-in is per-couple, in the Rooms UI ("Notify me on my turn"), and the room store only pings the OTHER seat —
the sender never gets a notification for their own move.

## Deploying

```bash
docker build -t ember-rooms .
docker run -p 8891:8891 -v ember-rooms:/data -e ROOM_STORE=/data ember-rooms
```

The Pages deploy workflow already forwards the repository variable
`VITE_ROOMS_URL` (Settings > Secrets and variables > Actions > Variables), so
once a store is hosted, setting that variable and re-deploying is the whole
wiring. Unset, the build is loopback exactly as today.

Then build the app against it:

```bash
VITE_ROOMS_URL=https://rooms.example.com npm run build
```

`npm run rooms` starts it locally on 8891 (the port the tests expect).

## Operational notes

- **Back up the volume.** It is the only record of games in progress; the app keeps a cursor, not a copy.
- **`ROOM_TTL_MS`** (default 30 days) drops stale rooms on boot. A couple who returns after a month finds the room
  gone — that is a product decision, and the home screen should say so rather than fail silently.
- **No auth.** A four-letter code is the only secret, which is why codes are short, single-use-per-couple, and why
  the store never returns a payload to the seat it does not belong to. If this ever hosts strangers, that is not
  enough — it needs per-room tokens before it is exposed to more than one household.
- **One process.** The SSE fan-out is in-memory; running two instances behind a load balancer would split the
  stream. Scale by giving each household its own store, not by adding replicas.

## Ready-made artifacts

| file | what it is |
|---|---|
| `Dockerfile` | node:24-alpine, `/data` volume, healthcheck |
| `docker-compose.yml` | the store with a NAMED volume, so `docker compose down` keeps every game in progress |
| `deploy/ember-rooms.service` | systemd unit for a VPS, hardened (`ProtectSystem=strict`, one writable dir) |
| `deploy/rooms-smoke.mjs` | run this against a deployed host before pointing a build at it |

```bash
# container
docker compose up -d --build
ROOMS_URL=http://<host>:8891 node deploy/rooms-smoke.mjs

# systemd
sudo cp deploy/ember-rooms.service /etc/systemd/system/
sudo useradd --system --home /var/lib/ember-rooms ember
sudo systemctl daemon-reload && sudo systemctl enable --now ember-rooms
```

The smoke test checks the three things that actually break a deployment: the service answers, a room can be created,
and **a secret never crosses to the other seat**. That last one is the reason the server exists, so it is verified on
every deploy rather than trusted.

One Windows note, because it cost time: `process.exit()` while undici's keep-alive sockets are closing makes libuv
assert and the exit code becomes **127** — which reads as "command not found". The smoke sets `process.exitCode` and
waits instead. Any Node script here that fetches and exits should do the same.
