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
set -u
cd "$(dirname "$0")/.." || exit 9
ROOT="$(pwd)"

DRY=0; OUT="${APK_OUT_DIR:-/c/tmp}"
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --out) shift; OUT="$1" ;;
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
    v=$("$cand/bin/java" -version 2>&1 | head -1 | sed -E 's/.*version "([0-9]+).*/\1/')
    if [ "${v:-0}" -ge 21 ] 2>/dev/null; then echo "$cand"; return 0; fi
  done
  echo ""
}
JAVA_HOME_PICKED=$(pick_java)
if [ -z "$JAVA_HOME_PICKED" ]; then
  echo "FAIL: no JDK >= 21 found (JAVA_HOME=${JAVA_HOME:-unset})" >&2
  exit 1
fi
step "JAVA_HOME=$JAVA_HOME_PICKED"
[ "$DRY" = 1 ] || export JAVA_HOME="$JAVA_HOME_PICKED"

# --- 1. staged art must actually be present at the glob's resolved path -------
ART_DIR="$ROOT/art-local"
if [ ! -d "$ART_DIR" ]; then
  echo "FAIL: $ART_DIR does not exist." >&2
  echo "  The apk glob resolves to <repo>/art-local. In a linked worktree, junction" >&2
  echo "  the MAIN tree's art-local to <worktree>/art-local (one level: counts-wt/art-local)," >&2
  echo "  NOT to <tmp>/art-local. Without it the APK bundles zero staged frames silently." >&2
  exit 1
fi
WEBP_COUNT=$(ls "$ART_DIR"/*.webp 2>/dev/null | wc -l)
step "staged art: $WEBP_COUNT webp under $ART_DIR"
if [ "$WEBP_COUNT" -eq 0 ]; then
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
for f in android/keystore.properties android/ember-release.keystore; do
  if [ ! -f "$f" ]; then
    echo "FAIL: $f missing (release signing). Copy from the main tree; never commit either file." >&2
    exit 1
  fi
done
step "release keystore present"

HEAD=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
step "HEAD $HEAD — build:apk"
run npm run build:apk || exit 1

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
  SHA=$(sha256sum "$APK" 2>/dev/null | cut -c1-16)
  DEST="$OUT/ember-apk-release-${HEAD}.apk"
  cp "$APK" "$DEST"
  echo "APK READY: $DEST ($BYTES bytes, sha256 $SHA…)"
  echo "  sideload: adb -s <serial> install -r $DEST"
else
  echo "[dry-run] would build $APK, verify in-APK assets, copy to $OUT/ember-apk-release-${HEAD}.apk"
fi
