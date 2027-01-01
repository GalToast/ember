/**
 * fix200 lane E regressions — bugs #46-60 (ember-100-more-bugs-20261230.md).
 * Local minigame pricing / rules / corrupt-input crashes, each with the
 * sim or fixture that proved it. Run:
 *   node --experimental-strip-types --no-warnings tests/fix200-lane-e.test.mjs
 */
import * as TP from '../src/lib/minigames/tower-pull.ts';
import * as Life from '../src/lib/minigames/life.ts';
import { appendMove, replayAsync, MAX_SEGMENT_MOVES } from '../src/lib/minigames/tower-async.ts';
import { scoreDialFor, run as signalRun } from '../src/lib/minigames/signal.ts';
import { rewardFor, bandFor, heatFor } from '../src/lib/minigames/hot-cold.ts';
import { initRally, beginRally, addCompliment, confirmPass, rateCompliment, complimentRefusal } from '../src/lib/minigames/compliment-rally.ts';
import { initRound, beginRound, submitDraw, submitCopy, judgeCopy } from '../src/lib/minigames/blind-draw.ts';
import { createState, stepPhysics, hasToppled } from '../src/lib/minigames/gravity-tower.ts';
import { initStack, beginStack, chooseStake, tick as stackTick } from '../src/lib/minigames/stack.ts';
import { mergeRecord, sanitizeRecord, anchorsFromRecord, initRun } from '../src/lib/minigames/cascade.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

// ---- #46 Tower Pull: hottest + minimum hold is not a 98.4% summit line ----
{
  const tremble = (heat, held, wob, rng) => {
    let tr = 0; const rate = (0.1 + heat * 0.055) * (1 + wob);
    for (let i = 0; i < Math.floor(held / 50); i++) tr = Math.min(1, Math.max(0, tr + rate * 0.05 + (rng() - 0.42) * 0.05));
    return tr;
  };
  const play = (seed, policy) => {
    const rng = TP.mulberry32(seed);
    let s = TP.initialTower(TP.heatSpread(seed ^ 0x9e3779b9, 54).map((h, i) => ({ id: 'b' + i, heat: h, weight: 1 })));
    while (s.phase !== 'summit' && s.phase !== 'exhausted' && s.moves < 80) {
      const legal = TP.legalPulls(s); if (!legal.length) break;
      const blk = (l) => s.layers[l.layer].find((b) => b.id === l.blockId);
      let pick, held;
      if (policy === 'hottest') { pick = legal.reduce((a, b) => (blk(b).heat > blk(a).heat ? b : a)); held = 250; }
      else {
        pick = legal.reduce((a, b) => {
          const vb = TP.blockValue(blk(b), b.layer, 0), va = TP.blockValue(blk(a), a.layer, 0);
          return vb !== va ? (vb > va ? b : a) : (blk(b).heat < blk(a).heat ? b : a);
        });
        const h = blk(pick).heat; held = h >= 7 ? 300 : h >= 4 ? 700 : 1500;
      }
      if (s.wobble > 0.55 && (s.tokens.a || s.tokens.b)) s = TP.steady(s, s.tokens[s.turn] ? s.turn : (s.turn === 'a' ? 'b' : 'a'));
      const r = TP.pull(s, pick.blockId, rng, tremble(blk(pick).heat, held, s.wobble, rng), TP.chargeFor(held));
      if (r.ok === 'collapsed') s = TP.resumeBuild(r.state);
      else if (r.ok) s = r.state;
      else break;
    }
    return s.phase === 'summit';
  };
  const N = 1000;
  const hottest = Array.from({ length: N }, (_, i) => play(100000 + i, 'hottest')).filter(Boolean).length / N;
  const aware = Array.from({ length: N }, (_, i) => play(100000 + i, 'aware')).filter(Boolean).length / N;
  ok('#46 hottest+min-hold summits well under the old 98.4%', hottest < 0.85, hottest.toFixed(3));
  ok('#46 heat-aware play beats hottest+min-hold', aware > hottest + 0.05, `${aware.toFixed(3)} vs ${hottest.toFixed(3)}`);
}

