/**
 * MINDFUCK WIRING PROOF (kick 8 item 1, 2026-12-04).
 * 5741's suite exposed that mindfuck.json was on disk and lint-green but NOT registered in the
 * app's deck loading — the 400 were unplayable and the '1,800 in-app' figure was a file count (1820 since EXN truths).
 * This test pins the REGISTERED state from the app's own authority (game.svelte.ts):
 *   - ALL_DECKS lists 8 decks by id, mindfuck among them;
 *   - the playable registry holds exactly 1,820 cards;
 *   - mindfuck's 400 cards are present with sequential ids mindfuck-001..400;
 *   - decksForMode('mindfuck') deals exactly the mindfuck deck (its own vibe, like extreme);
 *   - hasAdultDeck confirms the adult gate applies.
 * Run with esbuild bundling so the svelte-module imports resolve the same way the app does.
 */
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const REG = JSON.parse(readFileSync(new URL('../docs/counts-registry.json', import.meta.url), 'utf8'));
const REG_TOTAL = REG.decks.total;

const ROOT = path.resolve(import.meta.dirname, '..');
const dir = mkdtempSync(path.join(os.tmpdir(), 'deck-registry-'));

// Deck JSON is lazy since bundle slice B (2026-12-11): DECKS is EMPTY until
// loadAllDecks() resolves. This probe predated lazy loading and read DECKS
// immediately — which is why it sat orphaned and failing. Await the real
// loader first (async IIFE: the esbuild CJS bundle has no top-level await).
const probe = `
import { DECKS, ALL_DECKS, decksForMode, hasAdultDeck, loadAllDecks } from '../src/lib/game.svelte.ts';
(async () => {
  await loadAllDecks();
  const total = Object.values(DECKS).reduce((n, d) => n + d.cards.length, 0);
  const mf = DECKS['mindfuck'];
  const mfIds = mf.cards.map(c => c.id);
  const seqOk = mfIds.length === 400 && mfIds.every((id, i) => id === 'mindfuck-' + String(i + 1).padStart(3, '0'));
  console.log('MARKER' + JSON.stringify({
    decks: ALL_DECKS,
    total,
    mindfuckCards: mf.cards.length,
    adult: mf.adult,
    seqOk,
    modeDeals: decksForMode('mindfuck'),
    adultGate: hasAdultDeck(['mindfuck']),
  }));
})().catch((e) => { console.error(e); process.exit(1); });
`;

const probeFile = path.join(ROOT, 'tests', '.probe-deck-registry.ts');
const outFile = path.join(ROOT, 'tests', '.probe-out.cjs');
writeFileSync(probeFile, probe);

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

try {
  // esbuild JS API (not the bin file): on Linux node_modules/esbuild/bin/esbuild
  // is the native ELF binary � running it through `node` dies with SyntaxError
  // in CI (this test was Windows-only while orphaned; deploy gates caught it).
  await build({
    entryPoints: [probeFile],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    outfile: outFile,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  const run = execFileSync(process.execPath, [outFile], { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
  const mi = run.indexOf('MARKER');
  if (mi < 0) throw new Error('probe produced no MARKER: ' + run.slice(0, 200));
  const r = JSON.parse(run.slice(mi + 6));
  ok('ALL_DECKS lists 8 decks incl. mindfuck', r.decks.length === 8 && r.decks.includes('mindfuck'), JSON.stringify(r.decks));
  ok('playable registry holds exactly registry-total cards', r.total === REG_TOTAL, 'got ' + r.total);
  ok('mindfuck carries 400 cards', r.mindfuckCards === 400, 'got ' + r.mindfuckCards);
  ok('mindfuck ids sequential 001..400', r.seqOk === true);
  ok("decksForMode('mindfuck') deals the mindfuck deck", JSON.stringify(r.modeDeals) === '["mindfuck"]', JSON.stringify(r.modeDeals));
  ok('adult gate applies to mindfuck', r.adultGate === true && r.adult === true);
} catch (e) {
  failed++;
  console.log('FAIL probe run — ' + String((e && (e.stderr || e.message)) || e).slice(0, 300));
} finally {
  rmSync(dir, { recursive: true, force: true });
  rmSync(probeFile, { force: true });
  rmSync(outFile, { force: true });
}
process.exit(failed ? 1 : 0);
