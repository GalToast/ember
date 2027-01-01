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
  // Consent is session-scoped and its gate renders asynchronously after the deck
  // chunk lands. Wait for the gate OR a settled, ungated card, then re-affirm
  // mutual consent if the gate is shown before asserting controls.
  // Poll instead of a one-shot race: after a reload Browse mounts on the default
  // spark deck, then the retire-review effect jumps to the retired card's deck
  // when its chunk lands. If that deck is 18+ the gate re-appears and the
  // controls disable — a one-shot race resolved on the transient spark card and
  // left the Restore button disabled (browse journey, 2026-12-31).
  const settleAdultConsent = async (ms = 10000) => {
    const gate = page.getByTestId('browse-adult-confirm');
    const controls = page.getByTestId('browse-controls');
    const deadline = Date.now() + ms;
    let lastChip = null;
    let stableSince = Date.now();
    while (Date.now() < deadline) {
      if (await gate.isVisible().catch(() => false)) {
        await gate.click().catch(() => {});
        await page.waitForTimeout(150);
        lastChip = null;
        continue;
      }
      const chip = await page.locator('.dchip.on').textContent().catch(() => null);
      if (chip !== lastChip) { lastChip = chip; stableSince = Date.now(); }
      const cardOk = await page.getByTestId('browse-card').isVisible().catch(() => false);
      const nextOk = await controls.locator('button', { hasText: 'Next' }).isEnabled().catch(() => false);
      if (cardOk && nextOk && chip && Date.now() - stableSince >= 800) return;
      await page.waitForTimeout(100);
    }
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
  // 1. Browse is reachable from setup WITHOUT filling names (browse ≠ play)
  // Wait visible BEFORE clicking: onBrowse dispatches BROWSE (App.svelte:754),
  // unmounting Setup and removing dock-browse, so click-then-wait is self-defeating.
  // 20s tolerates CI shard load.
  await page.getByTestId('dock-browse').waitFor({ state: 'visible', timeout: 20000 });
  await page.getByTestId('dock-browse').click();
  // Consent is session-scoped; after reload, jumping to a retired adult card re-shows
  // the mutual-consent gate (Browse.svelte:134-139), which hides browse-controls.
  await settleAdultConsent();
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
  // CI-load hardening: never swallow these state waits (a silent 5s timeout used to masquerade
  // as a consent regression when the 4-col dock CSS shifted layout timing under load).
  await page.waitForFunction(() => document.querySelectorAll('.dchip.adult.on').length >= 1, null, { timeout: 15000 });
  // TRUST (makeover 2026-12-22 audit (a)): an 18+ deck must not render before the mutual consent.
  await page.getByTestId('browse-adult-gate').waitFor({ state: 'visible', timeout: 15000 });
  check('adult deck asks for consent before showing cards',
    (await page.getByTestId('browse-adult-gate').count()) === 1 && (await page.getByTestId('browse-card').count()) === 0);
  await page.getByTestId('browse-adult-confirm').click();
  await page.getByTestId('browse-card').waitFor({ state: 'visible', timeout: 15000 });
  check('confirming consent shows the adult card', (await page.getByTestId('browse-card').count()) === 1);
  // Fred ruling 2026-12-23 (board 1854): respect the night's heat edge, label what is hidden,
  // and one deliberate tap shows the rest.
  await page.getByTestId('browse-above-edge').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  check('browse labels the cards above the heat edge', (await page.getByTestId('browse-above-edge').count()) === 1,
    (await page.getByTestId('browse-above-edge').textContent()) || 'no label');
  // Counts honesty (W1 #473): the hidden count comes from the SAME primitive as the eligible count.
  const edgeLabel = (await page.getByTestId('browse-above-edge').textContent()) || '';
  const edgeNum = Number(edgeLabel.match(/(\d+)\s+above/)?.[1]);
  const shownTotal = Number((((await page.locator('.pos').textContent()) || '').split('/')[1]) || '0');
  const chipTotal = Number((await page.locator('.dchip.on .count').textContent()) || '0');
  check('browse hidden count = deck cards − shown count',
    Number.isFinite(edgeNum) && chipTotal > shownTotal && edgeNum === chipTotal - shownTotal,
    `${edgeNum} = ${chipTotal} − ${shownTotal}`);
  const posBefore = (await page.locator('.pos').textContent()) || '';
  await page.getByTestId('browse-above-edge').click();
  await page.waitForTimeout(150);
  const posAfter = (await page.locator('.pos').textContent()) || '';
  check('the deliberate override reveals beyond-edge cards',
    posBefore.includes('/') && posAfter.includes('/') && posAfter.split('/')[1] !== posBefore.split('/')[1],
    `${posBefore.trim()} -> ${posAfter.trim()}`);
  await page.getByTestId('browse-above-edge').click(); // back to respecting the edge
  await page.waitForTimeout(150);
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
  await page.getByTestId('dock-browse').waitFor({ state: 'visible', timeout: 20000 });
  await page.getByTestId('dock-browse').click();
  await waitBrowseText('browse');
  await settleAdultConsent();
  const stillRetired = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('retirement survives reload', stillRetired === cardId2, `${stillRetired} == ${cardId2}`);

  // 7. Restore un-retires (explicit Restore button path)
  await page.getByTestId('browse-controls').locator('button', { hasText: 'Restore' }).click();
  await waitRetiredCount(cardId1);
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').retired?.length || 0);
  check('restore un-retires', restored === cardId1, `${restored} == ${cardId1}`);

  // 9. layout: no horizontal overflow at phone width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow', overflow <= 0, `docOverflow=${overflow}`);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nBROWSE JOURNEY FAIL (${fail})` : '\nBROWSE JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