// ---- #47 Life: blind align-alternate with inserted splits ends apart ----
{
  const play = (seed, fn) => {
    let s = Life.beginLife(seed), g = 0;
    while (s.phase !== 'end' && g++ < 40) {
      if (s.phase === 'chapter') { s = Life.nextChapter(s, seed); continue; }
      const [a, b] = fn(s);
      for (let k = 0; k < 2; k++) { const w = Life.chooserFor(s); s = Life.tapLife(s, w, w === 'a' ? a : b); }
      s = Life.resolveChapter(s, seed);
    }
    return s.ending;
  };
  for (const [name, fn] of [
    ['align-alt split every 2nd', (s) => (s.chapter % 2 ? [s.chapter % 2, 1 - (s.chapter % 2)] : [s.chapter % 2, s.chapter % 2])],
    ['align-alt split every 3rd', (s) => [s.chapter % 2, s.chapter % 3 === 2 ? 1 - (s.chapter % 2) : s.chapter % 2]],
  ]) {
    const e = {};
    for (let seed = 0; seed < 300; seed++) { const x = play(seed, fn); e[x] = (e[x] || 0) + 1; }
    ok(`#47 blind ${name} usually ends apart (was 0/300)`, (e.apart || 0) > 150, JSON.stringify(e));
  }
  const e = {};
  for (let seed = 0; seed < 300; seed++) {
    const x = play(seed, (s) => {
      const score = (o) => (o.effects.closeness ?? 0) - (o.effects.friction ?? 0) + 0.3 * ((o.effects.energy ?? 0) + (o.effects.money ?? 0));
      const a = score(s.current.options[0]) >= score(s.current.options[1]) ? 0 : 1;
      return [a, a];
    });
    e[x] = (e[x] || 0) + 1;
  }
  // fix300 #27 supersedes apart===0: halved mortality + recovery let lives
  // run long enough to end apart sometimes (was: story-end cut them first).
  // Together must still dominate content-reading aligned play.
  ok('#47/#27 content-reading life usually ends together, apart is the minority',
    (e.together || 0) > 180 && (e.apart || 0) < 90 && (e.together || 0) > (e.apart || 0) * 3, JSON.stringify(e));
}

// ---- #48 Life align objectives are feasible on every seed ----
{
  let impossible = 0, align = 0;
  for (let seed = 0; seed < 7000; seed++) {
    for (const o of Object.values(Life.dealObjectives(seed))) {
      if (o.kind !== 'align') continue;
      align++;
      let n = 0;
      for (let ch = 0; ch < Life.AGES.length; ch++) if (Life.eventFor(ch, seed, []).category === o.category) n++;
      if (n < o.min) impossible++;
    }
  }
  ok('#48 no dealt align objective is impossible (was 30-40% of seeds)', impossible === 0 && align > 0, `${impossible}/${align}`);
}

