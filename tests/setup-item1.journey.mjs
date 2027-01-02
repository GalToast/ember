/**
 * Ember setup (first screen) journey — UI/UX ITEM 1.
 * Owner task: switchboard msg 1794520593112 (Fred via muse-vm, 2026-11-20).
 * Run: node tests/setup-item1.journey.mjs   (needs a preview; BASE env overrides the URL)
 *
 * It asserts the FIVE deliverables of ITEM 1 against the REAL rendered screen:
 *   1. one plain teaching line (two names / pick a vibe / draw cards together / stop any time),
 *      and NO invented duration
 *   2. the two name fields are labelled as PLAYERS (typed name + the blue/pink player colour),
 *      not unexplained dots
 *   3. a disabled "Start the night" says WHY, right there
 *   4. ONE primary selector: the 4 vibe tiles; the 6 deck pills are demoted to Advanced with
 *      precedence copy, an override that is visible, and a way back
 *   5. one compact safety-rails panel naming only rails that REALLY exist; pause is
 *      verified separately on the play screen
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function threadGeometry(page) {
  return page.evaluate(() => {
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
    };
    // Premium flourish (Fred 2026-12-30): jeweller's hairline + centre diamond
    // replaced the wavy SVG thread he called cheap. Pin the new signature.
    const line = document.querySelector('.names .thread');
    const diamond = document.querySelector('.names .thread-diamond');
    const dots = [...document.querySelectorAll('.dot.p1, .dot.p2')];
    const labels = [...document.querySelectorAll('.plabel')];
    if (!line || !diamond || dots.length !== 2 || labels.length !== 2) return null;
    const p = r(line);
    const dia = r(diamond);
    const d = dots.map(r);
    const l = labels.map(r);
    return {
      path: p,
      dx0: Math.abs(p.x - (d[0].x + 4)),
      dx1: Math.abs(p.right - (d[1].x + 4)),
      yOverlap: p.bottom >= Math.min(l[0].y, l[1].y) - 8 && p.y <= Math.max(l[0].bottom, l[1].bottom) + 8,
      count: document.querySelectorAll('.names .thread').length,
      diamondCentred: Math.abs((dia.x + dia.w / 2) - (p.x + p.w / 2)) <= 2,
      bg: getComputedStyle(line).backgroundImage,
      pointer: getComputedStyle(line).pointerEvents,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // ABCD is a deliberately fake room seeded below (turn-counter test). With a room-bound
  // build the transport polls it and the browser logs a 404 for the missing room - that
  // one is expected. Everything else still fails the zero-error check.
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    if (/\/room\/ABCD(\?|$)/.test(url)) return;
    errors.push('console: ' + m.text() + (url ? ' @ ' + url : ''));
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"]') || !!document.querySelector('[data-testid="teach-line"]'), { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page); // splash-first boot: cleared storage lands on the splash
  await page.waitForFunction(() => !!document.querySelector('[data-testid="teach-line"]'), { timeout: 10000 }).catch(() => {});

  // ---- 1. one plain teaching line -------------------------------------------
  const teach = page.getByTestId('teach-line');
  check('teaching line present exactly once', (await teach.count()) === 1);
  const teachText = ((await teach.textContent()) || '').trim().toLowerCase();
  check('teaching line says two names', teachText.includes('two names'), teachText);
  check('teaching line says pick a vibe', teachText.includes('pick a vibe'), teachText);
  check('teaching line says draw cards together', teachText.includes('draw cards together'), teachText);
  check('teaching line says you can stop', teachText.includes('stop'), teachText);
  check('teaching line invents NO duration', !/\d+\s*(min|mins|minute|minutes|hour|hours)/.test(teachText), teachText);

  // ---- 3. a disabled Start says WHY, right there ----------------------------
  const startBtn = page.getByTestId('start');
  check('start is disabled with no names', await startBtn.isDisabled());
  const reason0 = ((await page.getByTestId('start-reason').textContent()) || '').trim();
  check('reason asks for both names', /add both names/i.test(reason0), reason0);
  // "right there" means ON SCREEN with the button, not just present in the DOM. Measured
  // defect: the reason used to render below the fold (y=847 inside an 844-tall .wrap
  // scroll container), so the user saw a dead button and had to scroll to learn why.
  const reasonBox = await page.getByTestId('start-reason').boundingBox();
  const btnBox = await startBtn.boundingBox();
  check('the reason is visible on screen, not below the fold', !!reasonBox && reasonBox.y >= 0 && reasonBox.y + reasonBox.height <= 844, reasonBox ? `y=${Math.round(reasonBox.y)} h=${Math.round(reasonBox.height)}` : 'no box');
  check('the disabled button is on screen too', !!btnBox && btnBox.y >= 0 && btnBox.y + btnBox.height <= 844, btnBox ? `y=${Math.round(btnBox.y)} h=${Math.round(btnBox.height)}` : 'no box');
  check('the reason sits directly above the button', !!reasonBox && !!btnBox && Math.abs(btnBox.y - (reasonBox.y + reasonBox.height)) < 40, reasonBox && btnBox ? `reasonBottom=${Math.round(reasonBox.y + reasonBox.height)} buttonTop=${Math.round(btnBox.y)}` : '');
  await page.getByTestId('name-a').fill('Fred');
  await page.waitForFunction(() => /other name/i.test(document.querySelector('[data-testid="start-reason"]')?.textContent || ''), { timeout: 10000 }).catch(() => {});
  const reason1 = ((await page.getByTestId('start-reason').textContent()) || '').trim();
  check('reason asks for the other name', /other name/i.test(reason1), reason1);
  await page.getByTestId('name-b').fill('Christen');
  await page.waitForFunction(() => { const btn = document.querySelector('[data-testid="start"]'); return !!btn && !btn.disabled; }, { timeout: 10000 }).catch(() => {});
  // Audit 2026-12-14 Tier-1 #4: first load must NOT preselect adult decks � the
  // default selection is the non-adult subset of Mixup, so no consent gate is
  // shown until an adult vibe/deck is explicitly chosen.
  const firstSummary = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('first load preselects no adult deck', !/After Dark|Curious/i.test(firstSummary), firstSummary);
  check('first load needs no adult consent', await startBtn.isEnabled());
  // Explicit vibe tap brings the full Mixup set in � adult decks now require consent.
  await page.getByTestId('mode-mixup').click();
  await page.waitForFunction(() => { const btn = document.querySelector('[data-testid="start"]'); return !!btn && btn.disabled; }, { timeout: 10000 }).catch(() => {});
  check('start waits for explicit adult consent', await startBtn.isDisabled());
  const adultReason = ((await page.getByTestId('start-reason').textContent()) || '').trim();
  check('reason asks both adults to choose together', /18\+|choose together/i.test(adultReason), adultReason);
  await acceptAdultConsent(page);
  check('start is enabled after mutual consent', await startBtn.isEnabled());
  check('no reason shown once ready', (await page.getByTestId('start-reason').count()) === 0);

  // ---- 2. the name fields are labelled as PLAYERS ---------------------------
  check('exactly two name inputs', (await page.locator('input[data-testid^="name-"]').count()) === 2);
  const labelA = ((await page.locator('label[for="name-a"]').textContent()) || '').trim();
  const labelB = ((await page.locator('label[for="name-b"]').textContent()) || '').trim();
  // Owner call 2026-12-23: the label stays a role word - the typed name lives in the field only
  // (the old "label shows the typed name" duplicated it on screen).
  check('player one label stays the role word', labelA === 'You', labelA);
  check('player two label stays the role word', labelB === 'Them', labelB);
  check('player one keeps its blue dot', (await page.locator('label[for="name-a"] .dot.p1').count()) === 1);
  check('player two keeps its pink dot', (await page.locator('label[for="name-b"] .dot.p2').count()) === 1);
  // Direction B (f152997): labels sit on a paper plate in a muted identity
  // colour — color-mix(55% player token, ink) — while the dots keep the raw
  // token. Pin the label to the mix (probe element, theme-proof) and the dot
  // to the raw token, so neither can drift to a generic colour.
  const labelColors = await page.evaluate(() => {
    const probe = (css) => {
      const el = document.createElement('span');
      el.style.color = css;
      // Probe INSIDE the label: --ink is redefined by the setup sheet scope,
      // so a body-level probe mixes against the wrong ink.
      document.querySelector('label[for="name-a"]').appendChild(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    };
    return {
      p1: getComputedStyle(document.querySelector('label[for="name-a"]')).color,
      p2: getComputedStyle(document.querySelector('label[for="name-b"]')).color,
      mix1: probe('color-mix(in srgb, var(--p1) 55%, var(--ink))'),
      mix2: probe('color-mix(in srgb, var(--p2) 55%, var(--ink))'),
      dot1: getComputedStyle(document.querySelector('label[for="name-a"] .dot.p1')).backgroundColor,
      dot2: getComputedStyle(document.querySelector('label[for="name-b"] .dot.p2')).backgroundColor,
      // r33: compare against the LIVE tokens, not hardcoded pre-craft neon values — craft r13r
      // deepened --p1/#5f7fb8 and --p2/#c25a72 and made the pips struck (62% seat + brass).
      raw1: probe('var(--p1)'),
      raw2: probe('var(--p2)'),
      pip1: probe('color-mix(in srgb, var(--p1) 62%, #3a2a18)'),
      pip2: probe('color-mix(in srgb, var(--p2) 62%, #3a2a18)'),
    };
  });
  // 2026-12-30 ruling (muse-vm 8108): bright labels win — the player label carries the
  // FULL --p1/--p2 identity token (the old 55% muted mix pin predates the ruling).
  check('player one label uses the full blue seat token', labelColors.p1 === labelColors.raw1, labelColors.p1);
  check('player two label uses the full rose seat token', labelColors.p2 === labelColors.raw2, labelColors.p2);
  check('player dots keep the struck seat pips', labelColors.dot1 === labelColors.pip1 && labelColors.dot2 === labelColors.pip2, `${labelColors.dot1} / ${labelColors.dot2}`);
  const nameA = await page.getByTestId('name-a').evaluate((el) => el.getAttribute('aria-label') || '');
  const nameB = await page.getByTestId('name-b').evaluate((el) => el.getAttribute('aria-label') || '');
  check('player one input keeps a stable accessible name', /player one/i.test(nameA), nameA);
  check('player two input keeps a stable accessible name', /player two/i.test(nameB), nameB);

  // ---- 2b. ONE ember thread connects the two player colours ----------------
  const threadPhone = await threadGeometry(page);
  check('phone: exactly one premium flourish hairline', threadPhone && threadPhone.count === 1, threadPhone ? `count=${threadPhone.count}` : 'no thread');
  check('phone: hairline endpoints land on both dots', !!threadPhone && threadPhone.dx0 <= 24 && threadPhone.dx1 <= 24 && threadPhone.yOverlap, threadPhone ? `dx=${threadPhone.dx0}/${threadPhone.dx1} overlap=${threadPhone.yOverlap}` : 'no thread');
  check('phone: gradient hairline, centred diamond, pointer-transparent', !!threadPhone && threadPhone.bg.includes('linear-gradient') && threadPhone.diamondCentred && threadPhone.pointer === 'none', threadPhone ? `${threadPhone.bg} / diamond=${threadPhone.diamondCentred} / ${threadPhone.pointer}` : '');

  // ---- 4. ONE primary selector ----------------------------------------------
  check('vibe tiles are visible (the primary)', await page.getByTestId('modes').isVisible());
  // Updated 2026-11-28: the extreme deck landed as its own vibe under the owner's ruling (board
  // 1794520594375), so the picker had five. Updated again 2026-12-05: the mindfuck deck landed as
  // its own vibe (board 1794520595752, Fred kick-8 item 1 / ruling 5678), so the picker has SIX.
  // Updated 2027-01-01 (round-6 audit): Fred 2026-12-30 — "We don't even have an all cards deck"
  // — landed 'All Cards' as a SEVENTH vibe in MODES (game.svelte.ts). The clean-base run of this
  // suite failed the 6-count before any round-6 change (stash-verified); the recorded decision is
  // now seven.
  // The exact count stays asserted on purpose — it is what catches a mode being added without
  // anyone deciding to. It fired correctly for mindfuck; this line is the decision being recorded.
  check('there are exactly 7 vibe tiles', (await page.locator('[data-testid^="mode-"]').count()) === 7);
  check('the edge control is on the first screen — nothing is demoted out of sight',
    await page.getByTestId('heat-matrix').isVisible());
  const summary0 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('summary names the decks the vibe picked', summary0.includes('Spark') && summary0.includes('Inferno') === false, summary0);

  check('the matrix is mounted on the page, not behind a toggle', (await page.getByTestId('heat-matrix').count()) === 1);
  const fits = await page.evaluate(() => {
    const m = document.querySelector('[data-testid="heat-matrix"]').getBoundingClientRect();
    const s = document.querySelector('[data-testid="start"]').getBoundingClientRect();
    const w = document.querySelector('.wrap');
    return {
      matrixInView: m.bottom <= innerHeight + 1,
      startInView: s.bottom <= innerHeight + 1,
      pageScrolls: w.scrollHeight > w.clientHeight + 1,
    };
  });
  check('the matrix fits the first screen', fits.matrixInView, JSON.stringify(fits));
  check('Start fits the first screen too', fits.startInView, JSON.stringify(fits));
  check('the setup screen does not scroll at all', !fits.pageScrolls, JSON.stringify(fits));
  check('all 8 deck rows are there', (await page.locator('[data-testid^="matrix-row-"]').count()) === 8);
  // R1 (team vote 2026-11-29): the vibes are the only selector on the surface, so the chips live behind ONE
  // disclosure. A <details> keeps its children in the DOM, so the count above still proves all eight exist;
  // what matters here is that they are NOT selectable until the disclosure is opened, and that the thing
  // you tap to open them meets the 44px floor.
  const disclosure = page.getByTestId('decks-disclosure');
  check('the deck list is collapsed by default — one selector on the surface', (await disclosure.count()) === 1 && !(await disclosure.evaluate((d) => d.open)));
  const summaryBox = await disclosure.locator('summary').boundingBox();
  check('the deck disclosure itself is a 44px target', !!summaryBox && summaryBox.height >= 44, summaryBox ? `${Math.round(summaryBox.width)}x${Math.round(summaryBox.height)}` : 'no box');
  check('a deck row is NOT visible while the disclosure is closed', !(await page.getByTestId('matrix-row-spark').isVisible()));
  await disclosure.locator('summary').click();
  await page.getByTestId('matrix-row-spark').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  check('opening it reveals the rows', await page.getByTestId('matrix-row-spark').isVisible());

  // Deck-row truncation (Fred screenshot 2026-12-30): "Slow Burn off" / "After Dark off"
  // clipped inside the old 74px label column. Every row's name+status must fit its box.
  const clipped = await page.evaluate(() => [...document.querySelectorAll('.mx-name')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1)
    .map((el) => el.textContent.trim()));
  check('no deck row label is truncated', clipped.length === 0, clipped.join(' | '));
  // ---- the matrix is a real slider: ARIA, keyboard, and numbers that move -------------------------
  const track = page.getByTestId('heat-matrix-track');
  const awakeNow = async () => (await page.getByTestId('heat-matrix').locator('.mx-line b').first().textContent())?.trim();
  const edgeNow = async () => await track.getAttribute('aria-valuenow');
  check('the edge is a slider, not a div', (await track.getAttribute('role')) === 'slider');
  check('the slider exposes its minimum and maximum',
    (await track.getAttribute('aria-valuemin')) === '1' && (await track.getAttribute('aria-valuemax')) === '10');
  check('it starts where the selector said', (await edgeNow()) === '6', String(await edgeNow()));
  check('its spoken value names the edge and the count', /edge 6 of 10, \d+ cards awake/.test(await track.getAttribute('aria-valuetext') || ''));

  await track.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '10', { timeout: 10000 }).catch(() => {});
  check('End opens the whole box', (await edgeNow()) === '10', String(await edgeNow()));
  check('and nothing in the chosen decks is withheld', (await awakeNow()) === '600', String(await awakeNow()));

  await track.focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '1', { timeout: 10000 }).catch(() => {});
  check('Home closes to edge 1', (await edgeNow()) === '1', String(await edgeNow()));
  check('and only the gentlest cards remain', (await awakeNow()) === '90', String(await awakeNow()));
  const mxSummary = (await page.locator('#mx-summary').textContent()) || '';
  // 1820 = 1800 + 20 truths (EXN, levels 7-10 sleep at edge 1). The edge-1 population is still 90;
  // only the denominator moved, which is why this assertion changed and the one above did not.
  check('a screen reader gets a sentence, not a grid', /90 of 1820 cards are awake tonight at edge 1/.test(mxSummary), mxSummary.slice(0, 90));

  await track.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '6', { timeout: 10000 }).catch(() => {});
  check('five ArrowRights restore edge 6', (await edgeNow()) === '6', String(await edgeNow()));

  // ---- POINTER -> LEVEL (2026-11-28, defect found by a parallel lane) ------------------------------
  // levelAt() used the OUTER rail rect, whose padding-left is the label column, so a tap on the visible
  // start of the track mapped to ~level 3 and every drag was offset by a column. The handle and ticks
  // looked correct because CSS positioned them; only the MATH was wrong, which no screenshot shows.
  {
    const inner = await page.evaluate(() => {
      const r = document.querySelector('.mx-rail-inner').getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    });
    const edgeOf = async () => Number(await track.getAttribute('aria-valuenow'));
    await page.mouse.click(inner.left + 2, inner.y);
    await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '1', { timeout: 10000 }).catch(() => {});
    check('tapping the visible start of the track selects edge 1', (await edgeOf()) === 1, String(await edgeOf()));
    await page.mouse.click(inner.right - 2, inner.y);
    await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '10', { timeout: 10000 }).catch(() => {});
    check('tapping the visible end selects edge 10', (await edgeOf()) === 10, String(await edgeOf()));
    await page.mouse.click(inner.left + (inner.right - inner.left) * 0.5, inner.y);
    await page.waitForFunction(() => { const v = Number(document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow')); return v === 5 || v === 6; }, { timeout: 10000 }).catch(() => {});
    const mid = await edgeOf();
    check('tapping the middle lands mid-scale, not offset by a column', mid === 5 || mid === 6, String(mid));
    await track.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft'); // clamp to 1
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight'); // 1 + 5 = 6
    await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '6', { timeout: 10000 }).catch(() => {});
    check('edge restored to 6 after the pointer checks', (await edgeOf()) === 6, String(await edgeOf()));
    // Same mapping at the smallest supported viewport: the compact rail has no label padding there either,
    // but a regression that only shrinks the track at one breakpoint would slip past a single-width check.
    // (A parallel lane produced this coverage independently on the non-compact grid; this keeps it in the
    // suite that runs on every commit rather than in an isolated worktree.)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForFunction(() => window.innerWidth === 320 && !!document.querySelector('.mx-rail-inner'), { timeout: 10000 }).catch(() => {});
    const narrow = await page.evaluate(() => {
      const r = document.querySelector('.mx-rail-inner').getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    });
    await page.mouse.click(narrow.left + 2, narrow.y);
    await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '1', { timeout: 10000 }).catch(() => {});
    check('@320: tapping the visible start selects edge 1', (await edgeOf()) === 1, String(await edgeOf()));
    await page.mouse.click(narrow.right - 2, narrow.y);
    await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '10', { timeout: 10000 }).catch(() => {});
    check('@320: tapping the visible end selects edge 10', (await edgeOf()) === 10, String(await edgeOf()));
    await track.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await page.setViewportSize({ width: 390, height: 844 });
  }

  await page.waitForFunction(() => window.innerWidth === 390 && !!document.querySelector('[data-testid="matrix-row-inferno"]'), { timeout: 10000 }).catch(() => {});

  // Mixup's five decks top out at level 6, so 6 -> 7 changes NOTHING there by design. The edge only bites
  // on a deck that straddles it, so turn Inferno on first: 67 awake at 6, 135 at 7.
  const awakeBeforeInferno = await awakeNow();
  await page.getByTestId('matrix-row-inferno').click();
  // the summary recomputes a tick after the toggle: wait for the VALUE, not the row attribute
  await page.waitForFunction((prev) => (document.querySelector('[data-testid="heat-matrix"] .mx-line b')?.textContent || '').trim() !== prev, awakeBeforeInferno, { timeout: 10000 }).catch(() => {});
  const awake6 = await awakeNow();
  await track.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '7', { timeout: 10000 }).catch(() => {});
  await page.waitForFunction((prev) => (document.querySelector('[data-testid="heat-matrix"] .mx-line b')?.textContent || '').trim() !== prev, awake6, { timeout: 10000 }).catch(() => {});
  const awake7 = await awakeNow();
  check('moving the edge changes what is awake', awake6 !== awake7, `${awake6} -> ${awake7}`);
  check('the numbers are the measured ones', awake6 === '667' && awake7 === '735', `${awake6}/${awake7}`);
  await page.getByTestId('matrix-row-inferno').click();
  await track.focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[data-testid="heat-matrix-track"]')?.getAttribute('aria-valuenow') === '6', { timeout: 10000 }).catch(() => {});
  check('edge restored to 6 for the rest of the journey', (await edgeNow()) === '6', String(await edgeNow()));
  const adv0 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('the deck summary states which side wins', /tonight|your decks/i.test(adv0), adv0);

  await page.getByTestId('matrix-row-spark').click();
  await page.waitForFunction(() => /your decks/i.test(document.querySelector('[data-testid="deck-summary"]')?.textContent || ''), { timeout: 10000 }).catch(() => {});
  const summary1 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('an override is labelled as YOUR decks', /your decks/i.test(summary1), summary1);
  check('a way back to the vibe is offered', (await page.getByTestId('back-to-vibe').count()) === 1);
  const adv1 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  // the old advanced-copy paragraph is gone with the panel; the precedence signal is the summary itself:
  // it says 'Your decks …' and offers the way back by NAME.
  check('a way back names the vibe it returns to', /back to mixup/i.test(adv1), adv1);

  await page.getByTestId('back-to-vibe').click();
  await page.waitForFunction(() => { const t = document.querySelector('[data-testid="deck-summary"]')?.textContent || ''; return t.includes('Spark') && !/your decks/i.test(t); }, { timeout: 10000 }).catch(() => {});
  const summary2 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('back-to-vibe restores the vibe decks', summary2.includes('Spark'), summary2);
  check('the override flag is cleared', !/your decks/i.test(summary2), summary2);

  // the Inferno overlap: the vibe owns the deck, so the pills lock while it is active
  await page.getByTestId('mode-inferno').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="inferno-warning"]'), { timeout: 10000 }).catch(() => {});
  check('the inferno warning appears', (await page.getByTestId('inferno-warning').count()) === 1);
  const adv2 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  const warnTxt = ((await page.getByTestId('inferno-warning').textContent()) || '').trim();
  check('the inferno warning explains that it is the whole deck', /whole deck/i.test(warnTxt), warnTxt);
  // R1: a fixed vibe renders NO deck control at all (chips behind a disclosure would mean inviting a tap
  // that reveals seven disabled chips). The absence IS the lock, and the line states it.
  check('a fixed vibe renders no deck control', (await page.getByTestId('matrix-row-inferno').count()) === 0);
  check('and says why', /fixed by this vibe/i.test((await page.getByTestId('decks-locked').textContent()) || ''));
  const summary3 = ((await page.getByTestId('deck-summary').textContent()) || '').trim();
  check('inferno means the inferno deck only', summary3.includes('Inferno') && !summary3.includes('Spark'), summary3);
  await page.getByTestId('mode-mixup').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="decks-disclosure"]'), { timeout: 10000 }).catch(() => {});
  check('switching back to mixup returns the control', (await page.getByTestId('decks-disclosure').count()) === 1);

  // ---- 5. one compact safety-rails panel ------------------------------------
  const rails = page.getByTestId('rails');
  check('the rails panel is present', (await rails.count()) === 1);
  const railText = ((await rails.textContent()) || '').trim();
  check('rails name the heat ceiling', /heat ceiling/i.test(railText), railText);
  check('rails name Soften', /soften/i.test(railText));
  check('rails name Never again', /never again/i.test(railText));
  check('rails name the safe word', /safe word/i.test(railText));
  check('rails say where they live', /under the card/i.test(railText), railText);
  check('pause exists but is not invented in the setup rails', !/pause/i.test(railText), railText);

  // ---- 5b. the rails copy must still MATCH THE CODE ---------------------------
  // The rails panel is user-facing copy about mechanisms. A journey that only asserts
  // its own text is circular: it passed while the copy claimed "on a card" (wrong — the
  // dock under the card) and "say it any time" (wrong — the banner needs level >= 7 and
  // the ceiling of 6 means no level-7+ card is ever dealt). So read the source and hold
  // the copy to it.
  const fs = await import('node:fs');
  const src = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const appSrc = src('src/App.svelte');
  const setupSrc = src('src/components/Setup.svelte');
  const cardSrc = src('src/components/Card.svelte');
  const pauseSrc = src('src/components/PauseOverlay.svelte');
  const gameSrc = src('src/lib/game.svelte.ts');
  const schemaSrc = src('src/lib/schema.ts');

  check('code: the heat ceiling is 6 by default', /DEFAULT_HEAT_CEILING: HeatLevel = 6/.test(gameSrc));
  const ceilingSetters = [...appSrc.matchAll(/heatCeiling\s*=\s*[^?;\n]+/g)].map((m) => m[0]);
  check('code: the edge is bound to the matrix, not to a second selector',
    /<HeatMatrix[^>]*bind:heatCeiling/.test(setupSrc) && !/data-testid="heat-ceiling"/.test(setupSrc));
  check('code: heat choice is persisted into the night', /night\.heatCeiling = heatCeiling/.test(appSrc), ceilingSetters.join(' | '));
  check('code: the ceiling really filters the pool', /clampLevel\(c\.level\) <= ceiling/.test(gameSrc));
  check('code: clampLevel validates, it does not lower to the ceiling', /if \(r > HEAT_MAX\)/.test(schemaSrc) && !/HEAT_CEILING/.test(schemaSrc));
  check('copy: the safety rail quotes the edge in words', /level 6 of 10/.test(railText), railText);

  check('code: Soften is a control in the dock under the card', /class="lbl">\{soft \? 'Back up' : 'Soften'\}/.test(appSrc));
  check('code: the softer version comes from the card itself', /card\.soften/.test(cardSrc));
  check('copy: the Soften rail says it lives under the card', /Soften\s+—\s+under the card/.test(railText), railText);

  check('code: Never again is a control in the dock (in the More sheet since UX v2)', /aria-label="Never again"/.test(appSrc) && /dockMoreOpen = false; retire\(\)/.test(appSrc));
  check('code: retiring removes the card from the pool', /retiredSet\.has\(c\.id\)/.test(gameSrc));
  check('copy: the Never again rail says it lives under the card', /Never again\s+—\s+under the card/.test(railText), railText);

  const safeThreshold = Number((cardSrc.match(/shown\.level >= (\d+)/) || [])[1]);
  check('code: the safe-word banner needs a level above the ceiling', safeThreshold === 7, `threshold=${safeThreshold}`);
  check('copy: the safe-word rail matches the card threshold', /level 7 or higher/i.test(railText) && !/say it any time/i.test(railText), railText);

  // the teaching line's "stop whenever you want" must be backed by a real control: the
  // two-step end-the-night button in the dock (src/App.svelte ~930, UX-2). The night-end
  // rebase replaced the old flat "end the night warm" copy with the armed two-step
  // ("Tap again to end the night") + warm landing; the warm door itself is Closer's.
  check('code: an end-the-night control is always available', /dockMoreOpen = false; requestEnd\(\)/.test(appSrc) && /Tap again to end the night/.test(appSrc) && /aria-label=\{endArmed \?/.test(appSrc));
  check('code: the dock has a More sheet (UX v2: Soften/Skip/Next + dock-more)', /data-testid="dock-more"/.test(appSrc) && /data-testid="dock-sheet"/.test(appSrc));
  check('code: a real pause/resume control exists', /data-testid="pause"/.test(appSrc) && /data-testid="pause-resume"/.test(pauseSrc));
  check('copy: the teaching line says you can stop', /stop whenever you want/.test(teachText), teachText);

  // ---- the call to action stays above the fold on a wide screen too -----------
  // MEASURED: before the wide-screen rule the Start button sat at y=906..960 in a
  // 1280x900 viewport and at y=821..875 in 1280x720 — i.e. the primary CTA had fallen
  // below the fold on desktop while the phone stayed fine. Lock the desktop position.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(() => window.innerWidth === 1280 && !!document.querySelector('.wrap'), { timeout: 10000 }).catch(() => {});
  // earlier steps may have scrolled the .wrap container; measure from the top or the
  // "above the fold" claim is not honest
  await page.evaluate(() => { const w = document.querySelector('.wrap'); if (w) w.scrollTop = 0; });
  await page.waitForFunction(() => { const w = document.querySelector('.wrap'); return !w || w.scrollTop === 0; }, { timeout: 10000 }).catch(() => {});
  // clear both names so the button is disabled again and the reason is on screen
  await page.getByTestId('name-a').fill('');
  await page.getByTestId('name-b').fill('');
  await page.waitForFunction(() => /add both names/i.test(document.querySelector('[data-testid="start-reason"]')?.textContent || ''), { timeout: 10000 }).catch(() => {});
  const dBtn = await page.getByTestId('start').boundingBox();
  const dReason = await page.getByTestId('start-reason').boundingBox();
  check('desktop: the Start button is above the 1280x900 fold', !!dBtn && dBtn.y >= 0 && dBtn.y + dBtn.height <= 900, dBtn ? `y=${Math.round(dBtn.y)} h=${Math.round(dBtn.height)}` : 'no box');
  check('desktop: the reason is on screen with the button', !!dReason && dReason.y >= 0 && dReason.y + dReason.height <= 900, dReason ? `y=${Math.round(dReason.y)} h=${Math.round(dReason.height)}` : 'no box');
  const dOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow at desktop width', dOverflow <= 0, `docOverflow=${dOverflow}`);
  const threadDesktop = await threadGeometry(page);
  check('desktop: hairline endpoints land on both dots', !!threadDesktop && threadDesktop.dx0 <= 24 && threadDesktop.dx1 <= 24 && threadDesktop.yOverlap, threadDesktop ? `dx=${threadDesktop.dx0}/${threadDesktop.dx1} overlap=${threadDesktop.yOverlap}` : 'no thread');
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.setViewportSize({ width: 390, height: 844 });

  // ---- UX pass 2026-12-15: bottom rail un-clipped ----
  // The old horizontal scroller cut the last entries mid-word ('Priva…') behind a fade. The
  // rail now wraps: every entry is fully visible at 360px, no fade mask, no horizontal scroll.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForFunction(() => window.innerWidth === 360 && !!document.querySelector('.more'), { timeout: 10000 }).catch(() => {});
  const rail = await page.evaluate(() => {
    const el = document.querySelector('.more');
    if (!el) return null;
    const cs = getComputedStyle(el);
    const items = [...el.querySelectorAll(':scope > .browse-btn')].map((b) => {
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top };
    });
    const box = el.getBoundingClientRect();
    return {
      mask: cs.maskImage || cs.webkitMaskImage || '',
      scrollW: el.scrollWidth, clientW: el.clientWidth,
      bandL: Math.round(box.left), bandR: Math.round(box.right),
      bg: cs.backgroundImage,
      items,
      count: items.length,
      vw: window.innerWidth,
    };
  });
  check('rail has no fade mask (nothing is faded/clipped)', !!rail && (rail.mask === '' || rail.mask === 'none'), rail ? rail.mask.slice(0, 60) : 'no rail');
  check('rail has no horizontal scroll', !!rail && rail.scrollW <= rail.clientW + 1, rail ? `${rail.scrollW} vs ${rail.clientW}` : 'no rail');
  check('all 5 dock destinations are fully visible at 360px', !!rail && rail.count === 5 && rail.items.every((i) => i.left >= -1 && i.right <= rail.vw + 1), rail ? rail.items.map((i) => `${Math.round(i.left)}-${Math.round(i.right)}`).join(' ') : 'no rail');
  // S23 audit 2026-12-22: no hard vertical edges behind the row (the gradient
  // band used to be bounded by the 92vw row). Direction C (cc0831a) removed
  // the backdrop entirely — the dock joins the sheet — so pin BOTH: the row
  // still spans the full viewport and paints no backdrop of its own.
  check('rail row spans the full viewport with no hard-edged backdrop', !!rail && rail.bg === 'none' && rail.bandL <= 1 && rail.bandR >= rail.vw - 1, rail ? `band=${rail.bandL}-${rail.bandR} of ${rail.vw} bg=${rail.bg.slice(0, 40)}` : 'no rail');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => window.innerWidth === 390, { timeout: 10000 }).catch(() => {});


  // Returning + waiting lines (#15/#18/#6): seed the book (2 nights) + identity (1 room on our turn).
  await page.evaluate(() => {
    localStorage.setItem('ember.v1', JSON.stringify({ names: { a: 'Fred', b: 'Christen' }, nights: [{ date: '2026-12-01', cards: 12, mode: 'mixup' }, { date: '2026-12-08', cards: 20, mode: 'mixup' }], retired: [] }));
    localStorage.setItem('ember.identity.v1', JSON.stringify({ id: 'testidentity', name: 'Fred', rooms: [{ code: 'ABCD', seat: 'a', turn: 'a', game: 'signal', cursor: 0, lastAt: Date.now(), joinedAt: Date.now() }] }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"]') || !!document.querySelector('[data-testid="teach-line"]') || !!document.querySelector('[data-testid="setup-returning"]'), { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page);
  check('returning line counts nights', /night #3 of yours/.test(((await page.getByTestId('setup-returning').textContent()) || '')), (await page.getByTestId('setup-returning').textContent()) || '');
  check('waiting line counts rooms on you', /1 room waiting on you/.test(((await page.getByTestId('setup-waiting').textContent()) || '')), (await page.getByTestId('setup-waiting').textContent()) || '');

  // ---- v3 #10: ceiling-raised note lives in the persistent deckline --------
  await page.getByTestId('mode-extreme').click();
  await page.waitForTimeout(200);
  const raisedNote = ((await page.getByTestId('ceiling-raised-note').textContent().catch(() => '')) || '').trim();
  check('ceiling-raised note shows in deckline (v3 #10)', /raised to 8/.test(raisedNote), raisedNote);

  // ---- global sanity ---------------------------------------------------------
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim()).length);
  check('every button still has an accessible name', unnamed === 0, `${unnamed} unnamed`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow at phone width', overflow <= 0, `docOverflow=${overflow}`);
  check('zero console/page errors', errors.length === 0, errors[0] || '');

  await browser.close();
  console.log(fail ? `\nSETUP ITEM 1 JOURNEY FAIL (${fail})` : '\nSETUP ITEM 1 JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
