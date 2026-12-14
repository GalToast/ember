/**
 * Would a rule-based `type` derivation work for the extreme drop?
 *
 * The deck schema requires type in {truth,dare,challenge,ice,topic}, the drop supplies none, and the
 * choice was between deriving types mechanically or having the writing lane add a field to 600 cards.
 * This measures how well the mechanical option would actually do, so the decision is made on evidence
 * instead of optimism.
 *
 * It reports ONLY aggregate counts and first-word frequencies — never card text.
 *
 * Usage: node scripts/analyze-extreme-typing.mjs [--file PATH]
 */
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const file = argOf('--file', 'C:/tmp/ember-extreme-600.md');

const IMPERATIVE_VERBS = new Set(
  `take kiss tell touch lick suck tease use ask whisper hold kneel bend lie sit stand rub stroke press slide
   guide let make keep try put pull push move trace bite scratch tie blindfold watch show describe name count
   edge stop go come give deny beg spread open close turn flip swap trade choose pick alternate wear remove
   undress strip taste smell breathe moan say repeat write send film text message wait slow speed circle hover
   grind rock ride mount climb wrap lift lower raise pinch squeeze slap tap drag brush follow lead copy mirror
   guess confess admit reveal`.split(/\s+/),
);
const WH = /^(who|what|when|where|which|why|how|do|does|did|can|could|would|will|should|are|is|was|were|have|has)\b/i;

export function classifyType(text) {
  const s = String(text ?? '').trim().replace(/^"|"$/g, '').trim();
  if (!s) return 'ambiguous';
  if (s.endsWith('?')) return 'question';
  const first = (/^([A-Za-z]+)/.exec(s) ?? [])[1]?.toLowerCase() ?? '';
  if (IMPERATIVE_VERBS.has(first)) return 'imperative';
  if (WH.test(s)) return 'question';
  return 'ambiguous';
}

function parseCards(src) {
  const cards = [];
  let cur = null;
  for (const ln of src.split('\n')) {
    const h = /^###\s+(\S+)\s*$/.exec(ln);
    if (h) {
      cur = { id: h[1], text: '' };
      cards.push(cur);
      continue;
    }
    if (cur === null) continue;
    if (ln.startsWith('# ')) {
      cur = null;
      continue;
    }
    const b = /^-\s*([^:]{1,40}):\s*(.*)$/.exec(ln);
    if (b && b[1].trim().toLowerCase() === 'card') cur.text = b[2].trim();
  }
  return cards;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (!existsSync(file)) {
    console.error(`analyze-extreme-typing: no such file ${file}`);
    process.exit(1);
  }
  const cards = parseCards(readFileSync(file, 'utf8'));
  const counts = { imperative: 0, question: 0, ambiguous: 0 };
  const firsts = new Map();
  for (const c of cards) {
    counts[classifyType(c.text)]++;
    const w = (/^([A-Za-z]+)/.exec(c.text.trim().replace(/^"|"$/g, '')) ?? [])[1];
    if (w) firsts.set(w.toLowerCase(), (firsts.get(w.toLowerCase()) ?? 0) + 1);
  }
  const total = cards.length || 1;
  console.log(`rule-based typing over ${cards.length} cards (${file}):`);
  for (const k of ['imperative', 'question', 'ambiguous']) {
    console.log(`  ${k.padEnd(11)} ${String(counts[k]).padStart(4)}  ${((100 * counts[k]) / total).toFixed(1)}%`);
  }
  const decision = counts.ambiguous / total;
  console.log(`\nverdict: ${decision > 0.2 ? 'NOT VIABLE' : 'viable'} — ${(decision * 100).toFixed(1)}% of prompts would need a human decision`);
  console.log('top first words (aggregate, no text):');
  for (const [w, n] of [...firsts].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
    console.log(`  ${IMPERATIVE_VERBS.has(w) ? 'VERB' : '    '} ${w.padEnd(12)} ${n}`);
  }
}
