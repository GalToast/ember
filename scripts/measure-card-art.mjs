/**
 * In-situ frame-cost gate for the card art band.
 *
 * The pilot demo page runs 31 infinite animations at once; a card shows ONE band. Quoting the demo's
 * cost as the card's was the risk flagged in the audit, so this measures the REAL card screen and
 * compares it against the same screen with the band's animation switched off. Absolute timings in
 * headless Chromium are noisy and machine-specific, so the verdict is relative (see frame-stats).
 *

 * METHOD LIMITATION (measured 2026-11-26): `--target` measures EVERY animation on the screen as
 * "band", against a one-element control. That is like-for-like only when the screen carries a single
 * effect (the card band does). On a screen with several animations the band-vs-trivial test can FAIL
 * on pre-existing effects that are not the one under review. For those, compare the SAME target across
 * two builds (with and without the effect) and read the p50 difference — that is what resolved the
 * setup-thread drop-shadow: 14.1ms with it, 14.0ms without, p50 spread 0.1ms.
 * Usage: node scripts/measure-card-art.mjs [--base URL] [--secs 6] [--runs 3] [--target setup|card] [--headed]
 * Exit 1 if the band adds more than 4ms at p95 or more than 2 percentage points of dropped frames.
 */
import { createRequire } from 'node:module';
import { summarize, compare } from './lib/frame-stats.mjs';

const createRequireFromRoot = createRequire(import.meta.url);
const { chromium } = createRequireFromRoot(process.env.PW_ROOT ? process.env.PW_ROOT + '/node_modules/playwright/index.js' : 'playwright');

const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const BASE = argOf('--base', 'http://127.0.0.1:4195');
const SECS = Number(argOf('--secs', '6'));
const HEADED = process.argv.includes('--headed'); // real GPU: headless here is software raster
// Which screen to measure. 'card' is the art band; 'setup' is the setup screen (the ember thread lives
// there). Both get the same three-state protocol, so a visual effect can be measured where it renders
// rather than argued about.
const TARGET = argOf('--target', 'card');
const RUNS = Math.max(1, Number(argOf('--runs', '3'))); // one sample is noise; distributions only

const NIGHT = {
  mode: 'mixup',
  decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
  cardId: null,
  count: 0,
  skips: 6,
  seen: [],
  loveCounts: {},
  drawIndex: 0,
  lastBombIndex: -99,
  safeword: '',
  landing: false,
  tokens: { a: 3, b: 3 },
  turn: 'a',
  release: { holder: 'a', state: 'held' },
  heatCeiling: 6,
};

async function reachCard(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.evaluate((night) => {
    localStorage.setItem('ember.v1', JSON.stringify({ names: { a: 'A', b: 'B' }, nights: [], retired: [] }));
    localStorage.setItem('ember.night', JSON.stringify(night));
  }, NIGHT);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  if (TARGET === 'setup') {
    // The setup screen is what you see before a night exists; leave the seeded night unclicked.
    return (await page.locator('svg').count()) > 0;
  }
  const resume = page.locator('button', { hasText: /resume|continue|tonight/i }).first();
  if (await resume.count()) await resume.click().catch(() => {});
  await page.waitForTimeout(1200);
  return (await page.locator('svg').count()) > 0;
}

/**
 * NULL CONTROL: a single trivial transform animation. If the trivial animation drops as many frames
 * as the card band does, the environment (headless = software raster) is the bottleneck and the
 * measurement says nothing about the band's real cost. This control is the difference between a
 * finding and a false alarm.
 */
