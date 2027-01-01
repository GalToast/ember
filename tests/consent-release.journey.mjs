/** Ember consent/trust release: red-first behavioral contract. */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { acceptAdultConsent } from './lib/consent.mjs';
import { dockOpen } from './lib/dock.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
import { finishToCelebration } from './lib/closing.mjs';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
// The counter used to read "600 / 600 cards in reach", which the owner read as "the app has 600
// cards" (2026-11-28). It now states the library total, so this gate checks that number against the
// decks actually on disk (800 today, 1400 when the extreme deck lands) instead of a constant.
const LIBRARY_TOTAL = readdirSync(ROOT + 'content/decks')
  .filter((f) => f.endsWith('.json'))
  .reduce((sum, f) => sum + JSON.parse(readFileSync(`${ROOT}content/decks/${f}`, 'utf8')).cards.length, 0);
const { chromium } = require(ROOT + 'node_modules/playwright/index.js');
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

async function fresh(page, { mode = 'mixup', heat = 6, custom = null, nights = null } = {}) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.evaluate(({ custom, nights }) => {
    localStorage.clear();
    if (custom) {
      localStorage.setItem('ember.custom', JSON.stringify(custom));
      localStorage.setItem('ember.focusCustom', '1');
    }
    if (nights) localStorage.setItem('ember.v1', JSON.stringify({ names: { a: '', b: '' }, nights, retired: [] }));
  }, { custom, nights });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first: fresh boots land on the splash first
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  // Always tap the vibe: first load now preselects only NON-ADULT decks (audit
  // 2026-12-14 #4), so the vibe tap is what brings the adult decks + consent gate in.
  await page.getByTestId(`mode-${mode}`).click();
  await page.getByTestId('heat-matrix-track').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  // The <select> is gone (2026-11-28): the matrix rail is the ONE edge control, so the test drives the real
  // slider. Keyboard is the deterministic way in — pointer drags are covered by setup-item1.
  const rail = page.getByTestId('heat-matrix-track');
  await rail.waitFor({ timeout: 8000 });
  await rail.focus();
  await page.keyboard.press(heat >= 6 ? 'End' : 'Home');
  const target = Number(heat);
  let now = Number(await rail.getAttribute('aria-valuenow'));
  while (now !== target) {
    await page.keyboard.press(now < target ? 'ArrowRight' : 'ArrowLeft');
    now = Number(await rail.getAttribute('aria-valuenow'));
  }
}

// Safeword gate (P0): nights that can deal level>=7 cards hold the first such
// deal until a safeword is set — journeys starting hot nights set one up front,
// exactly like a couple would in the safety rails.
async function setSafeword(page) {
  await page.locator('.rails-d summary').click();
  await page.getByTestId('safeword-input').fill('amber');
  await page.locator('.rails-d summary').click();
}

async function start(page, opts = {}) {
  await fresh(page, opts);
  // skipSafeword: below 661px height the safety rails are display:none by design unless a
  // safeword is required (heat >= 7); the 320x568 block starts at ceiling 6, so the rails
  // summary is hidden and no safeword is needed to deal at that ceiling.
  if (!opts.skipSafeword) await setSafeword(page);
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="dock"]'), null, { timeout: 10000 }).catch(() => {});
  const splash = page.getByTestId('begin');
  if (await splash.count()) await splash.click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
}

async function endNight(page) {
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  await finishToCelebration(page);
}

