# Ember

Get close. A couples party game — played best tangled up together. Truth, dare, challenge and conversation cards that escalate from laughs to heat, played offline, built to get two people actually talking.

The phone is the deck; fullscreen gives you a stage; the two of you are the whole point. Voice and copy rules: [docs/ux-copy-rules.md](docs/ux-copy-rules.md).

**Live: https://galtoast.github.io/ember/** — installable PWA, plays offline, zero backend for everything single-device: cards, decks, nights and the games all run on the phone, nothing leaves it. Android APK via Capacitor (sideloaded). Two-phone rooms are the one exception and need a small store you host yourself — see [Two phones](#two-phones).

## The decks

1,820 cards across eight decks (+ your own):

| Deck | Heat | Cards | What it is |
|---|---|---|---|
| Spark | warm | 100 | easy laughs, light touches, a few surprises |
| Closer | connect | 100 | real conversation that feels like winning |
| Slow Burn | flirty | 100 | sensual truths, kissing games, tension |
| After Dark | 18+ | 150 | explicit — sex exploration, all invitation |
| Curious | 18+ | 150 | kink exploration for two curious people |
| Inferno | 18+ | 200 | all spice bombs, hardcore — you were warned (literally) |
| Extreme | 18+ | 620 | levels 7-10 only — the deck that begins where the others stop |
| Mindfuck | 18+ | 400 | psychological: narration, naming, and mind games over pure touch |
| **Our Deck** | yours | ∞ | cards you write in-app, dealt into every mode |

Modes: **Chill** (spark+closer) · **Mixup** (everything shuffled) · **Heat** (the hot decks) · **Inferno** (all bombs, warning screen before entry) · **Extreme** (the 620-card level 7-10 deck; choosing it lifts the heat ceiling to 8 so it never opens empty) · **Mindfuck** (the 400-card level 8-10 deck; choosing it lifts the heat ceiling to 8) · **Pass-the-Phone** (private cards each player reads alone).

## Mechanics

- **Five card types:** TRUTH · DARE · CHALLENGE (both play) · ICE BREAKER · TOPIC
- **Heat scale 1-10** — the old flat 1-4 scale is now ten rungs so "hotter" is additive, not a redefinition; the meter is five dots with half-steps (each dot owns two levels, an odd level renders half-lit); content was reclassified onto the scale (afterdark widened to [4,5,6], eight curious cards corrected down, inferno re-mapped)
- **Heat ceiling + adult preflight** — choose a ceiling before the night (default 6); adult decks require both people to confirm they are 18+ and choosing together. Changing mode or decks clears that opt-in. The ceiling persists with the night and the safeword reminder fires from level 7
- **Pause/resume** — pause from the play screen; card timers freeze and their remaining seconds survive reload. Hiding the document auto-pauses a live card
- **Privacy & data** — export/import every `ember.*` store, or arm a two-step delete-all. Data stays in browser localStorage (not encrypted); Android backups are disabled and screenshot/recents protection is optional. The only thing that ever leaves the device is a two-phone room, and only when you start one — see [Two phones](#two-phones)
- **Request tokens** — 3 each per night; spend one and the next card is a playful invitation. Skip and Soften remain available. Unspent requests are named at the finale without guilt or obligation
- **`speak:` dares** — a second line delivered *while* the dare happens: physical act + meaningful words at the same time
- **Soften** — every dare and challenge ships with a lower-heat variant, one tap away; the retire undo bar echoes the card's own words so a mis-tap is recognizable in the dark
- **Skip economy** — 6 skips a night, shown as tally bars (a count looks like a count, not a second meter), always shameless
- **Arm-to-confirm ending** — "End the night" is a two-step: the first tap arms an inline "End it?" pill, the second confirms; a stray thumb can't end a night (the dock's most destructive action is no longer its smallest unlabeled target)
- **First-night splash** — "Get close." earns its modal moment on night 1; later nights start straight into play
- **Wheel promises** — H02 and deck-escalation moves require adult opt-in; H07 softens exactly the next card; H14 asks for confirmation before the warm ending
- **Pass-the-Phone** — sealed private cards (press-and-hold to read, 3 presses to latch); handoff screen between players; resume never leaks a private card
- **Spice bombs** — cards hotter than their deck's baseline, occasionally favored by the draw; the badge is suppressed in Inferno mode where every card is one (a badge that fires always means nothing)
- **Love languages** — every card is tagged; draw-time balancing keeps all five flowing
- **Browse mode** — flip through any deck without starting a night; retire cards on sight; a deck-position progress bar tracks depth
- **Stale-night exit** — a resumed night that's actually an old session has a quiet "start fresh instead" link; the resume counter no longer grows unbounded
- **Our Deck** — write your own cards in-app (live house-rule validation, author attribution, export/import as JSON)
- **Sound** — Web Audio synthesis: deal whoosh, bomb sting, timer ticks, celebration swell; mute toggle persisted
- **Celebration ending** — every night ends warm, by design (peak-end rule, enforced by the engine)

