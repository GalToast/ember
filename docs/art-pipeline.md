# Card art pipeline

How card art gets from the writing/art lane into the app, and what gates it has to pass. Written
2026-11-26 after the gates landed; every number here was measured, and each one names the command that
re-measures it.

## The hand-off, in order

```
writing lane          art rig (Python)              repo                    app
-----------           ----------------              ----                    ---
prompt text    ───▶   scene .svg             ───▶   content/art/*.svg   ──▶ CardArt band
                      recipe .json                   content/recipes/*.json
                                     │
                                     ▼
                       1. npm run lint:art          (SVG conformance)
                       2. npm run lint:recipes      (recipe conformance + coverage)
                       3. npm run perf:art          (frame cost, desktop)
                       4. npm run perf:art:device   (frame cost, phone, needs adb forward)
```

The app consumes **recipes**, not per-card code: `src/lib/art-recipe.ts` turns a recipe into CSS custom
properties so all scenes share one motion grammar.

## 1. Art conformance — `npm run lint:art`

Scans `content/art/*.svg`. Per scene:

| rule | why |
|---|---|
| animate **transform/opacity only** | layout properties force reflow; paint-cost ones burn GPU on a phone |
| `prefers-reduced-motion` block that actually sets `animation: none` | present-but-decorative is not a fallback |
| `aria-hidden="true"` or `role="presentation"` | decorative art must not be announced |
| no `<script>`, inline handlers, or SMIL (`<animate>`/`<set>`) | motion must be declarative CSS so reduced-motion and measurement work |
| no external references | art must render offline (PWA, sideloaded APK) |
| no CSS `filter` | expensive paint |
| ≤ 120 KB, ≤ 400 elements per scene | bounds bundle size and per-scene cost |

Structure is brace-matched, not regex-matched: an early loose pattern matched 3 of 30 keyframe blocks
and would have reported a clean bill of health.

## 2. Recipe conformance — `npm run lint:recipes`

Scans `content/recipes/*.json` against `content/decks`. Validates shape, that every `card_id` names a
real card (orphans and duplicates fail), the heat rules below, and prints per-deck coverage.

| heat | allowed |
|---|---|
| 1–3 | no anatomy at all (`openness` 0, `cum` false) |
| 4–8 | implied/detail allowed, **no** `cum` |
| 9–10 | `cum` permitted where the card calls for it |

`pose` is enumerated against the rig's 12 poses (the engine maps it). `camera` and `envelope` are
checked as non-empty strings on purpose — the rig may add vocabulary, and a validator that fights the
artist gets switched off.

## 3–4. Frame cost — `npm run perf:art` / `perf:art:device`

Three states are sampled and compared: **band**, **animations off**, and a **trivial null control**
(one 8 px div). The control is what separates "the band is expensive" from "this environment is slow".

Measured 2026-11-26, S23 (SM-S911U), 3 × 6 s, 360×780 @ dpr 3:

| state | p50 | p95 |
|---|---|---|
| band | 8.3 ms | 8.4 ms |
| trivial control | 8.3 ms | 8.4 ms |

Refresh detected at 8.30 ms (120 Hz) ⇒ the band runs at **1.00 refreshes**, i.e. full panel rate, with
no measurable cost above a trivial animation.

Harness rules, each earned by a real failure:

- A run with **zero frames is not a slow run**, it is no measurement — filtered before any median, so
  `NaN` can never read as a verdict.
- The sampler is **time-capped on the Node side**; an in-page timer cannot fire if CDP dies.
- Refresh is the **fastest cadence any mode achieved**. "Animations off" can be the *slowest* run on a
  phone (panel dims, rAF falls to 24 Hz) and must not be mistaken for the panel period.
- Verdict refuses to speak when the WebView is not drawing, or when the band's own spread exceeds 40 %
  of its median.

### Device measurement prerequisites (learned the hard way)

