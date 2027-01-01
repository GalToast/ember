// The naughty wheel: a spin lands the segment the reducer picked, the segment under
// the pointer IS the segment that takes effect, and the promise on screen is kept.
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
import { finishToCelebration } from './lib/closing.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_ROOT || process.cwd()) + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
};

// Wedges are WEIGHTED (wedge width = odds share), so the pointer check must
// walk cumulative legend shares — the old equal-step math (360/n) plus the
// unstripped ' · NN%' suffix made this check fail on every spin regardless
// of where the wheel landed (found grade-misc 2026-12-31).
function segmentUnderPointer(visual) {
  const entries = visual.legend.map((entry) => {
    const m = entry.match(/^(.*) · (\d+)%$/);
    return { label: m ? m[1] : entry, share: m ? Number(m[2]) : 0 };
  });
  const total = entries.reduce((sum, e) => sum + e.share, 0) || 1;
  const bisector = (((-visual.rot % 360) + 360) % 360);
  let start = 0;
  for (let i = 0; i < entries.length; i++) {
    const end = start + (entries[i].share / total) * 360;
    if (bisector >= start && bisector < end) return { idx: i, label: entries[i].label, bisector };
    start = end;
  }
  return { idx: entries.length - 1, label: entries.at(-1)?.label, bisector };
}

