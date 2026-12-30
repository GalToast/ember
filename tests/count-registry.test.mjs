/**
 * Count-registry unit checks (top-25 #16): buildRegistry over temp fixtures —
 * deck totals, art_spec coverage, suite counts, art-registry absorption.
 * Run: node --experimental-strip-types --no-warnings tests/count-registry.test.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildRegistry, artConsistencyIssues, countsArtRegistryIssues } from '../scripts/count-registry.mjs';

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
  ok('art consistency catches linked-worktree mismatch', artConsistencyIssues(reg).length >= 1, JSON.stringify(reg.artStaged));
  ok('art consistency accepts aligned fields', artConsistencyIssues({ artStaged: { present: true, webp: 2, byPrefix: { EXA: 2 }, registry: { stagedCards: 2, totals: { staged: 2 } } } }).length === 0);
  ok('art consistency accepts listing fallback without registry totals', artConsistencyIssues({ artStaged: { present: true, webp: 1, byPrefix: { EXA: 1 }, registry: { source: 'art-local listing (registry absent)', present: true, webp: 1 } } }).length === 0);
  ok('art consistency still catches listing fallback prefix mismatch', artConsistencyIssues({ artStaged: { present: true, webp: 2, byPrefix: { EXA: 1 }, registry: { source: 'art-local listing (registry absent)', present: true, webp: 2 } } }).length === 1);
  ok('art consistency skips absent art source', artConsistencyIssues({ artStaged: { present: false, webp: 0, byPrefix: {}, registry: { stagedCards: 900, totals: { staged: 900 } } } }).length === 0);
  ok('art consistency flags present art with missing registry', artConsistencyIssues({ artStaged: { present: true, webp: 1, byPrefix: { EXA: 1 }, registry: null } }).length === 1);
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(main, { recursive: true, force: true });
}

// Overflow: committed counts absorbed art must match docs/art-registry.json.
// The 1415-vs-1609 stale section was internally consistent and passed.
{
  const artRegistry = {
    generatedFrom: { commit: 'abc1234', corpusSrc: 'C:/tmp/x' },
    totals: { cards: 1820, staged: 1609, resolvable: 1609, corpus: 1610 },
    staged: Array.from({ length: 1609 }, (_, i) => `spark-${i}`),
  };
  const stale = {
    decks: { total: 1820 },
    artStaged: { present: true, webp: 1415, byPrefix: { spark: 1415 }, registry: {
      source: 'docs/art-registry.json (scripts/build-art-registry.mjs)',
      generatedFrom: { commit: '76e7ea5', corpusSrc: 'C:/tmp/x' },
      totals: { cards: 1820, staged: 1415, resolvable: 1415, corpus: 1415 },
      stagedCards: 1415,
    } },
  };
  ok('stale absorbed art section flagged vs art-registry', countsArtRegistryIssues(stale, artRegistry).length >= 3,
    countsArtRegistryIssues(stale, artRegistry).join('; '));
  const fresh = structuredClone(stale);
  fresh.artStaged.registry = {
    source: 'docs/art-registry.json (scripts/build-art-registry.mjs)',
    generatedFrom: artRegistry.generatedFrom, totals: artRegistry.totals, stagedCards: 1609,
  };
  ok('fresh absorbed art section passes cross-check', countsArtRegistryIssues(fresh, artRegistry).length === 0,
    countsArtRegistryIssues(fresh, artRegistry).join('; '));
  const deckDrift = structuredClone(fresh);
  deckDrift.decks.total = 1821;
  ok('art-registry cards vs decks.total drift flagged', countsArtRegistryIssues(deckDrift, artRegistry).length === 1);
}

console.log(fails.length === 0 ? `\nCOUNT REGISTRY PASS (${pass} checks)` : `\nCOUNT REGISTRY FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
