# Status — where this repo actually is

**Read this before trusting any board message about this repo.** Three different HEADs were quoted on the
switchboard within one hour on 2026-11-29, all of them true when posted and two of them stale by the time
they were read. A message decays; this file is meant to be updated.

Update it at the end of any session that changes behaviour. One line per change, newest first, with the
commit sha — that is all it needs to be.

## Verify the state yourself (10 seconds)

```bash
git rev-parse --short HEAD          # the only HEAD claim worth quoting
git status --porcelain | wc -l      # 0 = clean
git log --oneline -5                # what the last five commits actually were
```

## As of 2026-11-30, branch `ci/journey-gate`

- **HEAD `1b4a843`**, tree clean, pushed to `origin/ci/journey-gate` (4 branches on origin). `master` is the
  published branch: **`2ab12b8` (2026-11-19), 83 commits behind**, same package version `2.8.0`.
  `dist/` is not tracked — the live site is `deploy.yml`'s own build of master.
- **1,400 cards across 7 decks** (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200,
  extreme 600).
- `npm test` is **28 steps** (2 script gates + 26 test files). On Windows with no APK it exits **1** — the
  only failure, `signing-verify`, which needs a built APK. On Linux the same step logs
  `SKIP signing-verify: NOT VERIFIED on this host` and **returns 0**, so CI is green without an APK.
- **19 journey suites**, 422 assertions, last full green run against the bundle built at `884be5c`.
- `npm run lint` green: decks clean, games valid, FIT OK (max 258 ≤ 260).
- `npm run check` green: errors 34 / baseline 36 / **new 0**.

## Gates and what they are for

| command | gates |
|---|---|
| `npm test` | **deck lint first**, then 26 node tests + `signing-verify` (Windows needs an APK; Linux skips loudly) |
| `npm run lint` | deck lint + games + fit envelope |
| `npm run check` | svelte-check + tsc against a baseline; only NEW diagnostics fail |
| `npm run test:journeys` | 19 real-browser suites; needs a preview on `:4173` (`BASE=http://127.0.0.1:4173`) |
| `node scripts/near-dupe-audit.mjs` | trigram near-dupes; **in `npm test` as step 1** since 2026-11-29 |

Two traps worth knowing before you run anything:

- **`npm run build` needs `node_modules/.bin`**, which has gone missing twice on this box. `npm rebuild`
  restores it in ~40 s. Symptom: `'vite' is not recognized`.
- **A build is only fresh if `dist/.build-info.json` says so.** `scripts/preview.mjs` refuses a stale tree
  (exit 6 for a different commit, exit 8 for a dirty one). Rebuild after the last commit — it is 3 seconds.

## Open decisions

| # | decision | owner | state |
|---|---|---|---|
| 1 | **Deploy `master`** — fast-forwards 83 commits: the one-screen setup surface (vibes + heat matrix), the 600-card extreme deck, `content/games.json` (+199 lines), 4 deck edits | Fred | awaiting. **Gate verified in `.github/workflows/deploy.yml`**: job 1 = build + 19 journeys on `ubuntu-latest`; job 2 = `check` + `lint` + `npm test` + build + `deploy-pages`. So a broken bundle cannot publish — provided `npm test` is green on Linux, where `signing-verify` returns 0 after a LOUD skip (verified by reading the guard: `if (process.platform !== 'win32') { ...; return; }`) |
| 2 | **R1 landing** — vibes become the only selector, chips behind one 44 px disclosure | Fred | **one** non-self approval (pi-0037); authoring does not count as a second vote and muse-vm is not an approver, so this needs owner word or a genuinely different lane approving a stable sha. Patch `79bb77c205daec83` (151 lines), applies clean to `ec88217`, not landed; needs a build + 19 suites |
| 3 | **E (limits-first)** — needs a per-card content tag across 1,400 cards | Fred / muse | costed in [`content-tags.md`](./content-tags.md); not started |
| 4 | **ROLI v0.3.0 ship** | Fred | artifacts deleted (verified: not in the phone archive either); a cold Rust rebuild wants 10–15 GB against ~7 GB free |

## Landed 2026-11-28 → 11-30 (newest first)

- `8d923d5` docs: E costed — **1,100 adult cards** need human tags (6–9 h); corrected 2026-11-30 (the first
  draft said 950 and proposed skipping curious+afterdark, which are `adult: true`)
- `ac58653` fix: the near-dupe report no longer writes into a tracked file
- `14b5aab` test: near-dupe gate is mutation-proven; `EMBER_DECKS_DIR` honoured (it was ignored)
- `13b759c` docs: ITEM-1 scope marked **contested** (primary task text unavailable on this box)
- `3cba244` docs: `npm test` runs deck lint first; Windows needs an APK for `signing-verify`
- `ce7d083` test: quote-sense gate; anatomy vs text-cap exempt lists documented as distinct
- `571ccc6` fix: deck text cap scoped to `extreme: 260`; `stripQuotedSpeech` stops splitting on apostrophes
- `bda8eea` polish: nav row lost its capsule, deck chips got stack glyphs
- `39b5f8d`, `6dbda59` feat: one-screen setup at 320×568, 360×780, 780×360 — **asserted**, not asserted-by-message
- `6b466a9` feat: the 600-card extreme deck as its own vibe (11 wiring sites)
- `dd1ab9f` fix: the edge slider mapped taps by the wrong box (visible-start selected level **3**)

## Where the knowledge lives

- [`setup-surface.md`](./setup-surface.md) — the one-screen budget, six removed duplicates, three rejected
  designs, seven layout traps
- [`art-pipeline.md`](./art-pipeline.md) — cap/soften/type rules, the two exempt lists, the stripper rule
- [`state-ownership.md`](./state-ownership.md) — which reducer owns which slice
- [`content-tags.md`](./content-tags.md) — what limits-first would cost
- `CONTENT-GUIDE.md`, `CRITIQUES.md`, `DISPATCH.md` — content voice, open critiques, dispatch rules
