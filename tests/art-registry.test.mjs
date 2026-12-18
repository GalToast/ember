/**
 * Art-registry contract (next-50 C8/E8): counts quoted anywhere come from the
 * generated registry, never hand-derived. This regenerates into a temp shape by
 * running the generator's logic imports? No — it runs the generator as a child
 * process (the same entry point lanes use) and asserts the emitted invariants.
 */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// Isolation: the generator writes docs/art-registry.json in-place. Snapshot the tracked
// file and restore it on exit so running the suite in a checkout without art-local (CI,
// review worktrees) cannot clobber the committed 800-staged registry down to 0.
const REG_PATH = 'docs/art-registry.json';
const original = existsSync(REG_PATH) ? readFileSync(REG_PATH) : null;
process.on('exit', () => {
  if (original !== null) writeFileSync(REG_PATH, original);
});

const run = spawnSync(process.execPath, ['scripts/build-art-registry.mjs'], { encoding: 'utf8' });
ok('generator exits 0', run.status === 0, (run.stderr || '').trim().slice(0, 160));
ok('generator emits docs/art-registry.json', existsSync('docs/art-registry.json'));

const reg = JSON.parse(readFileSync('docs/art-registry.json', 'utf8'));
const deckSum = Object.values(reg.decks).reduce((n, d) => n + d.cards, 0);
ok('per-deck counts sum to the recorded total', deckSum === reg.totals.cards, `${deckSum} vs ${reg.totals.cards}`);
ok('every deck count matches its id list', Object.values(reg.decks).every((d) => d.cards === d.ids.length));
const allIds = new Set(Object.values(reg.decks).flatMap((d) => d.ids));
// art filenames use short ids (EXA-001); extreme deck records prefix them (extreme-EXA-001)
const short = (id) => id.replace(/^extreme-/, '');
const shortIds = new Set([...allIds].map(short));
ok('staged ids are a subset of deck ids (short form)', reg.staged.every((id) => shortIds.has(id)), reg.totals.stagedNotInDecks.join(','));
ok('staged ids are unique and sorted', new Set(reg.staged).size === reg.staged.length && JSON.stringify(reg.staged) === JSON.stringify([...reg.staged].sort()));
ok('corpus ids are deck ids too (short form)', reg.corpus.every((id) => shortIds.has(id)), (reg.totals.corpusNotInDecks || []).slice(0, 5).join(','));
ok('registry is deterministic (regeneration is byte-stable)', (() => {
  const before = readFileSync('docs/art-registry.json', 'utf8');
  spawnSync(process.execPath, ['scripts/build-art-registry.mjs'], { encoding: 'utf8' });
  return readFileSync('docs/art-registry.json', 'utf8') === before;
})());

console.log(failed ? `\nART REGISTRY FAIL (${failed})` : '\nART REGISTRY PASS');
process.exit(failed ? 1 : 0);
