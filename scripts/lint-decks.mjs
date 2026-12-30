// Ember lint — structural integrity for every deck JSON.
// Checks: parse, schema fields (unknown deck/card fields fail — a bogus field
// used to sail through), id pattern/unique, type/level enums, deck match,
// cross-deck duplicate text (the text set used to reset per deck),
// text length caps, soften presence on dares/challenges, banned clinical words
// (text AND soften/speak), sentence-case card text, duplicate soften text,
// tag coherence (hands-mouth-only vs penetration/anal/toys), soften escalation
// (penetration in soften that parent text/tags do not carry), love present.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { stripQuotedSpeech } from './lib/strip-quoted-speech.mjs';

const DECKS_DIR = process.env.EMBER_DECKS_DIR || 'content/decks';
const TYPES = ['truth', 'dare', 'challenge', 'ice', 'topic'];
const STILTED = /^Invite them to |^Invite a |^Invite an /;
// BANNED = therapy-speak. 'repair' was a bare word match until 2026-11-27, when it flagged a
// role-play card whose narrator is literally "the repair tech" — an OCCUPATION, not a couple
// "repairing their relationship". The lookahead allows the noun compounds and still catches the
// therapy sense, which is the only sense this list exists for. It is a style heuristic, not a
// security control: a writer can always dodge it, and a dodge that reads as an occupation is fine.
const REPAIR_OCCUPATION = /repair(s|ing|ed)?\b(?!\s+(tech|shop|man|woman|person|worker|guy|job|van|kit)\b)/i;
const BANNED = [/reconnect\w*/i, REPAIR_OCCUPATION, /heal(ed|ing|s)?\b/i, /communication exercise/i, /emotional intimacy/i, /therap\w*/i];
// v2.5.2: sense + anatomy gates now live in lint (was: post-hoc scripts)
// MIND-FUCK CAP — OWNER RULING 5678 (Fred, 18:28 CST, "Give Mindfuck its own 260-char cap -
// ingest proceeds. Record it as the deck's STANDING per-deck lint rule"). Deliberately per-deck and
// deliberately not a waiver: inferno keeps 160, and this entry does not widen inferno's or extreme's.
// The 400 drafted cards were authored and gate-verified to this 260 standard in November.
const SENSE_MY = /\bmy\b/i;
const SENSE_I = /^I /;
// A slash-construction is two alternatives written with a slash. The spaced forms are
// obvious ("inside you / to be inside them"); the tight form ("kiss/hug", "and/or") is
// the same construction and used to slip straight through the gate.
const SENSE_SLASH = /\s\/\s|\/\s|\s\/|\w\/\w/;
const ANATOMY = /\bcock\b|\bpussy\b|\bdick\b|\btits?\b|\bclit\b|\bwood\b/i;
// Bands on the 1-10 scale (owner decision 2026-11-10): spark 1-2, closer 2-3, slowburn 3-4,
// afterdark 4-6 (target 4-5; nine 'Specific' cards sit at 6 by judgment — see heat-migration receipt),
// curious 2-6 (consent/scaffolding cards as low as 2-3 — mis-tiered at 4 under the old flat scale),
// inferno 4-10 (where the new headroom lives). Spice bombs = one level above deck baseline.
// mindfuck 8-10: the 400 drafted cards carry heats 8/9/10 only (board #366, owner ruling 5678).
const LEVELS = { spark: [1, 2], closer: [2, 3], slowburn: [3, 4], afterdark: [4, 5, 6], curious: [2, 3, 4, 5, 6], inferno: [4, 5, 6, 7, 8, 9, 10], extreme: [7, 8, 9, 10], mindfuck: [8, 9, 10] };

