/**
 * Keyboard-only flow journey (#15): splash → Setup names → consent → Start →
 * first card, driven ENTIRELY by Tab/Enter/Space/typing. Asserts a visible
 * focus indicator at sampled stops (outline or box-shadow on :focus).
 * Run: BASE=http://127.0.0.1:4183 node tests/keyboard-flow.journey.mjs
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4183';
let fail = 0;
const check = (name, cond, detail) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
};

const activeInfo = (page) => page.evaluate(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return { tag: 'body', testid: '', text: '' };
  const cs = getComputedStyle(el);
  return {
    tag: el.tagName,
    testid: el.getAttribute('data-testid') || '',
    text: (el.textContent || '').trim().slice(0, 40),
    outline: cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px',
    shadow: cs.boxShadow !== 'none',
    outlineW: cs.outlineWidth,
  };
});

/** Tab until activeElement matches pred; bounded. Returns info or null. */
async function tabUntil(page, pred, label, max = 40) {
  for (let i = 0; i < max; i++) {
    const info = await activeInfo(page);
    if (pred(info)) return { info, tabs: i };
    await page.keyboard.press('Tab');
    await page.waitForTimeout(90);
  }
  return { info: await activeInfo(page), tabs: max };
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // 1) Splash: ready button reachable by keyboard, visible focus, Enter dismisses.
  const rdy = await tabUntil(page, (i) => /ready/i.test(i.text), 'ready');
  check('splash ready-button reached by Tab', rdy.info.tag === 'BUTTON' && /ready/i.test(rdy.info.text),
    JSON.stringify(rdy.info));
  check('splash ready-button shows visible focus', rdy.info.outline || rdy.info.shadow,
    `outline=${rdy.info.outlineW} shadow=${rdy.info.shadow}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);

  // 2) Names: Tab to name-a, type; Tab to name-b (Their name), type.
  const na = await tabUntil(page, (i) => i.testid === 'name-a', 'name-a');
  check('name-a reached by Tab', na.info.testid === 'name-a', JSON.stringify(na.info));
  await page.keyboard.type('Fred');
  const nb = await tabUntil(page, (i) =>
    i.tag === 'INPUT' && i.testid !== 'name-a', 'name-b');
  check('partner name input reached by Tab', nb.info.tag === 'INPUT', JSON.stringify(nb.info));
  await page.keyboard.type('Christen');
  await page.waitForTimeout(300);

  // 3) Adult consent: default Mixup pool is pre-consent filtered (no adult
  // decks → no chip, by design). Tab to the Heat vibe (adult pool), Enter,
  // then the chip appears; Tab to it and Space-toggle.
  const hv = await tabUntil(page, (i) => i.testid === 'mode-heat', 'heat-vibe');
  check('heat vibe reached by Tab', hv.info.testid === 'mode-heat', JSON.stringify(hv.info));
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="adult-consent"]', { state: 'attached', timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  const cc = await tabUntil(page, (i) => i.testid === 'adult-consent', 'consent');
  check('adult-consent reached by Tab', cc.info.testid === 'adult-consent', JSON.stringify(cc.info));
  if (cc.info.testid === 'adult-consent') {
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const checked = await page.evaluate(() =>
      document.querySelector('[data-testid="adult-consent"]')?.checked);
    check('consent toggles by keyboard', checked === true);
  }

  // 4) Start button: Tab to it (must be enabled now), Enter starts the night.
  const st = await tabUntil(page, (i) => i.testid === 'start', 'start');
  check('start button reached by Tab', st.info.testid === 'start', JSON.stringify(st.info));
  check('start button shows visible focus', st.info.outline || st.info.shadow,
    `outline=${st.info.outlineW} shadow=${st.info.shadow}`);
  const enabled = await page.evaluate(() =>
    !document.querySelector('[data-testid="start"]')?.hasAttribute('disabled'));
  check('start enabled after keyboard flow', enabled === true);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);

  // 5) Card dealt.
  const cardVisible = await page.locator('[data-testid="card"]').isVisible().catch(() => false);
  check('card dealt via keyboard-only flow', cardVisible);

  check('no pageerrors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  await browser.close();
  console.log(fail === 0 ? '\nKEYBOARD-FLOW ALL PASS' : `\n${fail} KEYBOARD-FLOW CHECK(S) FAILED`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