## Two phones

Six games also play across two phones — Signal, Hot & Cold, Trade, Blind Draw, Cascade, and Pulse. Three of them
are built on information one of you holds and the other doesn't:

| Game | What is hidden | Who holds it |
|---|---|---|
| **Signal** | the meaning of a prompt | the psychic, who sets three dials and hands over two |
| **Hot & Cold** | where the spot is | the hider, who answers each tap with a band |
| **Trade** | what each prompt is worth | you, privately — only your pick is ever published |

The app used to hold all three of those things itself, which meant a couple was co-playing a machine. Now a player
holds them, and **the other phone is never sent them** — secrets are redacted at the wire, not hidden in the UI, so
reading your partner's answer out of a devtools panel is not possible. Asking for your partner's seat by name
gets a 401: each seat's view needs the token issued when it joined, so the four-letter code alone reads nothing.

Blind Draw, Cascade, and Pulse share the room protocol without a hidden-information split, and **Tower Pull —
async** also plays through a room across two phones.

Rooms come in two flavours from the same protocol: **realtime** (both on, events arrive as they happen) and **async**
(take your move when you can; the home screen says "your move" or "waiting on Wren"). A room is a four-letter code
you can send as a link.

### The one thing that leaves the device

A room needs somewhere for both phones to meet, so two-phone play uses a small store (`server/rooms.mjs` — one Node
file, JSON files, no database, no third-party service). Nothing else in the app talks to it, and the app is fully
playable without it.

What the store sees: the room code, two device ids, the moves, and which seat they belong to. What it never sees on
the wrong phone: your secret. It serves the same room differently to each seat, and that is enforced server-side.

Self-host it — `docker compose up -d --build`, or the systemd unit in `deploy/` — then build with
`VITE_ROOMS_URL=https://your-host`. Full detail, including what a deployment must not get wrong: `docs/deploy-store.md`.
Why Cascade and Pulse are not hidden-information games: `docs/realtime-games.md`.

## Content-as-code

Decks are JSON in `content/decks/`. House style lives in [CONTENT-GUIDE.md](./CONTENT-GUIDE.md). The gate battery:

```bash
npm run check          # svelte-check + tsc, baseline-gated (only NEW type errors fail)
npm test               # deck lint FIRST, then engine + persistence + artifact invariants;
                       # 25 test files. On Windows it NEEDS a built APK (see below)
npm run lint           # deck lint + fit envelope (see below)
npm run lint:decks     # schema, levels, banned/clinical words, sense gates (my/I, slash),
                       # anatomy-neutral, soften coverage, love coverage, dupes
node scripts/near-dupe-audit.mjs   # trigram near-duplicate scan (exit 1 on a pair > 0.85)
```

