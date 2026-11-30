/**
 * Hot & Cold — played against the built bundle. The rules live in tests/hot-cold.test.mjs (34 assertions);
 * this proves the surface carries them, above all that the hidden point is NOT in the DOM while searching.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const tapField = async (fx, fy) => {
  const box = await page.getByTestId('hot-cold-field').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await page.waitForTimeout(80);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Hot & Cold', (await page.getByTestId('games-game-hot-cold').count()) === 1);
await page.getByTestId('games-game-hot-cold').click();
await page.getByTestId('hot-cold').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'intro');
check('the intro does not claim a round is running', /before you start/i.test((await page.getByTestId('hot-cold-meta').textContent()) || ''));

await page.getByTestId('hot-cold-begin').click();
check('begin opens the hide stage', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('the hider name is on screen', /hides/i.test((await page.getByTestId('hot-cold').textContent()) || ''));

await tapField(0.5, 0.5);
check('tapping the field places the hidden spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('the hider stays on the hide stage to correct a mis-tap', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
await tapField(0.42, 0.58);
check('a second tap moves the spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
await page.getByTestId('hot-cold-hide-done').click();
check('hiding hands over to the veil', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'veil');

// THE ASSERTION THAT MATTERS: the hidden spot is not in the DOM once the search begins.
await page.getByTestId('hot-cold-veil').click();
check('the search stage is live', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'seek');
check('the hidden spot is absent from the DOM while searching', (await page.getByTestId('hot-cold-hidden').count()) === 0);

// a far tap is cold-ish, then the exact centre finds it
await tapField(0.05, 0.05);
const farBand = (await page.getByTestId('hot-cold-band').textContent()) || '';
check('a far tap reports a cold band in words', /cold|freezing|cool/i.test(farBand), farBand);
check('the tap count is shown', /\d+ \/ 12/.test(farBand), farBand);

await tapField(0.42, 0.58);
check('the exact spot ends the search', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'reveal');
check('the reveal shows the hidden spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('the reveal says how many taps it took', /Found in 2 taps/.test((await page.getByTestId('hot-cold-result').textContent()) || ''));

// ---- the exit works from a live stage -------------------------------------------------
await page.getByTestId('hot-cold-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'HOT-COLD JOURNEY PASS' : 'HOT-COLD JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
