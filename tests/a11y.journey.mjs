/**
 * Ember a11y journey — screen-reader-oriented night: every button named, live regions
 * announce draws, focus management across screens.
 * Run: node tests/a11y.journey.mjs   (needs preview on :4173)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { dockOpen } from './lib/dock.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
import { finishToCelebration } from './lib/closing.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_ROOT || process.cwd()) + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

// Condition-driven settle: wait up to `ms` for fn to hold in the page, then report
// it like a check. Replaces blind sleeps — same assertion, no fixed delay.
async function settled(page, fn, ms = 3000) {
  try { await page.waitForFunction(fn, null, { timeout: ms, polling: 50 }); return true; } catch { return false; }
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const bootResp = await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 20000 }).catch(() => {});
  // splash-first boot (2026-12-11): a cleared-storage first night lands on the
  // splash; step through it so the setup checks below run on the setup screen.
  await stepThroughSplash(page);
  // On failure keep the evidence: a screenshot + the mounted testids, so the full-run
  // boot state that hides this button can be read instead of guessed at.
  await (await dockOpen(page, 'privacy-open')).waitFor({ state: 'visible', timeout: 20000 }).catch(async (e) => {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((el) => el.getAttribute('data-testid')).slice(0, 20)).catch(() => []);
    await page.screenshot({ path: 'C:/tmp/a11y-fail.png' }).catch(() => {});
    console.error('a11y: privacy-open missing. mounted testids:', JSON.stringify(ids), '| boot status:', bootResp?.status());
    throw e;
  });

  // 1. every button on setup has an accessible name
  const setupUnnamed = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim()).length);
  check('setup: zero unnamed buttons', setupUnnamed === 0);

  // 1b. SURFACE TOURS (sig20 #11, 2026-12-12): Privacy / CustomDeck / SeedSetup / Kept
  // carried zero aria attributes. These tours prove the names, states, live regions and
  // focus moves a screen-reader couple actually gets on each surface. Every tour exits
  // back to setup with no night started and no data changed.
  const unnamedButtons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim()).length);

  // --- Privacy tour ---
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 20000 });
  check('privacy: zero unnamed buttons', (await unnamedButtons()) === 0);
  check('privacy: import input carries an accessible name', await page.getByTestId('privacy-import').evaluate((el) => /import/i.test(el.getAttribute('aria-label') || '')));
  check('privacy: secure toggle checkbox is labelled', await page.getByTestId('privacy-secure').evaluate((el) => !!(el.labels && el.labels.length && el.labels[0].textContent.trim())));
  await page.getByTestId('privacy-delete').click();
  await settled(page, () => document.activeElement?.getAttribute('data-testid') === 'privacy-delete-cancel');
  check('privacy: armed delete is a labelled group', await page.evaluate(() => {
    const g = document.querySelector('[data-testid="privacy-screen"] [role="group"][aria-labelledby]');
    return !!g && /delete/i.test(document.getElementById(g.getAttribute('aria-labelledby'))?.textContent || '');
  }));
  check('privacy: arming delete moves focus to Keep it (the safe choice)', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'privacy-delete-cancel'));
  await page.getByTestId('privacy-delete-cancel').click();
  await settled(page, () => document.activeElement?.getAttribute('data-testid') === 'privacy-delete');
  check('privacy: cancelling returns focus to Delete all data', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'privacy-delete'));
  await page.getByTestId('privacy-close').click();
  // On failure keep the evidence: a screenshot + the mounted testids, so the full-run
  // boot state that hides this button can be read instead of guessed at.
  await (await dockOpen(page, 'privacy-open')).waitFor({ state: 'visible', timeout: 20000 }).catch(async (e) => {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((el) => el.getAttribute('data-testid')).slice(0, 20)).catch(() => []);
    await page.screenshot({ path: 'C:/tmp/a11y-fail.png' }).catch(() => {});
    console.error('a11y: privacy-open missing. mounted testids:', JSON.stringify(ids), '| boot status:', bootResp?.status());
    throw e;
  });

  // --- CustomDeck tour ---
  await (await dockOpen(page, 'custom-open')).click();
  await page.getByTestId('custom-deck').waitFor({ state: 'visible', timeout: 20000 });
  check('custom: zero unnamed buttons', (await unnamedButtons()) === 0);
  check('custom: author toggle exposes pressed state (a on, b off)',
    (await page.getByTestId('who-a').getAttribute('aria-pressed')) === 'true' &&
    (await page.getByTestId('who-b').getAttribute('aria-pressed')) !== 'true');
  await page.getByTestId('who-b').click();
  check('custom: pressing b flips the pressed states',
    (await page.getByTestId('who-b').getAttribute('aria-pressed')) === 'true' &&
    (await page.getByTestId('who-a').getAttribute('aria-pressed')) !== 'true');
  await page.getByTestId('write-truth').click();
  await page.getByTestId('custom-editor').waitFor({ state: 'visible', timeout: 20000 });
  check('custom: card-text field has a real label (not placeholder)', await page.getByTestId('custom-text').evaluate((el) => !!((el.labels && el.labels.length && el.labels[0].textContent.trim()) || el.getAttribute('aria-label'))));
  check('custom: validation errors are announced (live region/status)', await page.evaluate(() => { const e = document.querySelector('.err'); return !!e && (!!e.closest('[aria-live="polite"]') || e.getAttribute('role') === 'status'); }));
  await page.getByTestId('custom-text').fill('Tell them the favorite thing about their hands — then prove it with one touch.');
  await settled(page, () => !!document.querySelector('.okline'));
  check('custom: ready line is announced (status)', await page.evaluate(() => {
    const ok = document.querySelector('.okline');
    return !!ok && (ok.getAttribute('role') === 'status' || !!ok.closest('[aria-live]'));
  }));
  await page.getByTestId('custom-save').click();
  await settled(page, () => document.querySelectorAll('.row').length === 1);
  check('custom: saved card listed', (await page.locator('.row').count()) === 1);
  const delBtn = page.locator('.del').first();
  check('custom: delete button names the card it deletes', /favorite thing/i.test((await delBtn.getAttribute('aria-label')) || ''));
  await delBtn.click();
  await settled(page, () => /sure/i.test(document.querySelector('.del')?.textContent || ''));
  check('custom: first delete tap arms (card survives, button asks Sure?)', (await page.locator('.row').count()) === 1 && /sure/i.test((await delBtn.textContent()) || ''));
  await delBtn.click();
  await settled(page, () => document.querySelectorAll('.row').length === 0);
  check('custom: second delete tap deletes', (await page.locator('.row').count()) === 0);
  await page.getByTestId('custom-close').click();
  await (await dockOpen(page, 'custom-open')).waitFor({ state: 'visible', timeout: 20000 });

  // --- SeedSetup tour ---
  await (await dockOpen(page, 'seeds-open')).click();
  await page.getByTestId('seed-setup').waitFor({ state: 'visible', timeout: 20000 });
  check('seeds: wish field is described by the hint paragraph', await page.getByTestId('seed-wish').evaluate((el) => {
    const id = el.getAttribute('aria-describedby');
    return !!id && /without your name/i.test(document.getElementById(id)?.textContent || '');
  }));
  check('seeds: focus lands on the step heading on open', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'seed-heading'));
  await page.getByTestId('seed-wish').fill('slow mornings together, phones down');
  await page.getByTestId('seed-seal').click();
  await settled(page, () => document.activeElement?.getAttribute('data-testid') === 'seed-heading' && /pass the phone/i.test(document.activeElement?.textContent || ''));
  check('seeds: focus follows to the handoff heading', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'seed-heading' && /pass the phone/i.test(document.activeElement?.textContent || '')));
  await page.getByTestId('seed-handoff').click();
  await settled(page, () => document.activeElement?.getAttribute('data-testid') === 'seed-heading');
  check('seeds: focus follows to the step-b heading', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'seed-heading'));
  await page.getByTestId('seed-back').click();
  await (await dockOpen(page, 'seeds-open')).waitFor({ state: 'visible', timeout: 20000 });

  // --- Kept (record) tour ---
  await (await dockOpen(page, 'record-open')).click();
  await page.getByTestId('record').waitFor({ state: 'visible', timeout: 20000 });
  check('kept: zero unnamed buttons', (await unnamedButtons()) === 0);
  // d5ca4fa4 (2026-12-22) hides the note row when nothing is kept - it was a false
  // affordance (S23 audit). The old pin below tested the row that no longer renders.
  check('kept: no note input with an empty book (no false affordance)', (await page.getByTestId('record-note').count()) === 0);
  check('kept: close control is a 44px target', await page.getByTestId('record-close').evaluate((el) => el.getBoundingClientRect().height >= 44));

  await page.getByTestId('record-close').click();
  // Wait on the dock DOOR, not dockOpen('record-open'): the helper opens the New
  // panel to reveal the sub-item, and that open panel (anchored above the dock)
  // covers the Start button — the click below then times out intercepted by
  // .more. The door being visible is the real "back on setup" signal.
  await page.getByTestId('dock-new').waitFor({ state: 'visible', timeout: 20000 });

  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await stepThroughSplash(page); // no-op on play since splash-first; kept for helper symmetry
  await page.locator('.cardzone').waitFor({ state: 'visible', timeout: 10000 });

  // 2. play screen: zero unnamed buttons
  const playUnnamed = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim()).length);
  check('play: zero unnamed buttons', playUnnamed === 0, `${playUnnamed} unnamed`);

  // 3. card content is real text (screen readers can read it), not an image/canvas
  const cardText = await page.locator('.cardzone').textContent();
  check('card is readable text', (cardText || '').trim().length > 20);

  // 4. keyboard path: Tab reaches every dock button; Enter on Next advances
  await page.locator('body').press('Tab');
  let reached = 0;
  for (let i = 0; i < 12; i++) {
    const isNext = await page.evaluate(() => (document.activeElement?.getAttribute('data-testid') === 'next'));
    if (isNext) { await page.keyboard.press('Enter'); reached++; break; }
    await page.keyboard.press('Tab');
  }
  await page.getByTestId('next').waitFor({ state: 'visible', timeout: 3000 });
  check('keyboard reaches Next and Enter advances', reached === 1);
  // focus-visible ring is actually painted (computed style, not just CSS presence):
  // re-focus Next by keyboard so :focus-visible applies, then read the outline.
  await page.evaluate(() => document.querySelector('[data-testid="next"]')?.focus());
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return { why: 'no active element' };
    const cs = getComputedStyle(el);
    return { testid: el.getAttribute('data-testid'), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth };
  });
  check('focused control shows a visible focus ring', ring.outlineStyle !== 'none' && parseFloat(ring.outlineWidth) >= 1, JSON.stringify(ring));
  // stage first-entry hint appears (top50-v2 #29): entering stage mode shows the
  // one-time hint naming how fading chrome returns.
  // r13f: the hint now shows ONCE per session (ember.stagehint.v1) — clear the flag
  // first so this journey's assertion sees the first-entry hint.
  await page.evaluate(() => localStorage.removeItem('ember.stagehint.v1'));
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click();
  await page.locator('.stage-hint').first().waitFor({ state: 'visible', timeout: 20000 });
  const hintCount = await page.locator('.stage-hint').count();
  check('stage first-entry hint shows', hintCount === 1 && /tap the stage/i.test((await page.locator('.stage-hint').textContent()) || ''));
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click(); // exit stage
  await page.locator('.stage-hint').first().waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {});

  // 4b. card surface itself (audit 2026-12-15: Card.svelte aria inventory was 2 hits —
  // the play surface was a bare pointer-only div; dock buttons carry the actions).
  const cardA11y = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]');
    const ts = document.querySelector('.textscroll');
    const hints = [...document.querySelectorAll('.swipe-hint')];
    return {
      role: card?.getAttribute('role'),
      label: card?.getAttribute('aria-label') || '',
      tsTab: ts?.getAttribute('tabindex'),
      tsLabel: ts?.getAttribute('aria-label') || '',
      hintsHidden: hints.every((h) => h.getAttribute('aria-hidden') === 'true'),
      hints: hints.length,
      heatText: document.querySelector('[data-testid="heat-level"]')?.textContent?.trim() || '',
    };
  });
  check('card region is a labelled group (type + heat)', cardA11y.role === 'group' && /heat level \d+ of 10/.test(cardA11y.label), JSON.stringify(cardA11y));
  check('swipe hint is AT-hidden (dock buttons carry the action)', cardA11y.hintsHidden, `${cardA11y.hints} hint(s)`);
  check('prompt scroll region is keyboard-focusable + labelled', cardA11y.tsTab === '0' && /prompt/i.test(cardA11y.tsLabel), JSON.stringify(cardA11y));
  const tsFocused = await page.evaluate(() => { document.querySelector('.textscroll')?.focus(); return document.activeElement?.classList.contains('textscroll') === true; });
  check('prompt region actually takes focus', tsFocused);
  check('heat level is real readable text', /Heat \d+ of 10/.test(cardA11y.heatText), cardA11y.heatText);

  // 5. export button appears on celebration and has a name
  // UX-2 arm-to-confirm: first tap arms, second tap (confirm) ends
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  await finishToCelebration(page);
  await page.getByTestId('export-history').waitFor({ state: 'visible', timeout: 8000 });
  const expBtn = page.getByTestId('export-history');
  check('export-history present on celebration', await expBtn.count() === 1);
  check('export button labeled', ((await expBtn.textContent()) || '').includes('Write our story down'));
  // download actually fires
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), expBtn.click()]);
  check('export produces a download', !!download, download ? (download.suggestedFilename() || '') : 'no event');
  if (download) check('export filename has ember prefix + date', /^ember-.*-\d{4}-\d{2}-\d{2}\.txt$/.test(download.suggestedFilename() || ''), download.suggestedFilename());

  check('zero page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nA11Y JOURNEY FAIL (${fail})` : '\nA11Y JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