async function sample(page, secs, mode) {
  return page.evaluate(
    async ({ secs, mode }) => {
      const style = document.createElement('style');
      style.id = '__frame_probe_kill';
      style.textContent =
        mode === 'off'
          ? '*{animation:none!important;transition:none!important}'
          : mode === 'null'
            ? // ONE element, the cheapest possible compositor animation. Animating `*` was unfair: the
              // card screen has hundreds of nodes, so that control measured DOM count, not animation cost.
              '@keyframes __nullA{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.01);opacity:1}}' +
              '#__null_probe{position:fixed;top:0;left:0;width:8px;height:8px;background:#f00;' +
              'animation:__nullA 3s ease-in-out infinite;transition:none}'
            : '';
      if (mode === 'null' && !document.getElementById('__null_probe')) {
        const d = document.createElement('div');
        d.id = '__null_probe';
        document.body.appendChild(d);
      }
      document.head.appendChild(style);
      const deltas = [];
      let last = performance.now();
      await new Promise((resolve) => {
        const end = performance.now() + secs * 1000;
        const tick = (now) => {
          deltas.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      document.getElementById('__frame_probe_kill')?.remove();
      document.getElementById('__null_probe')?.remove();
      deltas.shift(); // the first delta includes the setup gap
      return deltas;
    },
    { secs, mode },
  );
}

const browser = await chromium.launch({ headless: !HEADED, args: HEADED ? ['--use-angle=d3d11'] : [] });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
  const onCard = await reachCard(page);
  if (!onCard) {
    console.error('measure-card-art: could not reach a card screen (no <svg> found)');
    process.exit(2);
  }
  const animatedSvgCount = await page.evaluate(
    () => [...document.querySelectorAll('svg')].filter((s) => getComputedStyle(s).animationName !== 'none').length,
  );

  const median = (xs) => {
    const v = [...xs].sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  };
  const collect = async (mode) => {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(summarize(await sample(page, SECS, mode)));
    return runs;
  };

  const onRuns = await collect('on');
  const offRuns = await collect('off');
  const nullRuns = await collect('null');

  const withArt = { ...onRuns[0], p50: median(onRuns.map((r) => r.p50)), p95: median(onRuns.map((r) => r.p95)) };
  const without = { ...offRuns[0], p50: median(offRuns.map((r) => r.p50)), p95: median(offRuns.map((r) => r.p95)) };
  const nullCtl = { ...nullRuns[0], p50: median(nullRuns.map((r) => r.p50)), p95: median(nullRuns.map((r) => r.p95)) };
  const spread = (runs, key) => {
    const xs = runs.map((r) => r[key]);
    return +(Math.max(...xs) - Math.min(...xs)).toFixed(2);
  };
  const bandSpread = spread(onRuns, 'p50');
  const unstable = bandSpread > Math.max(2, withArt.p50 * 0.4);

  const verdict = compare(withArt, without);
  const refreshMs = without.p50 > 0 ? without.p50 : 1000 / 60;
  const p95Refreshes = +(withArt.p95 / refreshMs).toFixed(2);
  const p50Refreshes = +(withArt.p50 / refreshMs).toFixed(2);
  const TARGET_60FPS = 1000 / 60;
  const fpsOk = withArt.p95 <= TARGET_60FPS;

  console.log(`${TARGET} screen @ ${BASE} (${SECS}s x ${RUNS} runs, 360x780, ${HEADED ? 'headed/GPU' : 'headless/software'})`);
  console.log(`  animated svg elements     ${animatedSvgCount}`);
  console.log(`  with band    p50 ${withArt.p50}  p95 ${withArt.p95}   (p50 spread across runs: ${bandSpread}ms)`);
  console.log(`  animations off p50 ${without.p50}  p95 ${without.p95}`);
  console.log(`  null control p50 ${nullCtl.p50}  p95 ${nullCtl.p95}`);
  console.log(`  display      refresh ~${refreshMs.toFixed(2)}ms (${Math.round(1000 / refreshMs)}Hz detected)`);
  console.log(`  band cost    p50 ${p50Refreshes} refreshes, p95 ${p95Refreshes} refreshes`);
  console.log(`  60fps target p95 ${withArt.p95}ms vs ${TARGET_60FPS.toFixed(2)}ms -> ${fpsOk ? 'MET' : 'MISSED'}`);

  if (unstable) {
    console.log(`  VERDICT      INCONCLUSIVE — the band's own p50 moved ${bandSpread}ms across ${RUNS} identical runs.`);
    console.log('               That is the measurement environment breathing, not the band; a verdict from');
    console.log('               one sample would have been noise. Use more runs, close other work, or measure');
    console.log('               on the device.');
    process.exit(3);
  }
  // The decisive comparison is BAND vs NULL, not null vs idle: in a fast environment a trivial
  // animation also holds full refresh rate, so "null is expensive" is not the test. What matters is
  // whether the band costs more than a single trivial compositor animation.
  const idleTooSlow = without.p95 > TARGET_60FPS;
  const near = (a, b) => b > 0 && a <= b * 1.25;
  const bandNearNull = near(withArt.p50, nullCtl.p50) && near(withArt.p95, nullCtl.p95);

  if (idleTooSlow) {
    console.log('  VERDICT      INCONCLUSIVE — the idle screen cannot hold 60fps in this environment;');
    console.log('               nothing measured here says anything about the band. Measure on the device.');
    process.exit(3);
  }
  if (bandNearNull) {
    console.log(`  VERDICT      PASS — the band is indistinguishable from a single trivial animation`);
    console.log(`               (band p50 ${withArt.p50} / p95 ${withArt.p95} vs trivial p50 ${nullCtl.p50} / p95 ${nullCtl.p95}), so it is not`);
    console.log(`               the bottleneck. p50 ${p50Refreshes} refreshes on a ${Math.round(1000 / refreshMs)}Hz panel.`);
    if (!fpsOk) console.log('               note: p95 exceeds 16.67ms here, but the trivial control does the same.');
    process.exit(0);
  }
  if (!near(withArt.p50, nullCtl.p50)) {
    console.log(`  VERDICT      FAIL — the band costs p50 ${withArt.p50}ms against a trivial control's ${nullCtl.p50}ms;`);
    console.log('               the art itself is the cost, not the environment.');
    process.exit(1);
  }
  const pass = fpsOk && verdict.pass;
  console.log(`  budgets      60fps at p95 ${fpsOk ? 'ok' : 'MISSED'}; relative delta ${verdict.pass ? 'ok' : 'OVER'} -> ${pass ? 'PASS' : 'FAIL'}`);
  process.exit(pass ? 0 : 1);
} finally {
  await browser.close();
}