`npm run check` uses `tsconfig.json` and `scripts/type-check-baseline.json`: pre-existing diagnostics are allowed, a new diagnostic (or a count increase) fails. After intentionally fixing baseline errors, run `npm run check:types:update` to clean the baseline. The baseline gate itself is regression-tested in `tests/type-check-gate.test.mjs`.

Two things about `npm test` that cost a cycle to work out:

- **`scripts/lint-decks.mjs` runs FIRST in the chain.** It used to run only via `npm run lint`, so a deck that
  violated the text cap could land with `npm test` green — which is exactly what happened to the 600-card
  extreme deck (590 failures, unnoticed for a day). It cannot be skipped now.
- **On Windows, `npm test` requires a built APK.** `tests/signing-verify.test.mjs` throws
  `no APK available` rather than skipping: the file's own reasoning is that a release gate which skips on a
  missing artifact can be made to pass by deleting the artifact. On Linux (the Pages runner) it skips loudly
  instead, because `android/app/build/` is gitignored and apksigner cannot run there. So a red
  `signing-verify` on this box means **build one** (`npx cap sync android && cd android && ./gradlew.bat assembleDebug`),
  not that signing broke.

Every gate that exists caught a real defect at least once. `npm run lint` also enforces
the fit envelope: the card is `overflow:hidden`, so text that doesn't fit is silently cut —
`scripts/lint-fit.mjs` caps effective length (text + 1.6 × speak + timer) at 260.

## Journey tests (real browser, Playwright)

Journey suites must not use fixed sleeps (`page.waitForTimeout`) — they flake under CI load.
Wait for the state the next assertion reads instead; the pattern, the pitfalls we hit while
converting 8 suites (118 waits), and the remaining list are in
[docs/journey-hardening.md](docs/journey-hardening.md).

```bash
npm run preview -- --port 4173     # then:
node tests/resume.journey.mjs      # mid-night resume
node tests/browse.journey.mjs      # deck browser + retirement persistence
node tests/tokens.journey.mjs      # request tokens + finale
node tests/consent-release.journey.mjs # consent, heat, privacy, pause, wheel, totals
node tests/passthephone.journey.mjs# private cards + handoff + resume privacy
node tests/sound.journey.mjs       # audio wiring + mute persistence
node tests/custom.journey.mjs      # write/validate/persist/draw custom cards
node tests/tap-targets.journey.mjs # 44px floors + the one-screen budget, three viewports
node tests/setup-item1.journey.mjs # the setup surface: slider aria/keyboard, pointer mapping, budget
```

### Two-phone games

These need something the other journeys do not: a **running store** and a build made with `VITE_ROOMS_URL` pointing
at it. Without both, the app silently falls back to loopback, each browser gets its own private room table, and a
two-phone journey would "pass" while testing nothing about the wire. `qa:rooms` refuses to run in that state rather
than produce that green.

```bash
npm run test:rooms                 # the adapters: no store, no browser, seconds
npm run qa:rooms                   # the three two-phone journeys, end to end
npm run qa:rooms -- --build        # rebuild against the store first
npm run qa:rooms -- --spawn-store  # start a private store on a temp dir, kill it after
```

`qa:rooms` prints its `HEAD` anchor with the verdict, so a green names the tree it measured. It starts the preview
itself when nothing is serving, and never kills a preview or store it did not start.

The "what are we skipping" (limits-first) idea and what it would cost — a per-card content tag across
1,820 cards — is costed in [`docs/content-tags.md`](docs/content-tags.md).

The setup screen's layout contract — why it fits one screen, what was removed to get there, the three
rejected designs and the seven layout traps — is in [`docs/setup-surface.md`](docs/setup-surface.md).
Read it before touching `Setup.svelte` or `HeatMatrix.svelte`.

## Android packaging

Order matters — `npx cap sync` copies the current `dist/`, so running it before a
rebuild packages the *previous* bundle (blank screen, no error anywhere). Then verify:

