/**
 * Overflow games lane (2026-12-31): the proven-beyond-100 items from the
 * three 100-bug audits, local-minigames domain. Each check names the
 * overflow claim it pins so a revert fails loudly.
 */
import { readFileSync } from 'node:fs';
import * as hc from '../src/lib/minigames/hot-cold.ts';
import * as bd from '../src/lib/minigames/blind-draw.ts';
import * as st from '../src/lib/minigames/stack.ts';
import * as pu from '../src/lib/minigames/pulse.ts';
import * as rally from '../src/lib/minigames/compliment-rally.ts';
import * as trade from '../src/lib/minigames/trade.ts';
import * as signal from '../src/lib/minigames/signal.ts';
import * as cascade from '../src/lib/minigames/cascade.ts';
import * as life from '../src/lib/minigames/life.ts';
import * as tower from '../src/lib/minigames/tower-pull.ts';
import { makeTargets } from '../src/lib/shoot.ts';
import { projectCascade, validateCascadeEvent } from '../src/lib/net/games/cascade-room.ts';
import { projectPulse, validatePulseEvent } from '../src/lib/net/games/pulse-room.ts';

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// ---- Hot & Cold: keyboard centre only + ellipse geometry -------------------
{
  let cur = { x: 0.5, y: 0.5 };
  cur = hc.keyboardCursor(cur, 'ArrowLeft');
  cur = hc.keyboardCursor(cur, 'ArrowUp');
  check('hot-cold keyboard cursor leaves the centre', cur.x === 0.45 && cur.y === 0.45, cur);
  check('hot-cold keyboard fine step is a hundredth',
    Math.abs(hc.keyboardCursor(cur, 'ArrowRight', true).x - 0.46) < 1e-9);
  check('hot-cold keyboard cursor clamps to the field',
    hc.keyboardCursor({ x: 0.01, y: 0.5 }, 'ArrowLeft').x === 0);
  // ellipse: on a field twice as tall as wide, 0.035 of height is the same
  // physical length as 0.07 of width — both must measure FOUND_RADIUS
  const dx = hc.distance({ x: 0.5, y: 0.5 }, { x: 0.57, y: 0.5 }, 2);
  const dy = hc.distance({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.535 }, 2);
  check('hot-cold distance is aspect-correct (circle, not ellipse)',
    Math.abs(dx - dy) < 1e-9 && Math.abs(dx - hc.FOUND_RADIUS) < 1e-9, { dx, dy });
  const src = read('src/components/minigames/HotCold.svelte');
  check('hot-cold surface wires cursor + aspect', /keyboardCursor/.test(src) && /seek\(g, p, aspect\)/.test(src));
}

// ---- BlindDraw: scoring freeze ---------------------------------------------
{
  const zig = (n) => Array.from({ length: n }, (_, i) => ({ x: i % 2 ? 0.95 : 0.05, y: (i / n) * 0.9 + 0.05 }));
  const t0 = Date.now();
  const score = bd.scoreStroke(zig(1000), zig(1000));
  const ms = Date.now() - t0;
  check('blind-draw 1000-point scoring is bounded (<2s, was ~45s)', ms < 2000, { ms });
  check('blind-draw identical scribble still scores high', score > 0.9, score);
  const heart = Array.from({ length: 60 }, (_, i) => {
    const t = (i / 59) * Math.PI * 2;
    return { x: 0.5 + 0.3 * Math.sin(t), y: 0.5 + 0.3 * Math.cos(t) };
  });
  check('blind-draw honest exact copy still scores 1', bd.scoreStroke(heart, heart) > 0.99);
}

