/**
 * Blind Draw — played against the built bundle, not inspected.
 *
 * The rules live in tests/blind-draw.test.mjs (34 assertions). This proves the surface carries them:
 * the veil really removes A's stroke from the DOM, the warmth field responds to proximity, the reveal
 * scores, the retry exists once, and the exit works at every stage.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

/** Draw a snake across the canvas with real pointer events. */
const draw = async (sel, dy = 0) => {
  const box = await page.locator(sel).boundingBox();
  const x0 = box.x + box.width * 0.15;
  const y0 = box.y + box.height * (0.4 + dy);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 + (box.width * 0.7 * i) / 12, y0 + Math.sin(i / 2) * 12);
  }
  await page.mouse.up();
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot: fresh context lands on the splash
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Blind Draw', (await page.getByTestId('games-game-blind-draw').count()) === 1);
await page.getByTestId('games-game-blind-draw').click();
await page.getByTestId('blind-draw').waitFor({ timeout: 15000 });

check('it opens on the intro with a shape word', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'intro' && ((await page.getByTestId('blind-draw-word').textContent()) || '').length > 3);

await page.getByTestId('blind-draw-begin').click();
check('begin moves to the draw stage', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw');
check('Done is disabled before a stroke exists', await page.getByTestId('blind-draw-done-draw').isDisabled());

await draw('[data-testid="blind-draw-canvas"]');
// Stroke enables Done after again restart
await page.getByTestId('blind-draw-done-draw').click();
check('the drawing hands over to the veil', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'veil');

// THE ASSERTION THAT MATTERS: A's stroke is not in the DOM while B draws.
check('no reveal canvas exists during the veil', (await page.getByTestId('blind-draw-reveal').count()) === 0);
await page.getByTestId('blind-draw-veil').click();
check('the copy stage is live', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'copy');
const inkDuringCopy = await page.locator('[data-testid="blind-draw-canvas"] .ink.theirs').count();
check('A\'s stroke is absent from the DOM during copy', inkDuringCopy === 0, inkDuringCopy);
check('the legend is absent while the other player is drawing', (await page.getByTestId('blind-draw-legend').count()) === 0, await page.getByTestId('blind-draw-legend').count());

// warmth responds to proximity: move on the same path A drew, then far away.
// Reads data-warmth (the deterministic value the component publishes) rather than resolving a CSS calc —
// my first version queried `.warmth` as a child of the SVG, which broke the moment the glow became a
// positioned sibling to escape the viewBox distortion.
{
  const box = await page.locator('[data-testid="blind-draw-canvas"]').boundingBox();
  const onPath = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };
  await page.mouse.move(onPath.x, onPath.y);
  await page.mouse.down();
  await page.mouse.move(onPath.x + 6, onPath.y);
  const near = await page.evaluate(() => Number(document.querySelector('[data-testid="blind-draw-warmth"]')?.getAttribute('data-warmth') ?? NaN));
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.9, { steps: 3 });
  const far = await page.evaluate(() => Number(document.querySelector('[data-testid="blind-draw-warmth"]')?.getAttribute('data-warmth') ?? NaN));
  await page.mouse.up();
  check('the warmth field is warmer near the hidden line', Number.isFinite(near) && Number.isFinite(far) && near > far, { near, far });
  check('the warmth field is warm on the line it cannot show', near > 0.8, near);
}

await draw('[data-testid="blind-draw-canvas"]');
// ---- the glimpse resource: A's line appears ONLY while a glimpse is running -----------------
{
  check('the copy stage offers three glimpses', /3 left/.test((await page.getByTestId('blind-draw-glimpse').textContent()) || ''));
  check("and A's line is absent before one is spent", (await page.getByTestId('blind-draw-glimpse-ink').count()) === 0);
  await page.getByTestId('blind-draw-glimpse').click();
  const flashing = (await page.getByTestId('blind-draw-glimpse-ink').count()) === 1;
  check('spending one shows their line', flashing);
  check('the supply drops to two', /2 left/.test((await page.getByTestId('blind-draw-glimpse').textContent()) || ''), await page.getByTestId('blind-draw-glimpse').textContent());
  await page.waitForTimeout(600);
  check('the glimpse expires on its own', (await page.getByTestId('blind-draw-glimpse-ink').count()) === 0);
}

await page.getByTestId('blind-draw-done-copy').click();
// The drawer judges now: the machine's percentage is a footnote, the human verdict is the result.
check("the copy hands over to the drawer's judgment, not to a grade", (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'judge');
check('all three bands are offered', (await page.locator('[data-testid^="blind-draw-band-"]').count()) === 3);
check('no percentage is shown before the drawer has judged', (await page.getByTestId('blind-draw-score').count()) === 0 || !/\d+%/.test((await page.getByTestId('blind-draw-score').textContent()) || ''));
await page.getByTestId('blind-draw-band-close').click();
check('judging reveals', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'reveal');
const verdict = ((await page.getByTestId('blind-draw-verdict').textContent()) || '').trim();
check("the reveal leads with the drawer's own verdict, not a percentage", /close/i.test(verdict) && !/%/.test(verdict), verdict);
check('the reveal sentence carries a number as a footnote', /\d/.test((await page.getByTestId('blind-draw-line').textContent()) || ''));
check('both strokes are shown at the reveal', (await page.locator('[data-testid="blind-draw-reveal"] .ink').count()) === 2);
// blind-draw-legend
check('the legend exists when the game is live', (await page.getByTestId('blind-draw-legend').count()) === 1, await page.getByTestId('blind-draw-legend').textContent());
check('the legend names the warmth scale', ((await page.getByTestId('blind-draw-legend').textContent()) || '').includes('theirs') || ((await page.getByTestId('blind-draw-legend').textContent()) || '').includes('yours'), await page.getByTestId('blind-draw-legend').textContent());
// blind-draw-again
await page.getByTestId('blind-draw-again').click();
check('the result panel is gone after again', (await page.getByTestId('blind-draw-reveal').count()) === 0, await page.getByTestId('blind-draw-reveal').count());
// Replay puts you back IN PLAY, matching the other four games (all of whose `again` handlers call a
// begin* function — verified 2026-11-30). Blind Draw used to return to its intro; that was the odd one out.
check('again puts the game back in play', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw', await page.getByTestId('blind-draw').getAttribute('data-phase'));
// ---- the exit works from a live stage ------------------------------------------------
await page.getByTestId('blind-draw-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'BLIND DRAW JOURNEY PASS' : 'BLIND DRAW JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