```bash
npm run build
npx cap sync android
npm run verify:apk     # APK vs dist/index.html; exit 1 = stale bundle; checks the RELEASE apk when one exists
npm run verify:staging # same, against android/app/src/main/assets/public
# install the artifact apk-path selects (release wins over debug whenever it exists):
adb install -r $(node scripts/apk-path.mjs)
```

**Which APK gets picked is release-first, NOT newest-first.** `apkPathIn()` in
`scripts/apk-path-lib.mjs` returns the release artifact whenever it exists, even
if a debug build is newer. Measured 2026-11-19: release was dated 20:25 while a
fresh `assembleDebug` wrote 23:44, so `verify:apk` checked the *older* artifact.
That run happened to be harmless — both APKs carried the same
`assets/index-CKDUEiuZ.js` — but the check only passes because the content
matched, not because the picker looked at time. After changing `dist/`, rebuild
release (or delete the stale release APK) before trusting `verify:apk`.

**Pin JAVA_HOME when building.** This box has two JDKs installed and they
disagree: `JAVA_HOME` points at `LibericaJDK-17-Lite` (17.0.18), while `java` on
`PATH` resolves to `LibericaJDK-21-Lite` (21.0.12). Gradle's `compileOptions`
are set to 17, so a build that resolves 21 fails with
`error: invalid source release: 21`. Build explicitly:

```bash
JAVA_HOME="C:/Program Files/BellSoft/LibericaJDK-17-Lite" ./gradlew :app:assembleDebug
```

`android/app/capacitor.build.gradle` is generated — `npx cap sync android`
rewrites it, and its template sets Java 21. The durable pin lives in
`android/app/build.gradle`, *after* the `apply from: 'capacitor.build.gradle'`
line, so a later block wins. Do not "fix" a sync-induced 21 by editing the
generated file; it will be overwritten again.

### Which key signs the APK

Signing identity is the cert SHA-1, never the file name or mtime — the same app
package built twice can carry four different keys on this box and every build
still "succeeds".

`release` signs from `android/keystore.properties` when it exists; otherwise it
falls back to `signingConfig signingConfigs.debug` and inherits whatever
`$ANDROID_USER_HOME` selects. The three debug stores are distinct identities:

| store | cert SHA-1 |
|---|---|
| `~/.android/debug.keystore` (Apr 2026) | `3397a757...` |
| `C:/Android/debug.keystore` (minted on demand) | `d1d0a89f...` |
| `C:/Android/.android/debug.keystore` (Aug 2026) | `ac39ad8e...` |

`android/keystore.properties` now names `ember-release.keystore` (cert
`e6fbae21...`). That is a **different key from every installed copy**, so
`adb install -r` returns `INSTALL_FAILED_UPDATE_INCOMPATIBLE`; a fresh install
is the only path, and it costs the local save. Signing with `ac39ad8e...` would
preserve update in place. Owner decision, recorded in
`C:/tmp/EMBER-BUILD-R2-RECEIPT-20261110.md`.

### These gates decide before adb does

```
npm run verify:apk     # dist/index.html assets == the APK actually installed
npm run verify:sign    # release APK == key declared in keystore.properties
npm run verify:sign:installed C:/tmp/base.apk   # predict UPDATE_INCOMPATIBLE
node scripts/signing-verify.mjs --list          # every key on this box
```

`verify:sign` answers "would this update an existing install?" from the
cert, not from `aapt2` output. An APK whose cert differs from the device's
exits **2** and prints the exact adb failure before you lose a data directory.

## Stack

Vite + Svelte 5 + TypeScript, static build. State is one module + a handful of
localStorage keys (names/nights/retired, live night including consent/heat/timers,
custom deck, planted wishes, mute). Data is local-only but not encrypted at rest.
Deploy `dist/` anywhere static; GitHub Pages deploy runs the gates on every push to master
(.github/workflows/deploy.yml).
