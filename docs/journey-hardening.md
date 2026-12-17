# Journey hardening: replacing fixed waits with condition-driven waits

**Status (2026-12-17):** 8 suites converted and landed on `ci/journey-gate` (118 waits removed).
Every converted suite was re-run **3x locally** before landing, and every landing was verified with
`git ls-remote` + `git merge-base --is-ancestor` (a push line is not proof — the gate moves under you).

## Why

Journey shards flake under CI load: every failing suite passes when run alone. The cause is almost
always a **fixed sleep** (`page.waitForTimeout(N)`) that hopes the DOM has caught up. Under load it
has not. Each conversion removes one timing assumption and replaces it with the state the next
assertion actually reads.

## The pattern

Replace the sleep with a wait for the exact condition the following assertion checks:

```js
// before: hope the card swapped
await page.getByTestId('next').click();
await page.waitForTimeout(250);
check('card 2 does not leak a seed', !(await body(page)).includes(WISH_A));

// after: wait for the card to actually change
const prev = await cardText();
await page.getByTestId('next').click();
await waitCardChange(prev);
check('card 2 does not leak a seed', !(await body(page)).includes(WISH_A));
```

Useful wait shapes:

| You want | Wait for |
|---|---|
| a slider moved | `aria-valuenow` equals the expected value |
| a chip toggled | `aria-pressed` equals `'true'`/`'false'` |
| a card swapped | the card element's text differs from before |
| a dialog opened | `waitFor({ state: 'visible' })` on its testid |
| a panel opened | `waitFor` on a child testid inside it |
| a count recomputed | the count text differs / equals / is above / below a value |
| focus moved | `document.activeElement`'s testid changed |

Small helpers keep suites readable:

```js
const waitEdge = async (expected, ms = 5000) => {
  await page.waitForFunction((v) => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === String(v), expected, { timeout: ms }).catch(() => {});
};
```

Every wait is **timeout-guarded and `.catch(() => {})`** so a missed condition turns into a failed
assertion (not a hung suite).

## Pitfalls found while converting (each one was a real flake, not a style nit)

1. **Vacuous assertions.** `check('End opens edge to 10', await getAriaNow(), '10')` — a bare number
   is truthy, so the condition was ALWAYS true. Seven such checks in `heatmatrix.journey.mjs` could
   never fail. Always compare: `(await getAriaNow()) === 10`.
2. **State flips before dependent data updates.** In `heatmatrix.journey.mjs` the deck chip's
   `aria-pressed` flips *before* the eligible-count recomputes. Waiting on the chip alone read the
   count too early (`300 -> 300`, a genuine FAIL). Wait on the **dependent** value's direction.
3. **Webfont swap reflows the layout.** In `smallview.journey.mjs` the fallback→webfont swap moved
   the prompt 8px and produced a fake `-2px` meta/prompt overlap. Wait for `document.fonts.ready`
   before measuring geometry.
4. **Entrance animations.** The card animates in; `.cardzone` exists before the prompt reaches its
   final position. Wait for `document.getAnimations()` to have no running finite animation, then for
   the measured geometry to hold still for ~500ms.
5. **RNG-driven setup in unit tests.** `tests/reducer-safeword.test.mjs` drew until a level>=7 card
   appeared with a 12-draw bound. Measured tail: the gate needed up to 6 draws, and CI hit the
   failure. Worse, when the setup missed, the `if (heldState)` block **silently skipped 4
   assertions**. Pin the RNG for setup-only steps and assert the setup actually happened.

## Converting a suite: the loop that works

```sh
git fetch origin && git switch -C tmp/<name> origin/ci/journey-gate
# patch the file (line-exact scripting beats text matching: repeated wait lines are ambiguous)
node --check tests/<suite>.journey.mjs
# run it against a preview of the gate build, 3x
BASE=http://127.0.0.1:<port> PW_ROOT=<worktree> node tests/<suite>.journey.mjs
# land with the gate race in mind
git push origin tmp/<name>:ci/journey-gate
git ls-remote origin refs/heads/ci/journey-gate
git merge-base --is-ancestor HEAD origin/ci/journey-gate   # <- the check that matters
```

If a converted suite FAILS where the original passed, the sleep was hiding a real timing
dependency — find it (animation? font? dependent state?) rather than restoring the sleep.

## Remaining (229 fixed waits at 2026-12-17)

`tower-solo` 10 · `sound` 9 · `resume` 9 · `reporting` 9 · `consent-release` 9 · `wheel` 8 ·
`tower-rooms` 8 · `tokens` 8 · `shoot` 8 · `stage-peek` 7 · `rooms` 7 · `fontscale13` 7 ·
`dialog-focus` 7 · `tower-async` 6 · … (run
`for f in tests/*.journey.mjs; do echo "$(grep -c waitForTimeout $f) $(basename $f)"; done | sort -rn`)

Note: `tower-solo` and `tower-rooms` contain **drag-physics** waits (mouse down → sleep → up). Those
need the drag's own settled signal, not a fixed hold time — read the component before converting.

## Done (landed on `ci/journey-gate`)

| suite | waits removed | commit |
|---|---|---|
| a11y | 19 | `0f95ab4` |
| pass-the-phone | 22 | `582c932` |
| heatmatrix | 18 (+7 vacuous asserts fixed) | `722fc73` |
| seeds | 15 | `63b418d` |
| browse | 13 | `d9424c4` |
| smallview | 11 (+font/animation settle) | `fbd9c3e` |
| safeword-gate | 10 | `e78e7d1` |
| insights | 10 | `4a15298` |
| reducer-safeword (unit) | RNG-dependent setup | `21cfac3` |

## Local probe gotchas (2026-12-17)

- **tower-rooms needs `VITE_ROOMS_URL` in the build.** Without it the app silently falls back to `loopbackTransport` (in-memory + localStorage, per browser context), so the second phone's deep-link join can never see the first phone's room - phone B hangs on its 45s wait and the suite looks "env red". Build the probe preview with `VITE_ROOMS_URL=http://127.0.0.1:8891` (room store via `npm run rooms`) and verify the URL is in the bundle (`grep 8891 dist/assets/*.js`) before trusting any tower-rooms result.
- **card-art-treatment needs its own APK-mode preview.** It self-SKIPs (exit 3) on the PWA battery; run `vite build --mode apk` + `vite preview --port 4403` and `BASE=http://127.0.0.1:4403`. Staged art must exist at `art-local/*.webp` (gitignored - worktrees need it symlinked from the main checkout).
- **Two annotated fixed waits remain by policy** (`// KEPT ON PURPOSE`): strikeout's 800ms absence-proof hold and tower-rooms' 600ms hold-pull gesture (the hold's duration IS the interaction). Any other `waitForTimeout` in a journey suite is a gap.