// ---- Stack: early double-tap burn + difficulty cliff ------------------------
{
  let g = st.chooseStake(st.chooseStake(st.beginStack(st.initStack()), 'a', 'steady'), 'b', 'steady');
  for (let i = 0; i < 5; i++) { g = st.tap(g, 'a', 0); g = st.tap(g, 'b', 0); }
  check('stack early double-taps at t=0 burn nothing',
    g.beatIndex === 0 && g.tower === st.STACK_START_TOWER && g.beats.length === 0,
    { beatIndex: g.beatIndex, tower: g.tower });
  // an early pair of misses inside the window does not resolve until close
  const target = st.stackBeatTarget(0, 0);
  let g2 = st.chooseStake(st.chooseStake(st.beginStack(st.initStack()), 'a', 'steady'), 'b', 'steady');
  g2 = st.tap(g2, 'a', target - 400);
  g2 = st.tap(g2, 'b', target - 400);
  check('stack early misses wait for the window to close', g2.beats.length === 0, g2.beats);
  g2 = st.tick(g2, target + st.stackToleranceMs(0, 0) - g2.t + 1);
  check('stack early misses resolve as a miss at close', g2.beats.length === 1 && !g2.beats[0].together);
  // cliff: spacing/tolerance continuous across act boundaries
  const lastA1 = st.stackIntervalMs(0, st.BEAT_COUNTS[0] - 1);
  const firstA2 = st.stackIntervalMs(1, 0);
  const lastTol1 = st.stackToleranceMs(0, st.BEAT_COUNTS[0] - 1);
  const firstTol2 = st.stackToleranceMs(1, 0);
  check('stack tempo is continuous across the act 1/2 boundary',
    Math.abs(lastA1 - firstA2) < 1 && Math.abs(lastTol1 - firstTol2) < 1,
    { lastA1, firstA2, lastTol1, firstTol2 });
  const spacing = (act, beat) => st.stackBeatTarget(act, beat) - (beat === 0 ? st.STACK_ACTS[act].startMs : st.stackBeatTarget(act, beat - 1));
  let maxJump = 0;
  for (let act = 0; act < 3; act++) {
    for (let beat = 1; beat < st.BEAT_COUNTS[act]; beat++) {
      maxJump = Math.max(maxJump, Math.abs(spacing(act, beat) - spacing(act, beat - 1)));
    }
  }
  check('stack spacing never jumps more than 10ms beat to beat', maxJump < 10, maxJump);
}

// ---- Shoot: prompts invisible / repeat --------------------------------------
{
  const targets = makeTargets('hunt', 5, { width: 400, height: 400 });
  check('shoot prompts are distinct within a round',
    new Set(targets.map((t) => t.prompt)).size === targets.length, targets.map((t) => t.prompt));
  const src = read('src/components/Shoot.svelte');
  check('shoot prompt is rendered visibly, not aria-only',
    /data-testid="shoot-prompt"/.test(src) && /\{target\.prompt\}/.test(src));
}

// ---- Rally: tokenizer component, log points, call preset --------------------
{
  const src = read('src/components/minigames/ComplimentRally.svelte');
  check('rally submit gate uses complimentWords, not whitespace split',
    /complimentWords\(draft\)/.test(src) && !/draft\.trim\(\)\.split/.test(src));
  check('rally log prints actual points', /\+\{c\.points\}/.test(src));
  check('rally call preset resets after submit', /call = 2;\n  \};/.test(src));
  // Chinese line passes the lib gate (component no longer blocks it)
  check('rally Chinese compliment is not refused',
    rally.complimentRefusal('你的笑容让我心动不已') === null,
    rally.complimentRefusal('你的笑容让我心动不已'));
  // points field: bonus and echo lines carry what they scored
  let s = rally.beginRally(rally.initRally());
  s = rally.addCompliment(s, 'your laugh in the morning kitchen', 2);
  s = rally.confirmPass(s);
  s = rally.rateCompliment(s, 2);
  check('rally compliment records heat+bonus points', s.compliments[0].points === 3, s.compliments[0]);
  s = rally.addCompliment(s, 'your laugh in the morning kitchen', 3);
  s = rally.confirmPass(s);
  s = rally.rateCompliment(s, 3);
  check('rally echo compliment records 1 point, not heat', s.compliments[1].points === 1, s.compliments[1]);
}

