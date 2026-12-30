/**
 * Art-registry contract (next-50 C8/E8): counts quoted anywhere come from the
 * generated registry, never hand-derived.
 *
 * Shrink guard (100-more #96): art-local/ + corpus are gitignored dev-box
 * inputs; regenerating in a checkout without them used to overwrite the
 * committed 1609 staged ids with [] and exit 0. The generator now refuses
 * a staged/corpus shrink (file untouched) unless --allow-shrink is passed.
 * These checks run the generator in fixture cwds — never in-place, so the
 * suite cannot clobber the committed registry from a bare checkout.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const SCRIPT = path.resolve(import.meta.dirname, '../scripts/build-art-registry.mjs');
const runIn = (cwd, args = []) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });

// ---- committed registry invariants (read-only) ----
const reg = JSON.parse(readFileSync('docs/art-registry.json', 'utf8'));
const deckSum = Object.values(reg.decks).reduce((n, d) => n + d.cards, 0);
ok('per-deck counts sum to the recorded total', deckSum === reg.totals.cards, `${deckSum} vs ${reg.totals.cards}`);
ok('every deck count matches its id list', Object.values(reg.decks).every((d) => d.cards === d.ids.length));
ok('totals.staged equals staged list length', reg.totals.staged === reg.staged.length);
ok('totals.corpus equals corpus list length', reg.totals.corpus === reg.corpus.length);
const allIds = new Set(Object.values(reg.decks).flatMap((d) => d.ids));
// art filenames use short ids (EXA-001); extreme deck records prefix them (extreme-EXA-001)
const short = (id) => id.replace(/^extreme-/, '');
const shortIds = new Set([...allIds].map(short));
ok('staged ids are a subset of deck ids (short form)', reg.staged.every((id) => shortIds.has(id)), reg.totals.stagedNotInDecks.join(','));
ok('staged ids are unique and sorted', new Set(reg.staged).size === reg.staged.length && JSON.stringify(reg.staged) === JSON.stringify([...reg.staged].sort()));
ok('corpus ids are deck ids too (short form)', reg.corpus.every((id) => shortIds.has(id)), (reg.totals.corpusNotInDecks || []).slice(0, 5).join(','));

// ---- generator fixtures ----
function fixture({ priorStaged = [], priorCorpus = [], artFiles = [], corpusFiles = null } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'art-registry-'));
  mkdirSync(path.join(root, 'content/decks'), { recursive: true });
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  writeFileSync(path.join(root, 'content/decks/spark.json'), JSON.stringify({
    id: 'spark', adult: false, cards: [{ id: 'spark-001' }, { id: 'spark-002' }, { id: 'spark-003' }],
  }));
  writeFileSync(path.join(root, 'docs/art-registry.json'), JSON.stringify({
    totals: { staged: priorStaged.length, corpus: priorCorpus.length },
    staged: priorStaged, corpus: priorCorpus,
  }));
  if (artFiles.length) {
    mkdirSync(path.join(root, 'art-local'), { recursive: true });
    for (const f of artFiles) writeFileSync(path.join(root, 'art-local', f), 'x');
  }
  let env = {};
  if (corpusFiles) {
    const corpus = path.join(root, 'corpus');
    mkdirSync(corpus, { recursive: true });
    for (const f of corpusFiles) writeFileSync(path.join(corpus, f), 'x');
    env = { ART_CORPUS_SRC: corpus };
  }
  return { root, env };
}
const runFixture = (fx, args = []) => spawnSync(process.execPath, [SCRIPT, ...args], {
  cwd: fx.root, encoding: 'utf8', env: { ...process.env, ART_CORPUS_SRC: path.join(fx.root, 'no-corpus'), ...fx.env },
});

// Absent art-local/corpus + non-empty prior registry: refuse, file untouched.
{
  const fx = fixture({ priorStaged: ['spark-001', 'spark-002'], priorCorpus: ['spark-001', 'spark-002'] });
  try {
    const before = readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8');
    const r = runFixture(fx);
    ok('absent inputs: generator refuses to shrink staged to 0', r.status === 1, `status=${r.status} ${r.stderr}`);
    ok('absent inputs: refusal names the shrink', /REFUSING to shrink/.test(r.stderr || ''), r.stderr);
    ok('absent inputs: registry file untouched', readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8') === before);
    const forced = runFixture(fx, ['--allow-shrink']);
    ok('--allow-shrink writes deliberately', forced.status === 0
      && JSON.parse(readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8')).totals.staged === 0,
    `status=${forced.status} ${forced.stderr}`);
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}

// Present inputs, growth: writes, deterministic on re-run.
{
  const fx = fixture({
    priorStaged: ['spark-001'], priorCorpus: ['spark-001'],
    artFiles: ['spark-001.webp', 'spark-002.webp'], corpusFiles: ['spark-001.png', 'spark-002.png'],
  });
  try {
    const r = runFixture(fx);
    ok('present inputs: generator exits 0', r.status === 0, r.stderr);
    const out = JSON.parse(readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8'));
    ok('present inputs: staged/corpus regenerated from disk', out.totals.staged === 2 && out.totals.corpus === 2, JSON.stringify(out.totals));
    const before = readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8');
    runFixture(fx);
    ok('registry is deterministic (regeneration is byte-stable)',
      readFileSync(path.join(fx.root, 'docs/art-registry.json'), 'utf8') === before);
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}

// Corpus-only shrink (staged fine, corpus src absent) also refuses.
{
  const fx = fixture({
    priorStaged: ['spark-001'], priorCorpus: ['spark-001', 'spark-002'],
    artFiles: ['spark-001.webp', 'spark-002.webp'],
  });
  try {
    const r = runFixture(fx);
    ok('corpus-only shrink refuses', r.status === 1 && /corpus 2 -> 0/.test(r.stderr || ''), `status=${r.status} ${r.stderr}`);
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}

ok('committed registry still exists after suite', existsSync('docs/art-registry.json'));
console.log(failed ? `\nART REGISTRY FAIL (${failed})` : '\nART REGISTRY PASS');
process.exit(failed ? 1 : 0);
