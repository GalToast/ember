/**
 * Device frame-cost measurement for the card art band.
 *
 * The desktop harness (measure-card-art.mjs) explicitly refuses to claim device performance, because
 * a desktop GPU at a 360x780 viewport is not a phone. This script closes that gap: it attaches to the
 * RUNNING app's WebView over the Chrome DevTools Protocol and runs the same three-state protocol
 * (band / animations off / trivial null control) against the real hardware.
 *
 * Setup (debug APK only — release builds do not expose DevTools):
 *   adb forward tcp:9333 localabstract:webview_devtools_remote_<app pid>
 *   node scripts/measure-card-art-device.mjs [--port 9333] [--secs 6] [--runs 3]
 *
 * The verdict logic is identical to the desktop harness on purpose: band-vs-null, a stability gate,
 * and INCONCLUSIVE rather than a guess when the environment cannot be judged.
 */
import { createRequire } from 'node:module';
import { summarize } from './lib/frame-stats.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_ROOT ? process.env.PW_ROOT + '/node_modules/playwright/index.js' : 'playwright');

const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const PORT = argOf('--port', '9333');
const SECS = Number(argOf('--secs', '6'));
const RUNS = Math.max(1, Number(argOf('--runs', '3')));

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

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
try {
  const contexts = browser.contexts();
  const pages = contexts.flatMap((c) => c.pages());
  if (pages.length === 0) {
    console.error('device-art: no WebView page found over CDP');
    process.exit(2);
  }
  const page = pages[0];
  // The device can sit in doze with the display at 0% brightness while dumpsys still calls the screen
  // ON. In that state the compositor never ticks and rAF starves, so focus emulation is what makes the
  // measurement possible at all: it makes the page behave as focused regardless of the OS window state.
  try {
    await page.bringToFront();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    // The renderer throttles rAF for a page it considers backgrounded/occluded — the notification
    // shade holding OS focus is enough to do it. This is the lifecycle lever that actually governs
    // that throttling, unlike focus emulation alone.
    await cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }).catch(() => {});
    console.log('focus emulation: enabled (rAF does not depend on OS window focus)');
  } catch (e) {
    console.log('focus emulation: unavailable —', String(e).slice(0, 80));
  }
  const info = await page.evaluate(() => ({
    ua: navigator.userAgent,
    dpr: devicePixelRatio,
    w: innerWidth,
    h: innerHeight,
  }));
  console.log(`device: ${info.ua.match(/\(([^)]+)\)/)?.[1] ?? info.ua.slice(0, 40)}`);
  console.log(`viewport: ${info.w}x${info.h} css px @ dpr ${info.dpr}`);

  // Reach a card screen: seed a night, reload, resume.
  await page.evaluate((night) => {
    localStorage.setItem('ember.v1', JSON.stringify({ names: { a: 'A', b: 'B' }, nights: [], retired: [] }));
    localStorage.setItem('ember.night', JSON.stringify(night));
  }, NIGHT);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const resume = page.locator('button', { hasText: /resume|continue|tonight/i }).first();
  if (await resume.count()) await resume.click().catch(() => {});
  await page.waitForTimeout(2000);
  const svgCount = await page.locator('svg').count();
  if (svgCount === 0) {
    console.error('device-art: could not reach a card screen (no <svg>)');
    process.exit(2);
  }

  const sample = (mode) =>
    page.evaluate(
      async ({ secs, mode }) => {
        const style = document.createElement('style');
        style.id = '__dev_probe';
        style.textContent =
          mode === 'off'
            ? '*{animation:none!important;transition:none!important}'
            : mode === 'null'
              ? '@keyframes __n{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.01);opacity:1}}' +
                '#__null_probe{position:fixed;top:0;left:0;width:8px;height:8px;background:#f00;' +
                'animation:__n 3s ease-in-out infinite;transition:none}'
              : '';
        document.head.appendChild(style);
        if (mode === 'null' && !document.getElementById('__null_probe')) {
          const d = document.createElement('div');
          d.id = '__null_probe';
          document.body.appendChild(d);
        }
        const deltas = [];
        let last = performance.now();
        // rAF stops entirely when the WebView is not drawing (unfocused window, screen off). A sampler
        // that waits forever would hang the whole run with no diagnostic, so it resolves on a hard cap
        // and reports a stall instead.
        await new Promise((resolve) => {
          const start = performance.now();
          const hardCap = start + secs * 1000 + 2000;
          const tick = (now) => {
            deltas.push(now - last);
            last = now;
            if (now < start + secs * 1000) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
          setTimeout(resolve, secs * 1000 + 2000);
        });
        document.getElementById('__dev_probe')?.remove();
        document.getElementById('__null_probe')?.remove();
        deltas.shift();
        return deltas;
      },
      { secs: SECS, mode },
    );

  const collect = async (mode) => {
    const out = [];
    for (let i = 0; i < RUNS; i++) out.push(summarize(await sample(mode)));
    return out;
  };
  const stalled = (runs) => runs.every((r) => r.frames < 10);
  const on = await collect('on');
  const off = await collect('off');
  const nul = await collect('null');

  const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const band = { ...on[0], p50: med(on.map((r) => r.p50)), p95: med(on.map((r) => r.p95)) };
  const base = { ...off[0], p50: med(off.map((r) => r.p50)), p95: med(off.map((r) => r.p95)) };
  const nullCtl = { ...nul[0], p50: med(nul.map((r) => r.p50)), p95: med(nul.map((r) => r.p95)) };
  const spread = +(Math.max(...on.map((r) => r.p50)) - Math.min(...on.map((r) => r.p50))).toFixed(2);

  const refresh = base.p50 > 0 ? base.p50 : 1000 / 60;
  console.log(`\ncard art band on device (${SECS}s x ${RUNS} runs)`);
  console.log(`  band     p50 ${band.p50}  p95 ${band.p95}   (p50 spread ${spread}ms)`);
  console.log(`  off      p50 ${base.p50}  p95 ${base.p95}`);
  console.log(`  trivial  p50 ${nullCtl.p50}  p95 ${nullCtl.p95}`);
  console.log(`  refresh  ~${refresh.toFixed(2)}ms (${Math.round(1000 / refresh)}Hz)`);
  console.log(`  band     p50 ${(band.p50 / refresh).toFixed(2)} refreshes, p95 ${(band.p95 / refresh).toFixed(2)} refreshes`);

  if (stalled(on) || stalled(off)) {
    console.log('  VERDICT  INCONCLUSIVE — the WebView is not drawing (rAF stalled). The app must be');
    console.log('           FOREGROUND and the screen on; a backgrounded window throttles rAF to nothing.');
    process.exit(3);
  }
  const unstable = spread > Math.max(2, band.p50 * 0.4);
  const near = (a, b) => b > 0 && a <= b * 1.25;
  const idleTooSlow = base.p95 > 1000 / 60;

  if (unstable) {
    console.log(`  VERDICT  INCONCLUSIVE — band p50 moved ${spread}ms across ${RUNS} runs.`);
    process.exit(3);
  }
  if (near(band.p50, nullCtl.p50) && near(band.p95, nullCtl.p95)) {
    console.log('  VERDICT  PASS — band indistinguishable from a trivial animation on this device');
    if (!idleTooSlow) console.log('           and the idle screen holds 60fps, so the device is not throttling.');
    else console.log('           note: this device does not hold 60fps even idle; band is still not the cost.');
    process.exit(0);
  }
  if (idleTooSlow) {
    console.log('  VERDICT  INCONCLUSIVE — device cannot hold 60fps idle; not judgeable here.');
    process.exit(3);
  }
  console.log(`  VERDICT  ${near(band.p50, nullCtl.p50) ? 'MARGINAL' : 'FAIL'} — band p50 ${band.p50}ms vs trivial ${nullCtl.p50}ms`);
  process.exit(near(band.p50, nullCtl.p50) ? 0 : 1);
} finally {
  await browser.close().catch(() => {});
}
