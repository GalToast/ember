// Ember lint — structural integrity for every deck JSON.
// Checks: parse, schema fields, id pattern/unique, type/level enums, deck match,
// text length caps, soften presence on dares/challenges, banned clinical words.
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
const LEVELS = { spark: [1, 2], closer: [2, 3], slowburn: [3, 4], afterdark: [4, 5, 6], curious: [2, 3, 4, 5, 6], inferno: [4, 5, 6, 7, 8, 9, 10], extreme: [7, 8, 9, 10] };

// ANATOMY EXEMPTION — OWNER DECISIONS (Fred, relayed by muse-vm 2026-11-26):
//   msg 1794520594080: "We can use anatomy and slang anatomy (vulgarity)." — extreme deck (heat 7-10)
//   msg 1794520594087: "Inferno is already extreme, should have vulgar anatomy." — inferno also exempt
// SCOPE IS EXPLICIT AND CLOSED: only these two decks. spark/closer/slowburn/afterdark/curious keep the
// anatomy-neutral house style, and tests/lint-decks-anatomy.test.mjs proves it per deck for all five.
// Widening the set is an owner decision, never a lane's convenience. Note "adult" is NOT the key —
// afterdark, curious and inferno are all `adult: true`, and only inferno is exempt.
// Repo house style only, not a store-policy question: Ember ships as a GitHub Pages PWA plus a
// sideloaded APK, so no store listing is implicated.
const ANATOMY_EXEMPT_DECKS = new Set(['extreme', 'inferno']);

// TEXT CAP — OWNER DECISION 2026-11-27 (msg 1794520594261): extreme may carry 260-character prompts;
// every other deck stays at 160. Deliberately INDEPENDENT of the anatomy set above: inferno is
// anatomy-exempt but NOT text-cap-exempt, so the two exempt lists are not the same list.
const TEXT_CAP_BY_DECK = { extreme: 260 };
const files = existsSync(DECKS_DIR) ? readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')) : [];

if (files.length === 0) {
  console.error('FAIL: no deck files found in content/decks/');
  process.exit(1);
}

let errors = 0;
const fail = (f, id, msg) => { console.error(`FAIL ${f}${id ? ':' + id : ''}: ${msg}`); errors++; };
const seenIds = new Set();

for (const f of files) {
  let deck;
  try { deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8')); }
  catch (e) { fail(f, null, `invalid JSON: ${e.message}`); continue; }

  const deckId = f.replace('.json', '');
  const textCap = TEXT_CAP_BY_DECK[deckId] ?? 160;
  if (deck.id !== deckId) fail(f, null, `deck.id "${deck.id}" != filename "${deckId}"`);
  if (!deck.name || typeof deck.name !== 'string') fail(f, null, 'missing deck.name');
  if (typeof deck.adult !== 'boolean') fail(f, null, 'missing deck.adult boolean');
  if (!Array.isArray(deck.cards) || deck.cards.length === 0) fail(f, null, 'deck.cards empty');
  else {
    const texts = new Set();
    for (const c of deck.cards) {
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
      else if (!ANATOMY_EXEMPT_DECKS.has(deckId) && ANATOMY.test(c.text))
        fail(f, c.id, `gendered anatomy in text (house style is anatomy-neutral for base decks; exempt: ${[...ANATOMY_EXEMPT_DECKS].join(', ')})`);
      else {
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
      if (c.speak !== undefined && (typeof c.speak !== 'string' || c.speak.length > 120)) fail(f, c.id, 'speak must be string <= 220');
      if (c.soften !== undefined && typeof c.soften !== 'string') fail(f, c.id, 'soften must be string');
      if (c.timebox !== undefined && (!Number.isFinite(c.timebox) || c.timebox < 10 || c.timebox > 1500)) fail(f, c.id, 'timebox must be 10-1500s');
      if (c.bomb !== undefined && typeof c.bomb !== 'boolean') fail(f, c.id, 'bomb must be boolean');
      const LOVES = ['words', 'time', 'touch', 'service', 'gifts'];
      if (c.love !== undefined && !LOVES.includes(c.love)) fail(f, c.id, `love must be one of ${LOVES.join('|')}`);
      if ((c.type === 'dare' || c.type === 'challenge') && !c.soften) fail(f, c.id, `${c.type} missing soften variant`);
      const key = c.text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (texts.has(key)) fail(f, c.id, 'duplicate text');
      texts.add(key);
    }
  }
  console.log(`ok ${f}: ${deck.cards?.length ?? 0} cards, adult=${deck.adult}${deck.cards ? ', love=' + [...new Set(deck.cards.map((c) => c.love).filter(Boolean))].join('/') : ''}`);
}

if (errors > 0) { console.error(`\nLINT FAILED: ${errors} problem(s)`); process.exit(1); }
console.log('\nLINT PASSED: all decks clean');
