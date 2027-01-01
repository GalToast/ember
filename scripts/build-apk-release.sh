#!/usr/bin/env bash
# build-apk-release.sh — the one-command sideload APK build (top-25 #15).
#
# Encodes the sequence that was hand-run four times this campaign, including
# the two footguns that bit it:
#   1. art-local must resolve at <repo>/art-local (the glide glob is
#      ../../art-local from src/lib/art.apk.ts). A worktree without it —
#      or with a junction one level too high — builds an art-FREE apk
#      silently (procedural-band fallback hides it). Assert count > 0.
#   2. JAVA_HOME here points at JDK 17 while Capacitor needs 21
#      ("invalid source release: 21"). Prefer a 21 install when present.
#
# Usage: scripts/build-apk-release.sh [--dry-run] [--out DIR]
# Env:   JAVA_HOME (honored if already 21+), APK_OUT_DIR (default /c/tmp)
# #89: without -e/pipefail a failed mkdir/cp still fell through to the
# "APK READY" banner. Fail fast; the copy is verified before READY prints.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 9
ROOT="$(pwd)"

DRY=0; OUT="${APK_OUT_DIR:-/c/tmp}"
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1; shift ;;
    --out) [ $# -ge 2 ] || { echo "FAIL: --out needs a directory" >&2; exit 2; }; OUT="$2"; shift 2 ;;
    *) echo "FAIL: unknown argument $1" >&2; exit 2 ;;
  esac
done

step() { echo ">> $*"; }
run() {
  if [ "$DRY" = 1 ]; then echo "  [dry-run] $*"; return 0; fi
  "$@"
}

# --- 0. toolchain ------------------------------------------------------------
pick_java() {
  # Prefer an explicit JAVA_HOME that is already >= 21; else probe known homes.
  for cand in "${JAVA_HOME:-}" \
              "/c/Program Files/BellSoft/LibericaJDK-21-Lite" \
              "/c/Program Files/Microsoft/jdk-21"* \
              "/c/Program Files/Java/latest"; do
    [ -n "$cand" ] || continue
    [ -x "$cand/bin/java" ] || continue
    v=$("$cand/bin/java" -version 2>&1 | head -1 | sed -E 's/.*version "([0-9]+).*/\1/' || true)
    if [ "${v:-0}" -ge 21 ] 2>/dev/null; then echo "$cand"; return 0; fi
  done
  echo ""
}
JAVA_HOME_PICKED=$(pick_java)
if [ -z "$JAVA_HOME_PICKED" ]; then
  # --dry-run prints the plan; it must not need the toolchain it describes.
  if [ "$DRY" = 1 ]; then
    echo "  [dry-run] WARN: no JDK >= 21 found (JAVA_HOME=${JAVA_HOME:-unset}) — a real run would fail here"
    JAVA_HOME_PICKED="(none found)"
  else
    echo "FAIL: no JDK >= 21 found (JAVA_HOME=${JAVA_HOME:-unset})" >&2
    exit 1
  fi
fi
step "JAVA_HOME=$JAVA_HOME_PICKED"
[ "$DRY" = 1 ] || export JAVA_HOME="$JAVA_HOME_PICKED"

# --- 1. staged art must actually be present at the glob's resolved path -------
ART_DIR="$ROOT/art-local"
if [ ! -d "$ART_DIR" ] && [ "$DRY" = 1 ]; then
  echo "  [dry-run] WARN: $ART_DIR does not exist — a real run would fail here"
elif [ ! -d "$ART_DIR" ]; then
  echo "FAIL: $ART_DIR does not exist." >&2
  echo "  The apk glob resolves to <repo>/art-local. In a linked worktree, junction" >&2
  echo "  the MAIN tree's art-local to <worktree>/art-local (one level: counts-wt/art-local)," >&2
  echo "  NOT to <tmp>/art-local. Without it the APK bundles zero staged frames silently." >&2
  exit 1
