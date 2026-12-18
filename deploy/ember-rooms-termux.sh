#!/data/data/com.termux/files/usr/bin/sh
# Start the Ember room store on the S21 under Termux.
#
# Layout expected on the phone:
#   $HOME/ember                  - this repo (git clone)
#   $HOME/ember-rooms-data       - room JSON files + vapid.env (copied from the laptop)
#
# The store binds 127.0.0.1 only; the tunnel (Tailscale Funnel or cloudflared)
# is the public front. See docs/rooms-store-s21.md.
set -eu

REPO="${EMBER_REPO:-$HOME/ember}"
DATA="${ROOM_STORE:-$HOME/ember-rooms-data}"

cd "$REPO"
export ROOM_PORT="${ROOM_PORT:-8891}"
export ROOM_HOST="${ROOM_HOST:-127.0.0.1}"
export ROOM_STORE="$DATA"

# vapid.env may have been copied from Windows with CRLF line endings; strip the
# carriage returns so the keys do not end in \r.
if [ -f "$DATA/vapid.env" ]; then
  VAPID_ENV="$(mktemp)"
  tr -d '\r' < "$DATA/vapid.env" > "$VAPID_ENV"
  set -a
  # shellcheck disable=SC1090
  . "$VAPID_ENV"
  set +a
  rm -f "$VAPID_ENV"
fi

exec node --experimental-strip-types --no-warnings server/rooms.mjs
