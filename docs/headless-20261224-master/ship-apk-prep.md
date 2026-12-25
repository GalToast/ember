# Ship APK prep packet (no build)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (lane ACKed, then provider hung; see receipt).

## Verified facts
- Build source: origin/master f9cec4c, package version 2.9.2 (not ci v2.8.0, not stale local master).
- Disk C: free 14.46 GiB at packet time (floor 8GiB; re-check at build, volatile Dec 24).
- Keystore: android/ember-release.keystore exists in main tree; android/keystore.properties exists
  in main tree (names/existence only, contents never read). Neither is in a fresh worktree -
  build worktree needs them copied/junctioned by owner, or build from a tree that has them.
- art-local: 1347 webp on disk in main tree; master registry says staged 1137.
  Build script asserts art-local present at <repo>/art-local (junction main tree's art-local into
  the build worktree, one level) or it silently builds an art-FREE apk. Assert count in build log.
- Gradle wrapper DAMAGED (standing record): running gradlew needs Fred approval/repair first.
- Recent APKs on disk:
- oneplus-ember-base.apk 25990307B 2026-12-23T14:57:13
- ember-apk-release-3a87876.apk 25997583B 2026-12-22T22:37:26
- ember-apk-release-ac8fe7f.apk 25997419B 2026-12-22T22:34:14

## Build script steps (scripts/build-apk-release.sh, read not built)
```
step "JAVA_HOME=$JAVA_HOME_PICKED"
step "staged art: $WEBP_COUNT webp under $ART_DIR"
step "corpus parity check"
step "release keystore present"
step "HEAD $HEAD — build:apk"
step "cap sync android"
step "verify staging sync"
step "gradle assembleRelease"
step "verify-apk (in-APK assets vs dist)"
```
Dry-run in ship worktree (no art-local junction) exit=1:
```
>> JAVA_HOME=/c/Program Files/BellSoft/LibericaJDK-21-Lite
FAIL: /tmp/headless-master-20261224/ship-wt/art-local does not exist.
  The apk glob resolves to <repo>/art-local. In a linked worktree, junction
  the MAIN tree's art-local to <worktree>/art-local (one level: counts-wt/art-local),
  NOT to <tmp>/art-local. Without it the APK bundles zero staged frames silently.
```
That failure is the expected footgun guard, proving the assert fires before any build.

## Exact build sequence for Fred/owner (NOT run)
```
git worktree add C:\tmp\ember-ship-wt origin/master   # or reuse a clean master worktree
# junction art-local: mklink /J C:\tmp\ember-ship-wt\art-local C:\Users\HP\repos\ember\art-local
# copy android/keystore.properties + ember-release.keystore from main tree (owner only)
bash scripts/build-apk-release.sh --dry-run   # must pass art assert with count 1347
bash scripts/build-apk-release.sh             # only after Fred GO + gradlew repair approval
```
Then verify-apk output, size/sha256, install S23 primary + OnePlus spare, smoke journey.

## Ordering dependencies / Fred gates
- If art branch merges first, registry reads 1347 and matches disk; else expect registry/disk mismatch.
- UI cherry-picks are NOT in master; APK from master ships without them unless Fred orders otherwise.
- Gates: APK rebuild GO, gradlew repair approval, version bump call (2.9.2 -> ?).
Nothing built/merged/pushed by lane or supervisor.

## Addendum 2026-12-24T19:17:16-06:00 (supervisor recount)
art-local webp recount after packet generation: 1410 total, slowburn=78 (was 15 at 18:48 audit,
1347 total). 63 slowburn webp appeared on disk during the evening from work outside these lanes
(these lanes/supervisor staged nothing). Registry/branch staged count remains 1347 until regenerated.
Reconcile slowburn 78 vs registry before any merge/APK art assert; do not assert 1347 blindly.