// ---- #49 + #56 Tower Async: redeal terminal-only, tuning preserved, no-ops refused, log bounded ----
{
  let log = appendMove([], 'a', { type: 'init', seed: 7, constsV: 2 }).log;
  ok('#49 mid-build redeal refused', appendMove(log, 'a', { type: 'redeal', seed: 8 }).ok === false);
  ok('#56 cool on a nonexistent block refused as no-op', (() => { const r = appendMove(log, 'a', { type: 'cool', blockId: 'nope', by: 'a' }); return !r.ok && r.reason === 'no-op'; })());
  // drive the v2 session (summit 20) to terminal with safe rolls, then redeal
  for (let i = 0; i < 40; i++) {
    const cur = replayAsync(log);
    if (cur.phase === 'summit' || cur.phase === 'exhausted') break;
    if (cur.phase !== 'build') { log = appendMove(log, 'a', { type: 'resume' }).log; continue; }
    const legal = cur.layers.slice(0, -1).flat()[0];
    log = appendMove(log, cur.turn, { type: 'pull', blockId: legal.id, roll: 0.999, tremble: 0, charge: 2.5 }).log;
  }
  const done = replayAsync(log);
  ok('#49 session reached terminal', done.phase === 'summit' || done.phase === 'exhausted', done.phase);
  const redealt = appendMove(log, 'b', { type: 'redeal', seed: 99 });
  ok('#49 redeal after terminal appends', redealt.ok === true, redealt.ok ? '' : redealt.reason);
  const after = redealt.ok ? replayAsync(redealt.log) : null;
  ok('#49 redeal preserves the session tuning version', after?.constsV === 2 && after?.summitAt === 20, JSON.stringify(after && { v: after.constsV, s: after.summitAt }));

  // pause/resume cannot grow the log without bound
  let spam = appendMove([], 'a', { type: 'init', seed: 1 }).log;
  let refused = null;
  for (let i = 0; i < 400 && !refused; i++) {
    const r = appendMove(spam, 'a', { type: i % 2 ? 'resume' : 'pause' });
    if (!r.ok) refused = r; else spam = r.log;
  }
  // fix300 #14 supersedes the cap path: a pause right after resume (no real
  // move between) is refused as no-op, so cycling never fills the segment.
  ok('#56/#14 pause/resume spam refused before the segment cap', refused?.reason === 'no-op' && spam.length === 3 && spam.length <= MAX_SEGMENT_MOVES + 1, `${refused?.reason} len=${spam.length}`);
}

// ---- #50 + #51 Signal pricing / run counts ----
{
  ok('#50 missing a rail by one pays no more than reading it exactly', scoreDialFor('heat', 10, 9) <= scoreDialFor('heat', 10, 10) && scoreDialFor('heat', 10, 10) === 1);
  ok('#50 neutral target: near pays no more than exact', scoreDialFor('closeness', 3, 2) <= scoreDialFor('closeness', 3, 3));
  ok('#50 a specific meaning read exactly still pays 3', scoreDialFor('heat', 9, 9) === 3);
  const state = {
    phase: 'end', roundIndex: 0, draft: { heat: 6, pace: 3, closeness: 3 },
    rounds: [{ promptIndex: 0, psychic: 'a', target: { heat: 10, pace: 3, closeness: 3 }, guess: { heat: 10, pace: 3, closeness: 3 }, score: { closeness: 1 } }],
  };
  const r = signalRun(state);
  ok('#51 a priced exact read counts as landed', r.exact === 1 && r.attempted === 1, JSON.stringify(r));
}

// ---- #52 + #57 Hot & Cold rung pricing / found heat ----
{
  ok('#52 close stake no longer doubles far (triangulation taps 4.65 vs 3.70)', rewardFor('close') / rewardFor('far') < 1.4, `${rewardFor('close')}/${rewardFor('far')}`);
  ok('#52 stakes still ordered close > wide > far', rewardFor('close') > rewardFor('wide') && rewardFor('wide') > rewardFor('far'));
  ok('#57 a found tap on wide/far is band found, heat 5', bandFor(0.1, 'wide') === 'found' && heatFor(0.1, 'wide') === 5 && heatFor(0.13, 'far') === 5);
  ok('#57 the same distance on close is still just hot', bandFor(0.1, 'close') === 'hot' && heatFor(0.1, 'close') === 4);
}

// ---- #53 + #59 Rally echo pricing, scorching token, tokenizer ----
{
  const send = (s, text, call, heat) => rateCompliment(confirmPass(addCompliment(s, text, call)), heat);
  let s = beginRally(initRally());
  s = send(s, 'your laugh in the morning undoes me completely', 2, 2);
  const first = s.score;
  s = send(s, 'morning light and your laugh softly', 2, 2);
  ok('#53 honest lines sharing laugh/morning are not echo-priced', first === 3 && s.score === 6, `${first} -> ${s.score}`);

  let e = beginRally(initRally());
  e = send(e, 'bright steady hands', 2, 2); // a writes, b rates
  e = send(e, 'bright steady hands', 1, 3); // b repeats, a rates scorching: echo
  ok('#53 echo line still priced at 1', e.lastRating.points === 1, JSON.stringify(e.lastRating));
  ok('#53 echo does not burn the scorching token', e.scorchingLeft.a === 1, JSON.stringify(e.scorchingLeft));

  ok('#59 a Chinese compliment is accepted', complimentRefusal('你的笑容真好看') === null, complimentRefusal('你的笑容真好看'));
  ok('#59 bare numbers are not a compliment', complimentRefusal('123 456 789') !== null);
  ok('#59 numbers do not pad a short line', complimentRefusal('lovely 123 456') !== null);
}