// ANATOMY GATE — RETIRED 2026-12-04 (owner ruling, Fred 22:17 CST verbatim: "The anatomy rule is
// stupid.", relayed by muse-vm 5732). The former anatomy-exemption set and the 2026-11-26 scoped
// exemption (msgs 1794520594080/4087) are gone WITH the gate — explicit anatomy is permitted in card
// text across ALL decks. tests/lint-decks-anatomy.test.mjs pins the retired state.
// Repo house style only, not a store-policy question: Ember ships as a GitHub Pages PWA plus a
// sideloaded APK, so no store listing is implicated.

// TEXT CAP — OWNER DECISION 2026-11-27 (msg 1794520594261): extreme may carry 260-character prompts;
// every other deck stays at 160. Deliberately INDEPENDENT of the anatomy set above: inferno is
// anatomy-exempt but NOT text-cap-exempt, so the two exempt lists are not the same list.
const TEXT_CAP_BY_DECK = { extreme: 260, mindfuck: 260 };
// PER-DECK MODE (board #366, Mindfuck ingest dependency): lint ONE deck by id, so an ingested
// set can be gate-verified on its own before it joins the build. Default (no --deck/EMBER_DECK)
// is unchanged: the whole DECKS_DIR, every gate, same exit codes.
const argv = process.argv.slice(2);
const onlyDeck = process.env.EMBER_DECK || (argv.includes('--deck') ? argv[argv.indexOf('--deck') + 1] : null);
if (argv.includes('--deck') && !argv[argv.indexOf('--deck') + 1]) {
  console.error('FAIL: --deck requires a deck id');
  process.exit(1);
}
let files = existsSync(DECKS_DIR) ? readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')) : [];

if (onlyDeck) {
  const want = onlyDeck.replace(/\.json$/, '') + '.json';
  const before = files.length;
  files = files.filter((f) => f === want);
  if (files.length === 0) {
    console.error(`FAIL: deck "${onlyDeck}" not found in ${DECKS_DIR} (have ${before} decks: ${readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', '')).join(', ')})`);
    process.exit(1);
  }
  console.log(`# per-deck mode: ${onlyDeck} (${files[0]})`);
  // A deck id absent from LEVELS fails every card ('level N not allowed ... want undefined'), which
  // reads as a card bug when it is a CONFIG gap. Name it explicitly instead — the heat band, and
  // with it any anatomy/text-cap exemption, is an owner decision, not a lane's convenience.
  if (!LEVELS[onlyDeck]) {
    console.log(`note: "${onlyDeck}" is not in LEVELS — every card will fail its level gate until an owner sets its band`);
  }
  // anatomy note retired with the gate (owner ruling 2026-12-04, 5732)
  if (!TEXT_CAP_BY_DECK[onlyDeck]) {
    console.log(`note: "${onlyDeck}" uses the default 160-char text cap`);
  }
}

if (files.length === 0) {
  console.error('FAIL: no deck files found in content/decks/');
  process.exit(1);
}

// Tag coherence (100-bug #100): 'hands-mouth-only' is a claim about what the
// card does NOT involve; paired with penetration/anal/toys it is false, and
// strike-out semantics for the pair are undefined. The act tags win.
const HMO_CONTRADICTS = ['penetration', 'anal', 'toys'];
// Soften escalation (100-bug #6): a soften variant must not introduce
// penetration the parent neither states nor tags (afterdark-095 shipped a
// gentle tap escalating to no-choice penetration). Keyword scan, same shape
// as the audit's: parent text carrying the act in other words is caught by
// the tag check once tags are honest (#4).
const SOFTEN_PENETRATION = /\b(fuck\w*|thrust\w*|inside (you|her|him|them)|ride (him|her|them)|riding (him|her|them)|deep inside|buried in)\b/i;

