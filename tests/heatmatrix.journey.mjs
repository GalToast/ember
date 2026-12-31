/**
 * HeatMatrix slider journey — tests the REAL slider: keyboard, pointer,
 * aria-valuenow tracking, live-region summary, eligible-count, and the
 * vibe-ceiling lift.
 *
 * Run: BASE=http://127.0.0.1:4198 node scripts/run-journeys.mjs --only=heatmatrix
 * Owner: test-heatmatrix-journey branch, ci/journey-gate gate.
 *
 * It asserts the deliverables of this journey:
 *   1. keyboard arrows / Home / End each move heatCeiling; aria-valuenow changes
 *   2. pointer drag also moves heatCeiling and lands at the expected level
 *   3. live-region summary (.mx-summary) and eligible-count (.mx-line b) update consistently
 *   4. an Extreme vibe lifts the ceiling and switching back restores it (no ratchet)
 *
 * 2026-12-31 (#481): the compact deck-row chips, the <details> disclosure, decks-all
 * and count-recipe were removed from the setup surface 2026-12-18; deck selection now
 * lives in the vibe/mode controls (covered by setup-item1.journey.mjs). The old
 * deck-row-toggle and disclosure-scroll sections tested removed UI and are dropped.
 *
 * This journey navigates: splash → setup → HeatMatrix component.
 * HeatMatrix only renders inside the Setup screen, reached after clicking
 * the "We're ready" button on the splash screen. It renders in compact mode.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { stepThroughSplash } = await import('./lib/splash.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:4198';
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
  const waitCount = async (want, ms = 10000) => {
    await page.waitForFunction((w) => {
      const b = document.querySelector('[data-testid="heat-matrix"] .mx-line b');
      return !!b && Number(b.textContent) === w;
    }, want, { timeout: ms }).catch(() => {});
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
    const inner = await page.evaluate(() => {
      const r = document.querySelector('.mx-rail-inner').getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    });
    const edgeOf = async () => Number(await track.getAttribute('aria-valuenow'));

    // Tap visible start -> edge 1
    await page.mouse.click(inner.left + 2, inner.y);
    await waitEdge(1);
    check('pointer tap at visible start selects edge 1', (await edgeOf()) === 1, String(await edgeOf()));

    // Tap visible end -> edge 10
    await page.mouse.click(inner.right - 2, inner.y);
    await waitEdge(10);
    check('pointer tap at visible end selects edge 10', (await edgeOf()) === 10, String(await edgeOf()));

    // Tap middle -> mid-scale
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

  // 2026-12-31 (pi-main, #481): the compact deck-row chips + <details> disclosure were
  // removed 2026-12-18 (HeatMatrix renders `compact decksCollapsed` on Setup); deck
  // selection now lives in the vibe/mode controls, re-expressed in setup-item1.journey.mjs.
  // This suite keeps the heat-matrix's own contract: the slider, the eligible-count, and
  // the vibe-ceiling lift. No DOM probe found count-recipe / decks-disclosure / decks-all /
  // matrix-row-* on the settled setup screen (all 0), so the old §5 chip-toggle + §8
  // disclosure-scroll sections tested removed UI and are dropped here.

  // ---- 5. Eligible-count is consistent with slider position -------------------
  // Post-splash the default chill decks (spark+closer+slowburn) are selected; edge 10
  // awakes every selected card (= 300). Edge 1 awakes only the level-1 subset.
  await track.focus();
  await page.keyboard.press('End');
  await waitEdge(10);
  await waitCount(300);
  const awakeAt10 = Number(((await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent()) || '').trim());
  check('eligible-count at edge 10 = all selected cards (300)', (await getAriaNow()) === 10 && awakeAt10 === 300, `edge=${await getAriaNow()} awake=${awakeAt10}`);
  await track.focus();
  await page.keyboard.press('Home');
  await waitEdge(1);
  const awakeAt1b = Number(((await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent()) || '').trim());
  check('eligible-count at edge 1 is settled level-1 subset', (await getAriaNow()) === 1 && awakeAt1b > 0 && awakeAt1b < awakeAt10, `edge1=${awakeAt1b}`);

  // ---- 6. Vibe ceiling lift is reversible (P0 2026-12-23) -------------------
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

  // ---- Teardown -------------------------------------------------------------
  await browser.close();

  console.log(`\nHEATMATRIX JOURNEY ${fail ? `FAIL (${fail} assertion(s))` : 'PASS'}`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error('journey error:', e.message);
  process.exit(2);
});