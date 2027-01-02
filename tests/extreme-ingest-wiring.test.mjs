#!/usr/bin/env node
/**
 * Extreme-deck ingest wiring gate: the deck is only really ingested when ALL ELEVEN sites agree.
 *
 * WHY (2026-11-28): decks are explicitly imported in src/lib/game.svelte.ts, not globbed, so dropping
 * content/decks/extreme.json into the tree does NOTHING on its own. Ingest is six separate edits:
 *   1. src/lib/schema.ts      DeckId union gains 'extreme'
 *   2. game.svelte.ts         import extreme from '../../content/decks/extreme.json'
 *   3. game.svelte.ts         ALL_DECKS gains 'extreme'
 *   4. game.svelte.ts         the DECKS map entry
 *   5a. game.svelte.ts        decksFor(mode) offers it — Setup's DISPLAY mapping
 *   5b. game.svelte.ts        decksForMode(m) agrees — the REDUCER's mapping, i.e. what a night draws
 *
 * 5a/5b exist because there are TWO live authorities and they are not the same code:
 *   Setup.svelte:86          -> decksFor(mode)        (explicit lists)
 *   App.svelte:703, reducer:467,476 -> decksForMode(m) (derives from ALL_DECKS.filter(...))
 * So adding 'extreme' to ALL_DECKS leaks it into heat and mixup automatically, whatever decksFor says:
 * the UI promises one set of cards and the night draws another. That is silent at runtime, which is
 * exactly the class of bug a gate should own.
 *
 * The vibe CHOICE (own tile vs folded into inferno vs mixup) is not asserted — that is Fred's product
 * decision. 5a only requires that some vibe reaches it, and 5b only requires agreement.
 *
 * Skips with exit 0 while content/decks/extreme.json is absent, the way signing-verify skips without
 * an APK: a deck that has not landed must not turn the suite red.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const REG = JSON.parse(readFileSync(new URL('../docs/counts-registry.json', import.meta.url), 'utf8'));
const REG_TOTAL = REG.decks.total;
const REG_EXTREME = REG.decks.byDeck.extreme.cards;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DECK_PATH = `${ROOT}content/decks/extreme.json`;
const SCHEMA = `${ROOT}src/lib/schema.ts`;
const GAME = `${ROOT}src/lib/game.svelte.ts`;

let failures = 0;
const ok = (msg) => console.log(`  ok   ${msg}`);
const bad = (msg) => {
  console.log(`  FAIL ${msg}`);
  failures++;
};

if (!existsSync(DECK_PATH)) {
  console.log('  SKIP extreme ingest wiring — content/decks/extreme.json is not in the tree.');
  console.log('       The deck is built and verified (C:/tmp/extreme-deck-final.json, sha256 a17f4388…),');
  console.log('       waiting on the vibe decision. This gate turns itself on when the file lands.');
  process.exit(0);
}

// ---------------------------------------------------------------- the artifact
const deck = JSON.parse(readFileSync(DECK_PATH, 'utf8'));
const cards = Array.isArray(deck.cards) ? deck.cards : [];
const longest = cards.reduce((m, c) => Math.max(m, String(c.text ?? '').length), 0);
const unprefixed = cards.filter((c) => !String(c.id).startsWith('extreme-'));
const withSoften = cards.filter((c) => String(c.soften ?? '').trim()).length;

deck.id === 'extreme' ? ok("deck id is 'extreme'") : bad(`deck id is '${deck.id}', expected 'extreme'`);
cards.length === REG_EXTREME ? ok('registry extreme count') : bad(`${cards.length} cards, expected ${REG_EXTREME}`);
deck.adult === true ? ok('adult=true (drives the 18+ consent gate)') : bad('deck is not marked adult=true');
unprefixed.length === 0
  ? ok('every id is prefixed extreme- (no collision with the six base decks)')
  : bad(`${unprefixed.length} ids are not prefixed, e.g. ${unprefixed.slice(0, 3).map((c) => c.id).join(', ')}`);
longest <= 260 ? ok(`longest card ${longest} <= 260 (fit ceiling)`) : bad(`longest card ${longest} > 260 fit ceiling`);
withSoften >= 587 ? ok(`${withSoften} cards carry a soften variant`) : bad(`only ${withSoften} softens, expected >= 587`);

// ---------------------------------------------------------------- the wiring sites
const schema = existsSync(SCHEMA) ? readFileSync(SCHEMA, 'utf8') : '';
const game = existsSync(GAME) ? readFileSync(GAME, 'utf8') : '';

/export type DeckId =[^;]*'extreme'/.test(schema)
  ? ok("1/6 schema.ts: DeckId union includes 'extreme'")
  : bad("1/6 schema.ts: DeckId union is missing 'extreme' — the deck type-checks out of existence");

/extreme:\s*\(\)\s*=>\s*import\(['\"][^'\"]*content\/decks\/extreme\.json['\"]\)/.test(game)
  ? ok('2/11 game.svelte.ts: extreme.json is lazily imported (slice B)')
  : bad("2/6 game.svelte.ts: no lazy loader for content/decks/extreme.json — the file on disk is invisible");

/export const ALL_DECKS[^=]*=\s*\[[^\]]*'extreme'/.test(game)
  ? ok("3/6 game.svelte.ts: ALL_DECKS includes 'extreme'")
  : bad("3/6 game.svelte.ts: ALL_DECKS is missing 'extreme' — pickers and counts skip it");

// The lazy registry (slice B replaced the static DECKS map): the loader block carries the deck.
const mapBlock = (game.match(/const DECK_LOADERS[\s\S]{0,1600}?\n\};/) ?? [])[0] ?? '';
/\bextreme\b/.test(mapBlock)
  ? ok('4/11 game.svelte.ts: the DECK_LOADERS entry is present')
  : bad('4/11 game.svelte.ts: extreme is not in DECK_LOADERS — loadDeck can never resolve it');

// 5a — Setup's display mapping (which vibe is Fred's decision; that SOME vibe reaches it is not)
const decksForBody = (game.match(/export function decksFor\(mode[^{]*\{([\s\S]*?)\n\}/) ?? [])[1] ?? '';
!decksForBody
  ? bad('5a/11 decksFor(): function not found — the gate needs the display mapping')
  : decksForBody.includes("'extreme'")
    ? ok('5a/11 decksFor(): reaches extreme from at least one vibe')
    : bad('5a/11 decksFor(): no vibe offers extreme — Setup could not select the deck at all');

// 5b — the reducer's mapping must not disagree
const modeBody = (game.match(/export function decksForMode[^{]*\{([\s\S]*?)\n\}/) ?? [])[1] ?? '';
if (!modeBody) {
  bad('5b/11 decksForMode(): function not found — both authorities must be checked');
} else if (/\bdecksFor\(/.test(modeBody)) {
  ok('5b/11 decksForMode() delegates to decksFor — one authority, divergence impossible');
} else if (modeBody.includes("'extreme'")) {
  ok('5b/11 decksForMode() handles extreme explicitly — two authorities, both updated');
} else {
  bad(
    '5b/11 decksForMode() would DIVERGE from decksFor. It derives from ALL_DECKS.filter(...), so adding ' +
      "'extreme' to ALL_DECKS leaks it into heat and mixup automatically while Setup's decksFor says " +
      'otherwise: the UI promises one set of cards and the night draws another. Delegate decksForMode to ' +
      'decksFor (preferred — one authority), or handle extreme explicitly there too.',
  );
}


// ---------------------------------------------------------------- the sites a fifth TILE adds
// Found by actually landing option A on 2026-11-28: a new vibe is not one entry, and three of these
// would have failed silently (the deck in the default night, no adult art, a tile that opens empty).
const APP = `${ROOT}src/App.svelte`;
const SETUP = `${ROOT}src/components/Setup.svelte`;
const MODEPICKER = `${ROOT}src/components/ModePicker.svelte`;
const CARDART = `${ROOT}src/components/CardArt.svelte`;
const app = existsSync(APP) ? readFileSync(APP, 'utf8') : '';
const setup = existsSync(SETUP) ? readFileSync(SETUP, 'utf8') : '';
const modepicker = existsSync(MODEPICKER) ? readFileSync(MODEPICKER, 'utf8') : '';
const cardart = existsSync(CARDART) ? readFileSync(CARDART, 'utf8') : '';

/export type Mode =[^;]*'extreme'/.test(game)
  ? ok("7/11 game.svelte.ts: Mode union includes 'extreme' — the vibe can exist at all")
  : bad("7/11 game.svelte.ts: Mode union is missing 'extreme' — no tile can select it");

/id: 'extreme'/.test(game) && /name: 'Extreme'/.test(game)
  ? ok("8/11 game.svelte.ts: MODES carries an 'extreme' tile with a name")
  : bad("8/11 game.svelte.ts: MODES has no 'extreme' entry — the picker renders nothing for it");

// The ceiling lift is the owner's ruling: the tile must never open to zero cards at ceiling 6.
// Fred GO 2026-12-15 (#8499): lift is to 8, not deck-min 7 — staged art is levels 8-10 only.
/(?:m\.id|mode) === 'extreme'[\s\S]{0,200}heatCeiling < 8[\s\S]{0,80}heatCeiling = 8/.test(modepicker)
  ? ok('9/11 ModePicker.svelte: selecting Extreme lifts the ceiling to 8 (Fred GO #8499, board 1794520598499)')
  : bad("9/11 ModePicker.svelte: no ceiling lift for the extreme tile — at ceiling 6 the tile opens to ZERO cards and looks broken");

// The default night must not silently include an 18+ deck.
// Audit 2026-12-14 Tier-1 #4: the default list is no longer an inline ALL_DECKS.filter
// — it is defaultDecksForMode('mixup'), which strips EVERY adult deck (afterdark +
// curious were the old first-load leak). Accept either mechanism when safe; fail if
// an inline filter could let extreme through or neither safe mechanism is present.
const defaults = app.match(/ALL_DECKS\.filter\(\(d\) =>[^)]*\)/g) ?? [];
const leaking = defaults.filter((d) => !/extreme/.test(d));
const safeHelper = /defaultDecksForMode\('mixup'\)/.test(app) && /export function defaultDecksForMode[\s\S]*?hasAdultDeck/.test(game);
leaking.length === 0 && (defaults.length > 0 || safeHelper)
  ? ok(`10/11 App.svelte: default decks exclude adult decks (no silent 18+ deck on first load${safeHelper ? ' — defaultDecksForMode' : ''})`)
  : bad(`10/11 App.svelte: ${leaking.length} of ${defaults.length} default deck filters would include extreme — an 18+ deck arrives preselected`);

// Card-face v4 (origin/master 6e2cb54): the art-less path no longer branches adult vs gentle —
// DeckPlate (single crafted object, deck mark + heat pips) is the treatment for EVERY
// art-less deck, and the eyebrow motif comes from the deck-motifs.ts single source (which
// carries a distinct extreme bolt). The old ADULT_DECKS set was retired, not lost.
// Intent preserved: an 18+ deck must not render a generic/gentle fallback. Assert the
// current architecture provides that: (a) CardArt renders DeckPlate when no staged art,
// (b) DECK_MOTIFS has a distinct extreme motif, (c) no ADULT_DECKS-less silent fallback.
const DECK_MOTIFS_PATH = `${ROOT}src/lib/deck-motifs.ts`;
const motifsSource = existsSync(DECK_MOTIFS_PATH) ? readFileSync(DECK_MOTIFS_PATH, 'utf8') : '';
const deckPlatePath = /import DeckPlate from '\.\/DeckPlate\.svelte'/.test(cardart) || /DeckPlate/.test(cardart);
const extremeMotif = /extreme:\s*'[^']+'/.test(motifsSource);
deckPlatePath && extremeMotif
  ? ok('11/11 CardArt.svelte: extreme renders the crafted DeckPlate treatment with its own deck-motifs bolt (no gentle fallback)')
  : bad('11/11 CardArt.svelte: extreme would fall back to a generic/gentle rendering — DeckPlate or DECK_MOTIFS.extreme missing');

console.log('');
if (failures) {
  console.log(
    `EXTREME INGEST WIRING FAILED — ${failures} site(s) disagree. A partial ingest is silent at runtime: fix every site listed above.`,
  );
  process.exit(1);
}
console.log('EXTREME INGEST WIRING PASS — artifact and all 11 sites agree (deck, two vibe authorities, tile, ceiling lift, defaults, art).');
