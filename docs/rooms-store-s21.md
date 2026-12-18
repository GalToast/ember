# Room store on the S21 (always-on host)

The room store already runs on the laptop's Tailscale Funnel
(`https://laptop-2qk2tqap.tail044567.ts.net`, `VITE_ROOMS_URL` repo var) and rooms are in use. This guide moves it
to the Samsung Galaxy S21 so it stays up when the laptop sleeps. The store is one Node file, JSON files, and an
outbound tunnel — the phone only needs Termux, Node, and a stable HTTPS URL.

Everything in **Phone setup** runs on the S21 in Termux. **Cutover** runs on the laptop after the phone answers.

## 0. What you need

- The S21 on Wi-Fi, on the charger.
- **Termux** and **Termux:Boot** from F-Droid (or the Termux GitHub releases). Do **not** use the Play Store
  build — it is deprecated and cannot install these packages.
- A tunnel: **Tailscale Funnel** (recommended, free, no domain) or **cloudflared** (needs a domain on Cloudflare).
- The laptop's `C:/Users/HP/ember-rooms-data` folder: the room JSON files and `vapid.env`.

## 1. Prepare Termux

Open Termux once, then:

```bash
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git openssh
node -v          # expect v22.x or v24.x (needs >= 22.6 for --experimental-strip-types)
```

Android battery settings: **unrestricted** for Termux and Termux:Boot
(Settings → Apps → Termux → Battery → Unrestricted). Keep the phone charging.

## 2. Get the code and the push module

```bash
git clone https://github.com/GalToast/ember.git ~/ember
cd ~/ember
npm install --omit=dev    # installs web-push; the store has no other runtime dep
```

## 3. Copy data and VAPID keys from the laptop

On the phone, start SSH (or use `adb push` if you prefer USB):

```bash
mkdir -p ~/ember-rooms-data
passwd                    # set a password for the Termux user
sshd                      # sshd listens on port 8022
whoami                    # e.g. u0_a123 — the scp user name
```

Find the phone's Wi-Fi IP (Settings → Wi-Fi → the network → details). Then on the laptop (Git Bash):

```bash
scp -P 8022 /c/Users/HP/ember-rooms-data/*.json  <user>@<phone-ip>:~/ember-rooms-data/
scp -P 8022 /c/Users/HP/ember-rooms-data/vapid.env <user>@<phone-ip>:~/ember-rooms-data/vapid.env
```

Copying the room JSON files keeps games in progress alive across the move; the seat tokens live on the phones,
so the same room codes keep working once the new build points at the new host. Copying the same `vapid.env`
keeps existing push subscriptions valid — generating a new key pair would require every phone to re-subscribe.

## 4. Test the store on the phone

```bash
cd ~/ember
chmod +x deploy/ember-rooms-termux.sh
termux-wake-lock
./deploy/ember-rooms-termux.sh
```

Expect `[rooms] listening on http://127.0.0.1:8891 store=/data/data/com.termux/files/home/ember-rooms-data rooms=N`
with `N` greater than 0 if the JSON files were copied. In a second Termux session:

```bash
curl -s http://127.0.0.1:8891/      # {"error":"not found"}
```

Stop it with Ctrl-C while you set up the tunnel.

## 5. Tunnel

### Option A — Tailscale Funnel (recommended)

The official Tailscale Android app cannot run Serve/Funnel. Use the Termux CLI package (upstream Tailscale
1.104+ supports Termux; this package wraps `tailscaled` for Android 11+):

```bash
curl -fsSL https://raw.githubusercontent.com/bropines/tailscale-termux-cli/main/remote-install.sh | bash
tailscale up                # open the printed URL in the phone browser, sign in to the same tailnet
tailscale status            # the phone should appear
tailscale funnel 8891       # if prompted, open the printed link and enable Funnel for this node
tailscale funnel status     # shows https://<phone>.<tailnet>.ts.net -> http://127.0.0.1:8891
```

