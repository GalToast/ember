/**
 * Stack — played against the built bundle. Losing path only (8 missed beats ≈ 6.2 s);
 * the 90 s win path is covered by tests/stack.test.mjs at the reducer level.
 * Run: BASE=http://127.0.0.1:4173 node tests/stack.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch({ args: ['--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Stack', (await page.getByTestId('games-game-stack').count()) === 1);
await page.getByTestId('games-game-stack').click();
await page.getByTestId('stack').waitFor({ timeout: 15000 });
check('stack opens on intro', (await page.getByTestId('stack').getAttribute('data-phase')) === 'intro');
check('intro has an h1 heading', (await page.locator('h1').count()) === 1);

await page.getByTestId('stack-begin').click();
check('begin moves to run', (await page.getByTestId('stack').getAttribute('data-phase')) === 'run');
check('run shows an act heading', /Act 1 of 3/.test((await page.getByTestId('stack-act').textContent()) || ''));
const towerAttrs = await page.getByTestId('stack-tower').evaluate((el) => ({
  role: el.getAttribute('role'),
  now: el.getAttribute('aria-valuenow'),
  min: el.getAttribute('aria-valuemin'),
  max: el.getAttribute('aria-valuemax'),
}));
check('tower is a progressbar with aria values', towerAttrs.role === 'progressbar' && towerAttrs.now === '8' && towerAttrs.min === '0' && towerAttrs.max === '12', towerAttrs);
check('feedback region is role=status aria-live=polite', await page.getByTestId('stack-feedback').evaluate((el) => el.getAttribute('role') === 'status' && el.getAttribute('aria-live') === 'polite'));
check('text floor: no visible text under 12px in stack', await page.locator('[data-testid="stack"] *').evaluateAll((els) => els.every((el) => !el.textContent.trim() || parseFloat(getComputedStyle(el).fontSize) >= 12)));

// let it lose: 8 missed beats in act 1 = ~6.2 s
await page.getByTestId('stack-end').waitFor({ timeout: 15000 });
check('misses drive the game to the end phase', (await page.getByTestId('stack').getAttribute('data-phase')) === 'end');
check('outcome heading names the loss', /The tower fell/.test((await page.getByTestId('stack-outcome').textContent()) || ''), await page.getByTestId('stack-outcome').textContent());
check('goal line carries the tower/closing line', /tower fell in act 1/i.test((await page.getByTestId('stack-goal-line').textContent()) || ''), await page.getByTestId('stack-goal-line').textContent());
check('best streak shown', (await page.getByTestId('stack-best').count()) === 1);

await page.getByTestId('stack-again').click();
check('again returns to play (phase run)', (await page.getByTestId('stack').getAttribute('data-phase')) === 'run', await page.getByTestId('stack').getAttribute('data-phase'));
check('again resets the tower to 8', (await page.getByTestId('stack-tower').getAttribute('aria-valuenow')) === '8');

await page.getByTestId('stack-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'STACK JOURNEY PASS' : 'STACK JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
