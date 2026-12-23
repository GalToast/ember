/**
 * Ember Browse-mode journey — real-browser check of the deck browser.
 * Run: node tests/browse.journey.mjs   (needs preview on :4173)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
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
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  // ---- Condition-driven waits -------------------------------------------------
  const waitPos = async (prefix, ms = 5000) => {
    await page.waitForFunction((p) => (document.querySelector('.pos')?.textContent || '').trim().startsWith(p), prefix, { timeout: ms }).catch(() => {});
  };
  const waitBrowseText = async (testid, ms = 5000) => {
    await page.waitForFunction((t) => !!document.querySelector(`[data-testid="${t}"]`), testid, { timeout: ms }).catch(() => {});
  };
  const waitBrowseTextChange = async (testid, prev, ms = 8000) => {
    await page.waitForFunction(([t, p]) => {
      const el = document.querySelector(`[data-testid="${t}"]`);
      return !!el && (el.textContent || '') !== p;
    }, [testid, prev], { timeout: ms }).catch(() => {});
  };
  const waitRetiredCount = async (want, ms = 8000) => {
    await page.waitForFunction((w) => {
      try {
        return (JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0) === w;
      } catch { return false; }
    }, want, { timeout: ms }).catch(() => {});
  };

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page); // splash-first boot: fresh context lands on the splash
  await page.getByTestId('browse-open').waitFor({ state: 'visible', timeout: 20000 }) // 10s flaked under load (the suite itself takes ~24s);

  // 1. Browse is reachable from setup WITHOUT filling names (browse ≠ play)
  await page.getByTestId('browse-open').click();
  await page.getByTestId('browse').waitFor({ state: 'visible', timeout: 10000 }); // lazy chunk (bundle A-slice)
  check('browse opens from setup', await page.getByTestId('browse').count() === 1);
  check('browse decks row present', await page.getByTestId('browse-decks').count() === 1);

  // next-50 A14 (round-4 #7 remainder): deck chips are ONE scroller row with a real peek,
  // not a wrapped multi-row block eating first-card space. Measured at 360px.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForFunction(() => !!document.querySelector('.deckrow'), null, { timeout: 8000 }).catch(() => {});
  const chipRow = await page.evaluate(() => {
    const row = document.querySelector('.deckrow');
    if (!row) return null;
    const cs = getComputedStyle(row);
    const chips = [...row.querySelectorAll('.dchip')].map((c) => c.getBoundingClientRect());
    const rr = row.getBoundingClientRect();
    return {
      h: rr.height, mask: cs.maskImage || cs.webkitMaskImage || '', flexWrap: cs.flexWrap,
      scrollW: row.scrollWidth, clientW: row.clientWidth, rowRight: rr.right,
      first: chips[0] ? { left: chips[0].left, right: chips[0].right } : null,
      // affordance slice = visible part of the first chip straddling the row's right edge
      edge: (() => { const c = chips.find((x) => x.right > rr.right); return c ? { left: c.left, right: c.right } : null; })(),
      count: chips.length,
    };
  });
  check('deck chips are a single row (height <= 54px at 360px)', !!chipRow && chipRow.h <= 54, chipRow ? `rowH=${Math.round(chipRow.h)} wrap=${chipRow.flexWrap}` : 'no row');
  check('deck row fade mask present', !!chipRow && /linear-gradient/.test(chipRow.mask), chipRow ? chipRow.mask.slice(0, 60) : 'no row');
  check('deck row edge peek >= 20px or fully fits', !!chipRow && (chipRow.scrollW <= chipRow.clientW || (!!chipRow.edge && chipRow.rowRight - chipRow.edge.left >= 20)), chipRow ? `edgeSlice=${chipRow.edge ? Math.round(chipRow.rowRight - chipRow.edge.left) : 'none'}px scrollW=${chipRow.scrollW} clientW=${chipRow.clientW}` : 'no row');
  check('first deck chip fully visible', !!chipRow && !!chipRow.first && chipRow.first.right <= chipRow.rowRight + 1, chipRow && chipRow.first ? `firstRight=${Math.round(chipRow.first.right)} rowRight=${Math.round(chipRow.rowRight)}` : 'no row');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !!document.querySelector('.deckrow'), null, { timeout: 8000 }).catch(() => {});

  // 2. Default deck renders a card
  const cardText = await page.getByTestId('browse-card').textContent();
  check('card renders', !!cardText && cardText.length > 10, (cardText || '').slice(0, 40));
  check('position shows 1 /', (await page.locator('.pos').textContent() || '').includes('1 /'));

  // 3. Deck switching works and resets position
  await page.locator('.dchip', { hasText: 'Inferno' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.dchip.adult.on').length >= 1, null, { timeout: 8000 }).catch(() => {});
  // TRUST (makeover 2026-12-22 audit (a)): an 18+ deck must not render before the mutual consent.
  await page.getByTestId('browse-adult-gate').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  check('adult deck asks for consent before showing cards',
    (await page.getByTestId('browse-adult-gate').count()) === 1 && (await page.getByTestId('browse-card').count()) === 0);
  check('no heat level leaks behind the gate', (await page.getByTestId('heat-level').count()) === 0);
  check('no controls behind the gate (cannot retire/navigate an unseen card)',
    (await page.getByTestId('browse-controls').count()) === 0);
  check('no ceiling override offered before consent',
    (await page.getByTestId('browse-ceiling-bar').count()) === 0 && (await page.getByTestId('browse-above-edge').count()) === 0);
  await page.getByTestId('browse-adult-confirm').click();
  await page.getByTestId('browse-card').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  check('confirming consent shows the adult card', (await page.getByTestId('browse-card').count()) === 1);
  // Fred ruling 2026-12-23 (board 1854): respect the night's heat edge, label what is hidden,
  // and one deliberate tap shows the rest.
  await page.getByTestId('browse-ceiling-bar').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  const ceilingLabel = (await page.getByTestId('browse-ceiling-bar').textContent()) || '';
  check('browse labels how many cards the ceiling hides', /\d+ cards? above your ceiling 6/.test(ceilingLabel), ceilingLabel.trim());
  const lvlBefore = Number(((await page.getByTestId('heat-level').textContent()) || '').match(/Heat (\d+)/)?.[1]);
  check('default Browse card is within the ceiling', lvlBefore <= 6, `level=${lvlBefore}`);
  const posBefore = ((await page.locator('.pos').textContent()) || '').trim();
  const cardBefore = await page.getByTestId('browse-card').textContent();
  await page.getByTestId('browse-above-edge').click(); // Show anyway
  await page.waitForTimeout(150);
  const posAfter = ((await page.locator('.pos').textContent()) || '').trim();
  check('the deliberate override reveals beyond-edge cards',
    posBefore.includes('/') && posAfter.includes('/') && posAfter.split('/')[1] !== posBefore.split('/')[1],
    `${posBefore} -> ${posAfter}`);
  check('override keeps your place (same card)', (await page.getByTestId('browse-card').textContent()) === cardBefore);
  // Wrap to the last card of the full deck, then hide again: position must land
  // inside the filtered set on that same card, never past its end.
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Prev' }).click();
  await page.waitForTimeout(150);
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Prev' }).click();
  await page.waitForTimeout(150);
  const posWrap = ((await page.locator('.pos').textContent()) || '').trim();
  const cardWrap = await page.getByTestId('browse-card').textContent();
  check('prev wraps to the last beyond-edge-included card', posWrap === '200 / 200', posWrap);
  await page.getByTestId('browse-above-edge').click(); // Hide them
  await page.waitForTimeout(150);
  const posHidden = ((await page.locator('.pos').textContent()) || '').trim();
  check('hiding again clamps position inside the filtered set', posHidden === '67 / 67', posHidden);
  check('hiding again keeps the surviving card', (await page.getByTestId('browse-card').textContent()) === cardWrap);
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Next' }).click();
  await waitPos('1');
  // A deck entirely above the ceiling (Extreme is levels 7-10) shows no card by
  // default, says so, and the override is per-deck (Inferno re-filters on return).
  await page.locator('.dchip', { hasText: 'Extreme' }).click();
  await page.waitForTimeout(300);
  check('all-above-ceiling deck renders no card by default',
    (await page.getByTestId('browse-card').count()) === 0 && (await page.getByTestId('browse-all-above-edge').count()) === 1);
  check('all-above-ceiling position is 0 / 0', ((await page.locator('.pos').textContent()) || '').trim() === '0 / 0');
  await page.getByTestId('browse-above-edge').click(); // Show anyway
  await page.getByTestId('browse-card').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  const lvlExtreme = Number(((await page.getByTestId('heat-level').textContent()) || '').match(/Heat (\d+)/)?.[1]);
  check('override reveals the all-above-ceiling deck', lvlExtreme > 6, `level=${lvlExtreme}`);
  check('revealed card is labelled above your ceiling', (await page.getByTestId('browse-over-ceiling').count()) === 1);
  await page.locator('.dchip', { hasText: 'Inferno' }).click();
  await page.waitForTimeout(300);
  const posReturn = ((await page.locator('.pos').textContent()) || '').trim();
  check('switching decks re-applies the ceiling (override does not carry)', posReturn === '1 / 67', posReturn);
  const browseOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow with ceiling bar at phone width', browseOverflow <= 0, `docOverflow=${browseOverflow}`);
  const infernoText = await page.getByTestId('browse-card').textContent();
  check('inferno deck loads', !!infernoText && infernoText.length > 10);
  check('adult deck chip styled', await page.locator('.dchip.adult.on').count() >= 1);

  // 4. Next/prev navigation with wraparound
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Next' }).click();
  await waitPos('2');
  check('next advances', (await page.locator('.pos').textContent() || '').trim().startsWith('2'));
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Prev' }).click();
  await waitPos('1');
  check('prev returns', (await page.locator('.pos').textContent() || '').trim().startsWith('1'));

  // 5. Soften toggle renders the softer variant
  const softenBtn = page.getByTestId('browse-controls').locator('button', { hasText: 'Soften' });
  if (await softenBtn.isEnabled()) {
    const before = await page.getByTestId('browse-card').textContent();
    await softenBtn.click();
  await waitBrowseTextChange('browse-card', before);
    const after = await page.getByTestId('browse-card').textContent();
    check('soften changes text', before !== after);
    await page.getByTestId('browse-controls').locator('button', { hasText: 'Back up' }).click();
  } else {
    check('soften disabled on card without soften (valid state)', true);
  }

  // 6. Never-again retirement persists to localStorage
  const cardId1 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Never again' }).click();
  await page.waitForFunction(() => (document.querySelector('[data-testid="browse-card"]')?.textContent || '').includes('retired'), null, { timeout: 8000 }).catch(() => {});
  check('retire marks card', (await page.getByTestId('browse-card').textContent() || '').includes('retired'));
  const cardId2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement persisted', cardId2 === cardId1 + 1, `${cardId1} -> ${cardId2}`);

  // 6a. Undo bar appears after retire (parity with play screen)
  const undoBar = page.getByTestId('browse-retire-undo');
  await page.waitForTimeout(200);
  check('undo bar visible after retire', await undoBar.isVisible());
  const undoText = await undoBar.textContent();
  check('undo bar copy matches play screen', undoText?.includes('Retired — it will never draw during nights') ?? false, undoText?.slice(0, 60));

  // 6b. Tap undo — card restored, retirement removed
  await undoBar.locator('button', { hasText: 'Undo' }).click();
  await page.waitForTimeout(200);
  const afterUndo = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('undo restores card (retired set empty)', afterUndo === cardId1, `${afterUndo} == ${cardId1}`);
  check('undo bar dismissed after tap', !(await undoBar.isVisible().catch(() => false)));

  // 6c. Expiry path: retire again, wait for undo bar to auto-dismiss (6s window)
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Never again' }).click();
  await page.waitForTimeout(200);
  check('undo bar visible on second retire', await undoBar.isVisible());
  await page.waitForTimeout(6500); // wait past the 6s timer
  check('undo bar auto-dismisses after 6s', !(await undoBar.isVisible().catch(() => false)));
  const afterExpiry = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement persists after undo expiry', afterExpiry === cardId2, `${afterExpiry} == ${cardId2}`);

  // reload and confirm it survived
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // reload with no completed night lands on splash-first
  await page.getByTestId('browse-open').waitFor({ state: 'visible', timeout: 20000 }) // 10s flaked under load (the suite itself takes ~24s);
  await page.getByTestId('browse-open').click();
  await waitBrowseText('browse');
  const stillRetired = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement survives reload', stillRetired === cardId2, `${stillRetired} == ${cardId2}`);
  // Reopening on a retired adult card re-gates after reload (consent is not
  // persisted by Browse); confirming reveals the retired card for Restore.
  if (await page.getByTestId('browse-adult-gate').count()) {
    await page.getByTestId('browse-adult-confirm').click();
    await page.getByTestId('browse-card').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  }
  check('retired adult card is visible after re-consent', (await page.getByTestId('browse-card').count()) === 1);

  // 7. Restore un-retires (explicit Restore button path)
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Restore' }).click();
  await waitRetiredCount(cardId1);
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('restore un-retires', restored === cardId1, `${restored} == ${cardId1}`);

  // 8. Close returns to setup; night state untouched (no ember.night key created)
  await page.getByTestId('browse-close').click();
  await page.getByTestId('start').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  check('close returns to setup', await page.getByTestId('start').count() === 1);
  const night = await page.evaluate(() => localStorage.getItem('ember.night'));
  check('browse never touches night state', night === null, String(night));

  // 9. layout: no horizontal overflow at phone width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow', overflow <= 0, `docOverflow=${overflow}`);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nBROWSE JOURNEY FAIL (${fail})` : '\nBROWSE JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