// ---- Trade: prompts repeat 87.6% + ranking reload dealt order ---------------
{
  let repeats = 0;
  for (let seed = 0; seed < 2000; seed++) {
    const ids = [0, 1, 2].flatMap((r) => trade.deal(seed, r));
    if (new Set(ids).size !== 9) repeats++;
  }
  check('trade deals nine distinct prompts every run', repeats === 0, repeats);
  const src = read('src/components/TradeRoom.svelte');
  check('trade room restores committed ranking on reload', /myRanking/.test(src) && /restored/.test(src));
}

// ---- Pulse: perfect never act 3 + late window dead ---------------------------
{
  let s = pu.beginPulse(pu.initPulse());
  const acts = new Set();
  let guard = 0;
  while (s.phase === 'run' && guard++ < 40) {
    acts.add(pu.actForBeat(s.beatIndex).n);
    s = pu.tap(s, 'a', s.beatAt);
    s = pu.tap(s, 'b', s.beatAt);
    s = pu.tick(s, s.beatAt + pu.BEAT_TOLERANCE_MS - s.t + 1);
  }
  check('pulse perfect run reaches act 3 and wins', s.won && acts.has(3), { won: s.won, acts: [...acts] });
  // late window: tick to the click, tap +60ms late, still together
  let l = pu.beginPulse(pu.initPulse());
  l = pu.tick(l, l.beatAt - l.t);
  check('pulse beat does not resolve at the click', l.beatIndex === 0 && l.history.length === 0);
  l = pu.tap(l, 'a', l.beatAt + 60);
  l = pu.tap(l, 'b', l.beatAt + 60);
  l = pu.tick(l, pu.BEAT_TOLERANCE_MS + 1);
  check('pulse late-but-on-beat taps count together',
    l.history[0]?.verdict === 'together', l.history);
}

// ---- Life: forced banner dead + clear carry no effect ------------------------
{
  let s = life.beginLife(7, {});
  s = { ...s, phase: 'chapter', forcedNext: 'burnout', current: null };
  const next = life.nextChapter(s, 7);
  check('life forced chapter is marked current on entry', next.forcedCurrent === 'burnout', next.forcedCurrent);
  const src = read('src/components/minigames/Life.svelte');
  check('life banner reads forcedCurrent', /life\.forcedCurrent/.test(src));
  check('life clear-carry re-deals the current life', /life = beginLife\(seed, \{\}\)/.test(src));
}

// ---- Tower: free admit / journal ---------------------------------------------
{
  const deck = Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: (i % 10) + 1, weight: 2 }));
  const s0 = tower.initialTower(deck);
  check('tower new runs are tuning v7', s0.constsV === 7, s0.constsV);
  const admitted = tower.admit(s0, 'a');
  check('tower admit spends a token and eases partner',
    admitted.tokens.a === s0.tokens.a - 1 && admitted.easedNext === 'b', admitted.tokens);
  const broke = { ...s0, tokens: { a: 0, b: 2 } };
  check('tower admit with no tokens is refused', tower.admit(broke, 'a') === broke);
  const legacy = { ...s0, constsV: 6 };
  check('tower pre-v7 admit stays free for replay',
    tower.admit(legacy, 'a').tokens.a === legacy.tokens.a);
  check('tower journal needs three distinct words',
    !tower.journalSteadies('x') && !tower.journalSteadies('shaky shaky shaky')
    && tower.journalSteadies('the low block feels loose'));
  const src = read('src/components/minigames/TowerPull.svelte');
  check('tower journal is not prefilled from the prompt',
    !/journal = initial\[0\]/.test(src) && /journalSteadies\(journal\)/.test(src));
}

// ---- Cascade: anchors never decay ---------------------------------------------
{
  const runWith = (divergences) => ({ ...cascade.initRun(), divergences });
  let merged = cascade.mergeRecord({}, runWith(['money:0', 'money:1']));
  check('cascade split twice anchors', merged.anchors.includes('money'), merged);
  merged = cascade.mergeRecord(merged.record, runWith([]));
  check('cascade anchor fades after a quiet run', !merged.anchors.includes('money'), merged);
  merged = cascade.mergeRecord(merged.record, runWith([]));
  check('cascade record empties after quiet runs', Object.keys(merged.record).length === 0, merged.record);
  // a farmed count is capped, so it still fades in a few runs
  let farmed = cascade.mergeRecord({ 'money:0': 999 }, runWith([]));
  check('cascade counts cap on merge', (farmed.record['money:0'] ?? 0) <= cascade.ANCHOR_COUNT_CAP, farmed.record);
}

