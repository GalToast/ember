/**
 * Ember hub grammar journey — round-5 #13.
 * The hub used to spend a screen-third each on single-tile sections
 * ("Camera", "Let chance choose") above the GAMES grid. One grammar:
 * Shoot + Wheel are tiles IN the Games grid, no single-tile sections.
 * Run: node scripts/run-journeys.mjs --only=hub-grammar  (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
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
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  // splash-first boot: step through if present
  for (let i = 0; i < 3; i++) {
    const ready = page.getByRole('button', { name: /ready|begin/i }).first();
    if (await ready.count()) { await ready.click().catch(() => {}); await page.waitForTimeout(400); }
  }
  // open Games hub
  const gamesBtn = page.getByTestId('games-open');
  if (await gamesBtn.count()) await gamesBtn.click();
  await page.getByTestId('games-hub').waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  check('hub loads without page errors', errors.length === 0, errors[0] || '');
  check('no Camera section heading', (await page.getByText('Camera', { exact: true }).count()) === 0);
  check('no Let chance choose heading', (await page.getByText('Let chance choose', { exact: true }).count()) === 0);
  const shoot = page.getByTestId('games-shoot');
  const wheel = page.getByTestId('games-wheel');
  check('shoot tile present', (await shoot.count()) === 1);
  check('wheel tile present', (await wheel.count()) === 1);
  const sameGrid = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="games-shoot"]');
    const w = document.querySelector('[data-testid="games-wheel"]');
    const g = document.querySelector('[data-testid^="games-game-"]');
    if (!s || !w || !g) return false;
    const sec = (el) => el.closest('section');
    return sec(s) === sec(g) && sec(w) === sec(g);
  });
  check('shoot+wheel tiles share the Games grid section', sameGrid);

  // --- X3 behavior assertions migrated from games-frame-contract ---
  // the hub renders every roster row (no local filter of the rack). The
  // content roster is read from disk (the preview does not serve
  // /content/*.json — SPA fallback returns HTML), the RENDER is read from DOM.
  const rosterRows = await page.locator('[data-testid^="games-game-"]').count();
  const { readFileSync } = await import('node:fs');
  const jsonGames = JSON.parse(readFileSync(new URL('../content/games.json', import.meta.url), 'utf8'));
  check('every roster row renders (count matches content/games.json)', rosterRows === (jsonGames.games ?? jsonGames).length, `rows=${rosterRows} content=${(jsonGames.games ?? jsonGames).length}`);

  // grouping headers: each group section with prompt cards shows its label
  // (bare <h3> in GamesHub — no testid by design; count headings in the hub)
  const groupLabels = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="games-hub"] h3')].map((h) => h.textContent.trim()));
  check('grouping headers present for each game group', groupLabels.length >= 1 && groupLabels.every((t) => t.length > 0), `headings=${JSON.stringify(groupLabels)}`);

  // ember thread present in hub
  const hubThread = await page.locator('[data-testid="ember-thread"]').count();
  check('ember thread present in hub', hubThread === 1);

  console.log(fail === 0 ? '\nJOURNEY PASS' : `\nJOURNEY FAIL (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
