/**
 * Ember small-viewport journey — validates card/art layout across
 * three critical viewports. Geometry-pin style: boundingBox assertions,
 * no screenshot-eyeballing.
 *
 * Run: node tests/smallview.journey.mjs   (needs preview on :4191)
 *
 * Viewports:
 *   (a) 320x568  — setup page: Start button reachable, vibe tiles visible
 *   (b) 844x390  — landscape short height: card prompt visible, dock controls ≥44px, no meta/eyebrow overlap
 *   (c) 360x740  — baseline sanity (control)
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4191';
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function stepThroughSplash(page) {
  const el = page.getByTestId('begin').first();
  const appeared = await el.waitFor({ state: 'visible', timeout: 1500 }).then(() => true).catch(() => false);
  if (!appeared) return false;
  await el.click({ timeout: 2000 }).catch(() => {});
  return true;
}

(async () => {
  // ── (a) 320x568: Setup page ──
  const viewportA = { width: 320, height: 568 };
  const browserA = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctxA = await browserA.newContext({ viewport: viewportA });
  const pageA = await ctxA.newPage();
  await pageA.goto(BASE, { waitUntil: 'networkidle' });
  await pageA.waitForTimeout(400);
  await stepThroughSplash(pageA);

  await pageA.getByTestId('name-a').fill('Fred');
  await pageA.getByTestId('name-b').fill('Christen');
  await pageA.waitForTimeout(120);
  const adultConsentA = pageA.getByTestId('adult-consent');
  if (await adultConsentA.count()) await adultConsentA.check();
  await pageA.waitForTimeout(120);
  const startBtnA = pageA.getByTestId('start');
  check('(a) start button enabled after consent', !(await startBtnA.isDisabled()));

  // Check start button visibility & position
  const startBoxA = await startBtnA.boundingBox();
  const docOverflowA = await pageA.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('(a) start button visible without scroll',
    !!startBoxA && startBoxA.y >= 0 && startBoxA.y + startBoxA.height <= 568,
    startBoxA ? `y=${Math.round(startBoxA.y)} h=${Math.round(startBoxA.height)}` : 'no box');
  check('(a) no horizontal overflow at 320x568', docOverflowA <= 0, `docOverflow=${docOverflowA}`);

  // Vibe tiles fully visible
  const vibeTilesA = pageA.locator('[data-testid^="mode-"]');
  const vibeCountA = await vibeTilesA.count();
  check('(a) exactly 6 vibe tiles in DOM', vibeCountA === 6, `count=${vibeCountA}`);
  for (let i = 0; i < vibeCountA; i++) {
    const b = await vibeTilesA.nth(i).boundingBox();
    check(`(a) vibe tile ${i} in vertical bounds`, !!b && b.y >= 0 && b.y + b.height <= 568,
      b ? `y=${Math.round(b.y)} h=${Math.round(b.height)}` : 'no box');
  }

  await pageA.close();
  await browserA.close();

  // ── (b) 844x390: landscape short height card ──
  const viewportB = { width: 844, height: 390 };
  const browserB = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctxB = await browserB.newContext({ viewport: viewportB });
  const pageB = await ctxB.newPage();
  await pageB.goto(BASE, { waitUntil: 'networkidle' });
  await pageB.waitForTimeout(400);
  await stepThroughSplash(pageB);

  await pageB.getByTestId('name-a').fill('Fred');
  await pageB.getByTestId('name-b').fill('Christen');
  await pageB.waitForTimeout(120);
  const adultConsentB = pageB.getByTestId('adult-consent');
  if (await adultConsentB.count()) await adultConsentB.check();
  await pageB.waitForTimeout(120);
  const startBtnB = pageB.getByTestId('start');
  if (await startBtnB.isEnabled()) await startBtnB.click();
  await pageB.waitForTimeout(800);

  const cardB = pageB.locator('[data-testid="card"]');
  check('(b) card rendered after night start', await cardB.count() > 0);

  if (await cardB.count() > 0) {
    const cBox = await cardB.first().boundingBox();
    const docOverflowB = await pageB.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    // Prompt visible
    const promptB = pageB.locator('.textscroll');
    const promptCountB = await promptB.count();
    const promptBoxB = promptCountB > 0 ? await promptB.first().boundingBox() : null;
    check('(b) card prompt fully visible (on-screen)',
      !!promptBoxB && promptBoxB.y >= 0 && promptBoxB.y + promptBoxB.height <= 390,
      promptBoxB ? `y=${Math.round(promptBoxB.y)} h=${Math.round(promptBoxB.height)}` : 'no prompt box');

    // Dock controls ≥44px — measure the actual Next button box (the .lbl span
    // inside it is text-height, not the control height — worker draft measured those)
    const nextBoxB = await pageB.getByTestId('next').boundingBox().catch(() => null);
    check('(b) dock Next button ≥44px height', !!nextBoxB && nextBoxB.height >= 44,
      nextBoxB ? `h=${Math.round(nextBoxB.height)}` : 'no next box');

    // No meta/eyebrow overlap: meta must not overlap prompt
    const metaB = pageB.locator('.meta');
    const metaCountB = await metaB.count();
    const metaBoxB = metaCountB > 0 ? await metaB.first().boundingBox() : null;
    if (promptBoxB && metaBoxB) {
      const metaBottom = metaBoxB.y + metaBoxB.height;
      const promptTop = promptBoxB.y;
      const overlap = metaBottom > promptTop;
      const gap = promptTop - metaBottom;
      check('(b) no meta/eyebrow overlap with prompt',
        !overlap, `metaBottom=${Math.round(metaBottom)} promptTop=${Math.round(promptTop)} gap=${Math.round(gap)}px`);
    }

    // No horizontal overflow
    check('(b) no horizontal overflow at 844x390', docOverflowB <= 0, `docOverflow=${docOverflowB}`);

    // Log measured values
    console.log('  (b) card:', cBox, 'prompt:', promptBoxB, 'meta:', metaBoxB);
  }

  await pageB.close();
  await browserB.close();

  // ── (c) 360x740: baseline sanity (control) ──
  const viewportC = { width: 360, height: 740 };
  const browserC = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctxC = await browserC.newContext({ viewport: viewportC });
  const pageC = await ctxC.newPage();
  await pageC.goto(BASE, { waitUntil: 'networkidle' });
  await pageC.waitForTimeout(400);
  await stepThroughSplash(pageC);

  await pageC.getByTestId('name-a').fill('Fred');
  await pageC.getByTestId('name-b').fill('Christen');
  await pageC.waitForTimeout(120);
  const adultConsentC = pageC.getByTestId('adult-consent');
  if (await adultConsentC.count()) await adultConsentC.check();
  await pageC.waitForTimeout(120);
  const startBtnC = pageC.getByTestId('start');
  if (await startBtnC.isEnabled()) await startBtnC.click();
  await pageC.waitForTimeout(800);

  const cardC = pageC.locator('[data-testid="card"]');
  check('(c) card rendered at 360x740 baseline', await cardC.count() > 0);

  if (await cardC.count() > 0) {
    const cBox = await cardC.first().boundingBox();
    const docOverflowC = await pageC.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    const promptC = pageC.locator('.textscroll');
    const promptCountC = await promptC.count();
    const promptBoxC = promptCountC > 0 ? await promptC.first().boundingBox() : null;

    check('(c) card prompt fully visible at 360x740',
      !!promptBoxC && promptBoxC.y >= 0 && promptBoxC.y + promptBoxC.height <= 740,
      promptBoxC ? `y=${Math.round(promptBoxC.y)} h=${Math.round(promptBoxC.height)}` : 'no prompt box');

    check('(c) no horizontal overflow at 360x740', docOverflowC <= 0, `docOverflow=${docOverflowC}`);

    const promptBottomC = promptBoxC ? promptBoxC.y + promptBoxC.height : 0;
    check('(c) prompt has >20px margin at bottom', promptBottomC < 720,
      `promptBottom=${Math.round(promptBottomC)}`);
  }

  await pageC.close();
  await browserC.close();

  console.log(fail ? `SMALLVIEW JOURNEY FAIL (${fail})` : 'SMALLVIEW JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