let errors = 0;
const seenSoftens = new Map();
const fail = (f, id, msg) => { console.error(`FAIL ${f}${id ? ':' + id : ''}: ${msg}`); errors++; };
const seenIds = new Set();
// Cross-deck duplicate text: one map for the WHOLE corpus. This used to be a
// per-deck Set, so the same card text in two decks passed lint clean.
const seenTexts = new Map();
// Schema allow-lists (src/lib/schema.ts Deck/Card + art_spec/blurb data
// fields). Anything else is a typo or a field no consumer reads — fail loud
// instead of shipping dead data the app silently ignores.
const DECK_FIELDS = new Set(['id', 'name', 'blurb', 'adult', 'cards', 'tags']);
const CARD_FIELDS = new Set(['id', 'deck', 'type', 'level', 'text', 'speak', 'timebox', 'soften', 'together', 'bomb', 'love', 'author', 'tags', 'art_spec']);
// 16-tag vocabulary (docs/content-tags.md; lint-deck-tags owns coverage,
// this owns that a tag token is real wherever it appears).
const TAG_VOCAB = new Set([
  'anal', 'blindfold', 'dirty-talk', 'hands-mouth-only', 'oral', 'outside-bedroom',
  'penetration', 'photos-video', 'power-play', 'restraint', 'role-play',
  'teasing-denial', 'toys', 'underwear-on', 'watched', 'watching',
]);

