/**
 * Tower Async tests — chain validation, pendingTurn, replay equivalence,
 * blob round-trip. Deterministic: rolls are explicit in pull events.
 * Run: node --experimental-strip-types --no-warnings tests/tower-async.test.mjs
 */
import {
  appendMove,
  replayAsync,
  pendingTurn,
  validateChain,
  serializeLog,
  parseLog,
  nextSeq,
} from '../src/lib/minigames/tower-async.ts';
import { buildDeckFromSeed } from '../src/lib/minigames/tower-room.ts';
import { legalPulls } from '../src/lib/minigames/tower-pull.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const init = (seed) => ({ type: 'init', seed });
const pull = (blockId, roll, tremble) => ({ type: 'pull', blockId, roll, tremble });

// empty log behaviors
{
  ok('empty log pending = either (host to init)', pendingTurn([]).either === true);
  ok('append non-init to empty rejected', appendMove([], 'a', pull('x', 0.5)).ok === false);
  ok('validateChain empty rejected', validateChain([]).ok === false);
}

// happy path: init -> pulls alternate seats -> pendingTurn tracks engine turn
{
  const seed = 7;
  let log = [];
  let r = appendMove(log, 'a', init(seed));
  ok('init accepted', r.ok === true);
  log = r.log;
  const firstId = buildDeckFromSeed(seed)[0].id;
  r = appendMove(log, 'a', pull(firstId, 0.999));
  ok('seat a pull accepted', r.ok === true, JSON.stringify(r.ok === false && r.reason));
  log = r.log;
  const st = replayAsync(log);
  ok('placement recorded as points (v3: blockValue x charge)', st.placements >= 1, st.placements);
  ok('pendingTurn = b after a pulls', pendingTurn(log).seat === 'b');
  // wrong seat rejected
  const wrong = appendMove(log, 'a', pull(firstId, 0.999));
  ok('out-of-turn pull rejected (wrong-seat)', wrong.ok === false && wrong.reason === 'wrong-seat');
  // steady from either seat accepted
  log = appendMove(log, 'a', { type: 'steady', by: 'a' }).log;
  const afterSteady = replayAsync(log);
  ok('partner steady accepted + token spent', afterSteady.tokens.a === 1, JSON.stringify(afterSteady.tokens));
  // cool by turn seat
  const legal = legalPulls(afterSteady);
  const target = legal.find((l) => buildDeckFromSeed(seed).find((b) => b.id === l.blockId)?.heat >= 4);
  if (target) {
    const cr = appendMove(log, 'b', { type: 'cool', blockId: target.blockId, by: 'b' });
    ok('cool by turn seat accepted', cr.ok === true);
    const afterCool = replayAsync(cr.log);
    const blk = afterCool.layers.flat().find((b) => b.id === target.blockId);
    ok('cool reduced heat by 2', blk && blk.heat === buildDeckFromSeed(seed).find((b) => b.id === target.blockId).heat - 2);
  } else {
    ok('cool target exists in seeded deck', false, 'no heat>=4 legal block');
  }
  // serialize round-trip
  const round = parseLog(serializeLog(log));
  ok('blob round-trip preserves log', JSON.stringify(round) === JSON.stringify(log));
  ok('chain validates', validateChain(log).ok === true);
}

// collapse path: roll 0 collapses; pendingTurn = either; resume restores
{
  const seed = 11;
  let log = appendMove([], 'a', init(seed)).log;
  const firstId = buildDeckFromSeed(seed)[0].id;
  log = appendMove(log, 'a', pull(firstId, 0.0)).log;
  const st = replayAsync(log);
  ok('roll 0 collapses', st.phase === 'fallen');
  ok('pendingTurn either after collapse', pendingTurn(log).either === true);
  const pullWhileFallen = appendMove(log, 'b', pull(firstId, 0.999));
  ok('pull while fallen rejected', pullWhileFallen.ok === false && pullWhileFallen.reason === 'wrong-phase');
  log = appendMove(log, 'b', { type: 'resume' }).log;
  ok('resume returns to build', replayAsync(log).phase === 'build');
}

