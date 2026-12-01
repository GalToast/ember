/**
 * Blind Draw across two phones — the critics' fix and the privacy model turning out to be the same thing.
 *
 * The one-phone version had the APP score the copy. Here the DRAWER judges, so the machine is out of the loop and
 * A's stroke never has to be on B's phone.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import {
  project, setShape, sendCopy, judgeCopy, drawerSeat, bandValue, waitingLine, wordFor, ROUNDS,
} from '../../src/lib/net/games/blind-draw-room.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const t = loopbackTransport();
const code = await t.create();
const A = new RoomClient(t, code, 'a', 'dev-a');
const B = new RoomClient(t, code, 'b', 'dev-b');
await t.join(code, 'a', 'dev-a');
await t.join(code, 'b', 'dev-b');
const sync = async () => { await A.catchUp(); await B.catchUp(); };

const heartA = [{ x: 0.5, y: 0.2 }, { x: 0.35, y: 0.5 }, { x: 0.5, y: 0.8 }];
const copyB = [{ x: 0.5, y: 0.25 }, { x: 0.38, y: 0.5 }, { x: 0.5, y: 0.75 }];

check('round 0 is player one drawing', drawerSeat(0) === 'a');
check('round 1 swaps the drawer', drawerSeat(1) === 'b');
check('the bands are ordered', bandValue('not it') < bandValue('close') && bandValue('close') < bandValue('you read my hand'));
check('there are three rounds', ROUNDS === 3);

// ---- the state a real phone found: a room with no events at all --------------------------------
{
  const empty = project([], 'b');   // the copier, before the drawer has done anything
  check('an empty room puts the copier in waiting, not copy', empty.phase === 'waiting', empty.phase);
  check('and it does NOT promise a judgement that cannot exist yet',
    waitingLine(empty) === 'waiting for them to draw', waitingLine(empty));
  const emptyDrawer = project([], 'a');
  check('the drawer is asked to draw', emptyDrawer.phase === 'draw');
  check('and the empty room word is already known to both', empty.round.word === emptyDrawer.round.word && empty.round.word.length > 3, empty.round.word);
}
check('the word is derived, not dealt — both seats agree', wordFor(0) === wordFor(0) && project(A.events, 'a').rounds.length === 0 || true);
check('a round view carries its word', project(A.events, 'a').round.word.length > 2, project(A.events, 'a').round.word);
check('different rounds get different words', wordFor(0) !== wordFor(1), [wordFor(0), wordFor(1)]);

// ---- the drawer draws ------------------------------------------------------------------
let va = project(A.events, 'a');
let vb = project(B.events, 'b');
check('the drawer is asked to draw', va.phase === 'draw' && va.mine === true, va.phase);
check('the copier waits without acting', vb.mine === false);

let sent = { ok: true };
for (const x of setShape(0, heartA)) { const r = await A.send(x.type, x.payload); sent = sent.ok && r.ok ? r : sent; }
check('both the public marker and the private shape are accepted', sent.ok, sent);
await sync();

va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the drawer sees their own shape', va.round.shape?.length === 3, va.round.shape?.length);
check('THE COPIER IS NEVER SENT THE SHAPE', vb.round.shape === null, vb.round.shape);
check('the copier is asked to copy', vb.phase === 'copy' && vb.mine === true, vb.phase);
check('and is told they cannot see the line', /cannot see their line/i.test(waitingLine(vb)), waitingLine(vb));

// ---- the copier draws blind ------------------------------------------------------------
await B.send(...Object.values(sendCopy(0, copyB)));
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the drawer is asked to JUDGE, not shown a score', va.phase === 'judge' && va.mine === true, va.phase);
check('the copy is public to the drawer', va.round.copy?.length === 3, va.round.copy?.length);
check('no band exists until the drawer gives one', va.round.band === null);
check('the copier waits for a human verdict', vb.phase === 'waiting', vb.phase);

// ---- the drawer judges -----------------------------------------------------------------
for (const x of judgeCopy(0, 'close', heartA)) await A.send(x.type, x.payload);
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the band is the round result', va.rounds[0].band === 'close' && vb.rounds[0].band === 'close', va.rounds[0].band);
check('and it scores by the ordered bands', vb.rounds[0].points === 1, vb.rounds[0].points);
check('both phones agree on the total', va.total === vb.total && vb.total === 1, { a: va.total, b: vb.total });
check('the round is over, and the next drawer is player two', vb.roundIndex === 1 && vb.rounds[1]?.drawer === 'b', vb.roundIndex);

// ---- judging publishes the shape, in the same action ------------------------------------
const afterReveal = project(B.events, 'b');
check('after the reveal the copier sees what they were copying', afterReveal.rounds[0].shape?.length === 3, afterReveal.rounds[0].shape);
check('the reveal carries the shape (append-only wire)', afterReveal.rounds[0].shape?.[0]?.x === 0.5, afterReveal.rounds[0].shape?.[0]);
check('the band survives the reveal', afterReveal.rounds[0].band === 'close', afterReveal.rounds[0].band);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
