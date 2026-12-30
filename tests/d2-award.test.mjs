/**
 * D2 award cadence — GAME_AWARD cap (team ruling 2026-12-16, pi-main #8803):
 * max 2 awards per night; award deals through the same advanceNight path and
 * stamps lastAwardCardId so Card can show the quiet framing line on that card.
 * Bundles reducer.ts like command-reducer.test.mjs.
 * Run: node tests/d2-award.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-d2-award-test');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const card = { id: 'contract-card', deck: 'spark', type: 'truth', level: 1, text: 'Neutral contract card.' };
function makeState({ awardsDealt, drawIndex = 1, screenType = 'closer' } = {}) {
  return {
    screen: screenType === 'closer'
      ? { type: 'closer', game: 'cascade', stage: 'run', round: { secondsLeft: 60, rally: 0 } }
      : { type: 'setup' },
    night: {
      mode: 'mixup',
      decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
      adultConsent: true, // fix200 #5: award into adult decks requires recorded consent
      cardId: card.id,
      count: 1,
      skips: 6,
      seen: [],
      loveCounts: {},
      drawIndex,
      lastBombIndex: -99,
      safeword: '',
      landing: false,
      tokens: { a: 3, b: 3 },
      turn: 'a',
      release: { holder: 'b', state: 'held' },
      ...(awardsDealt !== undefined ? { awardsDealt } : {}),
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [] },
    stageMode: false,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true, outfile: ENTRY,
    logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await loadAllDecks();

  {
    const s = makeState();
    const n = reducer(s, { type: 'GAME_AWARD' });
    eq('first award increments count', n.night.count, 2);
    eq('first award sets awardsDealt=1', n.night.awardsDealt, 1);
    ok('lastAwardCardId stamps the dealt card', typeof n.night.lastAwardCardId === 'string' && n.night.lastAwardCardId === n.night.cardId, String(n.night.lastAwardCardId));
    ok('award deals onto play screen', n.screen.type === 'play', n.screen.type);
  }
  {
    const s = makeState({ awardsDealt: 1 });
    const n = reducer(s, { type: 'GAME_AWARD' });
    eq('second award increments to cap', n.night.awardsDealt, 2);
    ok('second award re-stamps lastAwardCardId', n.night.lastAwardCardId === n.night.cardId);
  }
  {
    const s = makeState({ awardsDealt: 2 });
    const n = reducer(s, { type: 'GAME_AWARD' });
    ok('at-cap award is a no-op (same state)', n === s);
  }
  {
    const s = makeState({ awardsDealt: 'two' });
    const n = reducer(s, { type: 'GAME_AWARD' });
    eq('corrupt awardsDealt coerces to 0 then deals', n.night.awardsDealt, 1);
  }
  {
    const s = makeState({ screenType: 'setup' });
    const n = reducer(s, { type: 'GAME_AWARD' });
    ok('award outside closer screen is a no-op', n === s);
  }
  {
    const s = makeState({ drawIndex: 0 });
    const n = reducer(s, { type: 'GAME_AWARD' });
    ok('award before first deal is a no-op', n === s);
  }

  console.log(`\n${pass} passed, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
