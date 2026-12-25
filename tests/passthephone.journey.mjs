/**
 * Ember Pass-the-Phone journey — private card reveal, handoff, turn alternation.
 * Run: node tests/passthephone.journey.mjs   (needs preview on :4173)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { dockOpen } from './lib/dock.mjs';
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
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page); // splash-first boot
  await page.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await (await dockOpen(page, 'ptp-open')).click();
  // Bounded wait instead of a fixed 600ms sleep: the card renders right at that
  // boundary on this box (deterministically failing), and slower on CI runners.
  await page.getByTestId('private-card').waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});

  // 1. private card screen shows the holder's name + sealed state
  check('private screen opens', await page.getByTestId('private-card').count() === 1);
  const holder = await page.getByTestId('pc-holder').textContent() || '';
  check('holder name shown', /Fred/.test(holder), holder);
  check('card starts sealed', await page.locator('.pcard.sealed').count() === 1);
  const cardText = await page.locator('.pcard.open .textscroll').count();
  check('text hidden while sealed', cardText === 0);

  // 2. press-and-hold reveals while held
  const pcard = page.locator('.pcard');
  await pcard.dispatchEvent('pointerdown');
  await page.locator('.pcard.open').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('holding reveals text', await page.locator('.pcard.open .textscroll').count() === 1 && await page.locator('.pcard.open').count() === 1);
  await pcard.dispatchEvent('pointerup');
  await page.locator('.pcard.sealed').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('release re-hides', await page.locator('.pcard.sealed').count() === 1);

  // 2b. keyboard parity: the tabbable pad must reveal on Enter/Space hold (not pointer-only),
  //     carry an accessible name, and never be aria-hidden while focusable.
  const padLabelSealed = await pcard.getAttribute('aria-label') || '';
  check('pad has sealed accessible name', /sealed/i.test(padLabelSealed) && /Fred/.test(padLabelSealed), padLabelSealed.slice(0, 70));
  check('pad not aria-hidden while sealed+focusable', (await pcard.getAttribute('aria-hidden')) !== 'true');
  await pcard.focus();
  await page.keyboard.down('Space');
  await page.locator('.pcard.open').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('Space hold reveals text', await page.locator('.pcard.open .textscroll').count() === 1 && await page.locator('.pcard.open').count() === 1);
  check('pad announces revealed state', /revealed/i.test(await pcard.getAttribute('aria-label') || ''));
  await page.keyboard.up('Space');
  await page.locator('.pcard.sealed').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('Space release re-hides', await page.locator('.pcard.sealed').count() === 1);
  await page.keyboard.down('Enter');
  await page.locator('.pcard.open').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('Enter hold reveals text', await page.locator('.pcard.open .textscroll').count() === 1);
  await page.keyboard.up('Enter');
  await page.locator('.pcard.sealed').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});

  // 3. three presses latch the reveal
  for (let i = 0; i < 3; i++) { await pcard.dispatchEvent('pointerdown'); await pcard.dispatchEvent('pointerup'); await page.locator('.pcard.sealed').first().waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); }
  await page.locator('.pcard.open').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  check('3 presses latch open', await page.locator('.pcard.open').count() === 1);

  // 4. done -> handoff screen with the OTHER player's name
  await page.getByTestId('pc-done').click();
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  check('handoff screen shows', await page.getByTestId('handoff').count() === 1);
  const handoffText = await page.getByTestId('handoff').textContent() || '';
  check('handoff names Christen', /Christen/.test(handoffText), handoffText.slice(0, 60));

  // 5. continue -> second private card, holder = Christen
  await page.getByTestId('handoff-continue').click();
  await page.waitForFunction(() => /Christen/.test(document.querySelector('[data-testid="pc-holder"]')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const holder2 = await page.getByTestId('pc-holder').textContent() || '';
  check('second card holder is Christen', /Christen/.test(holder2), holder2);
  check('second card starts sealed', await page.locator('.pcard.sealed').count() === 1);

  // 6. night state is persisting turns (reload mid-ptp resumes into handoff/private)
  await page.getByTestId('pc-done').click();
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  const night = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}'));
  check('night persisted through ptp', night.cardId && night.count >= 1 && night.turn, `count=${night.count}`);

  // 7. exit back to play via Leave private mode
  //
  // The handoff overlay (which owns ptp-exit) is torn down by the PREVIOUS
  // interaction, so Playwright can resolve the locator against a node that is
  // already unmounting and burn the whole click budget retrying it. Measured
  // 2026-11-19: this click failed with 'locator.click: Timeout 5000ms exceeded'
  // on a 40%-flake journey suite -- 6 of 15 historical runs failed, each on a
  // DIFFERENT suite, which is timing pressure rather than one broken test.
  // Waiting for the overlay to settle and then for the element to be actionable
  // removes the race without weakening any assertion.
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  const ptpExit = page.getByTestId('ptp-exit');
  await ptpExit.waitFor({ state: 'visible', timeout: 15000 });
  await ptpExit.click({ timeout: 15000 });
  await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 15000 });
  check('exit returns to play (normal dock)', await page.getByTestId('dock').count() === 1);

  // 8. PRIVACY: a ptp night resumed mid-handoff must NOT render the stored card publicly.
  //    Start a fresh ptp night, pass one card (handoff pending), reload, resume.
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page);
  await page.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await (await dockOpen(page, 'ptp-open')).click();
  await page.getByTestId('private-card').waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
  const pc = page.locator('.pcard');
  for (let i = 0; i < 3; i++) { await pc.dispatchEvent('pointerdown'); await pc.dispatchEvent('pointerup'); await page.locator('.pcard.sealed').first().waitFor({ state: 'attached', timeout: 3000 }).catch(() => {}); }
  await page.getByTestId('pc-done').click();
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  // reload while the handoff is pending
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.locator('button', { hasText: /Resume/i }).first().waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('button', { hasText: /Resume/i }).click();
  await page.getByTestId('handoff').waitFor({ state: 'visible', timeout: 15000 });
  check('ptp resume lands on handoff (not a public card)', await page.getByTestId('handoff').count() === 1);
  check('ptp resume does NOT leak the private card', await page.locator('.pcard').count() === 0 && await page.getByTestId('card').count() === 0);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nPTP JOURNEY FAIL (${fail})` : '\nPTP JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
