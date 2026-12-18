# PERF0 #25 — art image loading: grid lazy/async, stage decode off main thread

**Ticket:** PERF0 (#25), image loading strategy for art
**Branch:** t/perf0-art-loading-20261218 (from origin/master c0a6ce3), worktree C:/tmp/ember-perf0-wt
**Date:** 2026-12-18
**Files changed:** src/components/CardArt.svelte (one markup line)
**New files:** tests/art-loading.test.mjs, scripts/measure-first-card.mjs
**Report:** this file (docs/audits/2026-12-18/PERF0-ART-LOADING.md)

---

## 1. Ruling context

Board 5864 (A4, docs/apk-pwa-parity.md): keeper art is APK/sideload only. `@art-manifest` resolves to `src/lib/art.pwa.ts` (deliberately empty, no glob) for every non-APK build, so the PWA/Pages artifact carries zero keeper frames BY CONSTRUCTION — artSrc is null in PWA and the `art-img` / `art-stage-img` branches never render here. art-local/ is gitignored and was never populated in this worktree, so APK art could not be measured locally; the measurement below is the app's first-card paint on the PWA build, and the APK-art behaviour is reported as a limitation, not verified.

## 2. Findings before the change

CardArt.svelte:

- Grid art `<img class="art-img" src={artSrc} alt="" aria-hidden="true" loading="lazy" decoding="async" />` — already lazy + async-decoded, decorative, offscreen images deferred by `loading="lazy"`.
- Fullscreen stage `<img class="art-stage-img" src={artSrc} alt="" aria-hidden="true" />` — **missing `loading` and `decoding`**: the image inside the closed dialog (offscreen until the user taps open) was fetched eagerly, and its decode ran on the main thread when the stage opened.
- Stage layout: `.art-stage-img { width: 100%; height: auto; max-height: 88vh; object-fit: contain; }` inside a fixed border frame (`.art-stage`, `width: min(96vw, 920px)`). No intrinsic `width`/`height` and no `aspect-ratio` are set anywhere, because a single webp per card is the only asset today and its dimensions are not known statically — so the image box grows from zero when the frame arrives, shifting the eyebrow below it (the close button is absolutely positioned, so only in-flow content moves).

Grid CSS has the same sizing characteristic (`.art-img { width: 100%; height: auto; object-fit: contain; }` inside `.art-frame`), but the grid image is already lazy, so its fetch doesn't block boot; only its paint-time box sizing is shared with the stage issue.

## 3. Change

CardArt.svelte, stage image:

```diff
- <img class="art-stage-img" src={artSrc} alt="" aria-hidden="true" />
+ <img class="art-stage-img" src={artSrc} alt="" aria-hidden="true" loading="lazy" decoding="async" />
```

Rationale:

- `loading="lazy"` — the stage dialog is closed (`display: none`) until tap-to-open, so the image is offscreen and must not be fetched eagerly. Same `src` as the grid image, so once the grid art has loaded (lazily, when the card nears the viewport), the stage open is a cache hit — no extra fetch, no flash.
- `decoding="async"` — decode happens off the main thread when the stage opens; the large fullscreen webp never blocks paint/interaction.
- `alt=""` + `aria-hidden="true"` retained — decorative; the keeper filename must never reach the AT (it can name explicit art).
- Nothing changed in Card.svelte (it renders CardArt and has no images of its own); no new assets invented (single webp/card pipeline stands).

## 4. New contract test — tests/art-loading.test.mjs

Static source contract (no browser, no slow CI journey), modelled on tests/cardart-alt.test.mjs:

- pins `art-img`: loading="lazy", decoding="async", alt="", aria-hidden="true", src binding, no dynamic alt
- pins `art-stage-img`: same six attributes (safe stage attrs — lazy fetch while the dialog is closed, async decode)
- "no regressive eager loading": every `` in CardArt carries loading="lazy"
- fails loudly in the vacuous case (expected tag missing) so a markup change forces a re-decision

Run: `node tests/art-loading.test.mjs` → PASS (13/13). It is intentionally standalone (ticket scope: one test file, not a CI journey; not added to scripts/run-unit-tests.mjs UNIT_TESTS, so `npm test`'s orphan guard does not list it — add it to UNIT_TESTS if the lane wants CI coverage).

## 5. New measurement script — scripts/measure-first-card.mjs

Local Playwright measurement, NOT CI-gated:

- boots against BASE (default http://127.0.0.1:4239; preview started separately with `node scripts/preview.mjs --port 4239`, stopped with `--stop` targeting the exact pid)
- clean profile: splash → setup (Fred/Christen) → start → first-night splash → dock → first card `[data-testid="card"]` visible
- prints JSON: wall-clock first-card visible time, navigation timing, FCP, LCP, image resource timings, layout-shift entries (non-input-shifted, summed)

Run used: `BASE=http://127.0.0.1:4239 timeout 60 node scripts/measure-first-card.mjs` (completed well inside 60s).

JSON receipt:

```json
{
  "base": "http://127.0.0.1:4239",
  "viewport": { "width": 390, "height": 844 },
  "wallClockMs": { "navigationStart": 1797568482633, "firstCardVisible": 4517 },
  "perf": {
    "navigation": { "domInteractive": 13, "domContentLoadedEventEnd": 39, "loadEventEnd": 51, "domComplete": 51, "responseEnd": 7 },
    "paint": [ { "name": "first-paint", "startTime": 268 }, { "name": "first-contentful-paint", "startTime": 268 } ],
    "lcp": null,
    "images": [],
    "layoutShift": [],
    "layoutShiftTotal": 0
  },
  "errors": [],
  "note": "PWA build carries no keeper art (APK/sideload only); first-card paint measured, no art resource timings expected."
}
```

Real numbers:

- First-card visible: **4517 ms** from first navigation (clean boot incl. splash, setup, start, first-night splash, card render) on 390x844 headless Chromium.
- First paint / first-contentful-paint: **268 ms**.
- Image resources: **[]** — no art images load in the PWA build (A4: keeper art is APK-only), as expected.
- Layout shift: **0** (no non-input-shifted layout-shift entries in the first second after the card).
- LCP: **not capturable** — `performance.getEntriesByType('largest-contentful-paint')` returns [] under this Chromium build (verified separately with `waitUntil: 'load'`); paint entries are exposed. Reported honestly rather than substituted.

## 6. Verification

| gate | command | result |
|---|---|---|
| types | `node scripts/check-types.mjs` | PASS (0 errors, 0 new signatures) |
| svelte strict | `node scripts/check-svelte.mjs --strict` | 0 errors / 0 warnings, exit 0 |
| build | `node node_modules/vite/bin/vite.js build` | rc0, built in 5.51s |
| unit contract | `node tests/art-loading.test.mjs` | ART-LOADING PASS (13/13) |
| measurement | `BASE=http://127.0.0.1:4239 timeout 60 node scripts/measure-first-card.mjs` | JSON receipt (above), exit 0 |
| preview lifecycle | `scripts/preview.mjs --port 4239` up (pid 13052), `--stop` stopped pid 13052 | exact-pid stop, no stray preview |

## 7. Single-resolution limitation (honest)

Only one webp per card exists today (sized variants are single webp/card), and no asset metadata (intrinsic width/height) is available in the app tree. Therefore:

- `width`/`height` and CSS `aspect-ratio` cannot be derived statically for either `art-img` or `art-stage-img`; both boxes resolve from zero at paint time.
- The stage is the layout-shift-critical surface: fullscreen dialog, image `width: 100% / height: auto` grows to its natural aspect on load, pushing the stage eyebrow down. Bounding factors that contain the shift today: fixed `.art-stage` width (`min(96vw, 920px)`), `max-height: 88vh`, `object-fit: contain`, and the bordered frame — but the shift is not eliminated.
- Grid art has the same characteristic (letterbox band, `.art-frame` fixed) but is lazy, so it never blocks boot; its paint-time shift is unchanged by this ticket.

What the art pipeline needs to close it: per-frame dimensions emitted into the art manifest/registry (e.g. art-registry.json carrying width/height per card frame, or frame metadata from the art rig), so CardArt can render `width`/`height` (or `style="--aspect-ratio: ..."` → CSS `aspect-ratio`) before the image arrives. Until then, stage CLS is residual risk — acceptable because the stage opens on explicit user tap (not on boot), the shift is bounded by the fixed frame, and `decoding="async"` keeps the decode off the main thread.

## 8. Residual risk

- APK art behaviour (WebView lazy/decode timing on real device) is unverified — art-local/ is absent locally and no APK build/device was part of this ticket; verify on S21/OnePlus per docs/apk-pwa-parity.md device rows when art lands.
- `loading="lazy"` on a dialog-hidden image: Chromium defers the fetch while hidden; shared `src` with the grid image means stage open reuses the cache entry once grid art has loaded. If a future browser change makes hidden images eager again, the stage would fetch on dialog open — still gated behind a user tap, so no boot impact.
- LCP could not be captured from this browser build; first-card visible time (4517 ms) and FCP (268 ms) are the substituted real numbers.

## 9. Commit

Plain `git commit` (LF) of CardArt.svelte + the two new files + this report on branch t/perf0-art-loading-20261218. No push, no other worktrees touched.
