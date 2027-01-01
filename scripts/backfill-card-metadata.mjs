#!/usr/bin/env node
/**
 * backfill-card-metadata — derive missing love/timebox/together/bomb for the
 * extreme + mindfuck decks (100-bug audit #32: 0/1020 cards carried any of
 * these fields, so love-balancing never fired there and no timer chip could
 * render for the cards stating a duration in text).
 *
 * Derivation lives in lib/content-gates.mjs, shared with lint-decks and
 * apply-reviews (fix300 #67-70), so a backfilled card passes the same gates
 * lint enforces. This script only fills MISSING fields, never overwrites a
 * hand edit — overrule any card by editing its JSON.
 *   love     deriveLove v2: gifts/service/time require their actual
 *            object/act/activity (v1 routed begging->gifts, worship->service,
 *            mirror/gaze->time); physical dare/challenge is touch unless
 *            speech is the whole act; truth/topic is words.
 *   bomb     level 10 only: hotter than either deck's baseline (extreme
 *            7-9, mindfuck 8-9), per CONTENT-GUIDE "Spice bombs".
 *   timebox  statedDurationSeconds: first real duration in the text,
 *            dare/challenge only, penalty/future/interval frames excluded
 *            (TIMEBOX_EXCLUDE in content-gates, each with a reason).
 *   speak    NOT derived. v1 extracted the card's own quoted line into the
 *            Say panel, duplicating the prompt verbatim on 23 cards (#69).
 *            A speak line is hand-authored or absent.
 *   together simultaneous wording only (TOGETHER_SIMULTANEOUS): both
 *            partners act at once. Take-turns/swap/alternate is sequential
 *            and never derives together (#67).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deriveLove, statedDurationSeconds, TIMEBOX_EXCLUDE, TOGETHER_SIMULTANEOUS } from './lib/content-gates.mjs';

const DECKS_DIR = 'content/decks';
const TARGET_DECKS = ['extreme', 'mindfuck'];
const KEY_ORDER = ['id', 'deck', 'type', 'level', 'tags', 'bomb', 'text', 'speak', 'soften', 'timebox', 'together', 'love', 'art_spec'];

function canonicalOrder(card) {
  const out = {};
  for (const key of KEY_ORDER) if (card[key] !== undefined) out[key] = card[key];
  for (const key of Object.keys(card)) if (!(key in out)) out[key] = card[key];
  return out;
}

for (const deckId of TARGET_DECKS) {
  const path = join(DECKS_DIR, `${deckId}.json`);
  const deck = JSON.parse(readFileSync(path, 'utf8'));
  const counts = { love: 0, bomb: 0, timebox: 0, together: 0 };
  deck.cards = deck.cards.map((card) => {
    const next = { ...card };
    if (next.love === undefined) { next.love = deriveLove(next); counts.love++; }
    if (next.bomb === undefined) { next.bomb = next.level === 10; counts.bomb++; }
    if (next.timebox === undefined && ['dare', 'challenge'].includes(next.type) && !TIMEBOX_EXCLUDE.has(next.id)) {
      const timebox = statedDurationSeconds(next.text);
      if (timebox !== undefined) { next.timebox = timebox; counts.timebox++; }
    }
    if (next.together === undefined && ['dare', 'challenge', 'ice'].includes(next.type)
      && TOGETHER_SIMULTANEOUS.test(next.text)) { next.together = true; counts.together++; }
    return canonicalOrder(next);
  });
  writeFileSync(path, JSON.stringify(deck, null, 2) + '\n');
  const loveDist = {};
  for (const c of deck.cards) loveDist[c.love] = (loveDist[c.love] || 0) + 1;
  console.log(`${deckId}: filled ${JSON.stringify(counts)} love=${JSON.stringify(loveDist)} bombTrue=${deck.cards.filter((c) => c.bomb).length}/${deck.cards.length}`);
}
