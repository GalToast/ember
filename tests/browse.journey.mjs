/**
 * Ember Browse-mode journey — real-browser check of the deck browser.
 * Run: node tests/browse.journey.mjs   (needs preview on :4173)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await stepThroughSplash(page); // splash-first boot: fresh context lands on the splash
  await page.waitForTimeout(300);

  // 1. Browse is reachable from setup WITHOUT filling names (browse ≠ play)
  await page.getByTestId('browse-open').click();
  await page.getByTestId('browse').waitFor({ state: 'visible', timeout: 10000 }); // lazy chunk (bundle A-slice)
  check('browse opens from setup', await page.getByTestId('browse').count() === 1);
  check('browse decks row present', await page.getByTestId('browse-decks').count() === 1);

  // next-50 A14 (round-4 #7 remainder): deck chips are ONE scroller row with a real peek,
  // not a wrapped multi-row block eating first-card space. Measured at 360px.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(300);
  const chipRow = await page.evaluate(() => {
    const row = document.querySelector('.deckrow');
    if (!row) return null;
    const cs = getComputedStyle(row);
    const chips = [...row.querySelectorAll('.dchip')].map((c) => c.getBoundingClientRect());
    const rr = row.getBoundingClientRect();
    return {
      h: rr.height, mask: cs.maskImage || cs.webkitMaskImage || '', flexWrap: cs.flexWrap,
      scrollW: row.scrollWidth, clientW: row.clientWidth, rowRight: rr.right,
      first: chips[0] ? { left: chips[0].left, right: chips[0].right } : null,
      // affordance slice = visible part of the first chip straddling the row's right edge
      edge: (() => { const c = chips.find((x) => x.right > rr.right); return c ? { left: c.left, right: c.right } : null; })(),
      count: chips.length,
    };
  });
  check('deck chips are a single row (height <= 54px at 360px)', !!chipRow && chipRow.h <= 54, chipRow ? `rowH=${Math.round(chipRow.h)} wrap=${chipRow.flexWrap}` : 'no row');
  check('deck row fade mask present', !!chipRow && /linear-gradient/.test(chipRow.mask), chipRow ? chipRow.mask.slice(0, 60) : 'no row');
  check('deck row edge peek >= 20px or fully fits', !!chipRow && (chipRow.scrollW <= chipRow.clientW || (!!chipRow.edge && chipRow.rowRight - chipRow.edge.left >= 20)), chipRow ? `edgeSlice=${chipRow.edge ? Math.round(chipRow.rowRight - chipRow.edge.left) : 'none'}px scrollW=${chipRow.scrollW} clientW=${chipRow.clientW}` : 'no row');
  check('first deck chip fully visible', !!chipRow && !!chipRow.first && chipRow.first.right <= chipRow.rowRight + 1, chipRow && chipRow.first ? `firstRight=${Math.round(chipRow.first.right)} rowRight=${Math.round(chipRow.rowRight)}` : 'no row');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);

  // 2. Default deck renders a card
  const cardText = await page.getByTestId('browse-card').textContent();
  check('card renders', !!cardText && cardText.length > 10, (cardText || '').slice(0, 40));
  check('position shows 1 /', (await page.locator('.pos').textContent() || '').includes('1 /'));

  // 3. Deck switching works and resets position
  await page.locator('.dchip', { hasText: 'Inferno' }).click();
  await page.waitForTimeout(200);
  check('adult deck chip styled', await page.locator('.dchip.adult.on').count() >= 1);
  // Trust defect (a), 2026-12-23: an adult deck must not render a card before consent.
  check('adult deck is gated before consent', (await page.getByTestId('browse-adult-gate').count()) === 1);
  check('no card renders behind the gate', (await page.getByTestId('browse-card').count()) === 0);
  check('no heat level leaks behind the gate', (await page.getByTestId('heat-level').count()) === 0);
  check('enter is disabled until the box is ticked', await page.getByTestId('browse-adult-enter').isDisabled());
  await page.getByTestId('browse-adult-check').check();
  await page.getByTestId('browse-adult-enter').click();
  await page.waitForTimeout(200);
  // Fred ruling 2026-12-23: the night heat ceiling filters Browse by default, labels what it
  // hides, and one deliberate tap reveals the rest.
  check('ceiling bar is present on a hot deck', (await page.getByTestId('browse-ceiling-bar').count()) === 1);
  if (await page.getByTestId('browse-card').count()) {
    const lvl = Number(((await page.getByTestId('heat-level').textContent()) || '').match(/Heat (\d+)/)?.[1]);
    check('default Browse card is within the ceiling', lvl <= 6, `level=${lvl}`);
  } else {
    check('no beyond-ceiling card is rendered by default', (await page.getByTestId('heat-level').count()) === 0);
  }
  await page.getByTestId('browse-ceiling-show').click();
  await page.waitForTimeout(200);
  const infernoText = await page.getByTestId('browse-card').textContent();
  check('inferno deck loads after consent + one-tap ceiling override', !!infernoText && infernoText.length > 10);

  // 4. Next/prev navigation with wraparound
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Next' }).click();
  await page.waitForTimeout(150);
  check('next advances', (await page.locator('.pos').textContent() || '').trim().startsWith('2'));
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Prev' }).click();
  await page.waitForTimeout(150);
  check('prev returns', (await page.locator('.pos').textContent() || '').trim().startsWith('1'));

  // 5. Soften toggle renders the softer variant
  const softenBtn = page.getByTestId('browse-controls').locator('button', { hasText: 'Soften' });
  if (await softenBtn.isEnabled()) {
    const before = await page.getByTestId('browse-card').textContent();
    await softenBtn.click();
    await page.waitForTimeout(150);
    const after = await page.getByTestId('browse-card').textContent();
    check('soften changes text', before !== after);
    await page.getByTestId('browse-controls').locator('button', { hasText: 'Back up' }).click();
  } else {
    check('soften disabled on card without soften (valid state)', true);
  }

  // 6. Never-again retirement persists to localStorage
  const cardId1 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Never again' }).click();
  await page.waitForTimeout(200);
  check('retire marks card', (await page.getByTestId('browse-card').textContent() || '').includes('retired'));
  const cardId2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement persisted', cardId2 === cardId1 + 1, `${cardId1} -> ${cardId2}`);

  // reload and confirm it survived
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // reload with no completed night lands on splash-first
  await page.waitForTimeout(300);
  await page.getByTestId('browse-open').click();
  await page.waitForTimeout(300);
  // reopening lands on the most recent retired card's deck - gate it if adult
  if (await page.getByTestId('browse-adult-gate').count()) {
    await page.getByTestId('browse-adult-check').check();
    await page.getByTestId('browse-adult-enter').click();
    await page.waitForTimeout(200);
  }
  const stillRetired = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement survives reload', stillRetired === cardId2, `${stillRetired} == ${cardId2}`);

  // 7. Restore un-retires
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Restore' }).click();
  await page.waitForTimeout(200);
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('restore un-retires', restored === cardId1, `${restored} == ${cardId1}`);

  // 8. Close returns to setup; night state untouched (no ember.night key created)
  await page.getByTestId('browse-close').click();
  await page.waitForTimeout(200);
  check('close returns to setup', await page.getByTestId('start').count() === 1);
  const night = await page.evaluate(() => localStorage.getItem('ember.night'));
  check('browse never touches night state', night === null, String(night));

  // 9. layout: no horizontal overflow at phone width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow', overflow <= 0, `docOverflow=${overflow}`);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nBROWSE JOURNEY FAIL (${fail})` : '\nBROWSE JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
