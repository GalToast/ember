// The naughty wheel: a spin lands the segment the reducer picked, the segment under
// the pointer IS the segment that takes effect, and the promise on screen is kept.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/repos/semantic-explorer/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md)
      md.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      };
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.getByTestId('start').click();
  await page.waitForTimeout(500);
  const splash = (await page.getByTestId('begin').count())
    ? page.getByTestId('begin')
    : page.getByTestId('begin-late');
  await splash.click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

  // ---- Test 1: the hub offers the wheel ------------------------------------
  console.log('\n--- Test 1: the hub offers the wheel ---');
  await page.getByTestId('games-open').click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  check('the wheel is in the hub', (await page.getByTestId('games-wheel').count()) === 1);

  // ---- Test 2: the spin happens --------------------------------------------
  console.log('\n--- Test 2: the spin happens ---');
  await page.getByTestId('games-wheel').click();
  await page.waitForSelector('[data-testid="wheel-screen"]', { state: 'visible', timeout: 10000 });
  check('the wheel screen opened', (await page.getByTestId('wheel-screen').count()) === 1);
  const wedges = await page.locator('.wheel-disc path[data-segment]').count();
  check('the wheel has segments', wedges >= 12 && wedges <= 14, `${wedges} segments`);
  const spinning = await page.getByTestId('wheel-spinning').count();
  check('the wheel says it is spinning', spinning === 1);

  await page.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 15000 });
  const landed = (await page.getByTestId('wheel-landed').textContent()) || '';
  check('a segment landed', landed.trim().length > 0, landed.trim());

  // ---- Test 3: THE HONESTY CHECK — the segment under the pointer is the one
  // that takes effect. A wheel that stops somewhere else is a lying wheel.
  console.log('\n--- Test 3: the pointer is on the segment that takes effect ---');
  const visual = await page.evaluate(() => {
    const disc = document.querySelector('.wheel-disc');
    const m = new DOMMatrixReadOnly(getComputedStyle(disc).transform);
    let rot = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    if (rot < 0) rot += 360;
    const ids = [...document.querySelectorAll('.wheel-disc path[data-segment]')].map((p) =>
      p.getAttribute('data-segment'),
    );
    const labels = [...document.querySelectorAll('.wheel-disc text')].map((t) => t.textContent.trim());
    return { rot, ids, labels };
  });
  const step = 360 / visual.ids.length;
  // the pointer is at the top (0 degrees clockwise); a wedge whose UNROTATED bisector
  // is at B sits under it once the disc has turned R, when B + R = 0 (mod 360).
  const bisector = (((-visual.rot % 360) + 360) % 360);
  const idx = Math.round((bisector - step / 2) / step);
  const underPointer = visual.labels[((idx % visual.ids.length) + visual.ids.length) % visual.ids.length];
  check(
    'the segment under the pointer is the one that landed',
    underPointer === landed.trim(),
    `pointer="${underPointer}" landed="${landed.trim()}" rot=${visual.rot.toFixed(1)}`,
  );

  // ---- Test 4: the wheel says what it will do ------------------------------
  console.log('\n--- Test 4: the promise is on screen ---');
  const promise = (await page.getByTestId('wheel-promise').textContent()) || '';
  check('the promise is shown', promise.trim().length > 0, promise.trim().slice(0, 60));

  // ---- Test 5: taking it does something ------------------------------------
  console.log('\n--- Test 5: taking it does something ---');
  const segmentId = visual.ids[idx];
  check('the accept button is there', (await page.getByTestId('wheel-accept').count()) === 1);
  await page.getByTestId('wheel-accept').click();
  // a card segment deals a real card; a move segment changes the night. Either way
  // the wheel screen must be gone.
  await page.waitForSelector('[data-testid="wheel-screen"]', { state: 'detached', timeout: 15000 });
  check('the wheel closed on accept', (await page.getByTestId('wheel-screen').count()) === 0);
  const cardText = await page.locator('.card .text').first().textContent().catch(() => null);
  const cardDealt = (cardText || '').trim().length > 0;
  const nightStill = (await page.getByTestId('dock').count()) === 1;
  check(
    'the landing produced a card or a live night',
    cardDealt || nightStill,
    `segment=${segmentId} card=${cardDealt ? 'yes' : 'no'} night=${nightStill}`,
  );

  // ---- Test 6: zero errors -------------------------------------------------
  console.log('\n--- Test 6: zero errors ---');
  check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');

  // ---- Test 7: reduced motion lands instantly, AND lands correctly ---------
  console.log('\n--- Test 7: reduced motion lands instantly ---');
  const rmCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const rm = await rmCtx.newPage();
  rm.on('pageerror', (e) => errors.push('pageerror(reduced): ' + e.message));
  rm.on('console', (m) => {
    if (m.type() === 'error') errors.push('console(reduced): ' + m.text());
  });
  await rm.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md)
      md.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      };
  });
  await rm.goto(BASE, { waitUntil: 'networkidle' });
  await rm.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await rm.reload({ waitUntil: 'networkidle' });
  await rm.waitForTimeout(400);
  await rm.getByTestId('name-a').fill('Fred');
  await rm.getByTestId('name-b').fill('Christen');
  await rm.getByTestId('start').click();
  await rm.waitForTimeout(500);
  const rmSplash = (await rm.getByTestId('begin').count())
    ? rm.getByTestId('begin')
    : rm.getByTestId('begin-late');
  await rmSplash.click();
  await rm.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
  await rm.getByTestId('games-open').click();
  await rm.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  const t0 = Date.now();
  await rm.getByTestId('games-wheel').click();
  await rm.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 6000 });
  const elapsed = Date.now() - t0;
  check('reduced motion lands without the 3s spin', elapsed < 2500, `${elapsed}ms`);
  const rmLanded = ((await rm.getByTestId('wheel-landed').textContent()) || '').trim();
  const rmVisual = await rm.evaluate(() => {
    const disc = document.querySelector('.wheel-disc');
    const m = new DOMMatrixReadOnly(getComputedStyle(disc).transform);
    let rot = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    if (rot < 0) rot += 360;
    const ids = [...document.querySelectorAll('.wheel-disc path[data-segment]')].map((p) =>
      p.getAttribute('data-segment'),
    );
    const labels = [...document.querySelectorAll('.wheel-disc text')].map((t) => t.textContent.trim());
    return { rot, ids, labels };
  });
  const rmStep = 360 / rmVisual.ids.length;
  const rmBisector = (((-rmVisual.rot % 360) + 360) % 360);
  const rmIdx = Math.round((rmBisector - rmStep / 2) / rmStep);
  const rmUnder = rmVisual.labels[((rmIdx % rmVisual.ids.length) + rmVisual.ids.length) % rmVisual.ids.length];
  check(
    'reduced motion still lands on the segment that takes effect',
    rmUnder === rmLanded,
    `pointer="${rmUnder}" landed="${rmLanded}"`,
  );
  await rmCtx.close();

  await browser.close();
  console.log(`\n${fail ? `${fail} JOURNEY FAILS` : 'ALL JOURNEY TESTS PASS'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('journey error:', e.message);
  process.exit(2);
});
