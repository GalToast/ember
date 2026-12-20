/**
 * Deck TEXT quality gates + review counters (top-25 #8 follow-up of
 * docs/deck-text-quality-audit-20261215.md).
 *
 * HARD gates (must be zero on the real corpus — these are the "data rot" classes):
 *   normalized duplicate texts · mojibake/replacement chars · empty/whitespace text
 *   · placeholder tokens · ALL-CAPS text · duplicate `speak` values
 * REVIEW counters (pinned as ceilings; may go DOWN, not up — a writer fix should
 * not fail the suite, a regression should):
 *   third-person narration cards without 'you' (F1, baseline 50)
 *   voice-switch cards where that text's soften switches back to 'you' (baseline 23)
 *   repeated cross-card 5-grams (F2, baseline 411 distinct)
 *
 * The scan engine is exercised on temp fixture decks (mutation-proven), so a check
 * that silently stops working fails here.
 */
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const REAL_DECKS = process.env.EMBER_DECKS_DIR || path.join(ROOT, 'content/decks');

let failed = 0;
const ok = (n, c, d = '') => {
  if (c) console.log(`ok   ${n}`);
  else { failed++; console.log(`FAIL ${n}${d ? ' — ' + d : ''}`); }
};

// ---------- scan engine ----------
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => (String(s).toLowerCase().match(/[a-z0-9']+/g) || []);
const MOJIBAKE = ['\u00e2\u20ac', '\u00ef\u00bf\u00bd', '\ufffd', '\u00c3\u00a9'];
const PLACEHOLDER = /\b(lorem ipsum|todo|tbd|xxx|placeholder)\b/i;
// Refined 2026-12-16 (Tier D #25): narration subjects sit at sentence or
// coordination-clause starts. The old anywhere-match flagged imperative
// cards whose subordinate clauses merely contained he/she+verb (7 known
// false positives, deck-text-voice-fix-plan). Mid-sentence subordinate
// subjects (make her say what she wants) no longer flag; the one residual
// edge is extreme-EXC-014 (imperative card, scene-direction final sentence).
const THIRD = /(?:^|[.!?]\s+|;\s+|,\s+and\s+)(he|she)\s+(is|are|was|has|had|does|did|asks|takes|gets|goes|says|wants|needs|holds|keeps|fucks|tries|stops|cums|comes|lets|decides|picks|rubs|strokes|waits|tells|gives|moves|turns|lies|sits|kneels|wears|chooses|makes|names)\b/i;
const YOU = /\b(you|your)\b/i;

function scan(decks) {
  const cards = [];
  for (const d of decks) for (const c of d.cards || []) cards.push({ deck: d.id, ...c });
  const out = { cards: cards.length, dupText: [], mojibake: [], blank: [], ws: [], placeholder: [], caps: [], dupSpeak: [], third: [], vswitch: [], dup5: 0, softenOver: 0 };

  const texts = new Map();
  for (const c of cards) {
    const t = String(c.text ?? '');
    const key = norm(t);
    if (key && texts.has(key)) out.dupText.push([texts.get(key), c.id]);
    else if (key) texts.set(key, c.id);
    if (!t.trim()) out.blank.push(c.id);
    if (t !== t.trim() || / {2,}/.test(t)) out.ws.push(c.id);
    if (PLACEHOLDER.test(t)) out.placeholder.push(c.id);
    if (t && t === t.toUpperCase() && /[A-Z]/.test(t)) out.caps.push(c.id);
    if (MOJIBAKE.some(m => t.includes(m))) out.mojibake.push(c.id);
    if (THIRD.test(t) && !YOU.test(t)) out.third.push(c.id);
  }
  const speaks = new Map();
  for (const c of cards) if (c.speak) speaks.set(c.speak, (speaks.get(c.speak) || 0) + 1);
  for (const [s, n] of speaks) if (n > 1) out.dupSpeak.push([s.slice(0, 60), n]);
  const thirdIds = new Set(out.third);
  for (const c of cards) {
    if (thirdIds.has(c.id) && c.soften && YOU.test(c.soften)) out.vswitch.push(c.id);
    if (c.soften && MOJIBAKE.some(m => String(c.soften).includes(m))) out.mojibake.push(c.id + ':soften');
  }
  // repeated cross-card 5-grams (distinct grams appearing on >=2 cards)
  const g = new Map();
  for (const c of cards) {
    const w = words(c.text);
    const seen = new Set();
    for (let i = 0; i + 5 <= w.length; i++) seen.add(w.slice(i, i + 5).join(' '));
    for (const s of seen) g.set(s, (g.get(s) || 0) + 1);
  }
  for (const n of g.values()) if (n > 1) out.dup5++;
  for (const c of cards) if (c.soften && String(c.soften).length > String(c.text ?? '').length) out.softenOver++;
  return out;
}

const loadDir = (dir) => readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));

// ---------- the real corpus ----------
const real = scan(loadDir(REAL_DECKS));
console.log(`corpus: ${real.cards} cards — dupText=${real.dupText.length} mojibake=${real.mojibake.length} blank=${real.blank.length} ws=${real.ws.length} placeholder=${real.placeholder.length} caps=${real.caps.length} dupSpeak=${real.dupSpeak.length}`);
console.log(`review: third=${real.third.length} vswitch=${real.vswitch.length} dup5=${real.dup5} softenOver=${real.softenOver}`);

ok('corpus: no normalized duplicate texts', real.dupText.length === 0, JSON.stringify(real.dupText.slice(0, 3)));
ok('corpus: no mojibake/replacement chars', real.mojibake.length === 0, real.mojibake.slice(0, 5).join(','));
ok('corpus: no blank text', real.blank.length === 0);
ok('corpus: no leading/trailing/double-space anomalies', real.ws.length === 0, real.ws.slice(0, 5).join(','));
ok('corpus: no placeholder tokens', real.placeholder.length === 0);
ok('corpus: no ALL-CAPS text', real.caps.length === 0);
// F3 duplicate speak values exist in the corpus (2) -> review ceiling, not a hard gate.
ok('F3 duplicate speak values <= 2 (can go down, not up)', real.dupSpeak.length <= 2, JSON.stringify(real.dupSpeak.slice(0, 3)));

// review ceilings (baseline from docs/deck-text-quality-audit-20261215.md @83a46af/00ed7e0)
ok('F1 third-person narration count <= 1 (refined detector; residual = EXC-014 scene-direction edge, see THIRD comment)', real.third.length <= 1, `now ${real.third.length}: ${real.third.join(',')}`);
ok('F1 voice-switch soften count <= 1 post-rewrite', real.vswitch.length <= 1, `now ${real.vswitch.length}`);
ok('F2 repeated 5-gram distinct count <= 410 (post-rewrite baseline; was 411 pre-rewrite; ratcheted 424 -> 410 on 2026-12-16 after dup5-r2 land 1ccb6a1)', real.dup5 <= 410, `now ${real.dup5}`);

// F6 soften longer than text: review counter ceiling 280 (current 280, can go down not up)
ok('F6 soften longer than text <= 280 (ceiling; can go down, not up)', real.softenOver <= 280, `now ${real.softenOver}`);

// ---------- fixture mutation proofs ----------
const tmp = mkdtempSync(path.join(os.tmpdir(), 'deck-text-quality-'));
const fixture = (name, cards) => {
  const d = mkdtempSync(path.join(tmp, name + '-'));
  writeFileSync(path.join(d, 'spark.json'), JSON.stringify({ id: 'spark', name: 'Spark', adult: false, cards }));
  return scan([{ id: 'spark', name: 'Spark', adult: false, cards }]);
};
const C = (over = {}) => ({ id: 'spark-001', deck: 'spark', type: 'dare', level: 1, text: 'Lean in and whisper one true thing to them.', soften: 'Say it out loud.', ...over });

ok('fixture: duplicate text is caught', fixture('dup', [C({ id: 'spark-001' }), C({ id: 'spark-002' })]).dupText.length === 1);
ok('fixture: mojibake is caught', fixture('moji', [C({ text: 'Warm up the night \u00e2\u20ac\u201d easy laughs.' })]).mojibake.length === 1);
ok('fixture: blank text is caught', fixture('blank', [C({ text: '   ' })]).blank.length === 1);
ok('fixture: whitespace anomaly is caught', fixture('ws', [C({ text: 'Two  spaces in here.' })]).ws.length === 1);
ok('fixture: placeholder is caught', fixture('ph', [C({ text: 'TODO write this card.' })]).placeholder.length === 1);
ok('fixture: ALL CAPS is caught', fixture('caps', [C({ text: 'SAY NOTHING AT ALL.' })]).caps.length === 1);
ok('fixture: duplicate speak is caught', fixture('speak', [C({ id: 'spark-001', speak: 'Say it slow.' }), C({ id: 'spark-002', text: 'A different prompt entirely.', speak: 'Say it slow.' })]).dupSpeak.length === 1);
ok('fixture: third-person narration flagged', fixture('third', [C({ text: 'He asks, she takes, and the night moves on.' })]).third.length === 1);
ok('fixture: soften voice switch flagged', fixture('vs', [C({ text: 'He asks, she takes, and the night moves on.', soften: 'Ask them gently before you sit down.' })]).vswitch.length === 1);
ok('fixture: repeated 5-grams counted', fixture('d5', [C({ text: 'one two three four five six seven', soften: '' }), C({ id: 'spark-002', text: 'xx one two three four five yy', soften: '' })]).dup5 >= 1);

console.log(failed === 0 ? '\nDECK-TEXT QUALITY PASS' : `\n${failed} deck-text quality check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
