/**
 * RELEASE_SPEND / RELEASE_GIFT reducer ownership, plus the pass-the-phone (PTP)
 * events (task #343).
 *
 * RELEASE_SPEND/RELEASE_GIFT were DECLARED in the Event union since the release feature
 * landed, but had no reducer case and no dispatcher — spendRelease()/giftRelease()
 * wrote night.release by hand.
 *
 * The PTP events (PTP_START/PTP_NEXT/PTP_DONE/PTP_HANDOFF_DONE/PTP_END) are the
 * pass-the-phone flow: startPtp/nextPrivate/finishPrivate/privateDone/handoffDone/
 * endPtp used to mutate the night by hand; the reducer now deals private cards
 * atomically (dealPrivateCard) and flips the turn once (PTP_DONE).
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
ok('gift keeps it held so the receiver can use it', gifted.night.release.state === 'held');
const giftedBack = reducer(gifted, { type: 'RELEASE_GIFT' });
ok('gifting twice returns it to the first player', giftedBack.night.release.holder === 'a');
const giftSpent = reducer(reducer(state(held), { type: 'RELEASE_SPEND' }), { type: 'RELEASE_GIFT' });
ok('a spent release cannot be gifted', giftSpent.night.release.state === 'spent' && giftSpent.night.release.holder === 'a');

// ---- pass-the-phone (task #343) ----
// startPtp/nextPrivate/finishPrivate/privateDone/handoffDone/endPtp mutated the
// night by hand; now PTP_START/PTP_NEXT/PTP_DONE/PTP_HANDOFF_DONE/PTP_END are
// reducer transitions and the deal's bookkeeping is atomic in dealPrivateCard.
const ptpBase = () => ({
  screen: { type: 'setup' },
  night: {
    mode: 'mixup', decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
    cardId: null, count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: 0,
    lastBombIndex: -99, safeword: '', landing: true,
    tokens: { a: 3, b: 3 }, turn: 'a',
  },
  persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [], custom: [] },
  stageMode: false,
  ptp: false,
});

const base = ptpBase();
const started = reducer(base, { type: 'PTP_START' });
ok('PTP_START deals a private card', started.screen.type === 'private', JSON.stringify(started.screen));
ok('PTP_START shows the deal to the turn holder', started.screen.turn === 'a');
ok('PTP_START counted the card', started.night.count === 1, `count=${started.night.count}`);
ok('PTP_START advanced drawIndex', started.night.drawIndex === 1);
ok('PTP_START marked the card seen', started.night.seen.length === 1, JSON.stringify(started.night.seen));
ok('PTP_START set cardId to the dealt card', started.night.cardId === started.screen.card.id);
ok('PTP_START did not flip the turn (PTP_DONE flips)', started.night.turn === 'a');
ok('PTP_START entered the flow (ptp)', started.ptp === true);
ok('PTP_START did not hold a gated card', started.night.gatedCard == null);

const done1 = reducer(started, { type: 'PTP_DONE' });
ok('PTP_DONE flips the turn exactly once', done1.night.turn === 'b');
ok('PTP_DONE goes to the handoff screen', done1.screen.type === 'handoff');
ok('PTP_DONE keeps cardId (resume lands on handoff)', done1.night.cardId === started.night.cardId);
ok('PTP_DONE keeps count', done1.night.count === 1);

const afterHandoff = reducer(done1, { type: 'PTP_HANDOFF_DONE' });
ok('PTP_HANDOFF_DONE deals the next private card', afterHandoff.screen.type === 'private');
ok('PTP_HANDOFF_DONE counted it', afterHandoff.night.count === 2, `count=${afterHandoff.night.count}`);
ok('PTP_HANDOFF_DONE did not flip the turn', afterHandoff.night.turn === 'b');
ok('PTP_HANDOFF_DONE showed it to the (new) turn holder', afterHandoff.screen.turn === 'b');

const done2 = reducer(afterHandoff, { type: 'PTP_DONE' });
ok('second PTP_DONE flips the turn once more', done2.night.turn === 'a');

// PTP_NEXT: deal the next private card while the flow is active.
const afterNext = reducer(started, { type: 'PTP_NEXT' });
ok('PTP_NEXT deals the next private card', afterNext.screen.type === 'private');
ok('PTP_NEXT counted it', afterNext.night.count === 2, `count=${afterNext.night.count}`);
ok('PTP_NEXT did not flip the turn', afterNext.night.turn === 'a');
ok('PTP_NEXT marked it seen', afterNext.night.seen.length === 2);

// guards / identity
ok('PTP_NEXT without the flow is a no-op', reducer(base, { type: 'PTP_NEXT' }) === base);
ok('PTP_DONE without a private screen is a no-op', reducer(base, { type: 'PTP_DONE' }) === base);
ok('PTP_DONE while already on the handoff is a no-op', reducer(done1, { type: 'PTP_DONE' }) === done1);
const handoffNoFlow = reducer(base, { type: 'PTP_HANDOFF_DONE' });
ok('PTP_HANDOFF_DONE without the flow returns to setup', handoffNoFlow.screen.type === 'setup');
ok('PTP_START while already in the flow is a no-op', reducer(started, { type: 'PTP_START' }) === started);
const ended = reducer(done1, { type: 'PTP_END' });
ok('PTP_END leaves the flow (ptp false)', ended.ptp === false);
ok('PTP_END ends the night', ended.screen.type === 'celebrate');

// the level>=7 hold on the private path: held in night.gatedCard (never in a
// gatePrivate-style App hold), then SET_SAFEWORD releases it as the private
// card with the full deal bookkeeping.
const heldCard = { id: 'inferno-x1', deck: 'inferno', type: 'dare', level: 7, text: 'x', soften: 's' };
const gated = { ...base, night: { ...base.night, gatedCard: heldCard }, ptp: true };
ok('PTP_NEXT is blocked while a card is held at the gate', reducer(gated, { type: 'PTP_NEXT' }) === gated);
const released = reducer(gated, { type: 'SET_SAFEWORD', word: '  stop  ' });
ok('SET_SAFEWORD releases the held private card onto the private screen',
  released.screen.type === 'private' && released.screen.card?.id === heldCard.id, JSON.stringify(released.screen));
ok('the release counted the card', released.night.count === 1, `count=${released.night.count}`);
ok('the release marked it seen', released.night.seen.includes(heldCard.id));
ok('the release set cardId', released.night.cardId === heldCard.id);
ok('the release did not flip the turn', released.night.turn === 'a');
ok('the release cleared the hold', released.night.gatedCard == null);

// the App must not be writing these by hand any more
const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
ok('App dispatches RELEASE_SPEND', app.includes("type: 'RELEASE_SPEND'"));
ok('App dispatches RELEASE_GIFT', app.includes("type: 'RELEASE_GIFT'"));
ok('App no longer hand-builds the spent release', !app.includes("state: 'spent' }"), 'direct write came back');
ok('App no longer computes the gift recipient itself', !app.includes("const to = night.release.holder === 'a' ? 'b' : 'a';"));
ok('App dispatches PTP_START', app.includes("type: 'PTP_START'"));
ok('App dispatches PTP_DONE', app.includes("type: 'PTP_DONE'"));
ok('App dispatches PTP_HANDOFF_DONE', app.includes("type: 'PTP_HANDOFF_DONE'"));
ok('App dispatches PTP_END', app.includes("type: 'PTP_END'"));
ok('App no longer hand-deals private cards (nextPrivate/finishPrivate gone)',
  !app.includes('function nextPrivate') && !app.includes('function finishPrivate'));
ok('App no longer writes night.seen by hand', !app.includes('night.seen = [...night.seen, c.id]'));
ok('App no longer hand-advances drawIndex', !app.includes('night.drawIndex += 1'));
ok('App no longer bumps count by hand', !app.includes('count += 1;'));
ok('App no longer runs trackLove on the private deal', !app.includes('trackLove(night, c)'));
ok('App no longer flips the turn by hand', !app.includes("night.turn = night.turn === 'a' ? 'b' : 'a'"));

// THE BUG THIS GATE EXISTS FOR (2026-11-26): I first wrote `const spent = dispatch({...})` and read
// spent.night. dispatch() is VOID — it mirrors the reducer's night itself — so that threw AFTER the
// state had already been applied: the spend persisted, but releaseUsed stayed null and the
// celebration silently lost its release line. A whole-file assertion catches any future instance.
const dispatchAssignments = [...app.matchAll(/=\s*dispatch\s*\(/g)].length;
ok('App never assigns dispatch() to a variable (it returns void)', dispatchAssignments === 0, `${dispatchAssignments} assignment(s) found`);

console.log(failed === 0 ? '\nRELEASE REDUCER PASS' : `\n${failed} release-reducer check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
