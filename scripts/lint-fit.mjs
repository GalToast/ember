// Fit lint — make the card text envelope a checked invariant, not a hope.
//
// Why: the card is `overflow:hidden` with `touch-action:none`, so text that does not
// fit is cut off with no scrollbar and no error; the runtime shrink (card-fit.ts)
// mitigates but floors at 0.68/0.54, so the envelope still matters.
//
// Display states (Card.svelte:56, Browse.svelte:54): normal mode shows
// text + speak + timebox chip; soft mode swaps in `soften` and DROPS speak/timebox.
// The envelope is the max of both states:
//   normal eff = text.length + 1.6 * speak.length + 40 * (timebox ? 1 : 0)
//   soft eff   = soften ? soften.length : 0
//   assert max(normal, soft) <= 260   (the xs-band boundary)
//
// 2026-12-16 correction (v3 #41): the old lint measured `soften` INSTEAD of text
// for non-truth cards, hiding 78 normal-mode offenders (worst eff 341,
// slowburn-016). Softens themselves are clean (max 250). Those 78 are pinned in
// lint-fit-baseline.json (id -> eff at pin time) as a ratchet: CI fails on a NEW
// offender or a pinned eff growing, passes otherwise. Re-pin deliberately with
// --update-baseline after content burn-down; the pin list should only shrink.
// 2026-12-30 deliberate re-pin (100-bug #32): extreme/mindfuck gained derived
// timeboxes, so 44 long cards now carry the +40 timer chip and sit in the xs
// band (max eff 298). That is the timer rendering as intended, not text growth;
// speak derivation is fit-gated so no pin is speak-driven. Burn-down path is
// trimming those cards' text, not dropping their timers.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DECKS_DIR = 'content/decks';
const CEILING = 260;

if (!existsSync(DECKS_DIR)) {
  console.error(`lint-fit: ${DECKS_DIR} missing — run from the repo root.`);
  process.exit(1);
}

const files = readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')).sort();
if (files.length === 0) {
  console.error(`lint-fit: no decks in ${DECKS_DIR}`);
  process.exit(1);
}

const offenders = [];
let total = 0;
const perDeck = [];

for (const file of files) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(join(DECKS_DIR, file), 'utf8'));
  } catch (e) {
    console.error(`lint-fit: ${file} does not parse — ${e.message}`);
    process.exit(1);
  }
  const cards = Array.isArray(doc) ? doc : doc.cards;
  if (!Array.isArray(cards)) {
    console.error(`lint-fit: ${file} is neither an array nor { cards: [...] }`);
    process.exit(1);
  }

  let deckMax = 0;
  let deckWorst = null;
  for (const card of cards) {
    if (typeof card.text !== 'string') {
      console.error(`lint-fit: ${file}/${card.id ?? '?'} has non-string text`);
      process.exit(1);
    }
    const normal = card.text.length + (card.speak ? String(card.speak).length * 1.6 : 0) + (card.timebox ? 40 : 0);
    const soft = card.soften ? String(card.soften).length : 0;
    const eff = Math.max(normal, soft);
    total++;
    if (eff > deckMax) { deckMax = eff; deckWorst = card.id ?? '?'; }
    if (eff > CEILING) {
      offenders.push({ file, id: card.id ?? '?', eff: Math.round(eff), normal: Math.round(normal), soft, chars: card.text.length, speak: card.speak ? String(card.speak).length : 0, timer: !!card.timebox });
    }
  }
  const band = deckMax <= 80 ? 'xl' : deckMax <= 145 ? 'lg' : deckMax <= 210 ? 'md' : deckMax <= 260 ? 'sm' : 'xs';
  perDeck.push({ file, cards: cards.length, maxEff: Math.round(deckMax), band, worst: deckWorst });
}

for (const d of perDeck) {
  console.log(`lint-fit: ${d.file.padEnd(16)} ${String(d.cards).padStart(3)} cards  max eff ${String(d.maxEff).padStart(3)}  band ${d.band}  (widest ${d.worst})`);
}

// --- ratchet baseline: pinned offenders may shrink, never grow or multiply ---
const BASELINE_PATH = 'scripts/lint-fit-baseline.json';
const key = (o) => `${o.file}/${o.id}`;
if (process.argv.includes('--update-baseline')) {
  const pin = Object.fromEntries(offenders.map((o) => [key(o), o.eff]).sort());
  writeFileSync(BASELINE_PATH, JSON.stringify({ ceiling: CEILING, offenders: pin }, null, 2) + '\n');
  console.log(`lint-fit: baseline updated — ${Object.keys(pin).length} offenders pinned (review the diff; pins should only shrink).`);
} else {
  let baseline = {};
  try { baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')).offenders ?? {}; }
  catch { console.error(`lint-fit: baseline unreadable (${BASELINE_PATH}) — run with --update-baseline.`); process.exit(1); }
  const fresh = offenders.filter((o) => !(key(o) in baseline));
  const grown = offenders.filter((o) => key(o) in baseline && o.eff > baseline[key(o)] + 1);
  const fixedIds = Object.keys(baseline).filter((k) => !offenders.some((o) => key(o) === k));
  if (fresh.length || grown.length) {
    console.error('');
    for (const o of fresh.slice(0, 12)) console.error(`lint-fit: NEW OVER ${o.eff} (> ${CEILING}) ${key(o)} — normal ${o.normal}, soft ${o.soft}`);
    for (const o of grown.slice(0, 12)) console.error(`lint-fit: GROWN ${key(o)} ${baseline[key(o)]} -> ${o.eff} (pinned cap)`);
    console.error('');
    console.error('Fix: trim text/speak (or the soften, if soft-bound), or drop the timer.');
    console.error(`If the growth is deliberate, re-pin with: node scripts/lint-fit.mjs --update-baseline`);
    process.exit(1);
  }
  console.log(`lint-fit: ${offenders.length} pinned offenders within baseline (no new, none grown)${fixedIds.length ? ` — ${fixedIds.length} pinned now fit, re-pin to ratchet down: ${fixedIds.slice(0, 4).join(', ')}` : ''}`);
}

const maxEff = Math.max(...perDeck.map((d) => d.maxEff));
console.log(`FIT OK — ${total} cards across ${files.length} decks, max effective length ${maxEff} (ceiling ${CEILING}; offenders pinned in lint-fit-baseline.json, ratchet-shrinking).`);