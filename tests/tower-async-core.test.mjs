// Tower async core (tower-async.ts): append validation, pendingTurn, chain
// integrity, blob round-trip. Pure logic over tower-room replay.
// Run: node --experimental-strip-types --no-warnings tests/tower-async-core.test.mjs
import { appendMove, nextSeq, pendingTurn, replayAsync, validateChain, serializeLog, parseLog, asyncLogKey } from '../src/lib/minigames/tower-async.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

const init = (seed = 42) => ({ type: 'init', seed });

// nextSeq
ok('nextSeq empty -> 0', nextSeq([]) === 0);

// appendMove gates
const onEmpty = appendMove([], 'a', { type: 'pull', blockId: 'x', roll: 0.1, tremble: 0.2 });
ok('pull on empty log -> empty-log', !onEmpty.ok && onEmpty.reason === 'empty-log');
const badInit = appendMove([], 'a', { type: 'init', seed: 1, constsV: 999 });
ok('init with unknown constsV -> bad-init', !badInit.ok && badInit.reason === 'bad-init');
const withInit = appendMove([], 'a', init());
ok('init appends seq 0', withInit.ok && withInit.log[0].seq === 0 && withInit.log[0].by === 'a');
const dupInit = appendMove(withInit.ok ? withInit.log : [], 'a', init(7));
ok('second init -> bad-init', !dupInit.ok && dupInit.reason === 'bad-init');
ok('nextSeq after init -> 1', nextSeq(withInit.ok ? withInit.log : []) === 1);

// pendingTurn progression
ok('pendingTurn empty -> either', pendingTurn([]).either === true);
const log1 = withInit.ok ? withInit.log : [];
const pt1 = pendingTurn(log1);
ok('pendingTurn after init -> seat a', 'seat' in pt1 && pt1.seat === 'a', JSON.stringify(pt1));

const st1 = replayAsync(log1);
const firstBlock = st1.layers.flat()[0];
ok('replay exposes a first block to pull', !!firstBlock?.id, JSON.stringify(st1.layers?.length));
const wrongSeat = appendMove(log1, 'b', { type: 'pull', blockId: firstBlock.id, roll: 0.05, tremble: 0.1 });
ok('pull by wrong seat -> wrong-seat', !wrongSeat.ok && wrongSeat.reason === 'wrong-seat');
const pullA = appendMove(log1, 'a', { type: 'pull', blockId: firstBlock.id, roll: 0.999, tremble: 0.1 });
ok('pull by turn seat appends', pullA.ok && pullA.log[1].seq === 1, pullA.ok ? '' : pullA.reason);
const log2 = pullA.ok ? pullA.log : [];
const pt2 = pendingTurn(log2);
ok('pendingTurn flips to b after A pull', 'seat' in pt2 && pt2.seat === 'b', JSON.stringify(pt2));

// steady: either seat may steady in build; actor mismatch rejected
const stWrong = appendMove(log2, 'a', { type: 'steady', by: 'b' });
ok('steady with mismatched actor -> wrong-seat', !stWrong.ok && stWrong.reason === 'wrong-seat');
const stOk = appendMove(log2, 'b', { type: 'steady', by: 'b' });
ok('steady by either seat in build appends', stOk.ok === true, stOk.ok ? '' : stOk.reason);

// pause / resume phase gates
const pauseBad = appendMove([], 'a', { type: 'pause' });
ok('pause on empty log -> empty-log', !pauseBad.ok && pauseBad.reason === 'empty-log');

// find a fallen seed deterministically: pull hard with tremble 1 until fall or 40 tries
let fallenLog = null;
for (let seed = 1; seed <= 60 && !fallenLog; seed++) {
  let log = appendMove([], 'a', init(seed)).log;
  for (let i = 0; i < 40; i++) {
    const st = replayAsync(log);
    if (st.phase === 'fallen' || st.phase === 'repair') { fallenLog = log; break; }
    if (st.phase !== 'build') break;
    const seat = st.turn;
    // legal pull only (top layer is refused): hardest legal target = bottom layer
    const blk = st.layers[0]?.[0];
    if (!blk) break;
    const r = appendMove(log, seat, { type: 'pull', blockId: blk.id, roll: 0.01, tremble: 1 });
    if (!r.ok) break;
    log = r.log;
  }
}
ok('found a fallen/repair line deterministically', fallenLog !== null && ['fallen', 'repair'].includes(replayAsync(fallenLog).phase), fallenLog ? replayAsync(fallenLog).phase : 'none');
if (fallenLog) {
  const ptF = pendingTurn(fallenLog);
  ok('pendingTurn in fallen/repair -> either', ptF.either === true, JSON.stringify(ptF));
  const resume = appendMove(fallenLog, 'a', { type: 'resume' });
  ok('resume from fallen/repair appends', resume.ok === true, resume.ok ? '' : resume.reason);
  const pullBad = appendMove(fallenLog, replayAsync(fallenLog).turn, { type: 'pull', blockId: 'whatever', roll: 0.1, tremble: 0.1 });
  ok('pull outside build -> wrong-phase', !pullBad.ok && pullBad.reason === 'wrong-phase', pullBad.ok ? 'unexpected ok' : pullBad.reason);
}
const redeal = appendMove(log2, 'b', { type: 'redeal', seed: 9 });
ok('mid-build redeal is refused (it erased the run in progress)', redeal.ok === false && redeal.reason === 'wrong-phase', redeal.ok ? 'appended' : redeal.reason);

// validateChain
ok('validateChain empty -> not ok', validateChain([]).ok === false);
ok('validateChain first-not-init', validateChain([{ seq: 0, by: 'a', ev: { type: 'pull', blockId: 'x', roll: 0.1, tremble: 0.2 } }]).ok === false);
ok('validateChain seq gap', validateChain([...log1, { seq: 5, by: 'a', ev: { type: 'pause' } }]).ok === false);
ok('validateChain duplicate init', validateChain([...log1, { seq: 1, by: 'a', ev: init(3) }]).ok === false);
ok('validateChain good chain', validateChain(log2).ok === true);

// blob round-trip
const blob = serializeLog(log2);
ok('serializeLog carries version + moves', blob.includes('"v":1') && blob.includes('"moves"'));
const parsed = parseLog(blob);
ok('parseLog round-trips', parsed.length === log2.length && parsed[1].seq === 1);
ok('parseLog null -> []', parseLog(null).length === 0);
ok('parseLog garbage -> []', parseLog('{nope').length === 0);
ok('parseLog wrong version -> []', parseLog(JSON.stringify({ v: 2, moves: log2 })).length === 0);
ok('parseLog invalid chain -> []', parseLog(serializeLog([{ seq: 3, by: 'a', ev: init() }])).length === 0);
ok('asyncLogKey shape', asyncLogKey('ABCD') === 'ember.towerasync.ABCD');
ok('replayAsync empty -> fresh build state', replayAsync([]).phase === 'build');

{
  const st = replayAsync(log1);
  const topId = st.layers[st.layers.length - 1][0].id;
  const r = appendMove(log1, 'a', { type: 'pull', blockId: topId, roll: 0.999, tremble: 0.1 });
  ok('appendMove top-layer pull -> illegal-pull', !r.ok && r.reason === 'illegal-pull', JSON.stringify(r));
  const ghost = appendMove(log1, 'a', { type: 'pull', blockId: 'nope', roll: 0.999, tremble: 0.1 });
  ok('appendMove nonexistent pull -> illegal-pull', !ghost.ok && ghost.reason === 'illegal-pull');
}
console.log(`\ntower-async-core: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
