// Review-merge tool: applies tmp/review/*-reviews.jsonl verdicts to the decks
// through EVERY gate (length, sense, banned clinical words, soften, dupes,
// JSON validity). Dry-run default; --apply to write. Any gate failure on a
// rewrite = skipped + logged + non-zero exit, and NOTHING is written: the
// proposed corpus is built and dupe-checked in memory first (100-more #97 —
// the dupe check used to run after mutation, log DUPE-INTRODUCED, then write
// the decks anyway and exit 0; dry-run never checked at all).
//
// Gates mirror scripts/lint-decks.mjs, the authority: per-deck text caps
// (extreme/mindfuck 260, else 160), speak <= 120, banned clinical words with
// the repair-occupation exception, sense (first-person outside quotes /
// slash constructions). The old anatomy gate is GONE: owner ruling
// 2026-12-04 retired it ("The anatomy rule is stupid") and lint-decks
// removed it; this tool kept rejecting explicit rewrites lint would pass.
//
// fix300 #61: a rewrite is rechecked as a WHOLE CARD through
// lib/content-gates.mjs (hard bans, tag signals, soften escalation,
// together/timebox/speak/love) — spark-001 was once rewritten to
// tie/blindfold/film/vibrator and applied at level 1 with tags [] because
// only the new strings were gated, never the card they produced. A rewrite
// that introduces a new act/dynamic signal must carry rewrite.tags (and
// rewrite.level when the heat changes) explicitly; both are validated
// against the vocabulary and the deck's level band.
//
// Usage: node scripts/apply-reviews.mjs [--apply]
//          [--review-dir DIR] [--decks-dir DIR]   (fixture overrides)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { stripQuotedSpeech } from './lib/strip-quoted-speech.mjs';
import { cardGateErrors, tagSignalsIn, TAG_VOCAB, LEVELS } from './lib/content-gates.mjs';

const APPLY = process.argv.includes('--apply');
const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const DIR = argOf('--review-dir', 'tmp/review');
const DECKS_DIR = argOf('--decks-dir', 'content/decks');
if (!existsSync(DIR)) { console.error(`no ${DIR} — reviewers not done`); process.exit(2); }
if (!existsSync(DECKS_DIR)) { console.error(`no ${DECKS_DIR}`); process.exit(2); }

const DECKS = {};
for (const f of readdirSync(DECKS_DIR).filter(f => f.endsWith('.json'))) {
  DECKS[f.replace('.json', '')] = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8'));
}

// ---- gates (house rules, enforced on every rewrite; mirror lint-decks) ----
const SENSE = [/\bmy\b/i, /^I /, /\s\/\s|\/\s|\s\/|\w\/\w/]; // first-person outside quotes / slash constructions
const REPAIR_OCCUPATION = /repair(s|ing|ed)?\b(?!\s+(tech|shop|man|woman|person|worker|guy|job|van|kit)\b)/i;
const BANNED = [/reconnect\w*/i, REPAIR_OCCUPATION, /heal(ed|ing|s)?\b/i, /communication exercise/i, /emotional intimacy/i, /therap\w*/i];
const STILTED = /^Invite (them|a|an) /;
const TEXT_CAP_BY_DECK = { extreme: 260, mindfuck: 260 };

function gate(deckId, kind, text) {
  const errs = [];
  if (typeof text !== 'string' || text.length === 0) return [`${kind} must be a non-empty string`];
  const limit = kind === 'speak' ? 120 : kind === 'soften' ? 260 : (TEXT_CAP_BY_DECK[deckId] ?? 160);
  if (text.length > limit) errs.push(`len ${text.length}>${limit}`);
  // first-person inside quotes is legal: strip "..." before scanning
  const unquoted = stripQuotedSpeech(text);
  if (kind !== 'speak' && SENSE.some(r => r.test(unquoted))) errs.push('sense');
  if (BANNED.some(r => r.test(text))) errs.push('banned-clinical');
  if (kind === 'text' && STILTED.test(text)) errs.push('stilted');
  if (kind === 'text' && /^[a-z]/.test(text)) errs.push('lowercase-start');
  return errs;
}

const normText = (t) => t.toLowerCase().replace(/\s+/g, ' ').trim();

// collect verdicts (later reviewers win id conflicts; all files scanned)
const verdicts = new Map();
let lines = 0, badparse = 0;
for (const f of readdirSync(DIR).filter(f => f.endsWith('-reviews.jsonl')).sort()) {
  const src = readFileSync(join(DIR, f), 'utf8').split('\n').filter(Boolean);
  for (const l of src) {
    lines++;
    try {
      const v = JSON.parse(l);
      if (v.id && ['keep', 'rewrite', 'retire'].includes(v.verdict)) verdicts.set(v.id, v);
      else badparse++;
    } catch { badparse++; }
  }
}
console.log(`verdict lines: ${lines} (unique ids: ${verdicts.size}, bad: ${badparse})`);

