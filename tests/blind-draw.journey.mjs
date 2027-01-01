import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
// Pin the minigame seed so the run is reproducible (BlindDraw reads window.__blindSeed).
await page.addInitScript(() => { window.__blindSeed = 7; });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const draw = async (sel, dy = 0) => {
  const box = await page.locator(sel).boundingBox();
  const x0 = box.x + box.width * 0.15;
  const y0 = box.y + box.height * (0.4 + dy);
  // Wave amplitude scales with the canvas: a fixed 12px bend sits on the
  // MIN_STROKE_DEVIATION (0.045) edge and can read as "too small or too
  // straight" when the layout height differs. 12% of the height always bends.
  const amp = box.height * 0.12;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 + (box.width * 0.7 * i) / 12, y0 + Math.sin(i / 2) * amp);
  }
  await page.mouse.up();
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot: fresh context lands on the splash
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Blind Draw', (await page.getByTestId('games-game-blind-draw').count()) === 1);
await page.getByTestId('games-game-blind-draw').click();
await page.getByTestId('blind-draw').waitFor({ timeout: 15000 });

check('it opens on the intro with a shape word', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'intro' && ((await page.getByTestId('blind-draw-word').textContent()) || '').length > 3);

await page.getByTestId('blind-draw-begin').click();
check('begin moves to the draw stage', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw');
check('Done is disabled before a stroke exists', await page.getByTestId('blind-draw-done-draw').isDisabled());

// ---- shape 1 ----
await draw('[data-testid="blind-draw-canvas"]');
await page.getByTestId('blind-draw-done-draw').click();
check('shape 1 moves to veil', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'veil');
// THE ASSERTION THAT MATTERS: A's stroke is not in the DOM while B draws.
check('no reveal canvas exists during the veil', (await page.getByTestId('blind-draw-reveal').count()) === 0);
await page.getByTestId('blind-draw-veil').click();
check('shape 1 moves to copy', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'copy');
check("A's stroke is absent from the DOM during copy", (await page.locator('[data-testid="blind-draw-canvas"] .ink.theirs').count()) === 0 && (await page.getByTestId('blind-draw-glimpse-ink').count()) === 0);
check('the legend is absent while the other player is drawing', (await page.getByTestId('blind-draw-legend').count()) === 0);
// draw the copy stroke first (Done stays disabled until a stroke exists)
await draw('[data-testid="blind-draw-canvas"]');
// STROKE LOCK: lifting locked that stroke — a second attempt cannot scout warmth or redraw
check('lifting locks the copy stroke', (await page.getByTestId('blind-draw-canvas').getAttribute('data-locked')) === 'true' && (await page.getByTestId('blind-draw-locked').count()) === 1);
const lockedPoints = await page.locator('[data-testid="blind-draw-canvas"] .ink').first().getAttribute('points');
await draw('[data-testid="blind-draw-canvas"]', 0.25);
check('a second stroke cannot replace the locked one', (await page.locator('[data-testid="blind-draw-canvas"] .ink').first().getAttribute('points')) === lockedPoints);
// the glimpse resource: A's line appears ONLY while a glimpse is running
check('the copy stage offers three glimpses', /3 left/.test((await page.getByTestId('blind-draw-glimpse').textContent()) || ''), await page.getByTestId('blind-draw-glimpse').textContent());
await page.getByTestId('blind-draw-glimpse').click();
check('spending one shows their line', (await page.getByTestId('blind-draw-glimpse-ink').count()) === 1);
check('the supply drops to two', /2 left/.test((await page.getByTestId('blind-draw-glimpse').textContent()) || ''), await page.getByTestId('blind-draw-glimpse').textContent());
await page.waitForTimeout(700);
check('the glimpse expires on its own', (await page.getByTestId('blind-draw-glimpse-ink').count()) === 0);
await page.getByTestId('blind-draw-done-copy').click();
check('shape 1 moves to judge', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'judge');
await page.getByTestId('blind-draw-band-close').click();
check('shape 1 reveals', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'reveal', await page.getByTestId('blind-draw').getAttribute('data-phase'));
const v1 = ((await page.getByTestId('blind-draw-verdict').textContent()) || '').trim();
check('shape 1 verdict', /close/i.test(v1), v1);
check('shape 1 line carries a number', /\d/.test((await page.getByTestId('blind-draw-line').textContent()) || ''));

// ---- shape 2 ----
// Each shape is drawn in its own y-band: the repeat-shape guard rejects a
// shape that matches one already shown this run, so identical strokes for
// shapes 2 and 3 would (correctly) keep Done disabled.
await page.getByTestId('blind-draw-next').click();
check('advances to shape 2 draw phase', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw', await page.getByTestId('blind-draw').getAttribute('data-phase'));
await draw('[data-testid="blind-draw-canvas"]', 0.22);
await page.getByTestId('blind-draw-done-draw').click();
check('shape 2 moves to veil', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'veil');
await page.getByTestId('blind-draw-veil').click();
check('shape 2 moves to copy', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'copy');
await draw('[data-testid="blind-draw-canvas"]', 0.22);
await page.getByTestId('blind-draw-done-copy').click();
check('shape 2 moves to judge', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'judge');
await page.getByTestId('blind-draw-band-close').click();
check('shape 2 reveals', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'reveal', await page.getByTestId('blind-draw').getAttribute('data-phase'));
const v2 = ((await page.getByTestId('blind-draw-verdict').textContent()) || '').trim();
check('shape 2 verdict', /close/i.test(v2), v2);
check('shape 2 line carries a number', /\d/.test((await page.getByTestId('blind-draw-line').textContent()) || ''));

// ---- shape 3 ----
await page.getByTestId('blind-draw-next').click();
check('advances to shape 3 draw phase', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw', await page.getByTestId('blind-draw').getAttribute('data-phase'));
await draw('[data-testid="blind-draw-canvas"]', -0.22);
await page.getByTestId('blind-draw-done-draw').click();
check('shape 3 moves to veil', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'veil');
await page.getByTestId('blind-draw-veil').click();
check('shape 3 moves to copy', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'copy');
await draw('[data-testid="blind-draw-canvas"]', -0.22);
await page.getByTestId('blind-draw-done-copy').click();
check('shape 3 moves to judge', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'judge');
await page.getByTestId('blind-draw-band-close').click();
check('shape 3 reveals', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'reveal', await page.getByTestId('blind-draw').getAttribute('data-phase'));
const v3 = ((await page.getByTestId('blind-draw-verdict').textContent()) || '').trim();
check('shape 3 verdict', /close/i.test(v3), v3);
check('shape 3 line carries a number', /\d/.test((await page.getByTestId('blind-draw-line').textContent()) || ''));

// ---- phase end ----
const nl3 = await page.getByTestId('blind-draw-next').textContent();
check('shape 3 next label is See the result', /See the result/.test(nl3), nl3);
await page.getByTestId('blind-draw-next').click();
check('phase end after 3rd shape', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'end', await page.getByTestId('blind-draw').getAttribute('data-phase'));

// Assert outcomes on end phase
check('blind-draw-outcome text', /You read each other|Not this time/.test((await page.getByTestId('blind-draw-outcome').textContent()) || ''), await page.getByTestId('blind-draw-outcome').textContent());
check('blind-draw-goal-line includes of 4', /of 4/.test((await page.getByTestId('blind-draw-goal-line').textContent()) || ''), await page.getByTestId('blind-draw-goal-line').textContent());
check('blind-draw-bank visible', (await page.getByTestId('blind-draw-bank').count()) > 0, await page.getByTestId('blind-draw-bank').count());

// Click blind-draw-again and assert phase back in play ('draw')
await page.getByTestId('blind-draw-again').click();
check('phase back to draw after again', (await page.getByTestId('blind-draw').getAttribute('data-phase')) === 'draw', await page.getByTestId('blind-draw').getAttribute('data-phase'));
check('the end panel is gone after again', (await page.getByTestId('blind-draw-outcome').count()) === 0);

// ---- the exit works from a live stage ------------------------------------------------
await page.getByTestId('blind-draw-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'BLIND DRAW JOURNEY PASS' : 'BLIND DRAW JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
