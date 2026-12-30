/**
 * Lane H slice of the 100-more audit (2026-12-30): #97 apply-reviews dupe
 * gate, #98 mirror watched/watching tags, #99 act-tag false positives,
 * #100 deck-plate SVG transforms, overflow lint-decks cross-deck duplicate
 * text + schema violations. Corpus assertions + fixture spawns so none of
 * these can silently regress.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};

const cards = [];
for (const f of readdirSync(path.join(ROOT, 'content/decks')).filter((x) => x.endsWith('.json'))) {
  cards.push(...JSON.parse(readFileSync(path.join(ROOT, 'content/decks', f), 'utf8')).cards);
}
const byId = new Map(cards.map((c) => [c.id, c]));
const has = (id, tag) => (byId.get(id)?.tags || []).includes(tag);

// ---- #98: genuine mirror-viewing cards carry BOTH watched and watching ----
// (strike either dynamic and the card must go). Incidental/metaphor mirrors
// (fog writing, count written on glass, mirrored pattern) stay untagged.
const MIRROR_BOTH = [
  'mindfuck-011', 'mindfuck-024', 'mindfuck-055', 'mindfuck-317', 'mindfuck-362',
  'inferno-085', 'inferno-165',
  'extreme-EXA-018', 'extreme-EXB-026', 'extreme-EXB-045', 'extreme-EXD-010',
  'extreme-EXF-004', 'extreme-EXF-027', 'extreme-EXH-011', 'extreme-EXH-030', 'extreme-EXK-012',
  'curious-083', 'curious-132',
  'afterdark-027', 'afterdark-034', 'afterdark-046', 'afterdark-057', 'afterdark-064', 'afterdark-112',
];
ok('#98 mirror-viewing cards carry watched+watching',
  MIRROR_BOTH.every((id) => has(id, 'watched') && has(id, 'watching')),
  MIRROR_BOTH.filter((id) => !(has(id, 'watched') && has(id, 'watching'))).join(','));
ok('#98 imitation mirror cards carry watching',
  has('spark-034', 'watching') && has('afterdark-115', 'watching'));
ok('#98 incidental mirrors carry neither',
  ['mindfuck-340', 'extreme-EXE-027', 'extreme-EXL-038']
    .every((id) => !has(id, 'watched') && !has(id, 'watching')));

// ---- #99: act-tag false positives removed ----
const FEET_ACTORS = [6, 16, 18, 22, 23, 29, 30, 37, 40, 50]
  .map((n) => `extreme-EXG-${String(n).padStart(3, '0')}`);
ok('#99 feet-as-actor EXG cards are not hands-mouth-only',
  FEET_ACTORS.every((id) => !has(id, 'hands-mouth-only')),
  FEET_ACTORS.filter((id) => has(id, 'hands-mouth-only')).join(','));
ok('#99 EXA-045 is not anal (holding + description only)', !has('extreme-EXA-045', 'anal'));
ok('#99 EXB-031 is not toys (hands + counting only)', !has('extreme-EXB-031', 'toys'));

// ---- #100: deck-plate SVGs carry evaluated numeric transforms ----
{
  const dir = path.join(ROOT, 'public/deck-faces');
  const svgs = readdirSync(dir).filter((f) => f.endsWith('.svg'));
  const SCALE = { 2: '0.80', 6: '1.0', 9: '1.24' };
  let bad = [];
  for (const f of svgs) {
    const s = readFileSync(path.join(dir, f), 'utf8');
    if (/\[HEAT\]|scale\(\{/.test(s)) bad.push(`${f}: unevaluated transform`);
    const heat = f.match(/-h(\d)\.svg$/)?.[1];
    if (heat && SCALE[heat] && !s.includes(`scale(${SCALE[heat]})`)) {
      bad.push(`${f}: missing scale(${SCALE[heat]})`);
    }
  }
  ok('#100 all deck-face SVGs have evaluated scale transforms', bad.length === 0, bad.join('; '));
}

// ---- overflow lint-decks: cross-deck dup + bogus schema fields fail ----
function lintFixture(decks) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-decks-200-'));
  try {
    for (const [name, deck] of Object.entries(decks)) {
      writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(deck));
    }
    try {
      const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/lint-decks.mjs')], {
        cwd: ROOT, env: { ...process.env, EMBER_DECKS_DIR: dir }, encoding: 'utf8', stdio: 'pipe',
      });
      return { code: 0, out };
    } catch (e) {
      return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const card = (id, deck, text, extra = {}) => ({
  id, deck, type: 'truth', level: deck === 'spark' ? 1 : 2, text, love: 'words', tags: [], ...extra,
});
{
  const r = lintFixture({
    spark: { id: 'spark', name: 'Spark', adult: false, cards: [card('spark-001', 'spark', 'Same words here.')] },
    closer: { id: 'closer', name: 'Closer', adult: false, cards: [card('closer-001', 'closer', 'same   words here.')] },
  });
  ok('lint-decks fails cross-deck duplicate text', r.code === 1 && r.out.includes('duplicate text'), r.out.slice(0, 300));
}
{
  const r = lintFixture({
    spark: {
      id: 'spark', name: 'Spark', adult: false, bogusDeckField: 1,
      cards: [card('spark-001', 'spark', 'A fine card.', { bogusCardField: true })],
    },
  });
  ok('lint-decks fails unknown deck/card fields',
    r.code === 1 && r.out.includes('unknown deck field') && r.out.includes('unknown card field'), r.out.slice(0, 300));
}
{
  const r = lintFixture({
    spark: {
      id: 'spark', name: 'Spark', adult: false,
      cards: [card('spark-001', 'closer', 'Wrong deck field.', { together: 'yes', tags: ['not-a-tag'] })],
    },
  });
  ok('lint-decks fails card.deck mismatch + together type + unknown tag',
    r.code === 1 && r.out.includes('card.deck') && r.out.includes('together must be boolean')
      && r.out.includes('16-tag vocabulary'), r.out.slice(0, 300));
}
{
  const r = lintFixture({
    spark: { id: 'spark', name: 'Spark', blurb: 'Warm.', adult: false, cards: [card('spark-001', 'spark', 'A fine card.')] },
  });
  ok('lint-decks passes a clean fixture deck', r.code === 0, r.out.slice(0, 300));
}

// ---- #97 apply-reviews: dupe rewrite never writes, dry-run included ----
function reviewFixture(verdicts) {
  const root = mkdtempSync(path.join(tmpdir(), 'apply-reviews-200-'));
  const decksDir = path.join(root, 'decks');
  const reviewDir = path.join(root, 'review');
  mkdirSync(decksDir, { recursive: true });
  mkdirSync(reviewDir, { recursive: true });
  const deck = {
    id: 'spark', name: 'Spark', adult: false,
    cards: [
      { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'First card text.', love: 'words' },
      { id: 'spark-002', deck: 'spark', type: 'truth', level: 1, text: 'Second card text.', love: 'words' },
    ],
  };
  writeFileSync(path.join(decksDir, 'spark.json'), JSON.stringify(deck, null, 2) + '\n');
  writeFileSync(path.join(reviewDir, 'a-reviews.jsonl'),
    verdicts.map((v) => JSON.stringify(v)).join('\n') + '\n');
  const run = (args = []) => {
    try {
      const out = execFileSync(process.execPath,
        [path.join(ROOT, 'scripts/apply-reviews.mjs'), '--review-dir', reviewDir, '--decks-dir', decksDir, ...args],
        { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
      return { code: 0, out };
    } catch (e) { return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` }; }
  };
  const readDeck = () => JSON.parse(readFileSync(path.join(decksDir, 'spark.json'), 'utf8'));
  return { root, run, readDeck };
}
{
  const fx = reviewFixture([{ id: 'spark-001', verdict: 'rewrite', rewrite: { text: 'Second card text.' } }]);
  try {
    const dry = fx.run();
    ok('#97 dry-run dupe rewrite fails', dry.code === 1 && dry.out.includes('DUPE'), dry.out.slice(0, 300));
    const applied = fx.run(['--apply']);
    ok('#97 apply dupe rewrite exits non-zero', applied.code === 1, applied.out.slice(0, 300));
    ok('#97 dupe rewrite is NOT written', fx.readDeck().cards[0].text === 'First card text.');
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}
{
  const fx = reviewFixture([{ id: 'spark-001', verdict: 'rewrite', rewrite: { text: 'A fresh first card.' } }]);
  try {
    const dry = fx.run();
    ok('#97 clean dry-run passes and writes nothing',
      dry.code === 0 && fx.readDeck().cards[0].text === 'First card text.', dry.out.slice(0, 300));
    const applied = fx.run(['--apply']);
    ok('#97 clean apply writes', applied.code === 0 && fx.readDeck().cards[0].text === 'A fresh first card.',
      applied.out.slice(0, 300));
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}
{
  // Stale-gate regression: explicit anatomy wording is legal since the
  // 2026-12-04 owner ruling; the old apply-reviews anatomy gate rejected it.
  const fx = reviewFixture([{ id: 'spark-001', verdict: 'rewrite', rewrite: { text: 'Name what the cock does next, out loud.' } }]);
  try {
    const dry = fx.run();
    ok('#97 anatomy wording no longer gate-rejected', dry.code === 0, dry.out.slice(0, 300));
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}

console.log(failed === 0 ? '\nCONTENT-GATES-200 PASS' : `\n${failed} content-gates-200 check(s) FAILED`);
process.exit(failed ? 1 : 0);
