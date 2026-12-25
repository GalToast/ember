# UX copy rules

Voice and copy rails for Ember UI, marketing copy, and card content. Deck and game copy is linted; these are the
rails a human or agent checks before shipping copy.

## Voice rails

- Canonical one-liner: **“Get close.”**
- Canonical description: “Get close. A couples party game — played best tangled up together. Truth, dare, challenge and conversation cards that escalate from laughs to heat, played offline, built to get two people actually talking.”
- Supporting line: “Played best tangled up together.”
- Verified stage wording: “The phone is the deck; fullscreen gives you a stage; the two of you are the whole point.”
- No unverified TV/device claims — do not claim a TV end-to-end experience until a receipt exists.
- Product names in UI: `Tower Pull`, `Practice Tower`, `Tower Pull — async`, `Gravity Tower`. No prototype names in
  UI (engine code and tests keep their internal names).
- No clinical or therapy-speak in card or game copy: no verdict, no diagnosis, no “communication exercise”.

## Banned clinical patterns (deck lint)

`scripts/lint-decks.mjs` rejects card text matching any of:

- `/reconnect\w*/i`
- `repair(s|ing|ed)?` except occupation compounds (`repair tech`, `repair shop`, `repair man/woman/person/worker/guy/job/van/kit`)
- `/heal(ed|ing|s)?\b/i`
- `/communication exercise/i`
- `/emotional intimacy/i`
- `/therap\w*/i`

## Copy hygiene (lint-copy)

`scripts/lint-copy.mjs` checks `content/games.json` (intro/warm/prompts[].text) and deck card fields
(`text`, `soften`, `speak`; `art_spec` is excluded because it is an image-generation prompt):

1. no placeholder markers (`TBD`, `TODO`, `XXX`, `lorem ipsum`)
2. no empty or whitespace-only fields
3. no control characters (tabs, newlines, CR, C0/C1 controls)
4. whitespace hygiene — no double space, no leading/trailing whitespace

## Share cards and recap

- Share/recap output carries **counts and dates only**.
- Never include compatibility percentages, scores, card text, or partner names in a share image or line.
- `buildRecapLines` + the existing PNG template are the single source; do not add a second formatting path.

## Alt text and decorative art

- Decorative art gets `alt=""` (and `aria-hidden="true"` where it is a standalone flourish) — never file names to
  assistive tech.
- No stale counts in alt text or meta copy; counts come from `docs/counts-registry.json`.
- Explicit / anatomical / heat-10 / extreme-deck keeper frames are **APK-only** (Fred hard gate, 2026-12-25). Public PWA carries only the fail-closed non-explicit allow-list from `scripts/pwa-art-allowlist.mjs` (215 frames at committed registry 1351); `scripts/assert-no-art.mjs` fails deploy if any banned frame reaches `dist/art`, `manifest.json`, or `dist/assets`.

## Gates

```bash
npm run lint:copy        # copy hygiene on games.json + decks
npm run lint:decks       # schema, banned clinical words, sense gates, soften/love coverage
npm run lint:games       # roster/registry cross-check
npm run counts:check     # count registry drift
node scripts/check-status.mjs        # STATUS.md markers, links, prose counts
node tests/recap-share.journey.mjs   # recap share path (needs a built preview)
node tests/status-md.test.mjs        # status drift-guard fixtures
```