// pause/resume + redeal chain continuity (seq never resets)
{
  const seed = 3;
  let log = appendMove([], 'a', init(seed)).log;
  log = appendMove(log, 'b', { type: 'pause' }).log;
  ok('pause by either seat accepted', replayAsync(log).phase === 'repair');
  log = appendMove(log, 'a', { type: 'resume' }).log;
  const midRedeal = appendMove(log, 'a', { type: 'redeal', seed: seed + 1 });
  ok('mid-build redeal refused', midRedeal.ok === false && midRedeal.reason === 'wrong-phase');
  // play to a terminal phase with safe rolls, then the redeal is legal
  for (let i = 0; i < 40; i++) {
    const cur = replayAsync(log);
    if (cur.phase === 'summit' || cur.phase === 'exhausted') break;
    if (cur.phase === 'fallen' || cur.phase === 'repair') { log = appendMove(log, 'a', { type: 'resume' }).log; continue; }
    const legal = cur.layers.slice(0, -1).flat()[0];
    const r = appendMove(log, cur.turn, { type: 'pull', blockId: legal.id, roll: 0.999, tremble: 0, charge: 2.5 });
    if (!r.ok) break;
    log = r.log;
  }
  ok('run reached a terminal phase', ['summit', 'exhausted'].includes(replayAsync(log).phase), replayAsync(log).phase);
  log = appendMove(log, 'a', { type: 'redeal', seed: seed + 1 }).log;
  const st = replayAsync(log);
  ok('redeal resets placements, chain intact', st.placements === 0 && validateChain(log).ok === true);
  ok('seq continues after redeal', nextSeq(log) === log.length && log[log.length - 1].seq === log.length - 1);
}

// wire integrity: gap / dup init / bad first rejected; garbage blob -> empty
{
  const seed = 5;
  let log = appendMove([], 'a', init(seed)).log;
  log = appendMove(log, 'a', pull(buildDeckFromSeed(seed)[0].id, 0.999)).log;
  const gapped = log.map((m, i) => (i === 1 ? { ...m, seq: 7 } : m));
  ok('seq gap detected', validateChain(gapped).ok === false);
  const dupInit = [...log, { seq: 2, by: 'b', ev: init(9) }];
  ok('duplicate init detected', validateChain(dupInit).ok === false);
  ok('garbage blob parses to empty', parseLog('not json{{').length === 0);
  ok('wrong-version blob parses to empty', parseLog(JSON.stringify({ v: 2, moves: log })).length === 0);
}

// consts versioning: unknown version rejected at init; v2 accepted + replayed
{
  const bad = appendMove([], 'a', { type: 'init', seed: 5, constsV: 99 });
  ok('unknown constsV rejected (bad-init)', bad.ok === false && bad.reason === 'bad-init');
  const good = appendMove([], 'a', { type: 'init', seed: 5, constsV: 2 });
  ok('known constsV=2 accepted', good.ok === true && replayAsync(good.log).constsV === 2 && replayAsync(good.log).summitAt === 20);
}

// admit validation: only the last puller, right after their pull
{
  const seed = 31;
  let log = appendMove([], 'a', { type: 'init', seed }).log;
  const id0 = buildDeckFromSeed(seed)[0].id;
  log = appendMove(log, 'a', { type: 'pull', blockId: id0, roll: 0.999 }).log;
  ok('admit by last puller accepted', appendMove(log, 'a', { type: 'admit', by: 'a' }).ok === true);
  ok('admit by non-puller rejected', appendMove(log, 'b', { type: 'admit', by: 'b' }).ok === false);
  const afterSteady = appendMove(log, 'b', { type: 'steady', by: 'b' }).log;
  ok('admit after non-pull rejected', appendMove(afterSteady, 'a', { type: 'admit', by: 'a' }).ok === false);
}

// summit: pendingTurn done
{
  const seed = 21;
  let log = appendMove([], 'a', init(seed)).log;
  let st = replayAsync(log);
  for (let i = 0; i < 80 && st.phase === 'build'; i++) {
    const legal = legalPulls(st);
    if (!legal.length) break;
    const r = appendMove(log, st.turn, pull(legal[0].blockId, 0.999));
    if (!r.ok) break;
    log = r.log;
    st = replayAsync(log);
  }
  ok('async chain reaches summit', st.phase === 'summit');
  ok('pendingTurn done at summit', pendingTurn(log).done === true);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
