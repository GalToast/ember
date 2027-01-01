/**
 * HeatMatrix slider journey — tests the REAL slider: keyboard, pointer,
 * aria-valuenow tracking, live-region summary, and deck-row (chip) toggles.
 *
 * Run: BASE=http://127.0.0.1:4198 node scripts/run-journeys.mjs --only=heatmatrix
 * Owner: test-heatmatrix-journey branch, ci/journey-gate gate.
 *
 * It asserts the FOUR deliverables of this journey:
 *   1. keyboard arrows / Home / End each move heatCeiling; aria-valuenow changes
 *   2. pointer drag also moves heatCeiling and lands at the expected level
 *   3. live-region summary (.mx-summary) and eligible-count (.mx-line b) update consistently
 *   4. deck row toggles (chips in compact mode) change distribution
 *      (awake/asleep/off states distinguishable in DOM via aria-pressed/off class)
 *
 * This journey navigates: splash → setup → HeatMatrix component.
 * HeatMatrix only renders inside the Setup screen, reached after clicking
 * the "We're ready" button on the splash screen. The component renders in
 * compact mode on the setup screen, so rows appear as chips.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { acceptAdultConsent } = await import('./lib/consent.mjs');
const { stepThroughSplash } = await import('./lib/splash.mjs');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4198';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function main() {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });

  // Clear storage so we land on splash → setup (no persisted night)
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  // 18+ gate (fresh profile) then splash: the shared helper handles both.
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="heat-matrix"]', { state: 'visible', timeout: 15000 });

  // ---- Track element reference ------------------------------------------------
  const track = page.getByTestId('heat-matrix-track');
  // ---- Condition-driven waits -------------------------------------------------
  // Each one waits for the state the NEXT assertion reads, instead of sleeping a
  // fixed amount and hoping the DOM had caught up.
  const waitEdge = async (expected, ms = 5000) => {
    await page.waitForFunction((v) => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === String(v), expected, { timeout: ms }).catch(() => {});
  };
  const waitEdgeMid = async (ms = 5000) => {
    await page.waitForFunction(() => {
      const v = Number(document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow'));
      return v === 5 || v === 6;
    }, null, { timeout: ms }).catch(() => {});
  };
  const waitChip = async (id, pressed, ms = 5000) => {
    await page.waitForFunction(([tid, want]) => document.querySelector(`[data-testid="matrix-row-${tid}"]`)?.getAttribute('aria-pressed') === want, [id, pressed], { timeout: ms }).catch(() => {});
  };
  const waitCount = async (want, ms = 10000) => {
    await page.waitForFunction((w) => {
      const b = document.querySelector('[data-testid="heat-matrix"] .mx-line b');
      return !!b && Number(b.textContent) === w;
    }, want, { timeout: ms }).catch(() => {});
  };
  const waitCountAbove = async (prev, ms = 15000) => {
    await page.waitForFunction((p) => {
      const b = document.querySelector('[data-testid="heat-matrix"] .mx-line b');
      return !!b && Number(b.textContent) > p;
    }, prev, { timeout: ms }).catch(() => {});
  };
  const waitCountBelow = async (prev, ms = 15000) => {
    await page.waitForFunction((p) => {
      const b = document.querySelector('[data-testid="heat-matrix"] .mx-line b');
      return !!b && Number(b.textContent) < p;
    }, prev, { timeout: ms }).catch(() => {});
  };

  // ---- 1. Slider ARIA fundamentals ------------------------------------------
  check('slider has role=aria', (await track.getAttribute('role')) === 'slider');
  check('aria-valuemin=1', (await track.getAttribute('aria-valuemin')) === '1');
  check('aria-valuemax=10', (await track.getAttribute('aria-valuemax')) === '10');
  // Default ceiling is 6 per HeatMatrix.svelte props
  check('aria-valuenow starts at 6', (await track.getAttribute('aria-valuenow')) === '6');

  // ---- 2. Keyboard: Home/End / Arrow keys move heatCeiling -------------------
  const getAriaNow = async () => Number(await track.getAttribute('aria-valuenow'));
  const getAwakeNow = async () => {
    const b = await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent();
    return (b || '').trim();
  };
  const getSummaryNow = async () => (await page.locator('#mx-summary').textContent()) || '';

  // Start from edge=6 (default) — boolean asserts (string conds are vacuous-truthy)
  check('edge starts at 6', (await getAriaNow()) === 6, String(await getAriaNow()));
  // CI flake (2026-12-15): right after `begin` the matrix can render 0 awake while the lazy deck
  // chunks load, so the first sample read 0 and "edge1 < edge6" failed (90 < 0). Wait for settle.
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="heat-matrix"] .mx-line b');
    return !!b && Number(b.textContent) > 0;
  }, { timeout: 15000 });
  const awakeAt6 = Number(await getAwakeNow());

  // Home -> edge 1 (settled-state assert: count must DROP below the edge-6 value)
  await track.focus();
  await page.keyboard.press('Home');
  await waitEdge(1);
  check('Home closes edge to 1', (await getAriaNow()) === 1, String(await getAriaNow()));
  const awakeAt1 = Number(await getAwakeNow());
  check('eligible-count drops at edge 1 vs edge 6', awakeAt1 > 0 && awakeAt1 < awakeAt6, `edge1=${awakeAt1} edge6=${awakeAt6}`);

  // End -> edge 10
  await track.focus();
  await page.keyboard.press('End');
  await waitEdge(10);
  check('End opens the whole box to edge 10', (await getAriaNow()) === 10, String(await getAriaNow()));

  // ArrowRight x5 from edge 10 should stay at 10
  await track.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await waitEdge(10);
  check('ArrowRight at 10 clamps to 10', (await getAriaNow()) === 10, String(await getAriaNow()));

  // ArrowLeft x5 from edge 10 -> edge 5
  await track.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await waitEdge(5);
  check('five ArrowLeft from 10 lands on 5', (await getAriaNow()) === 5, String(await getAriaNow()));

  // ArrowRight x5 from edge 5 -> edge 10
  await track.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await waitEdge(10);
  check('five ArrowRight from 5 restores edge 10', (await getAriaNow()) === 10, String(await getAriaNow()));

  // ---- 3. Pointer drag also moves heatCeiling --------------------------------
  {
    // Re-measure before each tap: changing the edge rewrites the count/recipe
    // line above the rail, which can shift the rail's y between taps.
    const measureInner = () => page.evaluate(() => {
      const r = document.querySelector('.mx-rail-inner').getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    });
    let inner = await measureInner();
    const edgeOf = async () => Number(await track.getAttribute('aria-valuenow'));

    // Tap visible start -> edge 1
    await page.mouse.click(inner.left + 2, inner.y);
    await waitEdge(1);
    check('pointer tap at visible start selects edge 1', (await edgeOf()) === 1, String(await edgeOf()));

    // Tap visible end -> edge 10
    inner = await measureInner();
    await page.mouse.click(inner.right - 2, inner.y);
    await waitEdge(10);
    check('pointer tap at visible end selects edge 10', (await edgeOf()) === 10, String(await edgeOf()));

    // Tap middle -> mid-scale
    inner = await measureInner();
    await page.mouse.click(inner.left + (inner.right - inner.left) * 0.5, inner.y);
    await waitEdgeMid();
    const mid = await edgeOf();
    check('pointer tap at middle lands mid-scale', mid === 5 || mid === 6, String(mid));

    // Restore with keyboard
    await track.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft'); // clamp to 1
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight'); // 1 + 5 = 6
    await waitEdge(6);
    check('edge restored to 6 after pointer checks', (await edgeOf()) === 6, String(await edgeOf()));
  }

  // ---- 4. Live-region summary + eligible-count update consistently ------------
  // At edge 6: summary and eligible-count should have content
  const mxSummary6 = await getSummaryNow();
  check('live region has content at edge 6', mxSummary6.length > 0, mxSummary6.slice(0, 60));

  // At edge 10
  await track.focus();
  await page.keyboard.press('End');
  await waitEdge(10);
  const mxSummary10 = await getSummaryNow();
  check('live region has content at edge 10', mxSummary10.length > 0, mxSummary10.slice(0, 60));

  // Verify eligible-count text updates
  const eligible1 = await page.locator('.mx-line b').first();
  const eligible1Text = await eligible1.textContent();
  check('eligible-count contains number', eligible1Text && /^\d+$/.test(eligible1Text.trim()), eligible1Text);

  // Counts honesty (W1 #473): the printed recipe is derived from the SAME pool as the headline count.
  const recipeText = (await page.getByTestId('count-recipe').textContent().catch(() => '')) ?? '';
  check('count-recipe explains the pool in plain words, heat said once on the thumb',
    !recipeText.includes('=') && !/heat up to/.test(recipeText), recipeText || '(hidden: would only repeat the vibe)');

  // ---- 5. Deck row toggles (compact mode: Advanced rows) change distribution --
  // In compact mode, rows live in the Advanced disclosure - one per deck in ALL_DECKS (8).
  // The count was pinned at 7 and silently hid Mindfuck's row; a per-id check is the real assertion.
  const chipCount = await page.locator('.mx-row[data-testid^="matrix-row-"]').count();
  check('every deck has a row in compact mode (8)', chipCount === 8, String(chipCount));

  // Rows live inside the collapsed Advanced <details> disclosure (#59 option C):
  // present in DOM but not visible/clickable until expanded (probe-verified).
  const disclosure = page.getByTestId('decks-disclosure');
  await disclosure.scrollIntoViewIfNeeded();
  await disclosure.locator('summary').click();
  await page.getByTestId('matrix-row-inferno').waitFor({ state: 'visible', timeout: 5000 });
  check('Advanced disclosure opens, rows visible', await page.getByTestId('matrix-row-inferno').isVisible());

  // Check that each row has aria-pressed (distinguishes on/off state)
  for (const deckId of ['spark', 'closer', 'inferno']) {
    const chip = page.getByTestId(`matrix-row-${deckId}`);
    check(`row ${deckId} has aria-pressed`, (await chip.getAttribute('aria-pressed')) !== null);
  }

  // Check that chips have distinguishable states (off class when not selected)
  // and that the eligible-count reflects the current distribution
  const sparkChip = page.getByTestId('matrix-row-spark');
  const closerChip = page.getByTestId('matrix-row-closer');
  const infernoChip = page.getByTestId('matrix-row-inferno');

  // Default selection (fix200 #1): spark/closer ON; slowburn is adult:true in
  // content and now gated like curious/afterdark/inferno/extreme (OFF by default).
  check('spark row starts pressed (no off)', (await sparkChip.getAttribute('aria-pressed')) === 'true' && !(await sparkChip.getAttribute('class')).includes('off'));
  check('closer row starts pressed (no off)', (await closerChip.getAttribute('aria-pressed')) === 'true' && !(await closerChip.getAttribute('class')).includes('off'));
  check('inferno row starts off (adult deck, unselected)', (await infernoChip.getAttribute('aria-pressed')) === 'false' && (await infernoChip.getAttribute('class')).includes('off'));

  // Adult decks toggle only with consent accepted (probe: click without consent is a no-op)
  await acceptAdultConsent(page);
  const eligibleBefore = Number(await eligible1.textContent());
  await infernoChip.click({ timeout: 5000 });
  await waitChip('inferno', 'true');
  await waitCountAbove(eligibleBefore);
  check('inferno row pressed after consent toggle', (await infernoChip.getAttribute('aria-pressed')) === 'true' && !(await infernoChip.getAttribute('class')).includes('off'));
  const eligibleInfernoOn = Number(await eligible1.textContent());
  check('eligible-count rises with inferno on', eligibleInfernoOn > eligibleBefore, `${eligibleBefore} -> ${eligibleInfernoOn}`);
  await infernoChip.click({ timeout: 5000 });
  await waitChip('inferno', 'false');
  await waitCount(eligibleBefore);
  check('inferno row restored to off state', (await infernoChip.getAttribute('aria-pressed')) === 'false' && (await infernoChip.getAttribute('class')).includes('off'));
  check('eligible-count restored after inferno off', Number(await eligible1.textContent()) === eligibleBefore, await eligible1.textContent());

  // Spark toggle both ways (non-adult, always available)
  await sparkChip.click({ timeout: 5000 });
  await waitChip('spark', 'false');
  await waitCountBelow(eligibleBefore);
  check('spark row off after toggle', (await sparkChip.getAttribute('aria-pressed')) === 'false' && (await sparkChip.getAttribute('class')).includes('off'));
  check('eligible-count drops with spark off', Number(await eligible1.textContent()) < eligibleBefore, await eligible1.textContent());
  // Custom-deck mode: the recipe names the selected decks once, with NO duplicated '+ term'.
  const customRecipe = (await page.getByTestId('count-recipe').textContent().catch(() => '')) ?? '';
  check('custom-deck recipe names the decks once, in plain words',
    !customRecipe.includes('heat up to') && !customRecipe.includes(' plus '),
    customRecipe);
  await sparkChip.click({ timeout: 5000 });
  await waitChip('spark', 'true');
  await waitCount(eligibleBefore);
  check('spark row restored on', (await sparkChip.getAttribute('aria-pressed')) === 'true' && Number(await eligible1.textContent()) === eligibleBefore, await eligible1.textContent());

  // ---- 6. Eligible-count is consistent with slider position -------------------
  // With default chill decks restored (§5), edge 10 awakes every selected card:
  // spark+closer = 200 (Slow Burn adult-gated out of the default, fix200 #1). Edge 1 awakes only level-1 cards (settled value
  // measured 90 in the failing run — assert strictly-between, not a magic number).
  await track.focus();
  await page.keyboard.press('End');
  await waitEdge(10);
  await waitCount(200);
  const awakeAt10 = Number(((await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent()) || '').trim());
  check('eligible-count at edge 10 = all selected cards (200)', (await getAriaNow()) === 10 && awakeAt10 === 200, `edge=${await getAriaNow()} awake=${awakeAt10}`);
  await track.focus();
  await page.keyboard.press('Home');
  await waitEdge(1);
  const awakeAt1b = Number(((await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent()) || '').trim());
  check('eligible-count at edge 1 is settled level-1 subset', (await getAriaNow()) === 1 && awakeAt1b > 0 && awakeAt1b < awakeAt10, `edge1=${awakeAt1b}`);

  // All-decks master last: it mutates the selection, so nothing after it may depend on the prior state.
  // All-decks master: one tap selects every deck (the missing whole-set gesture).
  const allChip = page.getByTestId('decks-all');
  check('All decks master button exists', (await allChip.count()) === 1);
  await allChip.click();
  const pressedAll = await page.locator('[data-testid^="matrix-row-"][aria-pressed="true"]').count();
  check('All decks selects every deck', pressedAll === 8, String(pressedAll));

  // ---- 7. Vibe ceiling lift is reversible (P0 2026-12-23) -------------------
  {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2 = await ctx2.newPage();
    await p2.goto(BASE, { waitUntil: 'networkidle' });
    await p2.evaluate(() => localStorage.clear());
    await p2.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(p2);
    await p2.waitForSelector('[data-testid="heat-matrix"]', { state: 'visible', timeout: 15000 });
    const tr2 = p2.getByTestId('heat-matrix-track');
    const edge2 = async () => Number(await tr2.getAttribute('aria-valuenow'));
    await tr2.focus();
    await p2.keyboard.press('Home');
    for (let i = 0; i < 4; i++) await p2.keyboard.press('ArrowRight');
    await p2.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '5', { timeout: 5000 });
    check('regression setup: manual ceiling set to 5', (await edge2()) === 5, String(await edge2()));
    await p2.getByTestId('mode-extreme').click();
    await p2.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '8', { timeout: 5000 });
    const raised = await edge2();
    const note = ((await p2.getByTestId('ceiling-raised-note').textContent().catch(() => '')) || '').trim();
    check('Extreme vibe still lifts ceiling 5 -> 8 with note', raised === 8 && /raised to 8/.test(note), `${raised} ${note}`);
    await p2.getByTestId('mode-chill').click();
    await p2.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '5', { timeout: 5000 });
    check('Switching to non-boost vibe restores pre-boost ceiling 5 (no ratchet)', (await edge2()) === 5 && (await p2.getByTestId('ceiling-raised-note').count()) === 0, `ceiling=${await edge2()} note=${await p2.getByTestId('ceiling-raised-note').count()}`);
    await ctx2.close();
  }

  // ---- 8. Vertical scroll gesture starting on the rail must not move it ----
  {
    const ctxT = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pt = await ctxT.newPage();
    await pt.goto(BASE, { waitUntil: 'networkidle' });
    await pt.evaluate(() => localStorage.clear());
    await pt.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(pt);
    await pt.waitForSelector('[data-testid="heat-matrix"]', { state: 'visible', timeout: 15000 });
    // Make the setup scrollport scrollable without touching the app's state.
    await pt.getByTestId('decks-disclosure').locator('summary').click();
    await pt.waitForFunction(() => document.querySelector('[data-testid="decks-disclosure"]')?.hasAttribute('open'), { timeout: 5000 });
    const geo = await pt.evaluate(() => {
      const wrap = document.querySelector('.wrap');
      wrap.scrollTop = 0;
      const inner = document.querySelector('.mx-rail-inner').getBoundingClientRect();
      return {
        scrollable: wrap.scrollHeight > wrap.clientHeight,
        x: inner.left + inner.width * 0.46,
        y: inner.top + inner.height / 2,
      };
    });
    const cdp = await ctxT.newCDPSession(pt);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 8, radiusY: 8, force: 1, id: 1 }] });
    await touch('touchStart', geo.x, geo.y);
    await touch('touchMove', geo.x + 1, geo.y - 70);
    await touch('touchEnd', 0, 0);
    await pt.waitForFunction(() => document.querySelector('.wrap').scrollTop > 0, { timeout: 5000 });
    const after = await pt.evaluate(() => ({ aria: Number(document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow')), scrollTop: document.querySelector('.wrap').scrollTop }));
    check('vertical touch scroll on rail keeps ceiling 6 (was 6 -> 5)', after.aria === 6, `aria=${after.aria} scrollTop=${after.scrollTop}`);
    check('vertical touch gesture on rail scrolls the page instead of being eaten', geo.scrollable && after.scrollTop > 0, `scrollable=${geo.scrollable} scrollTop=${after.scrollTop}`);
    await cdp.detach().catch(() => {});
    await ctxT.close();
  }

  // ---- Teardown -------------------------------------------------------------
  await browser.close();

  console.log(`\nHEATMATRIX JOURNEY ${fail ? `FAIL (${fail} assertion(s))` : 'PASS'}`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error('journey error:', e.message);
  process.exit(2);
});