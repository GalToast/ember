/**
 * fix200 lane A regression suite — bugs #1-9 (2026-12-30 audit).
 * Run: node --experimental-strip-types --no-warnings tests/fix200-lane-a.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { setupZeroCards, setupSafewordRequired } from '../src/lib/setup-pool.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0; const fails = [];
const ok = (name, cond, detail) => { if (cond) { pass++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

// ---- #2/#3 strike tags on the audited cards ----
const cards = new Map();
for (const f of readdirSync(path.join(ROOT, 'content/decks')).filter((x) => x.endsWith('.json'))) {
  const deck = JSON.parse(readFileSync(path.join(ROOT, 'content/decks', f), 'utf8'));
  for (const c of deck.cards) cards.set(c.id, c);
}
const OUTSIDE = ['slowburn-086', 'mindfuck-067', 'mindfuck-087', 'mindfuck-240', 'mindfuck-330', 'mindfuck-387', 'mindfuck-389', 'inferno-119', 'inferno-183', 'extreme-EXD-029', 'extreme-EXE-003', 'extreme-EXE-009', 'extreme-EXF-011', 'extreme-EXF-020', 'extreme-EXF-042', 'extreme-EXK-040'];
const RESTRAINT = ['mindfuck-060', 'mindfuck-364', 'inferno-009', 'inferno-013', 'inferno-069', 'extreme-EXC-005', 'extreme-EXD-015', 'extreme-EXF-046', 'extreme-EXG-018', 'extreme-EXI-007', 'extreme-EXI-021', 'extreme-EXL-016'];
ok('#2 all 16 clear outside-bedroom cards tagged', OUTSIDE.every((id) => cards.get(id)?.tags?.includes('outside-bedroom')),
  OUTSIDE.filter((id) => !cards.get(id)?.tags?.includes('outside-bedroom')).join(','));
ok('#3 all 12 pinned/hands-behind-back cards tagged restraint', RESTRAINT.every((id) => cards.get(id)?.tags?.includes('restraint')),
  RESTRAINT.filter((id) => !cards.get(id)?.tags?.includes('restraint')).join(','));

// ---- #9 setup pool math ----
const base = { decks: ['extreme'], loaded: { extreme: { cards: [{ id: 'extreme-1', level: 8 }] } }, custom: [], heatCeiling: 6, retired: [], strikeOut: [] };
ok('#9 loaded deck exhausted at ceiling, no custom -> zero', setupZeroCards(base) === true);
ok('#9 custom card rescues exhausted deck', setupZeroCards({ ...base, custom: [{ id: 'custom-1', level: 3 }] }) === false);
ok('#9 custom selected but empty does not rescue', setupZeroCards({ ...base, decks: ['extreme', 'custom'] }) === true);
ok('#9 custom-only selection, empty custom -> zero', setupZeroCards({ ...base, decks: ['custom'], loaded: {} }) === true);
ok('#9 unloaded deck is unknown, not zero', setupZeroCards({ ...base, loaded: {} }) === false);
ok('#9 struck/retired custom does not rescue', setupZeroCards({ ...base, custom: [{ id: 'custom-1', level: 3, tags: ['anal'] }], strikeOut: ['anal'] }) === true);
ok('#9 level>=7 custom requires safeword', setupSafewordRequired({ ...base, heatCeiling: 8, loaded: {}, decks: ['spark'], custom: [{ id: 'custom-1', level: 7 }] }) === true);
ok('#9 struck level-7 deck card does not require safeword', setupSafewordRequired({ ...base, heatCeiling: 8, loaded: { extreme: { cards: [{ id: 'extreme-1', level: 8, tags: ['restraint'] }] } }, strikeOut: ['restraint'] }) === false);
ok('#9 retired level-7 card does not require safeword', setupSafewordRequired({ ...base, heatCeiling: 8, retired: ['extreme-1'] }) === false);
ok('#9 ceiling below gate never requires safeword', setupSafewordRequired({ ...base, heatCeiling: 6, custom: [{ id: 'custom-1', level: 9 }] }) === false);

// ---- source pins for component-level fixes (#6/#7/#8 + #4 topbar) ----
const src = (p) => readFileSync(path.join(ROOT, p), 'utf8');
ok('#4 games topbar hidden while safeword-gated', src('src/App.svelte').includes('!retiredUndo && !gateCardNow'));
ok('#6 renewal edits captured and re-applied', /renewalEdits/.test(src('src/lib/engine/night-lifecycle.svelte.ts')) && /night\.strikeOut = \[\.\.\.renewalEdits\.strikeOut\]/.test(src('src/lib/engine/night-lifecycle.svelte.ts')));
ok('#7 SeedSetup carries only session-sealed seeds', src('src/components/SeedSetup.svelte').includes('const seeds = $state<Seed[]>([]);'));
ok('#8 Browse custom last-retired settles initialization', src('src/components/Browse.svelte').includes('const rid = retired[retired.length - 1];') && src('src/components/Browse.svelte').includes('if (i < 0) return;'));
ok('#8 Browse retire closes the mount-jump window', /function toggleRetire\(\) \{\s*if \(!card\) return;/.test(src('src/components/Browse.svelte')));
ok('#1 lint-decks pins DECK_META adult sync', src('scripts/lint-decks.mjs').includes('metaAdult'));

// ---- reducer + deck meta (#1/#4/#5) via esbuild bundle ----
const OUT = path.join(os.tmpdir(), 'ember-fix200-lane-a-test');
await mkdir(OUT, { recursive: true });
const entry = path.join(OUT, 'entry.ts');
await writeFile(entry, `
export { reducer } from ${JSON.stringify(path.join(ROOT, 'src/lib/reducer.ts'))};
export { DECK_META, hasAdultDeck, defaultDecksForMode, loadAllDecks } from ${JSON.stringify(path.join(ROOT, 'src/lib/game.svelte.ts'))};
`);
const outfile = path.join(OUT, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: true, outfile, logLevel: 'silent', loader: { '.json': 'json' } });
const { reducer, DECK_META, hasAdultDeck, defaultDecksForMode, loadAllDecks } = await import(pathToFileURL(outfile).href + '?v=' + Date.now());
await loadAllDecks();

ok('#1 Slow Burn is adult in DECK_META (matches content)', DECK_META.slowburn.adult === true);
ok('#1 hasAdultDeck([slowburn]) gates consent', hasAdultDeck(['slowburn']) === true);
ok('#1 default mixup preselection excludes Slow Burn', !defaultDecksForMode('mixup').includes('slowburn'));

const gatedCard = { id: 'extreme-EXD-015', deck: 'extreme', type: 'dare', level: 9, text: 'held' };
function makeState(over = {}) {
  return {
    screen: over.screen ?? { type: 'play', card: gatedCard, soft: false, landing: false },
    night: {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: 'spark-001', count: 9, skips: 6,
      seen: [], loveCounts: {}, drawIndex: 9, lastBombIndex: -99, safeword: '',
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a',
      release: { holder: 'b', state: 'held' }, heatCeiling: 10, adultConsent: true,
      ...(over.night ?? {}),
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [] },
    stageMode: false,
  };
}
const closerScreen = (extra = {}) => ({ type: 'closer', game: 'cascade', stage: 'run', round: { secondsLeft: 60, rally: 0 }, needsReveal: false, returnTo: { type: 'play', card: gatedCard, soft: false, landing: false }, ...extra });

// #4: no game deal/entry while gated
for (const ev of [
  { type: 'GAME_AWARD' },
  { type: 'WHEEL_ACCEPT' },
  { type: 'WHEEL_START', returnTo: { type: 'play', card: gatedCard, soft: false, landing: false } },
  { type: 'CLOSER_START', game: 'cascade', seconds: 60, needsReveal: false, returnTo: { type: 'setup' } },
  { type: 'SHOOT_ROUND_END' },
  { type: 'PTP_EXIT' },
]) {
  const s = makeState({ screen: ev.type === 'GAME_AWARD' ? closerScreen() : ev.type === 'WHEEL_ACCEPT' ? { type: 'wheel', stage: 'landed', targetId: 'H01', landedId: 'H01', returnTo: { type: 'setup' } } : ev.type === 'SHOOT_ROUND_END' ? { type: 'shoot', mode: 'target', stage: 'fallback', shotCount: 1, returnTo: { type: 'setup' } } : undefined, night: { gatedCard, gatedFrom: 'play' } });
  ok(`#4 ${ev.type} blocked while safeword-gated`, reducer(s, ev) === s);
}
// gate exits still work
{
  const s = makeState({ night: { gatedCard, gatedFrom: 'play', decks: ['spark', 'closer', 'extreme'] } });
  const n = reducer(s, { type: 'SET_SAFEWORD', word: 'ember' });
  ok('#4 SET_SAFEWORD still releases the held card', n.night.gatedCard === null && n.night.cardId === gatedCard.id);
}

// #5: award cannot resurrect finished/abandoned/unconsented nights
for (const [name, over] of [
  ['closing ritual', { screen: closerScreen({ closing: true }) }],
  ['warm landing', { screen: closerScreen(), night: { landing: true } }],
  ['opened from setup/games', { screen: closerScreen({ returnTo: { type: 'games' } }) }],
  ['adult decks without consent', { screen: closerScreen(), night: { decks: ['afterdark'], adultConsent: false } }],
]) {
  const s = makeState(over);
  ok(`#5 GAME_AWARD no-op: ${name}`, reducer(s, { type: 'GAME_AWARD' }) === s);
}
{
  const s = makeState({ screen: closerScreen() });
  const n = reducer(s, { type: 'GAME_AWARD' });
  ok('#5 legitimate award from live play still deals', n !== s && n.night.count === 10 && n.screen.type === 'play', JSON.stringify({ count: n.night.count, screen: n.screen.type }));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
