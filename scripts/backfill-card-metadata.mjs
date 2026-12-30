#!/usr/bin/env node
/**
 * backfill-card-metadata — derive missing love/timebox/speak/together/bomb
 * for the extreme + mindfuck decks (100-bug audit #32: 0/1020 cards carried
 * any of these fields, so love-balancing never fired there and no timer chip
 * could render for the 86 cards stating a duration in text).
 *
 * Derivation (heuristic, documented so a human can overrule any card by
 * editing the JSON — this script only fills MISSING fields, never overwrites):
 *   love     keyword-scored primary love language. Signal words for
 *            words/service/time/gifts are weighted (they are the rarer,
 *            more specific signals); touch is the base rate for a physical
 *            dare/challenge, words for truth/topic, dirty-talk and the
 *            mindfuck deck itself bias toward words. Highest score wins.
 *   bomb     level 10 only: hotter than either deck's baseline (extreme
 *            7-9, mindfuck 8-9), per CONTENT-GUIDE "Spice bombs". Set as an
 *            explicit boolean on every card so pacing (no bomb within 3
 *            draws, 1-in-5 favour) has something to pace.
 *   timebox  first duration stated in the card text ("sixty seconds",
 *            "fifteen-minute", "10 minutes", "for a minute"), dare/challenge
 *            only, clamped to the lint range 10-1500s. A small exclude list
 *            covers penalty/conditional micro-durations ("looking away costs
 *            her the reward for thirty seconds") and future/recall frames
 *            ("what you will do in ten minutes") that are not the card's
 *            timer. Cards stating no duration get no timebox — no invented
 *            timers.
 *   speak    the first quoted line in the card text (apostrophe-safe scan,
 *            same delimiter rule as scripts/lib/strip-quoted-speech.mjs),
 *            dare/challenge only, at least two words, <=120 chars, never a
 *            duplicate of an existing speak line anywhere in the corpus
 *            (duplicate speak is a hard gate in deck-text-quality). The line
 *            is the one the card already tells a player to deliver; cards
 *            without a quoted line get no speak rather than a templated one.
 *            Fit-aware: extreme/mindfuck text runs to the 260 cap, so a speak
 *            line is only added when the lint-fit envelope still fits
 *            (text + 1.6*speak + 40*timebox <= 260). Timebox is NOT fit-gated:
 *            the timer chip is the point of #32, and its 44 envelope
 *            offenders are pinned in lint-fit-baseline.json deliberately.
 *   together true only on explicit mutual/simultaneous wording (together,
 *            each other, take turns, switch/swap, sixty-nine, in sync...).
 *            Absent = false, matching every other deck.
 *
 * JSON formatting: decks are JSON.stringify(..., 2) + "\n" (verified exact
 * round-trip before this script existed); key order is canonicalised to the
 * order full cards in other decks already use.
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DECKS_DIR = 'content/decks';
const TARGET_DECKS = ['extreme', 'mindfuck'];
const KEY_ORDER = ['id', 'deck', 'type', 'level', 'tags', 'bomb', 'text', 'speak', 'soften', 'timebox', 'together', 'love', 'art_spec'];

// Penalty / conditional / future-frame durations that are not the card timer.
const TIMEBOX_EXCLUDE = new Set([
  'extreme-EXA-017', // begging earns ten seconds at a time
  'extreme-EXA-029', // two minutes as the fine
  'extreme-EXB-006', // looking away costs ten seconds held down
  'extreme-EXB-033', // quiet for more than ten seconds -> speed up
  'extreme-EXC-013', // looking away costs the reward for thirty seconds
  'extreme-EXD-014', // wrong depth earns ten seconds still
  'extreme-EXH-033', // wrong answer, everything stops for ten seconds
  'extreme-EXI-036', // ignored for more than ten seconds -> double
  'extreme-EXK-023', // "inside a minute" idiom, not a timer
  'mindfuck-023',    // ten minutes BEFORE it happens (recall frame)
  'mindfuck-051',    // what you will do in ten minutes (future frame)
  'mindfuck-129',    // narrated countdown schedule, not this card's timer
  'mindfuck-384',    // costs a minute of edging tomorrow night
  'mindfuck-386',    // reminder fires tomorrow; ten seconds then, not now
  'extreme-EXC-008', // wait ten seconds and start again (penalty pause)
  'extreme-EXD-028', // round three within five minutes of round two (gap)
  'extreme-EXI-013', // pulls the wand away for ten seconds (penalty)
  'extreme-EXK-028', // everything stops for a full minute (penalty)
]);

const NUM_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
  thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90,
};

function deriveTimebox(card) {
  if (!['dare', 'challenge'].includes(card.type)) return undefined;
  if (TIMEBOX_EXCLUDE.has(card.id)) return undefined;
  const m = card.text.match(
    /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty-five|forty|sixty|ninety)[ -](?:full )?(seconds?|minutes?|mins?)\b/i,
  );
  if (!m) return undefined;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORDS[m[1].toLowerCase()];
  const seconds = /^min/i.test(m[2]) ? n * 60 : n;
  return seconds >= 10 && seconds <= 1500 ? seconds : undefined;
}

const LOVE_KEYWORDS = {
  words: /\b(say|says|tell|talk|whisper\w*|confess\w*|narrat\w*|describe\w*|beg\w*|praise|compliment|voice|moan\w*|count\w*|repeat|sentence|admit|announce|declare|text|explain|report)\b/gi,
  service: /\b(worship\w*|serve|serving|massage|bath|wash\w*|feed\w*|prepare|aftercare|blanket|towel|undress\w*|brush|pour|cook|devotion|attend\w*|pamper\w*|spoil\w*|take care)\b/gi,
  time: /\b(together|dinner|movie|film|walk|date|morning|breakfast|coffee|song|music|dance|marathon|patience|patient|linger|eye contact|gaze|stare|watch\w*|silence|quiet|slowly|unhurried)\b/gi,
  gifts: /\b(gift|present|surprise\w*|token|prize|reward|keepsake|flower|chocolate|wine|treat|earn\w*)\b/gi,
};

function deriveLove(card) {
  const score = { words: 0, touch: 0, service: 0, time: 0, gifts: 0 };
  score.words = (card.text.match(LOVE_KEYWORDS.words) || []).length * 1.2;
  score.service = (card.text.match(LOVE_KEYWORDS.service) || []).length * 3;
  score.time = (card.text.match(LOVE_KEYWORDS.time) || []).length * 2;
  score.gifts = (card.text.match(LOVE_KEYWORDS.gifts) || []).length * 3.5;
  score.touch = ['dare', 'challenge'].includes(card.type) ? 2.4 : 0.4;
  if (card.type === 'truth' || card.type === 'topic') score.words += 5;
  if ((card.tags || []).includes('dirty-talk')) score.words += 1.6;
  if (card.deck === 'mindfuck') score.words += 0.8;
  if ((card.tags || []).some((t) => ['oral', 'penetration', 'anal', 'toys', 'hands-mouth-only'].includes(t))) score.touch += 1.2;
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

/** Quoted spans in text; a single quote is a delimiter only when it is not
 *  between two word characters (contractions/possessives stay inside). */