// Segment outcome expectations (derived from WHEEL_PROMISE and reducer behavior)
// Card segments: deal a NEW card → play screen with card text + dock
// Move segments returning to night (H05,H06,H07,H10): existing card stays → play screen with card text + dock
// Move-pick segments (H08,H09): deal NEW card after pick → play screen with card text + dock
// H11 (pass-phone): private screen (no play card, no dock)
// H14 (end-night): celebration screen (no play card, no dock)
const SEGMENT_OUTCOME = {
  // Card segments: produce a visible card, night continues with dock
  H01: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'a card from tonight\'s decks' },
  H02: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'a card from the after-dark decks' },
  H03: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'a truth, a dare, or a challenge' },
  H04: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'a dare or a challenge' },
  H12: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'a surprise — anything but what came last' },
  H13: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the hottest card still in tonight\'s pool' },
  // Move segments returning to night with dock (existing card remains visible)
  H05: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the night switches to a different set of decks' },
  H06: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the night deals from the hot decks from now on' },
  H07: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the next card shows its softened version' },
  H10: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the turn swaps hands' },
  // Move segments with picker then card
  H08: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'you pick the kind of card' },
  H09: { type: 'play-screen', hasCardText: true, hasDock: true, desc: 'the other player picks the kind of card' },
  // Move segments with distinct screens
  H11: { type: 'private-screen', hasCardText: false, hasDock: false, hasPrivateScreen: true, desc: 'the phone changes hands for a private card' },
  H14: { type: 'celebration-screen', hasCardText: false, hasDock: false, hasCelebrationScreen: true, desc: 'the night ends, warm' },
};

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md)
      md.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      };
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.getByTestId('name-a').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  // Explicit Mixup tap: first load now preselected the non-adult subset only
  // (audit 2026-12-14 #4); the wheel's full segment set needs adult consent.
  await page.getByTestId('mode-mixup').click();
  await page.getByTestId('adult-consent').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 8000 }).catch(() => {});
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

  // ---- Test 1: the hub offers the wheel ------------------------------------
  console.log('\n--- Test 1: the hub offers the wheel ---');
  await (await dockOpen(page, 'games-open')).click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  check('the wheel is in the hub', (await page.getByTestId('games-wheel').count()) === 1);

  // ---- Test 2: the spin happens --------------------------------------------
  console.log('\n--- Test 2: the spin happens ---');
  await page.getByTestId('games-wheel').click();
  await page.waitForSelector('[data-testid="wheel-screen"]', { state: 'visible', timeout: 10000 });
  check('the wheel screen opened', (await page.getByTestId('wheel-screen').count()) === 1);
  const wedges = await page.locator('.wheel-disc path[data-segment]').count();
  check('the wheel has segments', wedges >= 12 && wedges <= 14, `${wedges} segments`);
  const spinning = await page.getByTestId('wheel-spinning').count();
  check('the wheel says it is spinning', spinning === 1);

  await page.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 15000 });
  const landed = (await page.getByTestId('wheel-landed').textContent()) || '';
  check('a segment landed', landed.trim().length > 0, landed.trim());

  // ---- Test 3: THE HONESTY CHECK — the segment under the pointer is the one
  // that takes effect. A wheel that stops somewhere else is a lying wheel.
  console.log('\n--- Test 3: the pointer is on the segment that takes effect ---');
  const visual = await page.evaluate(() => {
    const disc = document.querySelector('.wheel-disc');
    const m = new DOMMatrixReadOnly(getComputedStyle(disc).transform);
    let rot = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    if (rot < 0) rot += 360;
    const ids = [...document.querySelectorAll('.wheel-disc path[data-segment]')].map((p) =>
      p.getAttribute('data-segment'),
    );
    const labels = [...document.querySelectorAll('.wheel-disc text')].map((t) => t.textContent.trim());
    const legend = [...document.querySelectorAll('.wheel-legend li')].map((li) => li.textContent.trim().replace(/^\d+ · /, ''));
    return { rot, ids, labels, legend };
  });
  // the pointer is at the top (0 degrees clockwise); a wedge whose UNROTATED bisector
  // is at B sits under it once the disc has turned R, when B + R = 0 (mod 360).
  const { idx, label: underPointer, bisector } = segmentUnderPointer(visual);
  check(
    'the segment under the pointer is the one that landed',
    underPointer === landed.trim(),
    `pointer="${underPointer}" landed="${landed.trim()}" rot=${visual.rot.toFixed(1)}`,
  );

  // ---- Test 4: the wheel says what it will do ------------------------------
  console.log('\n--- Test 4: the promise is on screen ---');
  const promise = (await page.getByTestId('wheel-promise').textContent()) || '';
  check('the promise is shown', promise.trim().length > 0, promise.trim().slice(0, 60));

  // ---- Test 5: taking it does something ------------------------------------
  console.log('\n--- Test 5: taking it does something ---');
  const segmentId = visual.ids[idx];
  const expected = SEGMENT_OUTCOME[segmentId];
  check('the accept button is there', (await page.getByTestId('wheel-accept').count()) === 1);
  // U2 (revised grade 2026-12-31): landed actions must read as ONE group
  // (device proof 2026-12-16: Done orphaned bottom-right) — but four in one
  // row clipped 'Skip (3 rerol…' / 'Soften next'. Layout now: Take it spans
  // row one, Skip/Soften/Done share row two. Assert that grouping, that no
  // button label is clipped, and no legend entry is truncated.
  {
    const boxes = await page.evaluate(() => {
      const ids = ['wheel-accept', 'wheel-skip', 'wheel-soften', 'wheel-exit'];
      return ids.map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return { id, missing: true };
        const r = el.getBoundingClientRect();
        return { id, top: r.top, bottom: r.bottom, inActions: !!el.closest('.wheel-actions'), clipped: el.scrollWidth > el.clientWidth + 1 };
      });
    });
    const byId = Object.fromEntries(boxes.map((b) => [b.id, b]));
    const secondary = ['wheel-skip', 'wheel-soften', 'wheel-exit'].map((id) => byId[id]);
    const grouped = boxes.length === 4 && boxes.every((b) => b.inActions)
      && secondary.every((b) => Math.abs(b.top - secondary[0].top) < 8)
      && byId['wheel-accept'].bottom <= secondary[0].top + 8;
    check('landed actions grouped (Take it row, then Skip/Soften/Done)', grouped, JSON.stringify(boxes));
    check('no wheel action label clipped', boxes.every((b) => !b.clipped), JSON.stringify(boxes));
    const legendClipped = await page.evaluate(() =>
      [...document.querySelectorAll('.wheel-legend li')].filter((li) => li.scrollWidth > li.clientWidth + 1).map((li) => li.textContent.trim()));
    check('no wheel legend entry truncated', legendClipped.length === 0, legendClipped.join(' | '));
  }
  check('segment has known outcome contract', !!expected, `segment=${segmentId}`);
  
  await page.getByTestId('wheel-accept').click();
  
  // For H08/H09 (wildcard/your-call), a picker appears before the card is dealt
  if (segmentId === 'H08' || segmentId === 'H09') {
    await page.waitForSelector('[data-testid="wheel-pick"]', { state: 'visible', timeout: 5000 });
    check('wheel pick screen shown for wildcard/your-call', (await page.getByTestId('wheel-pick').count()) === 1);
    // Pick 'truth' as a valid type (always available in the pool)
    await page.getByTestId('wheel-pick-truth').click();
  }
  if (segmentId === 'H14') {
    await page.waitForSelector('[data-testid="wheel-end-confirm"]', { state: 'visible', timeout: 5000 });
    check('end-night outcome asks for confirmation', (await page.getByTestId('wheel-end-confirm').count()) === 1);
    await page.getByTestId('wheel-end-yes').click();
    await finishToCelebration(page).catch(() => {});
  }
  
  // The wheel screen must close for all segments
  await page.waitForSelector('[data-testid="wheel-screen"]', { state: 'detached', timeout: 15000 });
  check('the wheel closed on accept', (await page.getByTestId('wheel-screen').count()) === 0);
  
  // Segment-aware outcome verification
  const cardText = await page.locator('.card .text').first().textContent().catch(() => null);
  const cardDealt = (cardText || '').trim().length > 0;
  const nightStill = (await page.getByTestId('dock').count()) === 1;
  const privateScreen = (await page.getByTestId('private-card').count()) === 1;
  const handoffScreen = (await page.getByTestId('handoff').count()) === 1;
  const celebrationScreen = (await page.getByTestId('celebration').count()) === 1;
  
  let outcomeOk = false;
  let outcomeDetail = '';
  
  if (expected.type === 'play-screen') {
    outcomeOk = cardDealt && nightStill;
    outcomeDetail = `card=${cardDealt} dock=${nightStill} (expected: play screen with card + dock)`;
  } else if (expected.type === 'private-screen') {
    outcomeOk = privateScreen || handoffScreen;
    outcomeDetail = `private=${privateScreen} handoff=${handoffScreen} (expected: private or handoff screen)`;
  } else if (expected.type === 'celebration-screen') {
    outcomeOk = celebrationScreen;
    outcomeDetail = `celebration=${celebrationScreen} (expected: celebration screen)`;
  }
  
  check(
    `the landing produced the correct outcome for ${segmentId} (${expected.desc})`,
    outcomeOk,
    `segment=${segmentId} ${outcomeDetail}`,
  );

  // ---- Test 6: zero errors -------------------------------------------------
  console.log('\n--- Test 6: zero errors ---');
  check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');

  // ---- Test 7: reduced motion lands instantly, AND lands correctly ---------
  console.log('\n--- Test 7: reduced motion lands instantly ---');
  const rmCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const rm = await rmCtx.newPage();
  rm.on('pageerror', (e) => errors.push('pageerror(reduced): ' + e.message));
  rm.on('console', (m) => {
    if (m.type() === 'error') errors.push('console(reduced): ' + m.text());
  });
  await rm.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md)
      md.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      };
  });
  await rm.goto(BASE, { waitUntil: 'networkidle' });
  await rm.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await rm.reload({ waitUntil: 'networkidle' });
  await rm.getByTestId('name-a').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  await stepThroughSplash(rm); // splash-first boot
  await rm.getByTestId('name-a').fill('Fred');
  await rm.getByTestId('name-b').fill('Christen');
  await acceptAdultConsent(rm);
  await rm.getByTestId('start').click();
  await rm.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 8000 }).catch(() => {});
  await stepThroughSplash(rm);
  await rm.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
  await (await dockOpen(rm, 'games-open')).click();
  await rm.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  const t0 = Date.now();
  await rm.getByTestId('games-wheel').click();
  await rm.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 6000 });
  const elapsed = Date.now() - t0;
  check('reduced motion lands without the 3s spin', elapsed < 2500, `${elapsed}ms`);
  const rmLanded = ((await rm.getByTestId('wheel-landed').textContent()) || '').trim();
  const rmVisual = await rm.evaluate(() => {
    const disc = document.querySelector('.wheel-disc');
    const m = new DOMMatrixReadOnly(getComputedStyle(disc).transform);
    let rot = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    if (rot < 0) rot += 360;
    const ids = [...document.querySelectorAll('.wheel-disc path[data-segment]')].map((p) =>
      p.getAttribute('data-segment'),
    );
    const labels = [...document.querySelectorAll('.wheel-disc text')].map((t) => t.textContent.trim());
    const legend = [...document.querySelectorAll('.wheel-legend li')].map((li) => li.textContent.trim().replace(/^\d+ · /, ''));
    return { rot, ids, labels, legend };
  });
  const { label: rmUnder } = segmentUnderPointer(rmVisual);
  check(
    'reduced motion still lands on the segment that takes effect',
    rmUnder === rmLanded,
    `pointer="${rmUnder}" landed="${rmLanded}"`,
  );
  await rmCtx.close();

  // ---- landscape geometry (device proof 2026-12-16: wheel top-cropped) ----
  // The disc must sit fully inside the viewport in a short landscape frame:
  // height-capped by vh (not just vw) and the column must not clip its top.
  {
    const lsCtx = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const ls = await lsCtx.newPage();
    await ls.goto(BASE, { waitUntil: 'networkidle' });
    await stepThroughSplash(ls);
    await ls.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await ls.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(ls);
    await ls.getByTestId("name-a").waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    await ls.getByTestId('name-a').fill('Fred');
    await ls.getByTestId('name-b').fill('Christen');
    await ls.getByTestId('mode-mixup').click();
    await ls.getByTestId("adult-consent").waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    await acceptAdultConsent(ls);
    await ls.getByTestId('start').click();
    await ls.waitForSelector('[data-testid="dock"]', { state: "visible", timeout: 8000 }).catch(() => {});
    await stepThroughSplash(ls);
    await ls.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
    await (await dockOpen(ls, 'games-open')).click();
    await ls.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 }).catch(() => {});
    await ls.getByTestId('games-wheel').click().catch(() => {});
    await ls.waitForSelector('[data-testid="wheel-screen"]', { state: 'visible', timeout: 10000 }).catch(() => {});
    const geo = await ls.evaluate(() => {
      const disc = document.querySelector('.wheel');
      const scr = document.querySelector('[data-testid="wheel-screen"]');
      if (!disc || !scr) return null;
      const r = disc.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, vh: window.innerHeight, vw: window.innerWidth };
    });
    check('landscape: wheel disc exists', !!geo, JSON.stringify(geo));
    if (geo) {
      check('landscape: disc fully inside viewport (no top crop)', geo.top >= 0 && geo.bottom <= geo.vh + 1, `top=${geo.top} bottom=${geo.bottom} vh=${geo.vh}`);
      check('landscape: disc is square (aspect preserved)', Math.abs(geo.width - geo.height) <= 2, `${geo.width}x${geo.height}`);
    }
    await lsCtx.close();
  }

  await browser.close();
  console.log(`\n${fail ? `${fail} JOURNEY FAILS` : 'ALL JOURNEY TESTS PASS'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('journey error:', e.message);
  process.exit(2);
});
