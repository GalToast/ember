/**
 * fix300 #21-30 — degenerate strategies in the local games, priced.
 * Each block sims the degenerate line AND an honest line: the degenerate
 * line must no longer dominate, honest play must still win reasonably.
 * Before-numbers (HEAD 2f4ccb8) are in each comment.
 * Run: node --experimental-strip-types --no-warnings tests/games-degenerate-300.test.mjs
 */
import * as cas from '../src/lib/minigames/cascade.ts';
import * as sig from '../src/lib/minigames/signal.ts';
import * as tr from '../src/lib/minigames/trade.ts';
import * as bd from '../src/lib/minigames/blind-draw.ts';
import * as tp from '../src/lib/minigames/tower-pull.ts';
import * as gt from '../src/lib/minigames/gravity-tower.ts';
import * as life from '../src/lib/minigames/life.ts';
import * as ral from '../src/lib/minigames/compliment-rally.ts';
import * as wheel from '../src/lib/wheel.ts';

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};
const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; };

// ---- #21 Cascade: always-bold won 961/1000 blind --------------------------
{
  const play = (seed, pick) => {
    let s = cas.begin(cas.initRun(), seed);
    const R = rng(seed * 31 + 7);
    while (s.phase !== 'result') {
      if (s.phase === 'run') {
        const [a, b] = pick(s, R);
        s = cas.tap(s, 'a', a); s = cas.tap(s, 'b', b);
        s = cas.advance(s, 99999, seed);
      } else if (s.phase === 'beat') s = cas.endBeat(s, seed);
      else break;
    }
    return s.won;
  };
  const boldSide = (s) => s.current.stakes.indexOf('bold');
  const safeSide = (s) => s.current.stakes.indexOf('safe');
  let alt = 0;
  const N = 1000;
  const alwaysBold = Array.from({ length: N }, (_, i) => play(i, (s) => [boldSide(s), boldSide(s)])).filter(Boolean).length;
  const alwaysSafe = Array.from({ length: N }, (_, i) => play(i, (s) => [safeSide(s), safeSide(s)])).filter(Boolean).length;
  const stakeAlt = Array.from({ length: N }, (_, i) => play(i, (s) => { const side = (alt++ % 2 === 0) ? boldSide(s) : safeSide(s); return [side, side]; })).filter(Boolean).length;
  // honest: both read the event — agree 90% of events, bold-leaning when they agree
  const honest = Array.from({ length: N }, (_, i) => play(i, (s, R) => {
    const agree = R() < 0.9;
    const side = R() < 0.55 ? boldSide(s) : safeSide(s);
    return [side, agree ? side : 1 - side];
  })).filter(Boolean).length;
  check('#21 always-bold no longer wins blind', alwaysBold === 0, alwaysBold);
  check('#21 always-safe no longer wins blind', alwaysSafe === 0, alwaysSafe);
  check('#21 stake-alternating convention stalls', stakeAlt === 0, stakeAlt);
  check('#21 honest reading still wins reasonably', honest > N * 0.12, honest);
  console.log(`    cascade/${N}: alwaysBold=${alwaysBold} alwaysSafe=${alwaysSafe} stakeAlt=${stakeAlt} honest90=${honest}`);
}

