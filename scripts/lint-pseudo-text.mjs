#!/usr/bin/env node
/**
 * lint-pseudo-text.mjs — ADVISORY pseudo-text lint (top50-v2 #44).
 *
 * PURPOSE (advisory, not a gate): the art pipeline renders card text from
 * content/decks/*.json into images; trigger words (quote, sign, poster, book,
 * menu, label, letter, note, card) are known to provoke gibberish/pseudo text
 * in renders (the model invents text unprompted). This script scans every
 * deck's card text (text/speak/soften values) for those trigger words and
 * prints `ADVISORY <deck> <id>: <word>` lines plus a summary count.
 *
 * It ALWAYS exits 0: it is advisory, never a gate. It is wired into no
 * npm test gate. Usage:
 *   node scripts/lint-pseudo-text.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DECKS_DIR = 'content/decks';
const TRIGGERS = ['quote', 'sign', 'poster', 'book', 'menu', 'label', 'letter', 'note', 'card'];
const TRIGGER_RE = new RegExp('\\b(?:' + TRIGGERS.join('|') + ')\\b', 'gi');
const TEXT_PROPS = ['text', 'speak', 'soften'];

function main() {
  const files = readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')).sort();
  let total = 0;
  for (const f of files) {
    const deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8'));
    const deckId = deck.id || f.replace(/\.json$/, '');
    for (const card of deck.cards || []) {
      const seen = new Set();
      for (const prop of TEXT_PROPS) {
        const v = card[prop];
        if (typeof v !== 'string') continue;
        for (const w of v.match(TRIGGER_RE) || []) {
          const word = w.toLowerCase();
          if (!seen.has(word)) {
            seen.add(word);
            console.log(`ADVISORY ${deckId} ${card.id || '?'}: ${word}`);
            total++;
          }
        }
      }
    }
  }
  console.log(`ADVISORY summary: ${total}`);
}

try { main(); } catch (e) { console.error(`lint-pseudo-text: ${e && e.message ? e.message : e}`); }