Rename the phone in the Tailscale admin console (Machines → the phone → Edit machine name) to `s21` for a clean
hostname, e.g. `https://s21.tail044567.ts.net`. Funnel on 8891 maps HTTPS 443 to `127.0.0.1:8891`; the tailnet
needs MagicDNS and HTTPS enabled (already true because the laptop funnel works).

If `tailscale funnel 8891` reports that Funnel is not enabled for the node, open the link it prints and approve
it in the admin console (or add the node to the funnel policy attribute).

### Option B — Cloudflare named tunnel (needs a domain on Cloudflare)

```bash
pkg install -y cloudflared
cloudflared tunnel login
cloudflared tunnel create ember-rooms
cloudflared tunnel route dns ember-rooms rooms.example.com
```

Create `~/.cloudflared/config.yml` (replace `<tunnel-id>` with the ID printed by `tunnel create`):

```yaml
tunnel: <tunnel-id>
credentials-file: /data/data/com.termux/files/home/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: rooms.example.com
    service: http://127.0.0.1:8891
  - service: http_status:404
```

Run it with `cloudflared tunnel run ember-rooms`. Do not use `trycloudflare.com` quick tunnels: the URL changes
on every run, and the store needs a stable URL.

## 6. Survive reboots

Install **Termux:Boot** and open it once (Android only registers it after the first open). Create the boot script:

```bash
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/ember-rooms.sh <<'EOF'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
tailscaled-start >/dev/null 2>&1 || true
nohup "$HOME/ember/deploy/ember-rooms-termux.sh" >> "$HOME/ember-rooms-data/store.log" 2>&1 &
# Cloudflare option only:
# nohup cloudflared tunnel run ember-rooms >> "$HOME/ember-rooms-data/tunnel.log" 2>&1 &
EOF
chmod +x ~/.termux/boot/ember-rooms.sh
```

Reboot the phone. From the laptop, verify the store answers through the tunnel:

```bash
curl -s https://<new-host>/                       # {"error":"not found"}
ROOMS_URL=https://<new-host> node deploy/rooms-smoke.mjs   # STORE SMOKE PASS
```

If it does not answer after a reboot, open Termux once (Termux auto-starts its services when a session opens)
and check `~/ember-rooms-data/store.log`, `tailscaled-log`, and the Termux battery setting.

## 7. Cutover (on the laptop)

Keep the laptop store running until the new host passes the smoke test.

```bash
cd /c/Users/HP/repos/ember
# 1. Point the repo variable at the phone (from a checkout that has the current workflow)
gh variable set VITE_ROOMS_URL -R GalToast/ember -b https://<new-host>
# 2. Deploy a build with the new URL (or push to master)
gh workflow run deploy.yml -R GalToast/ember --ref master
gh run watch -R GalToast/ember
# 3. Verify the live bundle carries the new host
node scripts/verify-live.mjs --expect-rooms <new-host>
```

Existing rooms copied to the phone keep their codes and tokens; phones load the new build and connect to the
phone's URL. Once the live build and the smoke test are green, stop the laptop store (exact PID on :8891 only —
see `docs/rooms-store-runbook.md`).

## Ops

| task | command (on the phone) |
|---|---|
| store log | `tail -f ~/ember-rooms-data/store.log` |
| tailscale log | `tailscaled-log` |
| restart store | stop the `rooms.mjs` node process, then `./deploy/ember-rooms-termux.sh` |
| update code | `cd ~/ember && git pull && npm install --omit=dev` then restart |
| backup | from the laptop: `scp -P 8022 -r <user>@<phone-ip>:~/ember-rooms-data ./backup` |
| health | from any machine: `curl -s https://<new-host>/` → 404 JSON, or `deploy/rooms-smoke.mjs` |

Notes:

- The smoke test now joins both seats, carries `x-room-token` on every seat call, and deletes its own room at
  the end — it leaves nothing on the live store.
- `ROOM_STORE` is private data (seat token hashes, push subscriptions); never commit it.
- The store is single-process; the SSE fan-out is in memory. One phone, one process.
