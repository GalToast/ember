/**
 * Practice Tower (solo) journey — Stage-1 base: solo copy discipline (no
 * 'together'/'partner' in rendered text), journal-the-wobble input on select,
 * hold-pull resolves, post-pull 'That was shaky' admit appears.
 * Run: BASE=http://127.0.0.1:4173 node tests/tower-solo.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
// seed a partner-left prompt (Stage-3 delivery) before launching solo
await page.evaluate(() => {
  const now = Date.now();
  const prompt = {
    id: 'pr-seed-1',
    from: 'partner',
    skill: 'name-the-tension',
    text: 'name what shakes before you pull',
    at: now,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000,
    needsPlacements: 0,
    consent: { from: 'partner', optedIn: true },
  };
  localStorage.setItem('ember.practice.v1', JSON.stringify({ version: 1, prompts: [prompt] }));
});
await page.getByTestId('games-tower').click();
await page.getByTestId('tower-chooser-veil').waitFor({ state: 'visible', timeout: 3000 });
await page.getByTestId('tower-mode-solo').click();
await page.getByTestId('tower-solo-veil').waitFor({ state: 'visible', timeout: 5000 });

// solo copy discipline: rendered text must never claim a partner
const soloText = ((await page.locator('[data-testid="tower-solo-veil"]').textContent()) || '').toLowerCase();
check('solo copy: no together/partner presence claims', !soloText.includes('together') && !/partner (steady|to steady)/.test(soloText), soloText.slice(0, 120));
check('solo turn line is self-addressed', (await page.locator('.tower-pull .turn-line').textContent())?.includes('Choose a block') === true);

// partner prompt banner + journal seed (name-the-tension seeds the journal)
{
  const banner = page.getByTestId('solo-prompt');
  check('partner prompt banner appears (solo)', await banner.isVisible().catch(() => false));
  const bannerText = ((await banner.textContent()) || '').trim();
  check('banner carries the prompt text + skill', bannerText.includes('name what shakes') && bannerText.includes('name-the-tension'), bannerText.slice(0, 80));
  await page.getByRole('button', { name: /Done with this/ }).click();
  await page.waitForFunction(() => { const s = localStorage.getItem('ember.practice.v1'); try { return !!s && JSON.parse(s).prompts.length === 0; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
  const stored = await page.evaluate(() => localStorage.getItem('ember.practice.v1'));
  check('dismiss removes prompt from storage', !!stored && JSON.parse(stored).prompts.length === 0, stored);
}

// select -> journal appears; fill it (dampens pull, never persisted as text)
await page.locator('.tower-pull .block.legal').first().click();
await page.waitForFunction(() => ((document.querySelector('.tower-pull .face-text')?.textContent || '').trim().length > 20), null, { timeout: 5000 }).catch(() => {});
const journal = page.getByTestId('tower-journal');
check('journal input appears on select (solo)', await journal.isVisible());
const faceText = await page.locator('.tower-pull .face-text').textContent().catch(() => '');
check('face panel shows the prompt on select', !!faceText && faceText.trim().length > 20, faceText?.slice(0, 40));
await journal.fill('this one shakes a bit');
await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // layout settles after journal appears

// hold-pull resolves (placement or collapse — either is a real outcome)
const pullBtn = page.getByRole('button', { name: /Hold to pull|Let go to pull/ }).first();
await pullBtn.scrollIntoViewIfNeeded();
const box = await pullBtn.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
// Wait for the hold to engage before timing it: on a loaded runner pointerdown+pointerup can dispatch
// back-to-back in one task (< the 250 ms minimum hold) and the release becomes a free abort.
await page.locator('.tower-pull .tower-wrap.struggling').waitFor({ state: 'attached', timeout: 4000 }).catch(() => {});
await page.waitForTimeout(2000); // KEPT ON PURPOSE: the hold duration is the interaction the app requires
await page.mouse.up();
await page.waitForFunction(() => {
  const el = document.querySelector('.tower-pull .bar-fill');
  const t = (el?.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
  const built = t ? Number(t[1]) * 100 : 0;
  const pile = document.querySelector('.tower-pull .fall-pile');
  const fellVisible = !!pile && pile.offsetParent !== null;
  const fell = /fell/.test(document.querySelector('.tower-pull .turn-line')?.textContent || '');
  return built > 0 || fellVisible || fell;
}, null, { timeout: 10000 }).catch(() => {});
const after = ((await page.locator('.tower-pull .turn-line').textContent()) || '').trim();
const builtAfter = await page.locator('.tower-pull .bar-fill').first().evaluate((el) => {
  const t = (el.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
  return t ? Number(t[1]) * 100 : 0;
});
const fellVisible = await page.locator('.tower-pull .fall-pile').isVisible().catch(() => false);
const resolved = builtAfter > 0 || fellVisible || after.includes('fell');
check('solo pull resolves to a real state', resolved, { after, builtAfter, fellVisible });

// admit toggle appears after a resolved pull (solo drill)
const admit = page.getByRole('button', { name: /That was shaky/ });
check('post-pull admit toggle appears', await admit.isVisible().catch(() => false));
if (await admit.isVisible().catch(() => false)) {
  await admit.click();
  await page.getByRole('button', { name: /That was shaky/ }).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  check('admit consumed (button clears)', !(await page.getByRole('button', { name: /That was shaky/ }).isVisible().catch(() => false)));
}

// ---- drag extraction (physics verb): drag out past threshold commits;
// short drag snaps back (priced scrape) without consuming the pull -----------
{
  await page.getByRole('button', { name: /^Redeal$/ }).click();
  await page.locator('.tower-pull .block.legal').first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  const blk = page.locator('.tower-pull .block.legal').first();
  await blk.scrollIntoViewIfNeeded();
  const bb = await blk.boundingBox();
  const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  // short drag: 30% out then release -> snap back, placements stay 0
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(cx + (bb.width * 0.3 * i) / 6, cy);
  await page.mouse.up();
await page.waitForFunction(() => {
  const el = document.querySelector('.tower-pull .bar-fill');
  const t = (el?.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
  return (t ? Number(t[1]) * 100 : 0) === 0;
}, null, { timeout: 8000 }).catch(() => {});
  const builtAfterShort = await page.locator('.tower-pull .bar-fill').first().evaluate((el) => {
    const t = (el.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
    return t ? Number(t[1]) * 100 : 0;
  });
  check('short drag aborts (no placement consumed)', builtAfterShort === 0, builtAfterShort);
  // long drag: 90% out -> commit (placement or collapse)
  const blk2 = page.locator('.tower-pull .block.legal').first();
  const bb2 = await blk2.boundingBox();
  const cx2 = bb2.x + bb2.width / 2, cy2 = bb2.y + bb2.height / 2;
  await page.mouse.move(cx2, cy2);
  await page.mouse.down();
  await page.waitForTimeout(150); // let the drag accumulator converge before the move burst
  for (let i = 1; i <= 10; i++) await page.mouse.move(cx2 + (bb2.width * 0.9 * i) / 10, cy2);
  await page.waitForTimeout(250); // KEPT ON PURPOSE: pause while the drag is held - part of the gesture
  await page.mouse.up();
await page.waitForFunction(() => {
  const el = document.querySelector('.tower-pull .bar-fill');
  const t = (el?.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
  const built = t ? Number(t[1]) * 100 : 0;
  const pile = document.querySelector('.tower-pull .fall-pile');
  const fellVisible = !!pile && pile.offsetParent !== null;
  const fell = /fell/.test(document.querySelector('.tower-pull .turn-line')?.textContent || '');
  return built > 0 || fellVisible || fell;
}, null, { timeout: 10000 }).catch(() => {});
  const builtAfterLong = await page.locator('.tower-pull .bar-fill').first().evaluate((el) => {
    const t = (el.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
    return t ? Number(t[1]) * 100 : 0;
  });
  const fell = ((await page.locator('.tower-pull .turn-line').textContent()) || '').includes('fell');
  check('long drag commits (placement or collapse)', builtAfterLong > 0 || fell, { builtAfterLong, fell });
  await page.screenshot({ path: 'C:/tmp/tower-drag-journey.png', fullPage: true });
  // post-collapse rebuild (solo): if the long drag collapsed the tower,
  // the app shows a Rebuild prompt; click it to return to the build phase
  // so the steady-button check below can find its control.
  const rebuildBtn = page.getByRole('button', { name: /^Rebuild/ }).first();
  if (await rebuildBtn.isVisible().catch(() => false)) {
    await rebuildBtn.click();
    await page.waitForTimeout(500);
  }
}

// solo steady self-spend label
const steadyLabel = ((await page.getByRole('button', { name: /Steady yourself/ }).first().textContent()) || '').trim();
check('steady button is self-addressed (solo)', /Steady yourself \(\d+ left\)/.test(steadyLabel), steadyLabel);

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow', overflow <= 0, overflow);
check('zero page errors', errors.length === 0, errors[0] || '');

await browser.close();
console.log(fail ? `\nTOWER SOLO JOURNEY FAIL (${fail})` : '\nTOWER SOLO JOURNEY PASS');
process.exit(fail ? 1 : 0);