// ---- #22 Signal: alternating convention 18/18; recall alone 14 >= goal 12 --
{
  const run = (targets, guessFn) => {
    let s = sig.beginSignal(sig.initSignal(0), 0);
    for (let r = 0; r < sig.ROUNDS; r++) {
      for (const d of sig.DIAL_ORDER) s = sig.setDial(s, d, targets[r][d]);
      s = sig.commitPsychic(s); s = sig.passVeil(s);
      for (const d of sig.hiddenForRound(r)) s = sig.setDial(s, d, guessFn(r, d, targets[r][d]));
      s = sig.commitGuess(s); s = sig.nextRound(s, 0);
    }
    return sig.goalPoints(s);
  };
  const A = { heat: 8, pace: 2, closeness: 4 }, B = { heat: 3, pace: 4, closeness: 2 };
  const alternating = run([A, B, A, B], (r, d, t) => t);
  check('#22 alternating convention under goal', alternating < sig.GOAL, alternating);
  const prompts = [0, 1, 2, 3].map((r) => sig.promptIndexFor(7, r));
  check('#22 four distinct prompts (no recall re-deal)', new Set(prompts).size === 4, prompts);
  // honest: meanings follow prompts (varied, off-rail), guesser within a step
  const honestTargets = [
    { heat: 8, pace: 2, closeness: 4 }, { heat: 4, pace: 3, closeness: 2 },
    { heat: 7, pace: 4, closeness: 3 }, { heat: 3, pace: 2, closeness: 4 },
  ];
  const honest = run(honestTargets, (r, d, t) => (r % 2 === 0 ? t : t + 1));
  check('#22 honest reading still reaches goal', honest >= sig.GOAL, honest);
  console.log(`    signal: alternating=${alternating} honest=${honest} goal=${sig.GOAL}`);
}

// ---- #23 Trade: identical honest 6/6 lost; lying distance-2 alt 8/7 won ---
{
  const play = (seed, rankFn) => {
    let s = tr.beginTrade(tr.initTrade(), seed);
    for (let r = 0; r < tr.ROUNDS; r++) {
      const deal = s.rounds[r].deal;
      const [ra, rb, pick] = rankFn(deal, r, s);
      for (const id of ra) s = tr.rank(s, id, s.draft.length);
      s = tr.commitRank(s); s = tr.passVeil(s);
      for (const id of rb) s = tr.rank(s, id, s.draft.length);
      s = tr.commitRank(s);
      if (s.phase === 'negotiate') { s = tr.settle(s, pick, 0); s = tr.settle(s, pick, 1); }
      s = tr.playRound(s);
    }
    return tr.goalProgress(s);
  };
  const identical = play(7, (d) => [d, d, d[0]]);
  check('#23 identical honest rankings win', identical.hit && identical.a === 9, identical);
  const lying = play(7, (d, r) => r % 2
    ? [[d[1], d[0], d[2]], [d[0], d[2], d[1]], d[0]]
    : [[d[0], d[2], d[1]], [d[1], d[0], d[2]], d[0]]);
  check('#23 fabricated alternating rankings lose', !lying.hit, lying);
  // do-nothing: untouched drafts use per-seat presentation order
  let untouchedAgree = 0;
  for (let seed = 0; seed < 200; seed++) {
    const a = tr.presentationFor(seed, 0, 0), b = tr.presentationFor(seed, 0, 1);
    if (a.every((id, i) => id === b[i])) untouchedAgree++;
  }
  check('#23 untouched drafts never agree by construction', untouchedAgree === 0, untouchedAgree);
  // honest sim: correlated tastes, best-compromise negotiation
  const R = rng(42);
  let wins = 0; const N = 2000;
  for (let i = 0; i < N; i++) {
    const p = play(i, (deal) => {
      const sh = () => [...deal].sort(() => R() - 0.5);
      const ra = sh(); const rb = R() < 0.4 ? ra : sh();
      let best = deal[0], bs = -1;
      for (const id of deal) {
        const sc = Math.min(tr.rankPoints(ra, id), tr.rankPoints(rb, id)) * 10 + tr.rankPoints(ra, id) + tr.rankPoints(rb, id);
        if (sc > bs) { bs = sc; best = id; }
      }
      return [ra, rb, best];
    });
    if (p.hit) wins++;
  }
  check('#23 honest compromise wins reasonably', wins > N * 0.5, wins);
  console.log(`    trade: identical=${identical.a}/${identical.b} lying=${lying.a}/${lying.b} honest=${wins}/${N} goal=${tr.EACH_GOAL}`);
}