- Debug APK only; release builds do not expose DevTools.
- `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>` (SDK adb; `ANDROID_ADB_SERVER_PORT`
  if the router port differs).
- The phone must be **plugged in**: `stay_on_while_plugged_in` only applies to charging devices, and on
  battery the panel drops to `state=DOZE` at `brt=0.0`, where rAF produces zero frames.
- A `NotificationShade` holding `mCurrentFocus` blocks the WebView surface; no adb command clears it
  (BACK, HOME, `cmd statusbar collapse`, force-stop + relaunch all fail). It needs a physical dismiss.

## Content rules that gate the pack

Measured on Muse's **edited** 600-card drop (2026-11-27) by producing the real deck and linting it —
not on the original drop, which is what the earlier version of this table described:

| gate | limit | the edited drop |
|---|---|---|
| `TEXT_MAX` | **260 for `extreme`**, 160 for the other decks | longest card 258 → passes |
| fit ceiling | 260 effective (`lint-fit`) | 1400 cards over 7 decks, max 258 → passes |
| `type` field | required by schema | 600/600 present (dare 379, challenge 208, truth 12, topic 1) |
| `soften` field | required on dare/challenge | 587/587 present |
| banned vocabulary | therapy-speak list | 0 hits |
| first-person outside quotes | house style | 2 cards |

**The gates run in a fixed order and each one blocks the next**, so a green early does not imply a green
late — the failure this caused is described under gate 2.

1. `npm run preflight:extreme` — structure only, never prints card text.
2. `node scripts/import-extreme.mjs --source <drop.md> --meta <sidecar.json> --expected-count 600 --out <deck.json>`
   — applies its **own** `TEXT_MAX`. Lifting the cap in `lint-decks` does not unblock ingest: measured
   2026-11-27, the importer refused 590 cards and wrote no deck at all before lint was ever reached.
3. `node scripts/lint-decks.mjs` — on the produced deck (`EMBER_DECKS_DIR` selects the directory).
4. `node scripts/lint-fit.mjs` — reads `content/decks` only (**no** `EMBER_DECKS_DIR`), so stage the
   deck in a tree where `content/decks` is that directory.

### Two exempt lists, and they are not the same list

`ANATOMY_EXEMPT_DECKS` (extreme, inferno) and `TEXT_CAP_BY_DECK` (extreme only, 260) answer different
questions and must stay independent: **inferno is anatomy-exempt but NOT text-cap-exempt**. That is why one
is a Set and the other a Map — collapsing them into a single "exempt" set would silently give inferno a
260-character cap it was never granted.

### Quoted speech is stripped before the sense gate, and the stripper has one rule

A card may put first person in a character's mouth; it may not narrate in first person. The gate therefore
strips quoted speech first. The rule is: **a single quote is a delimiter only when it is NOT between two
word characters.** The older `("[^"]*"|'[^']*')` regex broke on every contraction — `'I'm still inside'`
ends at the apostrophe — which produced eleven false positives on the extreme deck in one run. The stripper
also refuses to swallow the rest of a card when a quote is left unclosed, so a typo cannot hide narrator
voice. Both behaviours are asserted in `tests/strip-quoted-speech.test.mjs` and
`tests/lint-decks-quote-sense.test.mjs`, and `lint-decks` now runs as the FIRST command in `npm test`
because it was once absent from the chain while the lint script reported 590 failures.

`type`/`soften`/`love` come **only** from the sidecar, never from a rule — see the rejected typing
analysis above. A sidecar transcribed from the drop's own `- Type:` / `- Soften:` fields is therefore a
faithful cross-check of a hand-authored one.

Measure with `npm run preflight:extreme`. A rule-based `type` derivation was **measured and rejected**:
`npm run analyze:typing` classifies 25.7 % imperative, 0.2 % question, **74.2 % ambiguous**, because
most prompts are third-person narrative. Types and soften variants must come from the lane that writes
the cards.

## Landing a deck is eleven sites, not one file

