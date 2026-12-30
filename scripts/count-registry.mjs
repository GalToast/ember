#!/usr/bin/env node
/**
 * Canonical count registry (top-25 #16): every count the lanes quote —
 * deck cards, staged art, test suites — generated from disk in one place.
 *
 * Why: hand-derived counts drifted into parallel universes (195 / 324 / 600
 * art counts coexisted same-day; 184-vs-214 class). This script is the single
 * source: docs/counts-registry.json is GENERATED — never hand-edit it,
 * regenerate with `npm run counts`.
 *
 * Scope is deliberately what can be measured from this tree alone:
 *  - content/decks/*.json card counts per deck (+ extreme art_spec coverage)
 *  - art-local/*.webp (gitignored: present on a dev box with staged art,
 *    absent in CI checkouts — recorded as `present: false`, never invented)
 *  - tests/*.journey.mjs + tests/*.test.mjs (+ tests/net) file counts
 *
 * Run: node scripts/count-registry.mjs [--write]
 *   default: print the registry JSON to stdout.
 *   --write: also write docs/counts-registry.json (deterministic key order).
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// art-local lives at the repo root; in a linked worktree it stays in the main
// tree — resolve through `git rev-parse --git-common-dir` when available.
const gitCommon = (() => {
  try {
    return spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
  } catch {
    return null;
  }
})();
const MAIN_TREE = gitCommon ? path.resolve(ROOT, path.dirname(gitCommon)) : ROOT;

function listFiles(dir, suffix) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(suffix)).sort();
}

/**
 * Art section: support's build-art-registry.mjs is the ONE art truth source
 * (per-card staged/corpus joins vs decks). Regenerate it, then absorb its
 * totals — this registry adds decks/tests/art_spec coverage on top instead
 * of re-deriving competing art numbers (convergence note #8291).
 */
function artSection(mainTree, root) {
  // Regen only where its inputs resolve: build-art-registry reads
  // art-local/.seed-report.json relative to cwd — in a linked worktree that
  // file lives in the main tree, and a regen there would stamp staged:0.
  // Absent that, absorb the committed docs/art-registry.json as-is.
  if (existsSync(path.join(root, 'art-local/.seed-report.json'))) {
    try {
      spawnSync(process.execPath, [path.join(root, 'scripts/build-art-registry.mjs')], { cwd: root, stdio: 'ignore' });
    } catch {
      /* fall through to the committed registry if regen is unavailable */
    }
  }
  const committed = path.join(root, 'docs/art-registry.json');
  if (existsSync(committed)) {
    const reg = JSON.parse(readFileSync(committed, 'utf8'));
    return {
      source: 'docs/art-registry.json (scripts/build-art-registry.mjs)',
      generatedFrom: reg.generatedFrom ?? null,
      totals: reg.totals ?? null,
      stagedCards: Array.isArray(reg.staged) ? reg.staged.length : null,
    };
  }
  const artDir = path.join(mainTree, 'art-local');
  const webps = existsSync(artDir) ? listFiles(artDir, '.webp') : [];
  return { source: 'art-local listing (registry absent)', present: existsSync(artDir), webp: webps.length };
}

export function buildRegistry(root = ROOT, mainTree = MAIN_TREE) {
  const decksDir = path.join(root, 'content/decks');
  const decks = {};
  let totalCards = 0;
  let extremeArtSpec = 0;
  for (const f of listFiles(decksDir, '.json')) {
    const id = f.replace(/\.json$/, '');
    const deck = JSON.parse(readFileSync(path.join(decksDir, f), 'utf8'));
    const cards = Array.isArray(deck.cards) ? deck.cards : [];
    decks[id] = { cards: cards.length, adult: Boolean(deck.adult) };
    if (id === 'extreme') extremeArtSpec = cards.filter((c) => typeof c.art_spec === 'string' && c.art_spec.length > 0).length;
    totalCards += cards.length;
  }

  const artDir = path.join(mainTree, 'art-local');
  const artPresent = existsSync(artDir);
  const webps = artPresent ? listFiles(artDir, '.webp') : [];
  const byPrefix = {};
  for (const f of webps) {
    const prefix = f.split(/[-_]/)[0];
    byPrefix[prefix] = (byPrefix[prefix] ?? 0) + 1;
  }
  const art = { present: artPresent, webp: webps.length, byPrefix, registry: artSection(mainTree, root) };

  const countIn = (dir) => listFiles(path.join(root, dir), '.test.mjs').length;
  const journeyIn = (dir) => listFiles(path.join(root, dir), '.journey.mjs').length;

  return {
    generatedFrom: 'scripts/count-registry.mjs',
    decks: { total: totalCards, byDeck: decks, extremeArtSpec },
    artStaged: art,
    tests: {
      journey: journeyIn('tests'),
      unit: countIn('tests'),
      net: countIn('tests/net'),
      // Net journeys run under rooms-qa (own runner + CI job), NOT the
      // root journey runner whose orphan guard reads tests.journey —
      // counted separately so the total journey-file count is honest
      // without breaking that guard (next-50 milestone 6).
      netJourney: journeyIn('tests/net'),
    },
  };
}