// ---- Signal: 12 prompt pairs ---------------------------------------------------
{
  const seqs = new Set();
  for (let seed = 0; seed < 1000; seed++) {
    seqs.add([0, 1, 2, 3].map((r) => signal.promptIndexFor(seed, r)).join(','));
  }
  check('signal deals far more than 12 possible runs', seqs.size > 500, seqs.size);
  check('signal pool expanded beyond 12 prompts', signal.PROMPTS.length > 12, signal.PROMPTS.length);
  let distinct = true;
  for (let seed = 0; seed < 200; seed++) {
    const idx = [0, 1, 2, 3].map((r) => signal.promptIndexFor(seed, r));
    if (new Set(idx).size !== 4) distinct = false;
  }
  check('signal rounds still deal distinct prompts', distinct);
}

// ---- Cascade/Pulse junk fields --------------------------------------------------
{
  // Pulse: a start carrying junk does not start the run in projection
  const junkStart = [{ seq: 0, seat: 'a', type: 'move', at: 1000, payload: { kind: 'start', junk: 1 } }];
  check('pulse junk-field start does not project', projectPulse(junkStart, 'a', 1000).phase === 'intro');
  const ready = [
    { seq: 0, seat: 'a', type: 'move', at: 900, payload: { kind: 'ready' } },
    { seq: 1, seat: 'b', type: 'move', at: 950, payload: { kind: 'ready' } },
  ];
  check('pulse validator refuses junk-field start',
    validatePulseEvent(ready, { seq: 2, seat: 'a', type: 'move', at: 1000, payload: { kind: 'start', junk: 1 } }) === false);
  // Cascade: a reveal whose seat key is replaced by junk does not project
  const events = [
    { seq: 0, seat: 'a', type: 'move', at: 0, payload: { kind: 'ready' } },
    { seq: 1, seat: 'b', type: 'move', at: 0, payload: { kind: 'ready' } },
    { seq: 2, seat: 'a', type: 'move', at: 1000, payload: { round: 0, kind: 'open' } },
    { seq: 3, seat: 'a', type: 'secret', at: 1100, payload: { round: 0, kind: 'tap', choice: 0, tappedAt: 1100 } },
    { seq: 4, seat: 'b', type: 'secret', at: 1100, payload: { round: 0, kind: 'tap', choice: 0, tappedAt: 1100 } },
    { seq: 5, seat: 'a', type: 'reveal', at: 1200, payload: { junk: 'a', round: 0, kind: 'tap', choice: 0, tappedAt: 1100 } },
    { seq: 6, seat: 'b', type: 'reveal', at: 1200, payload: { seat: 'b', round: 0, kind: 'tap', choice: 0, tappedAt: 1100 } },
  ];
  const view = projectCascade(events, 'a', 1300, 42);
  check('cascade junk-field reveal does not count as revealed',
    view.phase === 'run' && view.lastBeat === null, { phase: view.phase });
  check('cascade validator refuses junk-field open',
    validateCascadeEvent(events.slice(0, 2),
      { seq: 2, seat: 'a', type: 'move', at: 1000, payload: { round: 0, kind: 'open', junk: 1 } }, 42) === false);
}

// ---- Blind/Signal end verdict (already fixed — pin it) ---------------------------
{
  const blind = read('src/components/minigames/BlindDraw.svelte');
  const sig = read('src/components/minigames/Signal.svelte');
  check('blind-draw end shows a verdict', /blind-draw-outcome/.test(blind) && /goalLine/.test(blind));
  check('signal end shows a verdict', /signal-outcome/.test(sig) && /won\(g\)/.test(sig));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