// ---- #24 BlindDraw: agreed straight line 1.0 x3; retry redraws shown shape -
{
  const line = [{ x: 0.39, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.61, y: 0.5 }];
  check('#24 straight line is not a valid shape', !bd.isValidStroke(line));
  check('#24 straight line earns ~0 score', bd.scoreStroke(line, line) < 0.05, bd.scoreStroke(line, line));
  const heart = [];
  for (let i = 0; i <= 24; i++) { const t = (i / 24) * Math.PI * 2; heart.push({ x: 0.5 + 0.22 * Math.sin(t) ** 3, y: 0.52 - 0.2 * (0.8 * Math.cos(t) - 0.3 * Math.cos(2 * t)) }); }
  check('#24 honest bent shape is valid', bd.isValidStroke(heart), { extent: bd.strokeExtent(heart), dev: bd.strokeDeviation(heart) });
  check('#24 honest near-copy still scores over the top-band gate', bd.scoreStroke(heart, heart.map((p) => ({ x: p.x + 0.015, y: p.y - 0.01 }))) > bd.TOP_BAND_MIN_SCORE);
  // retry: same shape redrawn is refused; a different shape is accepted
  let round = bd.beginRun(3);
  round = bd.submitDraw(round, heart);
  check('#24 first shape accepted', round.phase === 'veil');
  round = { ...round, phase: 'judge', score: 0.1 };
  round = bd.retry(round);
  check('#24 retry returns to draw', round.phase === 'draw');
  check('#24 redrawn shown shape is a repeat', bd.isRepeatShape(round, heart));
  check('#24 repeat shape refused at submit', bd.submitDraw(round, heart).phase === 'draw');
  const wave = Array.from({ length: 25 }, (_, i) => ({ x: 0.2 + i * 0.025, y: 0.5 + 0.15 * Math.sin(i / 3) }));
  check('#24 different shape accepted on retry', bd.submitDraw(round, wave).phase === 'veil');
}

// ---- #25 TowerPull: safest+max-hold 76.7% vs safest+250ms 0.7% -------------
{
  const sim = (policy, holdFn, seeds = 600) => {
    let summit = 0;
    for (let seed = 0; seed < seeds; seed++) {
      const R = tp.mulberry32(seed * 7 + 1);
      const blocks = tp.heatSpread(seed).map((h, i) => ({ id: 'b' + i, heat: h, weight: 1 }));
      let s = tp.initialTower(blocks);
      while (s.phase === 'build') {
        let best = null;
        for (const l of tp.legalPulls(s)) {
          const b = s.layers[l.layer].find((x) => x.id === l.blockId);
          const v = tp.blockValue(b, l.layer, s.layers.length);
          const score = policy === 'safest' ? -tp.pullRisk(s, b, l.layer) : v * 10 - b.heat;
          if (!best || score > best.score) best = { ...l, b, score };
        }
        const hold = holdFn(best.b.heat);
        let tremble = 0, peak = 0;
        for (let t = 0; t < Math.round(hold / 50); t++) {
          const rate = (0.1 + best.b.heat * 0.055) * (1 + s.wobble);
          tremble = Math.min(1, Math.max(0, tremble + rate * 0.05 + (R() - 0.42) * 0.05));
          peak = Math.max(peak, tremble);
        }
        const r = tp.pull(s, best.blockId, R, peak, tp.chargeFor(hold));
        s = r.state;
        if (s.phase === 'fallen') s = tp.resumeBuild(s);
      }
      if (s.phase === 'summit') summit++;
    }
    return summit / seeds;
  };
  const safestMax = sim('safest', () => 1500);
  const valueMin = sim('value', () => 250);
  const riskAware = sim('value', (heat) => (heat >= 7 ? 600 : heat >= 4 ? 800 : 1100));
  check('#25 safest+max-hold no longer dominates', safestMax < riskAware, { safestMax, riskAware });
  check('#25 value+min-hold no longer dominates', valueMin <= riskAware + 0.05, { valueMin, riskAware });
  check('#25 heat-aware honest holds summit reasonably', riskAware > 0.4 && riskAware < 0.9, riskAware);
  check('#25 charge caps at 1.8', tp.chargeFor(1500) === 1.8 && tp.chargeFor(99999) === 1.8, tp.chargeFor(1500));
  console.log(`    tower: safestMax=${safestMax.toFixed(3)} valueMin=${valueMin.toFixed(3)} riskAware=${riskAware.toFixed(3)}`);
}