// ---- #54 Blind Draw best is the judged band only ----
{
  const line = [{ x: 0.2, y: 0.5 }, { x: 0.5, y: 0.2 }, { x: 0.8, y: 0.5 }];
  let r = beginRound(initRound(3));
  r = submitDraw(r, line);
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, line);
  ok('#54 perfect machine score does not set best before judging', r.score === 1 && r.best === null, `${r.score}/${r.best}`);
  r = judgeCopy(r, 'not it');
  ok("#54 'not it' shows best 0, not 100%", r.best === 0 && r.judgedBest === 0 && r.scores[0] === 0, JSON.stringify({ best: r.best, judged: r.judgedBest }));
}

// ---- #55 Gravity bridging block rests on the combined span ----
{
  const s = createState({ groundY: 400 });
  const mk = (id, x, y, w, h) => ({ id, kind: 'mid', x, y, w, h, vx: 0, vy: 0, angleVa: 0, omega: 0, resting: true, wasStacked: false });
  const left = mk('L', 230, 387.5, 60, 25);   // spans 200-260
  const right = mk('R', 370, 387.5, 60, 25);  // spans 340-400
  const bridge = mk('B', 300, 362.5, 160, 25); // spans 220-380, COM over the gap
  bridge.wasStacked = true;
  s.blocks.push(left, right, bridge);
  for (let i = 0; i < 600; i++) stepPhysics(s, 1 / 60);
  ok('#55 bridging block stays put (no tip/slide)', Math.abs(bridge.x - 300) < 1 && Math.abs(bridge.angleVa) < 0.01 && bridge.resting, `x=${bridge.x} angle=${bridge.angleVa}`);
  ok('#55 bridged tower has not toppled', !hasToppled(s));
}

// ---- #58 Stack act overshoot does not eat the next act ----
{
  let s = beginStack(initStack());
  s = chooseStake(chooseStake(s, 'a', 'steady'), 'b', 'steady');
  s = { ...s, t: 29900, beatIndex: 39 }; // act 1 beats exhausted, 100ms left
  s = stackTick(s, 350); // frame overshoots the boundary by 250ms
  ok('#58 clock clamps to the act boundary', s.phase === 'stake' && s.actIndex === 1 && s.t === 30000, `t=${s.t} phase=${s.phase} act=${s.actIndex}`);
  s = chooseStake(chooseStake(s, 'a', 'steady'), 'b', 'steady');
  ok('#58 next act starts with its full first-beat window', s.phase === 'run' && s.t === 30000 && s.beatIndex === 0, `t=${s.t}`);
}

// ---- #60 Cascade corrupt anchor record ----
{
  const corrupt = { 'money:0': -1, 'family:1': 1e12, 'play:0': 2.7, 'junk:0': 5, 'time:9': 3, 'work:0': 'x', 'mess:1': NaN };
  let merged = null, threw = false;
  try { merged = mergeRecord(corrupt, { ...initRun(), divergences: ['money:1'] }); } catch { threw = true; }
  ok('#60 mergeRecord survives a corrupt record', !threw && merged !== null);
  ok('#60 counts are sanitized, capped and decayed (overflow)', merged.record['money:0'] === undefined && merged.record['family:1'] === 3 && merged.record['play:0'] === 1 && merged.record['money:1'] === 1, JSON.stringify(merged.record));
  ok('#60 anchorsFromRecord survives garbage', JSON.stringify(anchorsFromRecord(corrupt)) === JSON.stringify(['family', 'play']));
  ok('#60 sanitizeRecord rejects non-objects', JSON.stringify(sanitizeRecord(null)) === '{}' && JSON.stringify(sanitizeRecord([1, 2])) === '{}');
}

console.log(`\nfix200-lane-e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