export function artConsistencyIssues(registry) {
  const art = registry?.artStaged;
  if (!art || art.present === false) return [];
  const issues = [];
  if (!art.registry) {
    issues.push('artStaged.registry missing');
    return issues;
  }
  const prefixTotal = Object.values(art.byPrefix ?? {}).reduce((sum, value) => sum + value, 0);
  if (art.webp !== prefixTotal) {
    issues.push(`artStaged.webp=${art.webp} != byPrefix sum=${prefixTotal}`);
  }
  // The listing fallback has no stagedCards/totals by design. Validate its
  // internal webp/byPrefix relation above, then skip unavailable registry totals.
  if (art.registry.source === 'art-local listing (registry absent)') return issues;
  const stagedCards = art.registry.stagedCards;
  const totalsStaged = art.registry.totals?.staged;
  if (stagedCards !== totalsStaged) {
    issues.push(`artStaged.registry.stagedCards=${stagedCards} != totals.staged=${totalsStaged}`);
  }
  if (art.webp !== stagedCards) {
    issues.push(`artStaged.webp=${art.webp} != registry.stagedCards=${stagedCards}`);
  }
  return issues;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const registry = buildRegistry();
  const json = `${JSON.stringify(registry, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    // Drift gate (top50-v2 #12): regenerated registry must equal the committed
    // file. CI checkouts lack gitignored art-local, so when local art is absent
    // the committed artStaged section (generated on a dev box) is excluded
    // rather than failing every CI run.
    const committedPath = path.join(ROOT, 'docs/counts-registry.json');
    let committed;
    try { committed = JSON.parse(readFileSync(committedPath, 'utf8')); }
    catch { console.error('counts-check: cannot read committed docs/counts-registry.json'); process.exit(1); }
    const local = JSON.parse(json);
    const artIssues = [
      ...artConsistencyIssues(local).map((issue) => `generated ${issue}`),
      ...artConsistencyIssues(committed).map((issue) => `committed ${issue}`),
    ];
    if (artIssues.length) {
      console.error(`counts-check: ART CONSISTENCY DRIFT (${artIssues.length} issues)`);
      for (const issue of artIssues) console.error(`  ${issue}`);
      process.exit(1);
    }
    // artStaged derives from gitignored dev-box files (art-local/, the regen
    // source in the main tree): its inputs legitimately differ per checkout,
    // so it is excluded from drift comparison. decks + tests are the gate.
    local.artStaged = {};
    committed.artStaged = {};
    if (JSON.stringify(local) === JSON.stringify(committed)) {
      console.log('counts-check: registry matches committed file');
    } else {
      const diffs = [];
      const walk = (x, y, at) => {
        if (JSON.stringify(x) === JSON.stringify(y)) return;
        if (x && y && typeof x === 'object' && typeof y === 'object') {
          for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], at ? `${at}.${k}` : k);
        } else diffs.push(`${at}: committed=${JSON.stringify(y)} local=${JSON.stringify(x)}`);
      };
      walk(local, committed, '');
      console.error(`counts-check: DRIFT (${diffs.length} paths) — regenerate with: npm run counts`);
      for (const d of diffs.slice(0, 20)) console.error(`  ${d}`);
      process.exit(1);
    }
  } else if (process.argv.includes('--write')) {
    // A checkout without gitignored art-local (CI, linked worktree) must not
    // erase the committed artStaged section recorded on the dev box — that
    // erasure is why the registry drifted instead of being regenerated.
    if (!registry.artStaged.present) {
      try {
        const committed = JSON.parse(readFileSync(path.join(ROOT, 'docs/counts-registry.json'), 'utf8'));
        if (committed.artStaged?.present) registry.artStaged = committed.artStaged;
      } catch { /* no committed registry yet */ }
    }
    const writeArtIssues = artConsistencyIssues(registry);
    if (writeArtIssues.length) {
      console.error(`counts-check: ART CONSISTENCY DRIFT (${writeArtIssues.length} issues)`);
      for (const issue of writeArtIssues) console.error(`  ${issue}`);
      process.exit(1);
    }
    writeFileSync(path.join(ROOT, 'docs/counts-registry.json'), `${JSON.stringify(registry, null, 2)}\n`);
    console.log(`wrote docs/counts-registry.json — decks ${registry.decks.total} cards · art ${registry.artStaged.present ? registry.artStaged.webp : 'absent (gitignored)'} · journeys ${registry.tests.journey} (+net ${registry.tests.netJourney}) · unit ${registry.tests.unit} (+net ${registry.tests.net})`);
  } else {
    process.stdout.write(json);
  }
}
