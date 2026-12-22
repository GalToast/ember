/** Focused current-master PTP contract for the events that actually exist. */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-ptp-current-focused');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}
function sameRef(name, got, want) {
  ok(name, got === want, 'expected same reference (identity)');
}

const publicCard = { id: 'public-card', deck: 'spark', type: 'truth', level: 1, text: 'Public card.' };
const privateCard = { id: 'private-card', deck: 'spark', type: 'truth', level: 1, text: 'Private card.' };
function makeState(screen = 'play', turn = 'a') {
  return {
    screen: screen === 'private'
      ? { type: 'private', card: privateCard, turn }
      : screen === 'handoff'
        ? { type: 'handoff', turn, ptp: true }
        : { type: 'play', card: publicCard, soft: false, landing: false },
    night: {
      mode: 'mixup',
      decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
      cardId: screen === 'private' ? privateCard.id : publicCard.id,
      count: 1,
      skips: 6,
      seen: [screen === 'private' ? privateCard.id : publicCard.id],
      loveCounts: { a: 1 },
      drawIndex: 1,
      lastBombIndex: -99,
      safeword: '',
      landing: false,
      tokens: { a: 3, b: 3 },
      turn,
      release: { holder: 'b', state: 'held' },
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [], custom: [] },
    stageMode: false,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await loadAllDecks();

  {
    const s = makeState('play');
    const n = reducer(s, { type: 'PTP_NEXT' });
    eq('NEXT enters private screen', n.screen.type, 'private');
    ok('NEXT deals a new private card', !!n.screen.card && n.screen.card.id !== publicCard.id);
    eq('NEXT advances count', n.night.count, 2);
    eq('NEXT advances draw index', n.night.drawIndex, 2);
    ok('NEXT records private card in seen', n.night.seen.includes(n.screen.card.id));
    eq('NEXT mirrors cardId', n.night.cardId, n.screen.card.id);
    eq('NEXT does not flip turn', n.night.turn, 'a');
    ok('NEXT keeps private card out of NightState', !('card' in n.night));
    eq('NEXT does not mutate source count', s.night.count, 1);
    eq('NEXT does not mutate source seen', s.night.seen.length, 1);
    ok('NEXT returns a new night object', n.night !== s.night);
  }

  {
    const s = makeState('private');
    const n = reducer(s, { type: 'PTP_DONE' });
    eq('DONE enters handoff', n.screen.type, 'handoff');
    eq('DONE flips screen turn', n.screen.turn, 'b');
    eq('DONE flips night turn', n.night.turn, 'b');
    eq('DONE retains cardId for resume', n.night.cardId, privateCard.id);
    eq('DONE does not advance count', n.night.count, 1);
    const outside = makeState('play');
    sameRef('DONE outside private is identity', reducer(outside, { type: 'PTP_DONE' }), outside);
  }

  {
    const s = makeState('handoff', 'b');
    const n = reducer(s, { type: 'PTP_EXIT' });
    eq('EXIT returns to public play', n.screen.type, 'play');
    eq('EXIT advances count', n.night.count, 2);
    eq('EXIT advances draw index', n.night.drawIndex, 2);
    ok('EXIT records public card in seen', n.night.seen.includes(n.night.cardId));
    eq('EXIT flips turn on public deal', n.night.turn, 'a');
  }

  {
    // Pass-the-phone handoff routes through the reducer event, not a direct turn flip.
    const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
    const fn = /function privateDone\(\)\s*\{([\s\S]*?)\n    \}/.exec(lifecycle)?.[1] ?? '';
    ok('privateDone dispatches PTP_DONE', fn.includes("dispatch({ type: 'PTP_DONE' })"), fn.slice(0, 240));
    ok('privateDone has no direct turn assignment', !fn.includes('night.turn ='), fn.slice(0, 240));
    const np = /function nextPrivate\(\)\s*\{([\s\S]*?)\n    \}/.exec(lifecycle)?.[1] ?? '';
    // #467: seeding and the gate moved into the reducer's PTP_NEXT.
    ok('nextPrivate delegates to PTP_NEXT (seeded deal is reducer truth)', np.includes("dispatch({ type: 'PTP_NEXT' })"), np.slice(0, 240));
  }

  console.log(fails.length === 0 ? `\nPTP CURRENT FOCUSED PASS (${pass} checks)` : `\nPTP CURRENT FOCUSED FAIL (${fails.length})`);
  process.exit(fails.length === 0 ? 0 : 1);
}
main().catch((error) => { console.error(error); process.exit(1); });
