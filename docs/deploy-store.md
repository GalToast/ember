# Shipping the room store

The store (`server/rooms.mjs`) is the only piece of Ember that needs to live somewhere other than a phone. It is
one Node file with no dependencies, it persists to JSON files, and it serves both play modes:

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

## Deploying

```bash
docker build -t ember-rooms .
docker run -p 8891:8891 -v ember-rooms:/data -e ROOM_STORE=/data ember-rooms
```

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
