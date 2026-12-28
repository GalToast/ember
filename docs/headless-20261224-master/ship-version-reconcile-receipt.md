# Headless Pi Lane: Version Reconcile Receipt
**Order:** Fred order Dec 24 21:10 CST
**Worktree:** C:/tmp/headless-master-20261224/ship-wt
**Branch:** headless/ship-20261224-master
**Commit:** 4eef47c

## Evidence Table — Prior Receipt (lane-ship-apk-receipt.md) Graded /10

| Claim | Source File:Line/Commit | Actual (from repo) | Verdict |
|---|---|---|---|
| Version 2.8.0 | C:\tmp\headless-20261224b\lane-ship-apk-receipt.md: version line; e49b071:package.json | e49b071:package.json → **2.9.2**; ship-wt package.json → **2.9.2** | ❌ Wrong source — 2.8.0 came from ~297 staged reverts in C:\tmp\ember-master-20261224-wt (read-only, not modified) |
| Disk C: free | receipt: 14G used, 14G free (98% used); measured Dec 24 20:42 CST | `df -h` → 14G free (98% used) at C:/tmp/headless-master-20261224/ship-wt | ✅ Verified |
| JDK 21 | receipt: OpenJDK 21.0.12 | `java -version` → OpenJDK 21.0.12 | ✅ Verified |
| Keystore presence | receipt: both MISSING; noted build-apk-release.sh requires one | `ls android/` → neither keystore.properties nor ember-release.keystore present | ✅ Verified (but: build WOULD fail at keystore check) |
| Gated build sequence | receipt: lines 1-8 of scripts/build-apk-release.sh | scripts/build-apk-release.sh lines 1-8 unchanged | ✅ Verified |
| art-local | receipt: not mentioned explicitly | art-local does not exist in ship-wt (confirmed by ls) | ✅ Verified |
| APK 2.9.2-on-S23 claim | receipt: "APK 2.9.2-on-S23 claim is consistent/unverified-by-you" | package.json versionName derivation: version → versionName in build.gradle = 2.9.2 | ✅ Consistent (not independently verified) |

## Grade: 3/10

**Strengths:** Structured evidence table format; correct git metadata verification; correct disk/jdk verification; accurate build-sequence documentation; honest admission of unverified APK claim.

**Errors/Corrections:** 
- Version 2.8.0 was **not** from e49b071 — e49b071 carries version 2.9.2. The 2.8.0 originated from ~297 staged file reverts in C:\tmp\ember-master-20261224-wt (read-only, not modified). This is the primary error.
- Missing keystore files were correctly noted but not flagged as a build-stopper that would cause `assembleRelease` to fail; the receipt's "verified" grade implied conditions were satisfactory for building, which is incorrect.
- APK 2.9.2 consistency was claimed but not independently verified against a built artifact.

**Corrected Source:** ship-wt package.json → **2.9.2**; a build from current landed master (commit 4eef47c) would carry version **2.9.2** via versionName in android/app/build.gradle (derived from pkg.version).