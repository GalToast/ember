/**
 * The four room surfaces against the 44px tap floor, at the three sizes this product promises.
 *
 * A room surface is opened with one thumb while the other person is watching, so an under-sized control is not a
 * nitpick — it is the difference between a move and a miss. These surfaces are new, and they were built quickly.
 *
 * Measures every interactive element that is VISIBLE in the opening state of each game. Anything smaller than 44px in
 * either dimension fails, and the failure names the surface, the size and the element.
 *
 * LIMIT, stated rather than implied: this measures the OPENING state. States that need a second phone to reach (Blind
 * Draw's judging bands, Trade's publish) are exercised by the two-phone journeys but not measured here. Known mutation
 * control: shrinking Blind Draw's Back button to 30px makes this fail on all three sizes.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const SIZES = [
  { w: 320, h: 568, name: 'small phone' },
  { w: 360, h: 780, name: 'common phone' },
  { w: 780, h: 360, name: 'landscape' },
];
const FLOOR = 44;

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });

/** Every visible control with its box, measured in the page. */
const controls = (page) => page.evaluate(() => {
  const nodes = Array.from(document.querySelectorAll('button, [role="button"], input, select, textarea, a[href]'));
  return nodes
    .map((el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const visible = r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      const label = (el.getAttribute('data-testid') || el.textContent || el.tagName).trim().slice(0, 34);
      return { label, w: Math.round(r.width), h: Math.round(r.height), visible };
    })
    .filter((c) => c.visible);
});

const boot = async (w, h) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return page;
};

for (const game of ['signal', 'hot-cold', 'trade', 'blind-draw']) {
  const page = await boot(SIZES[1].w, SIZES[1].h);
  await page.getByTestId('rooms-new').click();
  await page.waitForTimeout(200);
  const pick = page.getByTestId(`rooms-new-${game}`);
  if (!(await pick.count())) { check(`${game}: the picker offers it`, false); await page.context().close(); continue; }
  await pick.click();
  await page.locator('[data-phase]').first().waitFor({ timeout: 20000 });

  for (const size of SIZES) {
    await page.setViewportSize({ width: size.w, height: size.h });
    await page.waitForTimeout(350);
    const found = await controls(page);
    const small = found.filter((c) => c.w < FLOOR || c.h < FLOOR);
    check(`${game} @ ${size.w}x${size.h} (${size.name}): ${found.length} controls, all ≥${FLOOR}px`,
      small.length === 0, small.slice(0, 4));
  }
  await page.context().close();
}

await browser.close();
console.log(`\n${fail === 0 ? 'ROOM TAP FLOORS PASS' : 'ROOM TAP FLOORS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
