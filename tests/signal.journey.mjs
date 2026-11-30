/**
 * Signal — played against the built bundle. The rules live in tests/signal.test.mjs (32 assertions);
 * this proves the surface carries them: the veil hides A's dials, the reveal scores per dial, the gap is
 * named, and the exit works from a live stage.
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

const setDial = async (dial, value) => {
  await page.locator(`[data-testid="signal-dial-${dial}"] input[type="range"]`).fill(String(value));
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Signal', (await page.getByTestId('games-game-signal').count()) === 1);
await page.getByTestId('games-game-signal').click();
await page.getByTestId('signal').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('signal').getAttribute('data-phase')) === 'intro');
await page.getByTestId('signal-begin').click();
check('begin opens player one with a prompt', (await page.getByTestId('signal').getAttribute('data-phase')) === 'a' && ((await page.getByTestId('signal-prompt').textContent()) || '').length > 10);
check('player one is named', /player one/i.test((await page.getByTestId('signal-who').textContent()) || ''));

await setDial('heat', 8);
await setDial('pace', 2);
await setDial('closeness', 4);
check('the dial value is shown', (await page.getByTestId('signal-value-heat').textContent())?.trim() === '8');
await page.getByTestId('signal-commit').click();
check('committing hides the phone behind the veil', (await page.getByTestId('signal').getAttribute('data-phase')) === 'veil');

// THE ASSERTION THAT MATTERS: player one's dials are not on screen in the veil.
// The dial readouts only exist while a player is dialling, so the veil must carry none of them.
// (My first version of this ended in `|| true`, which asserts nothing — a test that cannot fail reads
// as coverage and is worse than no test.)
check('the veil renders no dial readouts', (await page.locator('[data-testid^="signal-value-"]').count()) === 0);
check('the veil renders no ranges to touch', (await page.locator('[data-testid^="signal-dial-"] input[type="range"]').count()) === 0);
check('the veil does not render the reveal', (await page.getByTestId('signal-reveal').count()) === 0);

await page.getByTestId('signal-pass').click();
check('player two gets their own turn', (await page.getByTestId('signal').getAttribute('data-phase')) === 'b' && /player two/i.test((await page.getByTestId('signal-who').textContent()) || ''));
check('player two starts from neutral dials', (await page.getByTestId('signal-value-pace').textContent())?.trim() === '3');

// one off on heat (7 vs 8 -> 2), two off on pace (4 vs 2 -> 0), exact closeness (4 -> 3)
await setDial('heat', 7);
await setDial('pace', 4);
await setDial('closeness', 4);
await page.getByTestId('signal-commit').click();
check('the reveal arrives', (await page.getByTestId('signal').getAttribute('data-phase')) === 'reveal');
check('heat scores 2 for a one-step gap', /2 \/ 3/.test((await page.getByTestId('signal-score-heat').textContent()) || ''));
check('pace scores 0 for a two-step gap', /0 \/ 3/.test((await page.getByTestId('signal-score-pace').textContent()) || ''));
check('closeness scores 3 for an exact match', /3 \/ 3/.test((await page.getByTestId('signal-score-closeness').textContent()) || ''));
check('the gap is named with both readings', /pace/.test((await page.getByTestId('signal-gap').textContent()) || ''));

// ---- the exit works from a live stage ------------------------------------------------
await page.getByTestId('signal-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'SIGNAL JOURNEY PASS' : 'SIGNAL JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
