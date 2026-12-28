/**
 * Focused contract for task #343's second flow: request-token spend.
 *
 * Bundles src/lib/reducer.ts and asserts COMMAND is the single writer of the
 * current player's token decrement plus the card advance.
 * Run: node tests/command-reducer.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-command-reducer-test');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const card = { id: 'contract-card', deck: 'spark', type: 'truth', level: 1, text: 'Neutral contract card.' };
function makeState({ turn = 'a', tokens = { a: 3, b: 3 }, screen = 'play' } = {}) {
  return {
    screen: screen === 'play'
      ? { type: 'play', card, soft: false, landing: false }
      : { type: 'setup' },
    night: {
      mode: 'mixup',
      decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
      cardId: card.id,
      count: 1,
      skips: 6,
      seen: [],
      loveCounts: {},
      drawIndex: 0,
      lastBombIndex: -99,
      safeword: '',
      landing: false,
      tokens,
      turn,
      release: { holder: 'b', state: 'held' },
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [] },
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
await loadAllDecks(); // slice B: lazy decks

  {
    const s = makeState();
    const n = reducer(s, { type: 'COMMAND' });
    eq('current player token decremented', n.night.tokens.a, 2);
    eq('other player token unchanged', n.night.tokens.b, 3);
    eq('command advances count', n.night.count, 2);
    eq('command stays on play', n.screen.type, 'play');
    ok('command deals a different card', n.screen.card.id !== card.id, n.screen.card.id);
    ok('command returns a new night object', n.night !== s.night);
    eq('source state token unchanged', s.night.tokens.a, 3);
  }
  {
    const s = makeState({ turn: 'b' });
    const n = reducer(s, { type: 'COMMAND' });
    eq('player b token decremented', n.night.tokens.b, 2);
    eq('player a token unchanged', n.night.tokens.a, 3);
  }
  {
    const s = makeState({ tokens: { a: 0, b: 3 } });
    ok('command with no token is a no-op', reducer(s, { type: 'COMMAND' }) === s);
  }
  {
    const s = makeState({ screen: 'setup' });
    ok('command outside play is a no-op', reducer(s, { type: 'COMMAND' }) === s);
  }
  {
    // #4 (UI audit 2026-12-10): the landing's escape must be visible AND honest — the button
    // exists only when the draw path says a card remains, and NEXT from landing clears it.
    const s = makeState();
    const ended = reducer(s, { type: 'END' });
    ok('END produces the warm landing', ended.screen.type === 'play' && ended.screen.landing === true);
    ok('landing reports whether keeping playing is possible', ended.screen.keepPlaying === true);
    const kept = reducer(ended, { type: 'KEEP_PLAYING' });
    ok('KEEP_PLAYING from the landing clears it and deals a different card',
      kept.screen.type === 'play' && kept.screen.landing === false && kept.screen.card.id !== ended.screen.card.id);
    ok('KEEP_PLAYING outside the landing is a no-op', reducer(s, { type: 'KEEP_PLAYING' }) === s);
  }
  {
    const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
    const fn = /function spendToken\(\)\s*\{([\s\S]*?)\n  \}/.exec(app)?.[1] ?? '';
    ok('spendToken dispatches COMMAND', fn.includes("dispatch({ type: 'COMMAND' })"), fn.slice(0, 200));
    ok('spendToken has no direct token assignment', !fn.includes('night.tokens ='), fn.slice(0, 200));
    ok('spendToken does not call next() directly', !/\bnext\(\)/.test(fn), fn.slice(0, 200));
    const adapter = await readFile(path.join(ROOT, 'src/lib/engine/screen-adapter.ts'), 'utf8');
    ok('dispatch writes tokens back', adapter.includes('if (n.tokens) night.tokens = { ...n.tokens };'));
    // #473: a request is scarce, so the first tap only asks - the spend happens on the confirm.
    const askBlock = /\{#if !tokenConfirm\}([\s\S]*?)\{:else\}([\s\S]*?)\{\/if\}/.exec(app);
    ok('Request button asks instead of spending',
      !!askBlock && /data-testid="token"/.test(askBlock[1]) && /tokenConfirm = true/.test(askBlock[1]) && !/spendToken\(\)/.test(askBlock[1]),
      (askBlock?.[1] ?? 'no confirm block').slice(0, 200));
    const confirm = /data-testid="token-confirm"[\s\S]{0,900}?\{\/if\}/.exec(app)?.[0] ?? '';
    ok('confirm names the cost and the consequence', /You'll have \{[^}]+\} left/.test(confirm) && /They pick the next move/.test(confirm), confirm.slice(0, 200));
    ok('confirm offers a way out and a way to spend',
      !!askBlock && /data-testid="token-keep"/.test(askBlock[2]) && /data-testid="token-use"/.test(askBlock[2]) && /spendToken\(\)/.test(askBlock[2]),
      (askBlock?.[2] ?? 'no confirm block').slice(0, 200));
    ok('the request banner times out on its own', /\$effect\(\(\) => \{[\s\S]{0,240}bannerDismissed = true[\s\S]{0,80}clearTimeout/.test(app));
    const pause = await readFile(path.join(ROOT, 'src/components/PauseOverlay.svelte'), 'utf8');
    ok('pause does not count skips as scarce', !/recapLine\.skips[\s\S]{0,40}skip\{/.test(pause));
  }
}

await main();
console.log(fails.length === 0 ? `\nCOMMAND REDUCER PASS (${pass} assertions)` : `\nCOMMAND REDUCER FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