// ---- #26 Gravity: keyboard drops 100 -> 2500px, never topple; no goal -----
{
  // blind unaimed drops
  let toppledRuns = 0, maxHeight = 0;
  const kinds = ['light', 'mid', 'heavy'];
  for (let runI = 0; runI < 40; runI++) {
    const st = gt.createState({ groundY: 340 });
    for (let i = 0; i < gt.BLOCK_BUDGET; i++) {
      st.blocks.push(gt.spawnBlock(st, kinds[i % 3]));
      for (let f = 0; f < 150; f++) gt.stepPhysics(st, 1 / 60);
      if (gt.hasToppled(st)) break;
    }
    if (gt.hasToppled(st)) toppledRuns++;
    maxHeight = Math.max(maxHeight, gt.towerHeight(st));
    check('#26 blind stack height bounded by budget', gt.towerHeight(st) <= gt.BLOCK_BUDGET * 25, gt.towerHeight(st));
  }
  check('#26 blind drops topple in most runs', toppledRuns >= 20, toppledRuns);
  // aimed centre stack (drag/keyboard-aim skill) reaches the goal in budget
  const st = gt.createState({ groundY: 340 });
  for (let i = 0; i < gt.BLOCK_BUDGET && !gt.hasWon(st); i++) {
    const b = gt.spawnBlock(st, kinds[i % 3]);
    b.x = 300; b.y = gt.clampDrop(st, b.kind, 300, 340 - gt.towerHeight(st) - 40).y;
    st.blocks.push(b);
    for (let f = 0; f < 150; f++) gt.stepPhysics(st, 1 / 60);
    if (gt.hasToppled(st)) break;
  }
  check('#26 aimed stack can win within budget', gt.hasWon(st), { h: gt.towerHeight(st), n: st.blocks.length, toppled: gt.hasToppled(st) });
  // gust prices mass: light high block moves more than heavy base block
  const g = gt.createState({ groundY: 340 });
  const base = gt.spawnBlock(g, 'heavy'); base.x = 300; base.y = 340 - base.h / 2; base.resting = true;
  const top = gt.spawnBlock(g, 'light'); top.x = 300; top.y = 340 - base.h - top.h / 2; top.resting = true; top.wasStacked = true;
  g.blocks.push(base, top);
  gt.applyGust(g, 1, 0.65);
  check('#26 gust moves light top more than heavy base', top.vx > base.vx * 3, { top: top.vx, base: base.vx });
  // below-ground release clamps onto the plank, no teleport from under it
  const clamped = gt.clampDrop(g, 'mid', 300, 395);
  check('#26 below-ground release clamps above ground', clamped.y + 12.5 <= 340, clamped);
  console.log(`    gravity: blindToppled=${toppledRuns}/40 maxBlindHeight=${maxHeight} aimedHeight=${gt.towerHeight(st)} blocks=${st.blocks.length}`);
}

// ---- #27 Life: together capped ~52%; forced chapters 1881/2000 -------------
{
  const playOut = (seed) => {
    let s = life.beginLife(seed);
    let guard = 0, forced = false;
    while (s.phase !== 'end' && guard++ < 60) {
      if (s.phase === 'decide') {
        if (s.current.id === 'burnout' || s.current.id === 'broke') forced = true;
        const read = (o) => (o.effects.closeness ?? 0) - (o.effects.friction ?? 0) + 0.5 * (o.effects.energy ?? 0) + 0.5 * (o.effects.money ?? 0);
        const side = read(s.current.options[0]) >= read(s.current.options[1]) ? 0 : 1;
        const f = life.chooserFor(s);
        s = life.tapLife(s, f, side);
        s = life.tapLife(s, f === 'a' ? 'b' : 'a', side);
        s = life.resolveChapter(s, seed);
      } else s = life.nextChapter(s, seed);
    }
    return { ending: s.ending, forced };
  };
  const endings = { together: 0, apart: 0, 'story-end': 0 };
  let forced = 0; const N = 2000;
  for (let seed = 0; seed < N; seed++) { const r = playOut(seed); endings[r.ending]++; if (r.forced) forced++; }
  check('#27 together ending no longer capped near 52%', endings.together > N * 0.65, endings);
  check('#27 forced chapters are a consequence, not arithmetic', forced < N * 0.5, forced);
  const care = { closeness: 9, friction: 1, energy: 9, money: 5 };
  const spent = { closeness: 2, friction: 8, energy: 1, money: 5 };
  check('#27 mortality scales with care', life.mortalityRisk(84, care) < life.mortalityRisk(84, spent) / 2,
    { care: life.mortalityRisk(84, care), spent: life.mortalityRisk(84, spent) });
  console.log(`    life/${N}: ${JSON.stringify(endings)} forced=${forced}`);
}

