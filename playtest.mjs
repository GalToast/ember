import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/repos/ember/node_modules/playwright/index.js');
const { stepThroughSplash } = require('C:/tmp/ember-vibe-land-wt/tests/lib/splash.mjs');

const BASE = 'http://127.0.0.1:4191';
const OUT = 'C:/tmp/ember-card-v4-wt/playtest';
let fails = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fails++;
}

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

async function boot(w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const consent = page.getByText('I am 18 or older');
  if (await consent.count()) await consent.click();
  await page.waitForTimeout(200);
  await stepThroughSplash(page);
  await page.waitForTimeout(350);
}

// --- 390x780: full walkthrough ------------------------------------------------
await boot(390, 780);
await page.screenshot({ path: `${OUT}/01-setup-390.png` });
check('setup renders vibe strip', await page.getByTestId('modes').count() === 1);
check('vibe B cue visible at 390', await page.getByTestId('vibe-more').isVisible());

const beforeScroll = await page.evaluate(() => document.querySelector('.modes').scrollLeft);
await page.getByTestId('vibe-more').click();
await page.waitForTimeout(600);
const afterScroll = await page.evaluate(() => document.querySelector('.modes').scrollLeft);
check('vibe cue scrolls strip', afterScroll > beforeScroll + 40, `${beforeScroll} -> ${afterScroll}`);
await page.screenshot({ path: `${OUT}/02-vibe-scrolled-390.png` });

await page.getByTestId('mode-inferno').click();
await page.waitForTimeout(250);
const pressed = await page.getByTestId('mode-inferno').getAttribute('aria-pressed');
check('Inferno selectable after cue scroll', pressed === 'true', `aria-pressed=${pressed}`);
await page.screenshot({ path: `${OUT}/03-inferno-selected-390.png` });

// Browse via dock
await page.getByTestId('dock-browse').click();
await page.waitForTimeout(200);
await page.getByTestId('browse-open').click();
await page.getByTestId('browse').waitFor({ state: 'visible', timeout: 10000 });
await page.waitForTimeout(300);
check('browse opens with deck row', await page.getByTestId('browse-decks').count() === 1);
await page.screenshot({ path: `${OUT}/04-browse-390.png` });
await page.getByTestId('browse-close').click();
await page.waitForTimeout(250);

// Start a night and play cards
await page.getByTestId('name-a').fill('Alex');
await page.getByTestId('name-b').fill('Sam');
// Return to the default Mixup vibe for the night (Inferno intentionally requires a safeword).
await page.evaluate(() => { document.querySelector('.modes').scrollLeft = 0; });
await page.waitForTimeout(200);
await page.getByTestId('mode-mixup').click();
await page.waitForTimeout(150);
const startBtn = page.getByTestId('start');
const dbg = await page.evaluate(() => ({
  disabled: document.querySelector('[data-testid=start]').disabled,
  reason: document.querySelector('[data-testid=start-reason]')?.textContent,
  hint: document.querySelector('[data-testid=safeword-hint]')?.textContent,
  names: [document.querySelector('[data-testid=name-a]')?.value, document.querySelector('[data-testid=name-b]')?.value],
  activeVibe: [...document.querySelectorAll('.modes .mode.on')].map(e=>e.dataset.mode),
}));
console.log('START_DIAG', JSON.stringify(dbg));
check('adult vibe gate requires fresh 18+ consent', dbg.disabled && /18\+/.test(dbg.reason || ''), dbg.reason || '');
const consentChip = page.getByTestId('adult-consent');
if (await consentChip.count()) await consentChip.check();
await page.waitForTimeout(150);
check('Start button enabled with two names + consent', await startBtn.isEnabled());
await startBtn.click();
await page.waitForTimeout(500);
const card1 = page.getByTestId('card');
check('first card renders', await card1.count() === 1);
const cardText1 = (await card1.innerText()).trim();
check('first card has readable text', cardText1.length > 10, cardText1.replace(/\n/g, ' | ').slice(0, 90));
await page.screenshot({ path: `${OUT}/05-card1-390.png` });

await page.getByTestId('next').click();
await page.waitForTimeout(450);
const cardText2 = (await page.getByTestId('card').innerText()).trim();
check('second card advances', cardText2.length > 10 && cardText2 !== cardText1, cardText2.replace(/\n/g, ' | ').slice(0, 90));
await page.screenshot({ path: `${OUT}/06-card2-390.png` });

const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow at 390', overflow390 <= 1, `overflow=${overflow390}px`);

// --- 320x568 and 360x780 setup screenshots -----------------------------------
for (const [w, h] of [[360, 780], [320, 568]]) {
  await boot(w, h);
  await page.screenshot({ path: `${OUT}/07-setup-${w}.png` });
  const cue = await page.getByTestId('vibe-more').evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) };
  });
  check(`${w}px: vibe cue >=44px and inside viewport`, cue.w >= 44 && cue.h >= 44 && cue.right <= w,
    JSON.stringify(cue));
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${w}px: no horizontal overflow`, ov <= 1, `overflow=${ov}px`);
}

check('no page/console errors', errors.length === 0, errors.slice(0, 3).join('; '));
await browser.close();
console.log(fails ? `PLAYTEST FAIL (${fails})` : 'PLAYTEST PASS');
process.exit(fails ? 1 : 0);