for (const f of files) {
  let deck;
  try { deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8')); }
  catch (e) { fail(f, null, `invalid JSON: ${e.message}`); continue; }

  const deckId = f.replace('.json', '');
  const textCap = TEXT_CAP_BY_DECK[deckId] ?? 160;
  if (!deck || typeof deck !== 'object' || Array.isArray(deck)) { fail(f, null, 'deck must be a JSON object'); continue; }
  for (const k of Object.keys(deck)) if (!DECK_FIELDS.has(k)) fail(f, null, `unknown deck field "${k}"`);
  if (deck.id !== deckId) fail(f, null, `deck.id "${deck.id}" != filename "${deckId}"`);
  if (!deck.name || typeof deck.name !== 'string') fail(f, null, 'missing deck.name');
  if (deck.blurb !== undefined && (typeof deck.blurb !== 'string' || deck.blurb.length === 0)) fail(f, null, 'deck.blurb must be a non-empty string');
  if (deck.tags !== undefined && !Array.isArray(deck.tags)) fail(f, null, 'deck.tags must be an array');
  if (typeof deck.adult !== 'boolean') fail(f, null, 'missing deck.adult boolean');
  if (!Array.isArray(deck.cards) || deck.cards.length === 0) fail(f, null, 'deck.cards empty');
  else {
    for (const c of deck.cards) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) { fail(f, null, 'card must be a JSON object'); continue; }
      for (const k of Object.keys(c)) if (!CARD_FIELDS.has(k)) fail(f, c.id, `unknown card field "${k}"`);
      if (c.deck !== deckId) fail(f, c.id, `card.deck "${c.deck}" != deck "${deckId}"`);
      if (c.together !== undefined && typeof c.together !== 'boolean') fail(f, c.id, 'together must be boolean');
      if (c.art_spec !== undefined && c.art_spec !== null && typeof c.art_spec !== 'string') fail(f, c.id, 'art_spec must be a string or null');
      if (c.author !== undefined && typeof c.author !== 'string') fail(f, c.id, 'author must be a string');
      if (c.tags !== undefined) {
        if (!Array.isArray(c.tags)) fail(f, c.id, 'tags must be an array');
        else {
          const seenTags = new Set();
          for (const t of c.tags) {
            if (typeof t !== 'string' || !TAG_VOCAB.has(t)) fail(f, c.id, `tag "${t}" is not in the 16-tag vocabulary`);
            else if (seenTags.has(t)) fail(f, c.id, `duplicate tag "${t}"`);
            seenTags.add(t);
          }
        }
      }
      const label = `${deckId}:${c.id ?? '?'}`;
      if (!c.id || typeof c.id !== 'string') fail(f, null, 'card missing id');
      if (seenIds.has(c.id)) fail(f, c.id, 'duplicate card id');
      seenIds.add(c.id);
      if (!c.id?.startsWith(deckId + '-')) fail(f, c.id, `id not prefixed with ${deckId}-`);
      if (!TYPES.includes(c.type)) fail(f, c.id, `bad type "${c.type}"`);
      if (!LEVELS[deckId]?.includes(c.level)) fail(f, c.id, `level ${c.level} not allowed for deck ${deckId} (want ${LEVELS[deckId]})`);
      if (!c.text || typeof c.text !== 'string') fail(f, c.id, 'missing text');
      else if (c.text.length > textCap) fail(f, c.id, `text too long (${c.text.length} > ${textCap})`);
      else if (BANNED.some((r) => r.test(c.text))) fail(f, c.id, 'banned clinical word in text');
      else {
        // ANATOMY GATE RETIRED — OWNER RULING 2026-12-04 (Fred 22:17 CST, verbatim: "The anatomy rule
        // is stupid.", relayed by muse-vm 5732): the anatomy-neutral house-style gate is REMOVED
        // entirely, not extended. Explicit anatomy wording is permitted in card text across ALL decks.
        // Supersedes: the 2026-11-26 exemption decisions (1794520594080/4087) and the closed
        // former anatomy-exemption set — both moot now that the gate is gone. The ANATOMY regex above is
        // retained only as a dead reference pending cleanup. All other gates unchanged.
        // sense gates: first-person outside quoted speech + slash constructions (strip quotes first)
        // MEASURED 2026-11-29: the old inline regex ("[^"]*"|'[^']*') treated every apostrophe as a quote
        // delimiter, so single-quoted dialogue containing contractions ('I'm still inside', 'that's my cum')
        // was mis-split and its first-person flagged as narrator voice — 11 false positives on the extreme
        // deck alone. stripQuotedSpeech() treats a single quote as a delimiter only when it is NOT between two
        // word characters, which is the rule this gate actually meant.
        const unquoted = stripQuotedSpeech(c.text);
        if (SENSE_MY.test(unquoted) || SENSE_I.test(unquoted) || SENSE_SLASH.test(unquoted)) fail(f, c.id, 'sense bug: first-person outside quotes or slash construction');
        else if (STILTED.test(c.text)) console.log(`warn ${f}:${c.id}: stilted prefix (rewrite: direct command)`);
      }
      if (c.speak !== undefined && (typeof c.speak !== 'string' || c.speak.length === 0 || c.speak.length > 120)) fail(f, c.id, 'speak must be non-empty string <= 120');
      if (c.soften !== undefined && (typeof c.soften !== 'string' || c.soften.length === 0)) fail(f, c.id, 'soften must be non-empty string');
      // Sentence-case card text: the EXK/EXL tail batch shipped 15 lowercase starts.
      if (typeof c.text === 'string' && /^[a-z]/.test(c.text)) fail(f, c.id, 'text starts lowercase');
      // Banned clinical words apply to soften/speak too (closer-042/-082 hid "repair" there).
      for (const field of ['soften', 'speak']) {
        if (typeof c[field] === 'string' && BANNED.some((r) => r.test(c[field]))) fail(f, c.id, `banned clinical word in ${field}`);
      }
      // Duplicate soften text across the corpus (5 groups shipped): a soften
      // is written for its card, not shared boilerplate.
      if (typeof c.soften === 'string') {
        const sKey = c.soften.toLowerCase().replace(/\s+/g, ' ').trim();
        if (seenSoftens.has(sKey)) fail(f, c.id, `duplicate soften text (also ${seenSoftens.get(sKey)})`);
        else seenSoftens.set(sKey, c.id);
      }
      if (Array.isArray(c.tags) && c.tags.includes('hands-mouth-only') && c.tags.some((t) => HMO_CONTRADICTS.includes(t))) {
        fail(f, c.id, 'contradictory tags: hands-mouth-only with penetration/anal/toys');
      }
      if (typeof c.soften === 'string' && SOFTEN_PENETRATION.test(c.soften)
        && !(c.tags || []).includes('penetration') && !SOFTEN_PENETRATION.test(c.text || '')) {
        fail(f, c.id, 'soften introduces penetration absent from parent text/tags');
      }
      if (c.timebox !== undefined && (!Number.isFinite(c.timebox) || c.timebox < 10 || c.timebox > 1500)) fail(f, c.id, 'timebox must be 10-1500s');
      if (c.bomb !== undefined && typeof c.bomb !== 'boolean') fail(f, c.id, 'bomb must be boolean');
      const LOVES = ['words', 'time', 'touch', 'service', 'gifts'];
      // love is required: extreme+mindfuck shipped 0/1020 and love-balancing
      // silently never fired there (100-bug #32).
      if (!LOVES.includes(c.love)) fail(f, c.id, `love must be one of ${LOVES.join('|')}`);
      if ((c.type === 'dare' || c.type === 'challenge') && !c.soften) fail(f, c.id, `${c.type} missing soften variant`);
      if ((deckId === 'inferno' || deckId === 'extreme') && !c.soften) fail(f, c.id, 'hardcore deck card missing soften variant (CONTENT-GUIDE: every hardcore card keeps soften)');
      if (typeof c.text === 'string' && c.text.length > 0) {
        const key = c.text.toLowerCase().replace(/\s+/g, ' ').trim();
        if (seenTexts.has(key)) fail(f, c.id, `duplicate text (also ${seenTexts.get(key)})`);
        else seenTexts.set(key, c.id);
      }
    }
  }
  console.log(`ok ${f}: ${deck.cards?.length ?? 0} cards, adult=${deck.adult}${deck.cards ? ', love=' + [...new Set(deck.cards.map((c) => c.love).filter(Boolean))].join('/') : ''}`);
  // Truth-ratio floor (#23): extreme's dare-heavy drift is a lint failure, not a vibe.
  if (deck.id === 'extreme' && (deck.cards?.length ?? 0) >= 100) { // real deck only: fixtures are tiny by design
    const truths = deck.cards.filter((c) => c.type === 'truth').length;
    if (truths < 30) fail(f, null, `extreme truths ${truths} below floor 30 (rebalance ratchet; was 12 at 379-dare imbalance)`);
  }
}