// ---- #28 Rally: gibberish+always-hot 15 in 5 lines; padded echo full ------
{
  const run = (lines, heat = 2, call = 2) => {
    let s = ral.beginRally(ral.initRally());
    for (const t of lines) { s = ral.addCompliment(s, t, call); s = ral.confirmPass(s); s = ral.rateCompliment(s, heat); }
    return s;
  };
  const gibberish = ['zxqv blorp fnord', 'qwix jumbo vexel', 'plonk zither wuzzle', 'krill doxie yamp', 'snarp glint huzza'];
  check('#28 gibberish lines are refused', gibberish.every((t) => ral.complimentRefusal(t) !== null),
    gibberish.map((t) => ral.complimentRefusal(t)));
  check('#28 gibberish cannot reach goal', run(gibberish).score < ral.RALLY_GOAL, run(gibberish).score);
  const padded = [
    'your laugh lights mornings kitchen coffee sunlight',
    'your laugh lights evenings garden wine moonlight',
    'your laugh lights weekends beach roadtrip music',
    'your laugh lights kitchens baking bread honey',
    'your laugh lights roadtrips singing songs windows',
  ];
  const paddedScore = run(padded).score;
  check('#28 padded echo priced, under goal', paddedScore < ral.RALLY_GOAL, paddedScore);
  const honest = [
    'your laugh in the kitchen this morning',
    'the way your hands find mine in sleep',
    'your voice reading the last page aloud',
    'how brave you were with your sister yesterday',
    'your smile when the coffee finally lands',
  ];
  const honestScore = run(honest).score;
  check('#28 honest specific lines still reach goal', honestScore >= ral.RALLY_GOAL, honestScore);
  console.log(`    rally: gibberish=${run(gibberish).score} paddedEcho=${paddedScore} honest=${honestScore} goal=${ral.RALLY_GOAL}`);
}

// ---- #29/#30 Wheel: free rerolls; equal wedges lie about odds -------------
{
  const spans = wheel.segmentSpans();
  const total = wheel.WHEEL_TOTAL_WEIGHT;
  for (const seg of wheel.WHEEL_SEGMENTS) {
    const span = spans.find((s) => s.id === seg.id);
    check(`#30 ${seg.id} wedge share equals weight share`, Math.abs(span.share - seg.weight / total) < 1e-9, span);
    check(`#30 ${seg.id} wedge width equals share of circle`, Math.abs((span.end - span.start) - span.share * 360) < 1e-9, span);
  }
  check('#30 spans tile the circle', Math.abs(spans[spans.length - 1].end - 360) < 1e-9, spans[spans.length - 1]);
  const golden = spans.find((s) => s.id === 'H13');
  check('#30 Golden wedge is honestly small', golden.share < 0.04 && golden.end - golden.start < 14, golden);
  check('#29 decline budget is finite', wheel.WHEEL_MAX_DECLINES === 3);
  // expected spins to fish Golden with at most 3 declines + the kept spin
  const p = golden.share;
  const fishSuccess = 1 - (1 - p) ** (wheel.WHEEL_MAX_DECLINES + 1);
  check('#29 fishing Golden in one card is unlikely', fishSuccess < 0.15, fishSuccess);
  console.log(`    wheel: goldenShare=${(p * 100).toFixed(1)}% fishSuccess4spins=${(fishSuccess * 100).toFixed(1)}%`);
}

console.log(`\ngames-degenerate-300: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
