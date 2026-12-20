/**
 * Count-registry unit checks (top-25 #16): buildRegistry over temp fixtures —
 * deck totals, art_spec coverage, suite counts, art-registry absorption.
 * Run: node --experimental-strip-types --no-warnings tests/count-registry.test.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildRegistry } from '../scripts/count-registry.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const root = mkdtempSync(path.join(tmpdir(), 'counts-'));
const main = mkdtempSync(path.join(tmpdir(), 'counts-main-'));
try {
  mkdirSync(path.join(root, 'content/decks'), { recursive: true });
  mkdirSync(path.join(root, 'tests/net'), { recursive: true });
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  mkdirSync(path.join(main, 'art-local'), { recursive: true });

  writeFileSync(path.join(root, 'content/decks/extreme.json'), JSON.stringify({
    id: 'extreme', adult: true,
    cards: [
      { id: 'extreme-EXA-001', art_spec: 'svg a' },
      { id: 'extreme-EXA-002', art_spec: 'svg b' },
      { id: 'extreme-EXA-003' },
    ],
  }));
  writeFileSync(path.join(root, 'content/decks/spark.json'), JSON.stringify({
    id: 'spark', adult: false, cards: [{ id: 'spark-001' }, { id: 'spark-002' }],
  }));
  for (const f of ['EXA-001.webp', 'EXA-002.webp', 'EXB-001.webp']) {
    writeFileSync(path.join(main, 'art-local', f), 'x');
  }
  // committed art-registry (regen target is absent in the fixture root, so
  // absorption must read this file)
  writeFileSync(path.join(root, 'docs/art-registry.json'), JSON.stringify({
    generatedFrom: { commit: 'fixture' },
    totals: { cards: 5, staged: 2, corpus: 3 },
    staged: ['EXA-001', 'EXA-002'],
  }));
  writeFileSync(path.join(root, 'tests/a.journey.mjs'), '');
  writeFileSync(path.join(root, 'tests/b.journey.mjs'), '');
  writeFileSync(path.join(root, 'tests/he.test.mjs'), '');
  writeFileSync(path.join(root, 'tests/net/room.test.mjs'), '');
  writeFileSync(path.join(root, 'tests/net/two-phones.journey.mjs'), '');

  const reg = buildRegistry(root, main);
  ok('deck totals summed', reg.decks.total === 5, JSON.stringify(reg.decks));
  ok('per-deck counts + adult flags', reg.decks.byDeck.extreme.cards === 3 && reg.decks.byDeck.extreme.adult === true && reg.decks.byDeck.spark.cards === 2);
  ok('extreme art_spec coverage counted', reg.decks.extremeArtSpec === 2, String(reg.decks.extremeArtSpec));
  ok('art listing counted with prefixes', reg.artStaged.webp === 3 && reg.artStaged.byPrefix.EXA === 2 && reg.artStaged.byPrefix.EXB === 1, JSON.stringify(reg.artStaged));
  ok('art-registry absorbed as art source', reg.artStaged.registry?.totals?.staged === 2 && reg.artStaged.registry?.stagedCards === 2, JSON.stringify(reg.artStaged.registry));
  ok('suite counts by kind', reg.tests.journey === 2 && reg.tests.unit === 1 && reg.tests.net === 1 && reg.tests.netJourney === 1, JSON.stringify(reg.tests));
  ok('net journeys counted separately from root journeys', reg.tests.journey === 2 && reg.tests.netJourney === 1, JSON.stringify(reg.tests));
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(main, { recursive: true, force: true });
}

console.log(fails.length === 0 ? `\nCOUNT REGISTRY PASS (${pass} checks)` : `\nCOUNT REGISTRY FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