// DECK_META sync (game.svelte.ts): static card counts feed the setup library total
// without loading every deck (offline-prefetch slice). A stale count lies on the
// counter, so lint pins meta against disk. Full-corpus only: per-deck/fixture
// runs (EMBER_DECK / EMBER_DECKS_DIR) lint synthetic decks meta cannot match.
if (!onlyDeck && !process.env.EMBER_DECKS_DIR) {
  const src = readFileSync('src/lib/game.svelte.ts', 'utf8');
  const metaBlock = src.match(/DECK_META[^=]*=\s*\{([\s\S]*?)\};/)?.[1] ?? '';
  const meta = Object.fromEntries([...metaBlock.matchAll(/(\w+):\s*\{[^}]*cards:\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]));
  // fix200 #1: adult flag must sync too — slowburn content adult:true vs meta
  // adult:false bypassed the mutual-consent/Browse gates entirely.
  const metaAdult = Object.fromEntries([...metaBlock.matchAll(/(\w+):\s*\{[^}]*adult:\s*(true|false)/g)].map((m) => [m[1], m[2] === 'true']));
  for (const f of readdirSync(DECKS_DIR).filter((x) => x.endsWith('.json')).sort()) {
    const id = f.replace(/\.json$/, '');
    const deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8'));
    const onDisk = deck.cards?.length ?? 0;
    if (meta[id] !== onDisk) { console.error(`DECK_META ${id}: cards=${meta[id]} but disk has ${onDisk}`); errors++; }
    if (metaAdult[id] !== Boolean(deck.adult)) { console.error(`DECK_META ${id}: adult=${metaAdult[id]} but content adult=${Boolean(deck.adult)}`); errors++; }
  }
}

if (errors > 0) { console.error(`\nLINT FAILED: ${errors} problem(s)`); process.exit(1); }
console.log('\nLINT PASSED: all decks clean');