function quotedSpans(text) {
  const out = [];
  const wordChar = /[A-Za-z0-9_]/;
  let quote = null;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = text[i - 1] || '';
    const next = text[i + 1] || '';
    if (quote) {
      if (ch === quote && !(quote === "'" && wordChar.test(prev) && wordChar.test(next))) {
        out.push(text.slice(start + 1, i));
        quote = null;
      }
      continue;
    }
    if (ch === '"' || (ch === "'" && next && !/\s/.test(next) && !(wordChar.test(prev) && wordChar.test(next)))) {
      quote = ch;
      start = i;
    }
  }
  return out;
}

function deriveSpeak(card, takenSpeak) {
  if (!['dare', 'challenge'].includes(card.type)) return undefined;
  const line = quotedSpans(card.text)
    .map((s) => s.trim())
    .find((s) => s.length >= 3 && s.length <= 120 && s.split(/\s+/).length >= 2 && /[A-Za-z]/.test(s));
  if (!line || takenSpeak.has(line.toLowerCase())) return undefined;
  const eff = card.text.length + line.length * 1.6 + (card.timebox ? 40 : 0);
  if (eff > 260) return undefined;
  takenSpeak.add(line.toLowerCase());
  return line;
}

const TOGETHER = /\b(together|each other|mutual\w*|both of you|take turns|switch|swap\w*|alternat\w*|sixty-nine|in sync|at the same time|simultaneous\w*|facing each other|face to face)\b/i;

function canonicalOrder(card) {
  const out = {};
  for (const key of KEY_ORDER) if (card[key] !== undefined) out[key] = card[key];
  for (const key of Object.keys(card)) if (!(key in out)) out[key] = card[key];
  return out;
}

// Existing speak lines corpus-wide: derived lines must not duplicate them.
const takenSpeak = new Set();
for (const f of readdirSync(DECKS_DIR).filter((x) => x.endsWith('.json'))) {
  const deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8'));
  for (const c of deck.cards) if (c.speak) takenSpeak.add(c.speak.trim().toLowerCase());
}

for (const deckId of TARGET_DECKS) {
  const path = join(DECKS_DIR, `${deckId}.json`);
  const deck = JSON.parse(readFileSync(path, 'utf8'));
  const counts = { love: 0, bomb: 0, timebox: 0, speak: 0, together: 0 };
  deck.cards = deck.cards.map((card) => {
    const next = { ...card };
    if (next.love === undefined) { next.love = deriveLove(next); counts.love++; }
    if (next.bomb === undefined) { next.bomb = next.level === 10; counts.bomb++; }
    if (next.timebox === undefined) {
      const timebox = deriveTimebox(next);
      if (timebox !== undefined) { next.timebox = timebox; counts.timebox++; }
    }
    if (next.speak === undefined) {
      const speak = deriveSpeak(next, takenSpeak);
      if (speak !== undefined) { next.speak = speak; counts.speak++; }
    }
    if (next.together === undefined && TOGETHER.test(next.text)) { next.together = true; counts.together++; }
    return canonicalOrder(next);
  });
  writeFileSync(path, JSON.stringify(deck, null, 2) + '\n');
  const loveDist = {};
  for (const c of deck.cards) loveDist[c.love] = (loveDist[c.love] || 0) + 1;
  console.log(`${deckId}: filled ${JSON.stringify(counts)} love=${JSON.stringify(loveDist)} bombTrue=${deck.cards.filter((c) => c.bomb).length}/${deck.cards.length}`);
}
