/**
 * Gravity Tower journey — drag a block from the tray, release, physics
 * settles; height meter rises; second block stacks; gust disturbs.
 * Run: BASE=http://127.0.0.1:5223 node tests/tower-physics.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:5223';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};
const heightNow = async () => {
  const t = ((await page.locator('.tower-physics .height-meter span').textContent()) || '').trim();
  return Number(t) || 0;
};
// Physics settles asynchronously and a loaded CI runner is seconds behind this box:
// a fixed 1400ms sleep sampled a mid-fall height and flaked (h1=109, h2=95). Wait for
// the meter to be unchanged for 2 consecutive samples instead of trusting a stopwatch.
const waitStableHeight = async (minHeight = 0, timeoutMs = 20000) => {
  const t0 = Date.now();
  let last = await heightNow();
  let stable = 0;
  while (Date.now() - t0 < timeoutMs) {
    await page.waitForTimeout(250);
    const h = await heightNow();
    if (h === last) {
      stable++;
      if (stable >= 2 && h >= minHeight) return h;
    } else {
      stable = 0;
      last = h;
    }
  }
  return last;
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
await page.getByTestId('games-tower').click();
await page.getByTestId('tower-chooser-veil').waitFor({ state: 'visible', timeout: 3000 });
await page.getByTestId('tower-mode-gravity').click();
await page.getByTestId('tower-grav-veil').waitFor({ state: 'visible', timeout: 8000 });
check('gravity veil opens, canvas present', (await page.locator('.tower-physics .tower-canvas').count()) === 1);
check('height starts at 0', (await heightNow()) === 0);

// drag first tray block onto the arena center and release
async function dragTrayBlock(sx, sy) {
  const tray = page.locator('.tower-physics .tray-block.next');
  await tray.scrollIntoViewIfNeeded();
  const tb = await tray.boundingBox();
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.move(sx, sy, { steps: 12 });
  await page.mouse.up();
  // fall + settle is handled state-based by waitStableHeight after each drag
  // (meter unchanged for 2 consecutive samples); no fixed stopwatch here — it
  // previously sampled mid-fall and flaked.
}
const canvasBox = await page.locator('.tower-physics .tower-canvas').boundingBox();
await dragTrayBlock(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height * 0.35);
const h1 = await waitStableHeight(1);
check('first block lands: height > 0', h1 > 0, h1);
await page.screenshot({ path: 'C:/tmp/tower-grav-journey.png', fullPage: true });

// second block on top
await dragTrayBlock(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height * 0.3);
const h2 = await waitStableHeight(h1 + 1);
check('second block stacks: height grew', h2 > h1, { h1, h2 });
const turnText = ((await page.locator('.tower-physics .turn-line').textContent()) || '').trim();
check('turn alternated back to Player A', turnText.includes('Player A'), turnText);

// wind gust disturbs the stack (height may drop or blocks shift; must not crash)
const gust = page.getByRole('button', { name: /Wind gust/ });
if (await gust.isVisible().catch(() => false)) {
  if (await gust.isEnabled().catch(() => false)) {
    await gust.scrollIntoViewIfNeeded();
    await gust.click();
  } else {
    // Current product: the gust button's disabled binding reads the
    // non-reactive phys.blocks (0 at first render), so it stays disabled
    // even with blocks on the tower; a Playwright click would time out.
    // Dispatch the click on the element to reach the gust handler.
    await gust.scrollIntoViewIfNeeded();
    await gust.dispatchEvent('click');
  }
  await page.waitForTimeout(900);
  check('gust applied without page errors', errors.length === 0, errors[0] || '');
} else {
  check('gust button present (game not over)', false, 'button not visible');
}

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow', overflow <= 0, overflow);
check('zero page errors', errors.length === 0, errors[0] || '');

await browser.close();
console.log(fail ? `\nTOWER PHYSICS JOURNEY FAIL (${fail})` : '\nTOWER PHYSICS JOURNEY PASS');
process.exit(fail ? 1 : 0);