Measured 2026-11-28, landing the 600-card extreme deck under the owner's ruling (own vibe, ceiling lifted to
the deck minimum). Putting the JSON in `content/decks/` does **nothing**: decks are explicitly imported in
`src/lib/game.svelte.ts`, never globbed. The full list is asserted by
`tests/extreme-ingest-wiring.test.mjs` (11 checks, skips cleanly while the deck file is absent):

`schema.ts` DeckId union · the import · `ALL_DECKS` · the `DECKS` map · `decksFor(mode)` · `decksForMode(m)` ·
`Mode` union · `MODES` tile entry · the Setup tile's ceiling lift · **both** App default-deck filters ·
`CardArt`'s explicit-adult set.

Three of those fail **silently**, which is why the gate exists rather than a checklist:

- **Two vibe→deck authorities.** Setup renders `decksFor`; the reducer sets the night from `decksForMode`,
  which used to re-derive from `ALL_DECKS.filter(...)`. Adding a deck to `ALL_DECKS` alone leaked it into
  Heat and Mixup while the screen promised otherwise. `decksForMode` now delegates to `decksFor` — one
  authority, divergence impossible — and `game.test.mjs` asserts the two agree for every vibe.
- **Default deck filters.** `ALL_DECKS.filter((d) => d !== 'inferno')` is the first-load night. A new 18+
  deck lands in it preselected unless excluded explicitly (two sites).
- **Adult art set.** `CardArt`'s `ADULT_DECKS` decides which decks get the explicit band; omitting the new
  deck renders the gentle motif without any error.

## Anatomy vocabulary

House style is anatomy-neutral for `spark`, `closer`, `slowburn`, `afterdark`, `curious`.
Owner decisions 2026-11-26 (board msg 1794520594080, 1794520594087) exempt **`extreme` and `inferno`**
only; `ANATOMY_EXEMPT_DECKS` in `scripts/lint-decks.mjs` is the single source, and
`tests/lint-decks-anatomy.test.mjs` asserts all five base decks still fail — one assertion per deck.
"Adult" is **not** the exemption key: afterdark, curious and inferno are all `adult: true`, and only
inferno is exempt.

## Lettering: what actually summons text into a frame

Measured on 160 renders of the heat-9 `extreme` pack (b01–b04, Anima Noct v2 int8, best-of-2; receipt
board msg 1794520596046, report `C:/tmp/heat9-b03-eye-crosscheck-20261207.md`):

- **Verbal-act cards letter 5 frames in 8** — describe-it-out-loud (2/2 frames: speech bubbles),
  speech beats (1/2), hum-a-song (1/2, rendered as onomatopoeia `Humig~`), count-out-loud (1/2, garbled
  moan text).
- **Every other card across all four blocks: 0 in 152.** Numbers, intensity and counted-stroke booru tags
  are not the trigger.
- The tag alone does **not** summon text: a card with `counted strokes` *plus* "his fingers raised
  counting aloud" rendered raised fingers and **zero numerals**. The leak happens when the beat is **a
  voice with no physical carrier** — "she counts every thrust out loud" with no gesture to land on.
- **Diegetic screens are props, not failures.** A card that specifies a phone stopwatch renders glyphs on
  the phone; score it as the anchor.

**Writing rule:** give every temporal or verbal beat a body — fingers ticking, a phone timer, a grip
that tightens per stroke — and keep the count out of the prose. Do not "just add NEG text" to fix
lettering; the negative prompt loses to a positive summons that has nothing else to render.

## Gates wired into `npm test`

`lint-decks`, `lint-fit`, `lint-games`, `sw-cache`, `heat-ceiling`, `lint-art`, `lint-recipes`,
`anatomy-scoping`, `preflight-extreme`, `extreme-ingest-wiring`, `frame-stats`, `art-recipe`,
`analyze-typing`. The two
content scanners no-op loudly when `content/art` or `content/recipes` does not exist yet, so they can be
wired before any art lands.
