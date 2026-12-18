# 02 — Art coverage and web delivery plan

_2026-12-18 · branch `work/next-20261218` · scope: staged/corpus card art, the APK/PWA split, coverage batches, and the delivery ruling. Planning only; no app code changed._

**Labels:** **Verified** = recomputed from the working tree or a cited receipt. **PROPOSAL** = recommendation. **UNKNOWN** = not verifiable in this worktree. **Decision (2026-12-18):** D1 = option C (split lane: generated non-explicit covers/backdrops/typographic faces on PWA; explicit keeper frames APK-only) — see [07-decisions.md](07-decisions.md).

## 0. Verified state

| Fact | Value | Evidence |
|---|---|---|
| Cards / decks | 1,820 cards across 8 decks (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200, extreme 620, mindfuck 400) | `docs/counts-registry.json`, `docs/art-registry.json` |
| Staged keeper frames | **800** webp: 600 `EXA-001`..`EXL-050` (12 prefixes × 50) + 200 `inferno-001`..`inferno-200` | recomputed from `docs/art-registry.json` `staged` |
| Corpus source | **195** ids, all `EXA-001`-style; registry generated at commit `02eefd9` from `C:/tmp/ember-art-full-recovery` | `docs/art-registry.json` `generatedFrom` |
| Staged art on disk in this worktree | **Absent** — `art-local/` is gitignored and not populated; counts are read from the registry, not re-measured | `ls art-local` → missing; `scripts/seed-art.mjs:25-27` |
| `art_spec` coverage | 1,820 / 1,820 cards have an `art_spec` field (contradicts `docs/improvements-50-20261218.md` #10's "zero art_spec") | deck JSON scan |
| `content/art` / recipes | Absent in this worktree; older `docs/art-pipeline.md` SVG/recipe pipeline is historical | directory check |
| PWA build art | **By construction empty**: `@art-manifest` → `src/lib/art.pwa.ts` (no glob) for every non-APK build | `vite.config.ts:8-16,23-25`, `src/lib/art.pwa.ts` |
| APK build art | `--mode apk` → `src/lib/art.apk.ts` glob `../../art-local/*.webp` | `vite.config.ts:10-13,20-24`, `src/lib/art.apk.ts` |
| Deploy gate | `node scripts/assert-no-art.mjs dist` runs before Pages upload | `.github/workflows/deploy.yml:117-121` |
| Ruling | Board 5864 (Fred, 2026-12-05): explicit heat-10 keeper art ships in the sideloaded APK only; the public Pages build and public repo carry none | `src/lib/art.ts:1-24`, `scripts/seed-art.mjs:1-18`, `src/lib/art.apk.ts` |

### Per-deck coverage (recomputed)

| Deck | Cards | Staged | Resolvable in `art.ts` today | Notes |
|---|---:|---:|---:|---|
| extreme | 620 | 600 | 600 | 20 cards have no staged frame |
| inferno | 200 | 200 | **0** | filename mismatch (below) |
| afterdark | 150 | 0 | 0 | no assets |
| closer | 100 | 0 | 0 | no assets |
| curious | 150 | 0 | 0 | no assets |
| mindfuck | 400 | 0 | 0 | no assets |
| slowburn | 100 | 0 | 0 | no assets |
| spark | 100 | 0 | 0 | no assets |
| **Total** | **1,820** | **800** | **600** | **1,020 cards have no staged frame** |

### The APK resolution gap (verified)

`src/lib/art.ts:42-46` builds `BY_CARD` with `path.match(/([A-Z]{3}-\d{3})\.webp$/)`. Only `XXX-000.webp` names index. `inferno-001`..`inferno-200` match neither that regex nor `keyFor`'s `extreme-` strip (`src/lib/art.ts:53`). Result: **200 staged inferno frames are shipped in the APK bundle but `hasArt()` returns false for every inferno card**, so they render procedurally and waste bundle size. `hasArt`/`artUrl` at `src/lib/art.ts:56-75`.

`keyFor` strips only the `extreme-` prefix because extreme deck card ids are `extreme-EXA-001`; the other decks' ids are the short form (`EXA-001`, `inferno-001`) per `scripts/build-art-registry.mjs:45-47`. The regex fix must accept both `[A-Z]{3}-\d{3}` and `inferno-\d{3}` (or index by basename without a card-shape regex).

### Web delivery and loading state (verified)

- PWA carries zero keeper frames; `CardArt.svelte` renders staged `<img>` only when `artSrc` resolves. Both `<img>` elements now carry `loading="lazy" decoding="async"` (`src/components/CardArt.svelte:144,162`).
- `docs/audits/2026-12-18/PERF0-ART-LOADING.md`: PWA first-card visible **4,517 ms** (clean boot incl. splash/setup), FCP **268 ms**, image resources `[]`, layout shift **0**, LCP not capturable; APK art behaviour **unverified locally** (no `art-local`, APK not built).
- No intrinsic image dimensions: `CardArt.svelte` has no `width`/`height` attributes and CSS is `width:100%; height:auto` (`CardArt.svelte:262-264`). PERF0 records that the stage/image box grows when the frame arrives (shift risk). One webp per card; `scripts/seed-art.mjs` defaults `width=512`, `quality=80` (`seed-art.mjs:53-54`).
- `scripts/seed-art.mjs` **rmSync()s `art-local/` before seeding** and fails loud on a missing source or two sources per card (`seed-art.mjs:38-62`); the header records a 2026-12-13 incident where a 7-file source wiped 193 frames. Never point it at a partial source unless `--allow-shrink` is intentional.

## 1. Ruling (Phase 0) — decided: D1 = C, what the web build shows

The ruling is explicit for **explicit keeper art**: APK/sideload only, never in the public repo. It is silent on new, PWA-safe visual identity. Three options:

| Option | What ships on Pages | Cost / risk | Verdict |
|---|---|---|---|
| **A. Keep PWA art-free** | Nothing; procedural bands and typography | Zero governance risk; six decks stay visually plain | Safe default; keeps the ruling untouched |
| **B. PWA-safe art for all decks** | Newly generated or typographic card art that is non-explicit | Requires a second manifest/gate design and an explicit owner revision; risk of blurring the 5864 line | PROPOSAL only if image-model pilot (plan 03) proves clean, non-explicit assets |
| **C. Split lane: keeper art = APK; generated covers/backdrops/typographic faces = PWA** | Non-explicit generated art on web; explicit keeper frames APK-only | Two asset sets, two QA lanes, but preserves 5864 and gives the web build a real visual identity | **PROPOSAL: recommended if plan 03 pilot passes** |

**Call (D1, 2026-12-18): option C, split lane.** PWA gets bold non-explicit generated covers/backdrops/typographic faces (plan 03, D2); explicit keeper frames stay APK-only; board 5864 rules. Do not change `vite.config.ts` or `assert-no-art.mjs` as a side effect of any art batch.

## 2. Workstream A — fix APK art resolution (P0, S)

1. Extend the filename→card-id mapping in `src/lib/art.ts` to accept `inferno-\d{3}` (and, defensively, any basename matching an existing deck card id). Keep `keyFor`'s `extreme-` normalisation; or better, build `BY_CARD` from the basename and strip the `extreme-` prefix on lookup only.
2. Add a small unit test for the mapping (e.g. `EXA-001`, `extreme-EXA-001`, `inferno-001`, `inferno-200` all resolve; unrelated names do not). Existing pinned contract `node tests/art-loading.test.mjs` (13/13) must stay green.
3. Teach `scripts/build-art-registry.mjs` to emit a **resolvable** count (same regex as `art.ts`) beside `staged`, so the registry cannot report 800 staged while the app can resolve 600.
4. Done when: registry reports `staged: 800`, `resolvable: 800` (after fix), and an APK build with seeded `art-local/` renders inferno art. Receipt in `docs/audits/`.

## 3. Workstream B — intrinsic sizing and layout stability (P1, S/M)

- **Gap:** no `width`/`height`/`aspect-ratio` on the art box; with a single webp/card the intrinsic size is unknown statically (PERF0 §2).
- **PROPOSAL:** have `scripts/build-art-registry.mjs` (or a build-time manifest generator) emit each frame's intrinsic `width`/`height` (or a single agreed aspect ratio) into the manifest; set `width`/`height` on both `<img>` elements so the browser reserves the box before decode. If keeping one schema, a fixed `aspect-ratio` on `.art-frame`/`.art-img` is the cheaper fallback.
- **Acceptance:** opening the fullscreen stage with seeded APK art produces zero layout shift in a card-art journey (`tests/card-art-treatment.journey.mjs` exists), and `scripts/measure-first-card.mjs` on the APK/profile records image resource timings.

## 4. Workstream C — coverage batches (P2, ordered)

1. **Extreme's 20 missing frames** (620 cards vs 600 staged): list ids absent from `docs/art-registry.json` `staged`; recover/generate keeper frames outside the repo; seed with the full source; confirm `stagedNotInDecks` stays empty.
2. **Inferno reachability** (fixed by 
Workstream A): verify `resolvable` = 800; the 200 frames already exist and only need the mapping fix.
3. **Zero-art decks** (1,000 cards: mindfuck 400, curious 150, afterdark 150, closer 100, slowburn 100, spark 100): produce keeper frames outside the repo under the 5864 ruling, seed from the complete source set, regenerate `docs/art-registry.json`, and confirm `stagedNotInDecks` stays empty. Order: highest-count first (mindfuck) by default; no owner bounce (07); the PWA lane gets D2 covers/backdrops instead.
4. **Seed safety:** `seed-art.mjs` wipes `art-local/` before copying; never point it at a partial source without `--allow-shrink`, and back up first.

**Batch acceptance:** `docs/art-registry.json` `staged` and `resolvable` match the intended cards; `stagedNotInDecks` is empty; seeding is reproducible from a recorded source path; `git check-ignore art-local/` confirms frames stay untracked; `node tests/art-loading.test.mjs` stays 13/13.

## 5. Commands (verified in `package.json`)

```bash
npm run lint:art            # scripts/lint-art.mjs --dir content/art
npm run counts:check        # count-registry drift check
node tests/art-loading.test.mjs
node scripts/assert-no-art.mjs dist      # deploy gate (after a build)
npm run perf:art:headless   # measure-card-art --runs 3
```

**UNKNOWN:** no script measures `art-local/` weight or APK size against a budget in this worktree; add or confirm one before promising a size target.

## 6. Risks

- **APK weight:** 800 staged webp (512 px, quality 80 defaults) already ship in the APK; 1,020 more frames roughly doubles art payload. Measure APK size per batch; no size receipt exists yet.
- **Governance drift:** any web-art change that relaxes `assert-no-art` breaks board 5864. Keep the gate; make ruling changes explicit.
- **Data loss on seed:** the 2026-12-13 incident (7-file source wiped 193 frames) is why `seed-art.mjs` fails loud on two sources/card. Back up `art-local/` first.
- **Registry-only evidence:** `art-local/` is absent here, so counts come from the registry; re-measure on the machine holding the frames.

## 7. Phasing

- **Phase 0:** apply D1 (option C, split lane); fix `art.ts` inferno mapping (Workstream A) and verify 800 resolvable by test/receipt before repeating the number.
- **Phase 1:** intrinsic sizing/aspect ratio (Workstream B); confirm inferno 200/200 resolvable.
- **Phase 2:** zero-art deck batches, highest-count first; size measurement per batch.

**Links:** `docs/art-registry.json` · `docs/counts-registry.json` · `docs/art-pipeline.md` · `docs/audits/2026-12-18/PERF0-ART-LOADING.md` · `src/lib/art.ts` · `src/lib/art.apk.ts` · `src/lib/art.pwa.ts` · `vite.config.ts` · `scripts/seed-art.mjs` · `scripts/build-art-registry.mjs` · `scripts/assert-no-art.mjs` · `tests/art-loading.test.mjs` · plans 03, 06
