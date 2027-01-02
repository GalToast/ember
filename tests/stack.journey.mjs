/**
 * Stack — played against the built bundle:
 *   - losing path on the real clock (8 missed beats ≈ 6.2 s);
 *   - full 90 s winning run via the opt-in ?stackTestClock=1 manual clock seam, tapping
 *     the real A/B buttons on every beat for all 3 acts (39+51+63 = 153 beats).
 * Run: BASE=http://127.0.0.1:4173 node tests/stack.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Stack', (await page.getByTestId('games-game-stack').count()) === 1);
await page.getByTestId('games-game-stack').click();
await page.getByTestId('stack').waitFor({ timeout: 15000 });
check('stack opens on intro', (await page.getByTestId('stack').getAttribute('data-phase')) === 'intro');
check('intro has an h1 heading', (await page.locator('h1').count()) === 1);

check('production page has no test clock hook', await page.evaluate(() => !('__emberStackTestClock' in window)));
check('first-time coach line shown in Stack intro', (await page.getByTestId('coach-line-stack').count()) === 1 && /tap every beat together/i.test((await page.getByTestId('coach-line-stack').textContent()) || ''));
await page.getByTestId('stack-begin').click();
check('begin moves to the act-1 stake pick', (await page.getByTestId('stack').getAttribute('data-phase')) === 'stake', await page.getByTestId('stack').getAttribute('data-phase'));
check('stake pick is veiled until the seat confirms the phone', (await page.getByTestId('stack-stake-steady').count()) === 0 && (await page.getByTestId('stack-stake-veil').count()) === 1);
check('stake rule line states all three outcomes', /Both steady = ×1 · both bold = ×2 and the tower can bank to 18 · a mismatch costs the tower 1/.test((await page.getByTestId('stack-stake').textContent()) || ''));
await page.getByTestId('stack-stake-veil').click();
check('stake screen offers the two typed picks behind the veil', (await page.getByTestId('stack-stake-steady').count()) === 1 && (await page.getByTestId('stack-stake-bold').count()) === 1);
// A picks steady; the veil must not show A's value to B.
await page.getByTestId('stack-stake-steady').click();
const turnText = (await page.getByTestId('stack-stake-turn').textContent()) || '';
check('veil after A\'s pick: pass to B, value hidden', /Pass to Player B/i.test(turnText) && !/steady|bold/i.test(turnText), turnText);
// B picks bold -> mismatch, the tower costs 1, run opens on act 1.
await page.getByTestId('stack-stake-veil').click();
await page.getByTestId('stack-stake-bold').click();
check('mismatch reopens the run phase', (await page.getByTestId('stack').getAttribute('data-phase')) === 'run');
check('mismatch reveal shows both picks and the cost', /A: steady · B: bold — mismatch, −1/.test((await page.getByTestId('stack-stake-result').textContent()) || ''));
check('mismatch cost the tower 1 (7 / 12)', (await page.getByTestId('stack-tower-level').textContent()) === '7 / 12', await page.getByTestId('stack-tower-level').textContent());
check('no multiplier badge at ×1', (await page.getByTestId('stack-mult').count()) === 0);
check('run shows an act heading', /Act 1 of 3/.test((await page.getByTestId('stack-act').textContent()) || ''));
const towerAttrs = await page.getByTestId('stack-tower').evaluate((el) => ({
  role: el.getAttribute('role'),
  now: el.getAttribute('aria-valuenow'),
  min: el.getAttribute('aria-valuemin'),
  max: el.getAttribute('aria-valuemax'),
}));
check('tower is a progressbar with aria values (post-mismatch 7)', towerAttrs.role === 'progressbar' && towerAttrs.now === '7' && towerAttrs.min === '0' && towerAttrs.max === '12', towerAttrs);
check('feedback region is role=status aria-live=polite', await page.getByTestId('stack-feedback').evaluate((el) => el.getAttribute('role') === 'status' && el.getAttribute('aria-live') === 'polite'));
const tierClass = (await page.getByTestId('stack-feedback').getAttribute('class')) || '';
check('feedback has tiered class (perfect|together|miss|neutral)', /(?:perfect|together|miss|neutral)/.test(tierClass), tierClass);
check('beat cue present with numeric phase 0..1', await page.evaluate(() => {
  const el = document.querySelector('[data-testid="stack-beat-cue"]');
  const p = el?.getAttribute('data-beat-p');
  return !!el && p !== null && Number(p) >= 0 && Number(p) <= 1;
}));
check('no text under 12px in stack', await page.locator('[data-testid="stack"] *').evaluateAll((els) => els.every((el) => !el.textContent.trim() || parseFloat(getComputedStyle(el).fontSize) >= 12)));

// let it lose: 7 missed beats in act 1 (tower 7 after the mismatch) ≈ 5.3 s
await page.getByTestId('stack-end').waitFor({ timeout: 15000 });
check('misses drive the game to the end phase', (await page.getByTestId('stack').getAttribute('data-phase')) === 'end');
check('outcome heading names the loss', /The tower fell/.test((await page.getByTestId('stack-outcome').textContent()) || ''), await page.getByTestId('stack-outcome').textContent());
check('goal line carries the tower/closing line', /tower fell in act 1/i.test((await page.getByTestId('stack-goal-line').textContent()) || ''), await page.getByTestId('stack-goal-line').textContent());
check('best streak shown', (await page.getByTestId('stack-best').count()) === 1);

await page.getByTestId('stack-again').click();
check('again returns to the act-1 stake pick', (await page.getByTestId('stack').getAttribute('data-phase')) === 'stake', await page.getByTestId('stack').getAttribute('data-phase'));
await page.getByTestId('stack-stake-veil').click();
await page.getByTestId('stack-stake-steady').click();
await page.getByTestId('stack-stake-veil').click();
await page.getByTestId('stack-stake-steady').click(); // B picks steady too
check('steady/steady reopens the run with the tower reset to 8', (await page.getByTestId('stack').getAttribute('data-phase')) === 'run' && (await page.getByTestId('stack-tower-level').textContent()) === '8 / 12');
check('both-steady reveal reads ×1', /both steady, ×1/.test((await page.getByTestId('stack-stake-result').textContent()) || ''), await page.getByTestId('stack-stake-result').textContent());

await page.getByTestId('stack-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

// Full 90 s winning run via the opt-in manual clock seam, tapping the real A/B buttons.
const page2 = await b.newPage({ viewport: { width: 390, height: 844 } });
const errors2 = [];
page2.on('pageerror', (e) => errors2.push(String(e)));
await page2.goto(`${BASE}/?nodemo&staticDev=1&stackTestClock=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page2);
await (await dockOpen(page2, 'games-open')).click();
await page2.getByTestId('games-hub').waitFor({ timeout: 15000 });
await page2.getByTestId('games-game-stack').click();
await page2.getByTestId('stack').waitFor({ timeout: 15000 });
await page2.getByTestId('stack-begin').click();
await page2.waitForFunction(() => !!window.__emberStackTestClock, null, { timeout: 5000 });
const winState = await page2.evaluate(async () => {
  const api = window.__emberStackTestClock;
  const STARTS = [0, 30000, 60000];
  const COUNTS = [39, 51, 63];
  const GOAL = 90000;
  // r29: beat targets RAMP within each act since Dec 31 (stackIntervalMs 840→660, 660→494,
  // 494→444), so the flat (beatIndex+1)*750 estimate put the taps outside the hit window and
  // the run deadlocked on beat 2. Mirror the ramp here and tap exactly on the real target.
  const RAMPS = [
    { i0: 840, i1: 660 },
    { i0: 660, i1: 494 },
    { i0: 494, i1: 444 },
  ];
  const targetOf = (actIndex, beatIndex) => {
    const r = RAMPS[actIndex];
    let t = STARTS[actIndex];
    for (let i = 0; i <= beatIndex; i++) t += r.i0 + ((r.i1 - r.i0) * i) / (COUNTS[actIndex] - 1);
    return t;
  };
  const click = (sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('missing ' + sel);
    el.click();
  };
  let guard = 0;
  let togetherBeats = 0;
  let stakePicks = 0;
  while (guard++ < 600) {
    const st = api.state();
    if (st.phase === 'end' || st.outcome !== 'running') break;
    if (st.phase === 'stake') {
      // Pass-and-pick veil first, then both seats pick steady (the shared
      // button serves the pending seat): x1 keeps the winning path intact.
      if (document.querySelector('[data-testid="stack-stake-veil"]')) {
        click('[data-testid="stack-stake-veil"]');
        await Promise.resolve();
        continue;
      }
      click('[data-testid="stack-stake-steady"]');
      stakePicks++;
      await Promise.resolve();
      continue;
    }
    if (st.beatIndex >= COUNTS[st.actIndex]) {
      const boundary = st.actIndex < 2 ? STARTS[st.actIndex + 1] : GOAL;
      const delta = boundary - st.t;
      if (delta > 0) api.advance(delta);
      else api.advance(1);
      await Promise.resolve();
      continue;
    }
    const target = targetOf(st.actIndex, st.beatIndex);
    if (target > st.t) api.advance(target - st.t);
    click('[data-testid="stack-tap-a"]');
    click('[data-testid="stack-tap-b"]');
    togetherBeats++;
    await Promise.resolve();
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { ...api.state(), togetherBeats, stakePicks, guard };
});
await page2.getByTestId('stack-end').waitFor({ state: 'visible', timeout: 5000 });
check('win run finished inside reducer in all 3 acts', winState.phase === 'end' && winState.outcome === 'won' && winState.t === 90000 && winState.guard < 500, winState);
check('win run tapped real buttons on every beat', winState.togetherBeats === 153 && winState.beats === 153, winState);
check('win run clicked through 6 stake picks (3 acts x 2 seats, steady)', winState.stakePicks === 6, winState);
check('win run kept the steady multiplier (x1) throughout', winState.multiplier === 1, winState);
check('win run raised tower to max 12 and a 153 together streak', winState.tower === 12 && winState.bestTogether === 153, winState);
check('end heading names the win', /You kept it standing/.test((await page2.getByTestId('stack-outcome').textContent()) || ''), await page2.getByTestId('stack-outcome').textContent());
check('closing line carries tower + best streak', /The tower stood 12 high.*best together streak 153/i.test((await page2.getByTestId('stack-goal-line').textContent()) || ''), await page2.getByTestId('stack-goal-line').textContent());
check('best streak shown on win', /153/.test((await page2.getByTestId('stack-best').textContent()) || ''), await page2.getByTestId('stack-best').textContent());
check('win page has zero page errors', errors2.length === 0, errors2.join(' | '));
await page2.close();

await b.close();
console.log(`\n${fail === 0 ? 'STACK JOURNEY PASS' : 'STACK JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