fi
WEBP_COUNT=$(ls "$ART_DIR"/*.webp 2>/dev/null | wc -l || true)
step "staged art: $WEBP_COUNT webp under $ART_DIR"
if [ "$WEBP_COUNT" -eq 0 ] && [ "$DRY" = 1 ]; then
  echo "  [dry-run] WARN: 0 staged webp — a real run would fail here"
elif [ "$WEBP_COUNT" -eq 0 ]; then
  echo "FAIL: 0 staged webp found — refusing to build an art-free APK that looks released." >&2
  echo "  (Seed it: npm run seed-art — its shrink guard protects the current set.)" >&2
  exit 1
fi

# --- 1b. corpus parity (support #22/#36): corpus/art-local/registry must agree
# Fail-loud on drift or an empty corpus (the junction-wipe signature, #8691).
# Local-build seam only — CI runners have no corpus/art-local by design.
step "corpus parity check"
run node scripts/check-corpus.mjs || { echo "FAIL: corpus parity (see above) — refusing to seed/build on drift." >&2; exit 1; }

# --- 2. keystore (release signing) --------------------------------------------
# The keystore path comes from keystore.properties' storeFile (what gradle
# actually reads, resolved relative to android/) — hardcoding
# android/ember-release.keystore disagreed whenever storeFile pointed
# elsewhere: this script failed a good setup, or passed a missing one.
KEYSTORE_FILE="android/ember-release.keystore"
if [ -f android/keystore.properties ]; then
  STORE_FILE=$(sed -n 's/^storeFile[[:space:]]*=[[:space:]]*//p' android/keystore.properties | head -1 | tr -d '\r')
  case "$STORE_FILE" in
    /*|[A-Za-z]:*) KEYSTORE_FILE="$STORE_FILE" ;;
    ?*) KEYSTORE_FILE="android/$STORE_FILE" ;;
  esac
fi
for f in android/keystore.properties "$KEYSTORE_FILE"; do
  if [ ! -f "$f" ]; then
    if [ "$DRY" = 1 ]; then
      echo "  [dry-run] WARN: $f missing (release signing) — a real run would fail here"
    else
      echo "FAIL: $f missing (release signing). Copy from the main tree; never commit either file." >&2
      exit 1
    fi
  fi
done
step "release keystore present ($KEYSTORE_FILE)"

HEAD=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
step "HEAD $HEAD — build:apk"
EMBER_REQUIRE_FULL_ART=1 run npm run build:apk || exit 1

step "cap sync android"
run npx cap sync android || exit 1

step "verify staging sync"
if [ "$DRY" = 0 ]; then node scripts/verify-apk.mjs --staging || exit 1; fi

step "gradle assembleRelease"
if [ "$DRY" = 0 ]; then (cd android && ./gradlew assembleRelease) || exit 1; fi

APK="android/app/build/outputs/apk/release/app-release.apk"
if [ "$DRY" = 0 ]; then
  [ -f "$APK" ] || { echo "FAIL: $APK not produced" >&2; exit 1; }
  step "verify-apk (in-APK assets vs dist)"
  node scripts/verify-apk.mjs || exit 1
  step "signing-verify (release cert identity)"
  node scripts/signing-verify.mjs || { echo "FAIL: signing-verify — APK cert does not match the declared release key" >&2; exit 1; }
  BYTES=$(stat -c%s "$APK" 2>/dev/null || stat -f%z "$APK")
  SHA=$(sha256sum "$APK" | cut -c1-16)
  DEST="$OUT/ember-apk-release-${HEAD}.apk"
  mkdir -p "$OUT" || { echo "FAIL: cannot create output dir $OUT" >&2; exit 1; }
  cp "$APK" "$DEST" || { echo "FAIL: copy to $DEST failed — no APK delivered" >&2; exit 1; }
  DEST_BYTES=$(stat -c%s "$DEST" 2>/dev/null || stat -f%z "$DEST")
  DEST_SHA=$(sha256sum "$DEST" | cut -c1-16)
  if [ "$DEST_BYTES" != "$BYTES" ] || [ "$DEST_SHA" != "$SHA" ]; then
    echo "FAIL: copied APK does not match built APK ($DEST_BYTES/$DEST_SHA vs $BYTES/$SHA)" >&2
    exit 1
  fi
  echo "APK READY: $DEST ($BYTES bytes, sha256 $SHA…)"
  echo "  sideload: adb -s <serial> install -r $DEST"
else
  echo "[dry-run] would build $APK, verify in-APK assets, copy to $OUT/ember-apk-release-${HEAD}.apk"
fi