const timedCard = [{
  id: 'custom-timed', deck: 'custom', type: 'dare', level: 3,
  text: 'Hold their gaze and tell them one thing you love about tonight.',
  soften: 'Hold their hand and say one thing you appreciate.', timebox: 120,
  love: 'touch', author: 'a',
}];

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // Short-phone play surface: setup has its own 320x568 fit gate; this keeps the live night's
  // topbar and primary dock controls on-screen too. Every control keeps the 44px touch floor.
  await page.setViewportSize({ width: 320, height: 568 });
  await start(page, { skipSafeword: true });
  const shortPlay = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('.topbar button, .dock button')];
    // Effective hit box: a control with an absolutely-positioned pointer pseudo-element
    // (.econ-hint button::after, inset -14px -12px → 57x44) is judged by its real hit area,
    // the same way a checkbox is judged by its label.
    const hitBox = (el) => {
      const r = el.getBoundingClientRect();
      let x = r.x, y = r.y, right = r.right, bottom = r.bottom;
      const a = getComputedStyle(el, '::after');
      if (a && a.content !== 'none' && a.position === 'absolute') {
        const l = parseFloat(a.left), t = parseFloat(a.top), w = parseFloat(a.width), h = parseFloat(a.height);
        if ([l, t, w, h].every(Number.isFinite) && w > 0 && h > 0) {
          x = Math.min(x, r.x + l); y = Math.min(y, r.y + t);
          right = Math.max(right, r.x + l + w); bottom = Math.max(bottom, r.y + t + h);
        }
      }
      return { x, y, right, bottom, w: right - x, h: bottom - y };
    };
    const bad = controls.map((el) => {
      const r = hitBox(el);
      const name = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent.trim() || el.tagName;
      return { name, x: Math.round(r.x), right: Math.round(r.right), y: Math.round(r.y), bottom: Math.round(r.bottom), w: Math.round(r.w), h: Math.round(r.h) };
    }).filter((r) => r.x < 0 || r.right > innerWidth || r.y < 0 || r.bottom > innerHeight || r.w < 44 || r.h < 44);
    return { count: controls.length, bad };
  });
  check('320x568: every play control stays on screen at the 44px floor', shortPlay.bad.length === 0, JSON.stringify(shortPlay));
  await page.evaluate(() => localStorage.clear());
  await page.setViewportSize({ width: 390, height: 844 });

  // Consent + heat preflight.
  await fresh(page);
  check('edge defaults to 6', (await page.getByTestId('heat-matrix-track').getAttribute('aria-valuenow')) === '6');
  const counter = async () => (await page.getByTestId('eligible-count').textContent() || '').replace(/\s+/g, ' ');
  await page.waitForFunction(() => /600 cards in tonight's decks/.test(document.querySelector('[data-testid="eligible-count"]')?.textContent || ''), null, { timeout: 10000 }); // lazy decks settle (slice B) — same race e31ca27 fixed for the next check down
  check('eligible count is visible', /600 cards in tonight's decks/.test(await counter()));
  await page.waitForFunction((n) => new RegExp(`${n} total`).test(document.querySelector('[data-testid="eligible-count"]')?.textContent || ''), LIBRARY_TOTAL, { timeout: 10000 }); // lazy decks settle (slice B)
  check(`library total matches the decks on disk (${LIBRARY_TOTAL})`, new RegExp(`${LIBRARY_TOTAL} total`).test(await counter()));
  check('adult decks require consent', await page.getByTestId('start').isDisabled());
  check('disabled reason explains consent', /consent|18\+/i.test(await page.getByTestId('start-reason').textContent() || ''));
  await page.getByTestId('adult-consent').check();
  check('consent enables start', await page.getByTestId('start').isEnabled());
  await page.getByTestId('mode-inferno').click();
  check('mode change resets consent', await page.getByTestId('start').isDisabled());
  // Was "67 / 200": the 67 is what the ceiling exposes, the 200 was that deck's size, and together they
  // read like a library count. Deck sizes are still listed per deck, so the counter keeps the moving number.
  await page.waitForFunction(() => /67 cards in tonight's decks/.test(document.querySelector('[data-testid="eligible-count"]')?.textContent || ''), null, { timeout: 10000 }); // lazy deck settles after intent load (offline-prefetch slice removed mount loadAllDecks)
  check('Inferno ceiling 6 exposes 67 reachable', /67 cards in tonight's decks/.test(await counter()));
  {
    const rail2 = page.getByTestId('heat-matrix-track');
    await rail2.waitFor({ timeout: 8000 });
    await rail2.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
  }
  await page.waitForFunction(() => /200 cards in tonight's decks/.test(document.querySelector('[data-testid="eligible-count"]')?.textContent || ''), null, { timeout: 10000 }); // derived recompute after ceiling move settles on next flush
  check('Inferno ceiling 9 exposes all 200', /200 cards in tonight's decks/.test(await counter()));
  await page.getByTestId('adult-consent').check();
  await setSafeword(page);
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="dock"]'), null, { timeout: 10000 }).catch(() => {});
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.waitForSelector('[data-testid="dock"]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}'));
  check('night persists heat ceiling', saved.heatCeiling === 9, String(saved.heatCeiling));
  check('night persists adult consent', saved.adultConsent === true, String(saved.adultConsent));
  check('first card belongs to player one', await page.getByTestId('card').evaluate(el => el.classList.contains('p1')));
  await page.getByTestId('next').click();
  check('second card belongs to player two', await page.getByTestId('card').evaluate(el => el.classList.contains('p2')));

  // Legacy adult nights saved before the consent field must renew opt-in before resume.
  await page.evaluate(() => {
    const n = JSON.parse(localStorage.getItem('ember.night') || '{}');
    delete n.adultConsent;
    localStorage.setItem('ember.night', JSON.stringify(n));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByRole('button', { name: /resume/i }).click();
  check('legacy adult night requires renewed consent', await page.getByTestId('adult-consent').count() === 1 && await page.getByTestId('start').isDisabled());
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-wheel').click();
  check('legacy adult night cannot launch the wheel before renewed consent', await page.getByTestId('wheel-screen').count() === 0 && await page.getByTestId('start').isVisible());
  await page.getByTestId('adult-consent').check();
  await page.getByRole('button', { name: /resume/i }).click();
  await page.waitForSelector('[data-testid="dock"]');
  check('legacy adult night resumes after renewed consent', await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').adultConsent) === true);

  // Pause / resume / persisted card timer.
  await start(page, { mode: 'inferno', custom: timedCard });
  check('deterministic custom timed card is dealt', await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').cardId) === 'custom-timed');
  // N6 truth split (round-10 fix, 2027-01-01): the DOM .timer seconds are the LIVE
  // countdown truth; ember.night.timeRemaining is the PERSISTED copy, throttled to
  // every 10th tick (persistNight at seconds % 10 === 0). Reading persistence to
  // prove the countdown was the measurement bug behind the old 120->120 'resume'
  // failure: the countdown DID resume, the storage just hadn't crossed a multiple
  // of 10 inside the 8s wait window. The pause-boundary persist (togglePause) now
  // also anchors storage exactly at pause, so the reload pin is exact.
  const timerSecs = () => page.evaluate(() => {
    const el = document.querySelector('.timer[role="timer"]');
    const m = el && /([\d]+) seconds left/.test(el.getAttribute('aria-label') || '') ? Number(RegExp.$1) : null;
    return m;
  });
  await page.getByTestId('pause').click();
  const pausedAt = await timerSecs();
  const pausedStored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').timeRemaining);
  check('pause overlay is visible', await page.getByTestId('pause-overlay').isVisible());
  await page.waitForTimeout(2200); // KEPT ON PURPOSE: only real elapsed time can prove the paused timer does NOT decrement
  const stillPaused = await timerSecs();
  check('timer does not decrement while paused', pausedAt !== null && pausedAt === stillPaused, `${pausedAt} -> ${stillPaused}`);
  // N6 fix receipt: the pause boundary persists the exact remaining.
  check('pause persists the exact remaining (N6 boundary fix)', pausedStored !== undefined && pausedStored !== null && pausedAt !== null && Math.abs(pausedStored - pausedAt) <= 1, `stored=${pausedStored} dom=${pausedAt}`);
  await page.getByTestId('pause-resume').click();
  await page.waitForFunction((p) => {
    const el = document.querySelector('.timer[role="timer"]');
    if (!el) return false;
    const m = /([\d]+) seconds left/.exec(el.getAttribute('aria-label') || '');
    return m ? Number(m[1]) < p : false;
  }, pausedAt, { timeout: 8000 }).catch(() => {});
  const resumed = await timerSecs();
  const resumedStored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').timeRemaining);
  check('timer resumes after pause (DOM countdown continues, no reset)', resumed !== null && pausedAt !== null && resumed < pausedAt, `${pausedAt} -> ${resumed}`);
  check('resume persists within one throttle window (<=10s drift)', resumedStored !== null && resumed !== null && Math.abs(resumedStored - resumed) <= 10, `stored=${resumedStored} dom=${resumed}`);
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByRole('button', { name: /resume/i }).click();
  await page.waitForSelector('[data-testid="card"]');
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').timeRemaining);
  // restored must be <= the last DOM value seen pre-reload (within the 10s throttle + 1s grace)
  check('timer remaining survives reload (no extra time granted)', restored > 0 && resumed !== null && restored <= resumed + 10, `${resumed} -> ${restored}`);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check('hidden document auto-pauses', await page.getByTestId('pause-overlay').isVisible());

  // Consent-first power-ups.
  await page.evaluate(() => { localStorage.clear(); localStorage.removeItem('ember.focusCustom'); });
  await start(page, { mode: 'inferno' });
  await page.getByTestId('dock-more').click();
  await page.getByTestId('token').click();
  // 2026-12-30 (pi-main, #481): the confirm step (token -> token-confirm -> "Use request")
  // precedes the banner; the sheet closes and the banner shows only after confirming.
  await page.getByTestId('token-use').click();
  await page.getByTestId('command-banner').waitFor({ state: 'visible', timeout: 8000 });
  const banner = await page.getByTestId('command-banner').textContent() || '';
  check('request banner preserves skip/soften', /skip|soften/i.test(banner), banner);
  check('skip remains available during request', await page.getByTestId('skip').count() === 1);
  check('soften remains available during request', await page.locator('.dock .btn-ghost', { hasText: 'Soften' }).count() === 1);
  // W1 #473 non-blocking geometry pin at 360x568 (short two-row dock + undobar risk zone).
  await page.setViewportSize({ width: 360, height: 568 });
  await page.waitForTimeout(300);
  const geom = await page.evaluate(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; };
    const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const bannerEl = document.querySelector('[data-testid="command-banner"]');
    const b = bannerEl && rect(bannerEl);
    const targets = [
      ['skip', document.querySelector('[data-testid="skip"]')],
      ['soften', [...document.querySelectorAll('.dock .btn-ghost')].find((e) => /soften/i.test(e.textContent))],
      ['next', document.querySelector('[data-testid="next"]')],
      ['dock-more', document.querySelector('[data-testid="dock-more"]')],
    ];
    const hit = (el) => {
      const r = rect(el);
      const top = document.elementFromPoint(r.cx, r.cy);
      return top === el || el.contains(top);
    };
    const undobar = document.querySelector('[data-testid="swipe-undo"], .undobar');
    return {
      banner: b,
      bannerHeight: b?.h,
      pointerEvents: bannerEl ? getComputedStyle(bannerEl).pointerEvents : null,
      targets: targets.map(([name, el]) => ({ name, exists: !!el, hit: !!el && hit(el), overlap: el && b ? overlap(b, rect(el)) : 0 })),
      undobarOverlap: undobar && b ? overlap(b, rect(undobar)) : 0,
    };
  });
  check('command banner is a slim <=40px line', geom.bannerHeight > 0 && geom.bannerHeight <= 40, `height=${geom.bannerHeight}`);
  check('command banner never intercepts pointers', geom.pointerEvents === 'none', geom.pointerEvents);
  check('command banner hit-test: skip/soften/next/dock-more all resolve to themselves',
    geom.targets.every((t) => t.exists && t.hit), JSON.stringify(geom.targets.map((t) => [t.name, t.hit])));
  check('command banner has zero overlap with skip/soften/next/dock-more',
    geom.targets.every((t) => t.overlap === 0), JSON.stringify(geom.targets.map((t) => [t.name, t.overlap])));
  check('command banner has zero overlap with the undobar', geom.undobarOverlap === 0, `overlap=${geom.undobarOverlap}`);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByTestId('next').click();
  await page.getByTestId('release').click();
  check('release copy is mutual', /Choose our last move/i.test(await page.getByTestId('release-pop').textContent() || ''));
  // Modal-trap contract (e6cc924): opening the popover inerts everything outside
  // the dock — including the star itself (probe 2027-01-01: .topbar inert=true,
  // elementFromPoint at the star center = stage). Tap-star-to-close is retired;
  // the modal's own Close button is the close affordance.
  await page.getByTestId('release-close').click();
  await endNight(page);
  check('finale uses request language', /request token/i.test(await page.getByTestId('token-finale').textContent() || ''));

  // Privacy export/import/delete.
  await start(page, { mode: 'chill' });
  await endNight(page);
  await page.getByRole('button', { name: /change the mode/i }).click();
  await page.evaluate((card) => {
    localStorage.setItem('ember.seeds', JSON.stringify([{ who: 'a', wish: 'More walks', boundary: '' }]));
    localStorage.setItem('ember.custom', JSON.stringify(card));
    localStorage.setItem('ember.muted', '1');
    localStorage.setItem('ember.secure', '1');
    localStorage.setItem('ember.night', JSON.stringify({ mode: 'chill', decks: ['spark'], cardId: 'spark-001', count: 1, skips: 6, seen: ['spark-001'], loveCounts: {}, drawIndex: 1, lastBombIndex: -99, safeword: '', landing: false, tokens: { a: 3, b: 3 }, turn: 'a' }));
  }, timedCard);
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-lead').waitFor({ state: 'visible', timeout: 8000 });
  // W1 #473 alignment (2026-12-30, pi-main): the product's documented contract (Audit #8/
  // design #9, Privacy.svelte) is diagnostics PRESENT behind a collapsed disclosure so the
  // trust screen reads in human words first; the raw-key inventory stays hidden until opened
  // (privacy-center enforces the same standard). Assert collapsed + hidden-until-opened.
  const diag = page.getByTestId('privacy-diagnostics');
  check('privacy diagnostics starts collapsed', (await diag.count()) === 1 && (await diag.evaluate((d) => d.open === false)));
  check('diagnostics inventory hidden until opened', (await page.getByTestId('privacy-inventory').isVisible().catch(() => false)) === false);
  check('no storage warning on a healthy store', (await page.getByTestId('privacy-storage-warning').count()) === 0);
  const leaves = await page.evaluate(() => {
    const h = [...document.querySelectorAll('[data-testid="privacy-screen"] h2')].find((e) => /What leaves this phone/i.test(e.textContent));
    return h?.nextElementSibling?.textContent || '';
  });
  check('human words: no browser/local-storage jargon in "What leaves this phone"',
    leaves.length > 0 && !/local storage|browser|encrypted at rest/i.test(leaves), leaves.slice(0, 200));
    // N-sweep privacy copy audit (2027-01-01): the two-phone exception is only
  // named when a room server is actually configured (roomsCopy); without one
  // the copy must not over-promise.
  const roomsCopy = (await page.getByTestId('privacy-rooms-copy').textContent().catch(() => '')) || '';
  check('human words: names the two-phone exception only when a room server is configured',
    roomsCopy.includes('Two-phone rooms live on the room server') ? /two-phone room/i.test(leaves) : !/two-phone room/i.test(leaves),
    JSON.stringify({ roomsCopy: roomsCopy.slice(0, 80), leaves: leaves.slice(0, 120) }));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('privacy-export').click()]);
  const exportPath = await download.path();
  const exported = JSON.parse(readFileSync(exportPath, 'utf8'));
  check('export contains all private stores', ['ember.v1', 'ember.night', 'ember.custom', 'ember.seeds', 'ember.muted', 'ember.secure'].every(k => k in exported.data), Object.keys(exported.data || {}).join(','));
  check('screenshot protection control is present', await page.getByTestId('privacy-secure').isChecked());
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('ember.v1') || '{}');
    p.names = { a: 'Wrong', b: 'Wrong' };
    localStorage.setItem('ember.v1', JSON.stringify(p));
  });
  await page.getByTestId('privacy-import').setInputFiles(exportPath);
  // Import is staged, not executed: nothing writes until the user confirms the
  // diff summary, so the restored names only arrive after this click.
  await page.getByTestId('privacy-import-diff').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('privacy-import-confirm').click();
  await page.waitForFunction(() => { const n = JSON.parse(localStorage.getItem('ember.v1') || '{}').names; return !!n && n.a === 'Fred' && n.b === 'Christen'; }, null, { timeout: 8000 });
  const restoredNames = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').names);
  check('import restores private data', restoredNames.a === 'Fred' && restoredNames.b === 'Christen', JSON.stringify(restoredNames));
  check('import preserves raw scalar stores', await page.evaluate(() => localStorage.getItem('ember.muted') === '1' && localStorage.getItem('ember.secure') === '1'));
  // N-sweep (2027-01-01): the import confirm re-homes the app (restored night
  // present), so re-open the Privacy screen before the delete steps.
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  await page.getByTestId('privacy-delete').click();
  // next-50 A3: the armed state names the full scope, its irreversibility, and the export-first way back
  const armedText = await page.locator('.danger').textContent() || '';
  check('delete arm names custom cards', /custom cards?/i.test(armedText), armedText.trim().slice(0, 120));
  check('delete arm says it cannot be undone', /can('t|not) be undone|cannot be undone/i.test(armedText), armedText.trim().slice(0, 120));
  check('delete arm points at Export first', /export/i.test(armedText), armedText.trim().slice(0, 120));
  await page.getByTestId('privacy-delete-confirm').click();
  await page.getByTestId('privacy-delete').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  // Post-delete the app may immediately re-create EMPTY defaults (fresh identity/book);
  // the privacy guarantee is content, not key-count: no nights, names, rooms or counters survive.
  check('delete-all clears every Ember store', await page.evaluate(() => {
    const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
    const v1 = get('ember.v1'); const id = get('ember.identity.v1'); const ct = get('ember.counters');
    const v1Empty = !v1 || (!Array.isArray(v1.nights) || v1.nights.length === 0);
    const idEmpty = !id || (!Array.isArray(id.rooms) || id.rooms.length === 0);
    const ctZero = !ct || (ct.nightsStarted === 0 && ct.lastCardReached === 0); // coachSeen may legitimately re-bump to 1 on remount
    return v1Empty && idEmpty && ctZero;
  }));
  // Delete-all wipes ember.age.v1 too: the AgeGate legitimately owns the view
  // until reconfirmed (restoreData re-homes to setup behind it, round-10 fix),
  // so the privacy screen — and its close button — may be gone. Re-home through
  // whichever surface actually exists.
  if (await page.getByTestId('privacy-screen').count()) {
    await page.getByTestId('privacy-close').click();
  } else if (await page.getByTestId('age-gate-confirm').count()) {
    await page.getByTestId('age-gate-confirm').click();
  }
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.getByTestId('mode-chill').click();
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-wheel').click();
  await page.getByTestId('wheel-screen').waitFor({ state: 'visible', timeout: 10000 }); // lazy chunk (bundle A-slice)
  check('delete-all also clears the in-memory live night', await page.getByTestId('wheel-screen').count() === 1 && await page.locator('[data-segment="H11"]').count() === 0 && await page.locator('[data-segment="H14"]').count() === 0);
  await page.getByTestId('wheel-exit').click();
  const manifest = readFileSync(ROOT + 'android/app/src/main/AndroidManifest.xml', 'utf8');
  check('Android backup is disabled', /android:allowBackup=\"false\"/.test(manifest));
  const activity = readFileSync(ROOT + 'android/app/src/main/java/com/fredcouples/ember/MainActivity.java', 'utf8');
  check('Android screenshot protection is available', /FLAG_SECURE/.test(activity) && /EmberPrivacy/.test(activity) && /setSecure/.test(activity));

  // Wheel boundaries and promises.
  await page.evaluate(() => { localStorage.clear(); });
  await start(page, { mode: 'chill' });
  const chillNight = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}'));
  check('Chill start persists the selected non-adult decks', chillNight.mode === 'chill' && chillNight.decks.join(',') === 'spark,closer', JSON.stringify({ mode: chillNight.mode, decks: chillNight.decks }));
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-wheel').click();
  await page.waitForSelector('[data-testid="wheel-screen"]');
  check('Chill wheel excludes H02', await page.locator('[data-segment=\"H02\"]').count() === 0);
  await page.getByTestId('wheel-exit').click();

  await page.evaluate(() => { localStorage.clear(); });
  await start(page, { mode: 'inferno', custom: timedCard });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first: reload with no completed night
  await page.getByRole('button', { name: /resume/i }).click();
  await page.waitForSelector('[data-testid="dock"]');
  await page.evaluate(() => { Math.random = () => 0.70; });
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-wheel').click();
  await page.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 10000 });
  check('deterministic wheel lands H07', /Soften Only/i.test(await page.getByTestId('wheel-landed').textContent() || ''));
  await page.getByTestId('wheel-accept').click();
  await page.getByTestId('next').click();
  check('H07 softens the next card once', await page.getByTestId('card').evaluate(el => el.classList.contains('soft')));
  await page.getByTestId('next').click();
  check('H07 does not soften the following card', !(await page.getByTestId('card').evaluate(el => el.classList.contains('soft'))));

  await page.evaluate(() => { Math.random = () => 0.99; });
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-wheel').click();
  await page.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 10000 });
  check('deterministic wheel lands H14', /End the Night/i.test(await page.getByTestId('wheel-landed').textContent() || ''));
  await page.getByTestId('wheel-accept').click();
  check('H14 asks before ending', await page.getByTestId('wheel-end-confirm').isVisible());
  await page.getByTestId('wheel-end-no').click();
  check('cancel keeps the wheel open', await page.getByTestId('wheel-screen').count() === 1);
  await page.getByTestId('wheel-accept').click();
  await page.getByTestId('wheel-end-yes').click();
  await finishToCelebration(page);

  // Inclusive celebration totals.
  await page.evaluate(() => { localStorage.clear(); });
  await start(page, { mode: 'chill', nights: [
    { date: '2026-11-20', cards: 12, mode: 'chill' },
    { date: '2026-11-21', cards: 18, mode: 'chill' },
  ] });
  await endNight(page);
  const expectedTotal = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').nights.reduce((s, n) => s + n.cards, 0));
  check('all-time total equals inclusive history', await page.getByTestId('total-cards').textContent() === String(expectedTotal), `expected ${expectedTotal}`);
  const expectedAvg = Math.round(expectedTotal / await page.evaluate(() => JSON.parse(localStorage.getItem('ember.v1') || '{}').nights.length));
  check('average uses inclusive history', await page.getByTestId('average-cards').textContent() === String(expectedAvg), `expected ${expectedAvg}`);
  check('zero console/page errors', errors.length === 0, errors[0] || '');

  await browser.close();
  console.log(failures ? `\nCONSENT RELEASE FAIL (${failures})` : '\nCONSENT RELEASE PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('journey error:', e.message); process.exit(2); });