// Build the PROPOSED corpus in memory first. Nothing mutates DECKS until
// every rewrite has passed its gates AND the cross-deck dupe check.
const log = [];
let applied = 0, skipped = 0, retires = 0;
const proposals = new Map(); // card id -> { deckId, card, rewrite }
for (const [id, v] of verdicts) {
  const deckId = id.split('-')[0];
  const deck = DECKS[deckId];
  if (!deck) { log.push(`SKIP ${id}: no such deck`); skipped++; continue; }
  const card = deck.cards.find(c => c.id === id);
  if (!card) { log.push(`SKIP ${id}: not in deck`); skipped++; continue; }

  if (v.verdict === 'retire') {
    retires++;
    log.push(`RETIRE ${id}: ${v.note || ''} (manual review required — not auto-removed)`);
    continue;
  }
  if (v.verdict !== 'rewrite') continue;
  if (!v.rewrite?.text) { log.push(`SKIP ${id}: rewrite verdict without rewrite.text`); skipped++; continue; }

  const errs = [...gate(deckId, 'text', v.rewrite.text)];
  if (v.rewrite.speak !== undefined) for (const e of gate(deckId, 'speak', v.rewrite.speak)) errs.push('speak:' + e);
  if (v.rewrite.soften !== undefined) for (const e of gate(deckId, 'soften', v.rewrite.soften)) errs.push('soften:' + e);
  // dare/challenge must keep a soften
  if ((card.type === 'dare' || card.type === 'challenge') && !card.soften && !v.rewrite.soften) errs.push('would-drop-soften');
  // Whole-card recheck (#61): build the proposed card and gate it, not just
  // the new strings. rewrite.tags / rewrite.level are the explicit path for
  // a rewrite that changes what the card IS; without them, introducing a new
  // act/dynamic signal is a skip, never a silent retag/relevel.
  if (v.rewrite.tags !== undefined) {
    if (!Array.isArray(v.rewrite.tags) || v.rewrite.tags.some((t) => !TAG_VOCAB.has(t))) errs.push('rewrite.tags not in vocabulary');
    else if (new Set(v.rewrite.tags).size !== v.rewrite.tags.length) errs.push('rewrite.tags duplicate');
  }
  if (v.rewrite.level !== undefined && !LEVELS[deckId]?.includes(v.rewrite.level)) {
    errs.push(`rewrite.level ${v.rewrite.level} outside ${deckId} band ${LEVELS[deckId]}`);
  }
  const proposed = { ...card, text: v.rewrite.text };
  if (v.rewrite.speak !== undefined) proposed.speak = v.rewrite.speak;
  if (v.rewrite.soften !== undefined) proposed.soften = v.rewrite.soften;
  if (v.rewrite.tags !== undefined) proposed.tags = v.rewrite.tags;
  if (v.rewrite.level !== undefined) proposed.level = v.rewrite.level;
  const beforeSignals = new Set([...tagSignalsIn(card.text), ...(card.tags || [])]);
  const newSignals = tagSignalsIn(proposed.text).filter((t) => !beforeSignals.has(t));
  if (newSignals.length && v.rewrite.tags === undefined) {
    errs.push(`introduces ${newSignals.join(',')} without rewrite.tags (retag/relevel explicitly)`);
  }
  for (const e of cardGateErrors(proposed, deckId)) errs.push(e);
  if (errs.length) { log.push(`SKIP ${id}: gate(${errs.join(',')})`); skipped++; continue; }

  proposals.set(id, { deckId, card, rewrite: v.rewrite });
}

// Cross-deck dupe check on the PROPOSED texts, in dry-run and apply alike.
// A rewrite that collides with any other card's proposed (or untouched)
// text is a gate failure: it is dropped, counted skipped, and the run
// exits non-zero — it is never written.
const proposedTextOf = (card) => proposals.get(card.id)?.rewrite.text ?? card.text;
const textOwners = new Map(); // normalized proposed text -> [card ids]
for (const deck of Object.values(DECKS)) for (const c of deck.cards) {
  const k = normText(proposedTextOf(c));
  if (!textOwners.has(k)) textOwners.set(k, []);
  textOwners.get(k).push(c.id);
}
for (const [id, p] of [...proposals]) {
  const others = (textOwners.get(normText(p.rewrite.text)) ?? []).filter((x) => x !== id);
  if (others.length) {
    log.push(`DUPE ${id}: rewrite duplicates ${others.join(', ')} — not applied`);
    proposals.delete(id);
    skipped++;
  }
}

const dirtyDecks = new Set();
for (const [id, p] of proposals) {
  applied++;
  log.push(`APPLY ${id}: ${p.card.text.slice(0, 50)} => ${p.rewrite.text.slice(0, 50)}`);
  if (APPLY) {
    p.card.text = p.rewrite.text;
    if (p.rewrite.speak !== undefined) p.card.speak = p.rewrite.speak;
    if (p.rewrite.soften !== undefined) p.card.soften = p.rewrite.soften;
    if (p.rewrite.tags !== undefined) p.card.tags = p.rewrite.tags;
    if (p.rewrite.level !== undefined) p.card.level = p.rewrite.level;
    dirtyDecks.add(p.deckId);
  }
}

// Fail-closed: any skipped verdict or unparseable line means the review
// batch did not fully land — write nothing, exit non-zero, in both modes.
const failed = skipped > 0 || badparse > 0;
if (APPLY && !failed) {
  for (const deckId of dirtyDecks) {
    writeFileSync(join(DECKS_DIR, `${deckId}.json`), JSON.stringify(DECKS[deckId], null, 2) + '\n');
  }
} else if (APPLY && failed) {
  log.push('NOT WRITTEN: gate failures present — fix the verdicts and re-run');
}

console.log(`\napplied: ${applied}  skipped(gate): ${skipped}  retire-flagged: ${retires}  mode: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);
log.slice(0, 60).forEach(l => console.log(l));
if (log.length > 60) console.log(`... and ${log.length - 60} more`);
process.exit(failed ? 1 : 0);
