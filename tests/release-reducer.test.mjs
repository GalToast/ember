/**
 * RELEASE_SPEND / RELEASE_GIFT reducer ownership.
 *
 * These two events were DECLARED in the Event union since the release feature landed, but had no
 * reducer case and no dispatcher — spendRelease()/giftRelease() wrote night.release by hand. This
 * test pins the behaviour that was previously implicit AND the absence of the old writes, so the
 * seam cannot silently regress to direct mutation.
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-release-bundle');
const ENTRY = path.join(OUT, 'reducer.mjs');

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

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
const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
await loadAllDecks(); // slice B: lazy decks
ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);

// minimal play state carrying a held release
const state = (release) => ({
  screen: { type: 'play', card: { id: 'c1', deck: 'spark', type: 'dare', level: 2, text: 'x', soften: 'y' }, soft: false },
  night: {
    mode: 'mixup', decks: ['spark'], cardId: 'c1', count: 1, skips: 6, seen: [], loveCounts: {},
    drawIndex: 1, lastBombIndex: -99, safeword: '', landing: false,
    tokens: { a: 3, b: 3 }, turn: 'a', release,
  },
  persisted: false,
});

const held = { holder: 'a', state: 'held' };

// SPEND
const spent = reducer(state(held), { type: 'RELEASE_SPEND' });
ok('spend marks it spent', spent.night.release.state === 'spent', JSON.stringify(spent.night.release));
ok('spend keeps the same holder', spent.night.release.holder === 'a');
ok('spend returns a new night object', spent.night !== state(held).night);
const spentTwice = reducer(spent, { type: 'RELEASE_SPEND' });
ok('spending an already-spent release is a no-op', spentTwice === spent);
const spendNoRelease = reducer(state(null), { type: 'RELEASE_SPEND' });
ok('spending with no release is a no-op', spendNoRelease.night.release === null);

// GIFT
const gifted = reducer(state(held), { type: 'RELEASE_GIFT' });
ok('gift moves it to the other player', gifted.night.release.holder === 'b', JSON.stringify(gifted.night.release));
ok('gift marks it gifted so the finale line can fire (fix300 #38)', gifted.night.release.state === 'gifted' && gifted.night.release.gifted === true);
ok('gifted release stays spendable by the receiver (fix300 #38)', reducer(gifted, { type: 'RELEASE_SPEND' }).night.release.state === 'spent');
const giftedBack = reducer(gifted, { type: 'RELEASE_GIFT' });
ok('gifting twice returns it to the first player', giftedBack.night.release.holder === 'a');
const giftSpent = reducer(reducer(state(held), { type: 'RELEASE_SPEND' }), { type: 'RELEASE_GIFT' });
ok('a spent release cannot be gifted', giftSpent.night.release.state === 'spent' && giftSpent.night.release.holder === 'a');

// the App must not be writing these by hand any more
const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
ok('App dispatches RELEASE_SPEND', app.includes("type: 'RELEASE_SPEND'"));
ok('App dispatches RELEASE_GIFT', app.includes("type: 'RELEASE_GIFT'"));
ok('App no longer hand-builds the spent release', !app.includes("state: 'spent' }"), 'direct write came back');
ok('App no longer computes the gift recipient itself', !app.includes("const to = night.release.holder === 'a' ? 'b' : 'a';"));

// THE BUG THIS GATE EXISTS FOR (2026-11-26): I first wrote `const spent = dispatch({...})` and read
// spent.night. dispatch() is VOID — it mirrors the reducer's night itself — so that threw AFTER the
// state had already been applied: the spend persisted, but releaseUsed stayed null and the
// celebration silently lost its release line. A whole-file assertion catches any future instance.
const dispatchAssignments = [...app.matchAll(/=\s*dispatch\s*\(/g)].length;
ok('App never assigns dispatch() to a variable (it returns void)', dispatchAssignments === 0, `${dispatchAssignments} assignment(s) found`);

console.log(failed === 0 ? '\nRELEASE REDUCER PASS' : `\n${failed} release-reducer check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
