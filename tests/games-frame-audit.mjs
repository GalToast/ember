/**
 * Ember games-frame audit — geometric + focus + signature evidence for the games slice
 * (GamesHub / Shoot / Closer / Wheel), on the two contract viewports:
 *
 *     360x780   (small phone, the one that clips)    1280x720   (desktop / TV-ish)
 *
 * Run: BASE=http://127.0.0.1:4173 node tests/games-frame-audit.mjs
 * Writes screenshots to tmp/games-frame-captures/ and a machine-readable summary to
 * tmp/games-frame-audit.json. Exit 1 if a HARD defect is found (clipped/overlapped
 * primary control, page-level horizontal scroll, or invisible focus ring).
 *
 * What it measures, and WHY it measures it this way:
 *  - `clipped`  an element whose box crosses an ancestor's clip box (overflow hidden/clip)
 *               and that ancestor does not scroll on that axis. A box simply below the
 *               fold inside a scrolling container is NOT clipped — it is reachable, and
 *               calling that a defect would make the whole hub unfixable.
 *  - `offscreen`  a box wholly outside the viewport horizontally (page-level hscroll).
 *  - `overlap`  two unrelated visible blocks whose rects intersect by more than 2px in
 *               both axes. Ancestor/descendant pairs are skipped: they always intersect.
 *  - `focus`    Tab to every control and read the computed outline; a ring that is
 *               `none`/0px wide on :focus-visible is a keyboard defect.
 */

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { passAgeGate } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = process.env.OUT || 'tmp/games-frame-captures';
const JSON_OUT = process.env.JSON_OUT || 'tmp/games-frame-audit.json';
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: '360x780', width: 360, height: 780 },
  { name: '1280x720', width: 1280, height: 720 },
];

/** Runs in the page. Returns the defect list for the current screen. */
function auditInPage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const problems = [];

  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };

  const desc = (el) => {
    const id = el.getAttribute('data-testid');
    const cls = (el.className && typeof el.className === 'string')
      ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
      : '';
    return (el.tagName.toLowerCase() + cls + (id ? `[${id}]` : '')).slice(0, 64);
  };

  // 1. page-level horizontal scroll: the classic mobile clip
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) {
    problems.push({ kind: 'page-hscroll', detail: `scrollWidth ${de.scrollWidth} > clientWidth ${de.clientWidth}` });
  }
  if (document.body.scrollWidth > document.body.clientWidth + 1) {
    problems.push({ kind: 'body-hscroll', detail: `scrollWidth ${document.body.scrollWidth} > clientWidth ${document.body.clientWidth}` });
  }

  const scroller = (el) => {
    const cs = getComputedStyle(el);
    return /(auto|scroll)/.test(cs.overflowY + cs.overflowX);
  };

  /** the first ancestor that clips this element, if it actually cuts its box */
  function clippedBy(el) {
    const r = el.getBoundingClientRect();
    let a = el.parentElement;
    while (a && a !== document.documentElement) {
      const cs = getComputedStyle(a);
      const oyc = cs.overflowY !== 'visible';
      const oxc = cs.overflowX !== 'visible';
      if (oyc || oxc) {
        const ar = a.getBoundingClientRect();
        const scrolls = scroller(a);
        const cutX = oxc && (r.left < ar.left - 1 || r.right > ar.right + 1);
        const cutY = oyc && (r.top < ar.top - 1 || r.bottom > ar.bottom + 1);
        // A scroller that can scroll toward the overflow makes the content reachable:
        // everything above it is irrelevant, so the walk stops here.
        const reachableX = scrolls && a.scrollWidth > a.clientWidth + 1;
        const reachableY = scrolls && a.scrollHeight > a.clientHeight + 1;
        const stillCutX = cutX && !reachableX;
        const stillCutY = cutY && !reachableY;
        if (stillCutX || stillCutY) {
          return { ancestor: desc(a), cutX: stillCutX, cutY: stillCutY, scrolls };
        }
        if (scrolls && (reachableX || reachableY)) return null;
      }
      a = a.parentElement;
    }
    return null;
  }

  const SEL = 'button, h1, h2, h3, p, .timer, .prompt, .wheel, .shot-counter, .closer-card, .hub-head, .tile, .chip, .ethread';
  const blocks = [...document.querySelectorAll(SEL)].filter(visible);
  // Randomized game pieces (shoot targets) are laid out by src/lib/shoot.ts, which is
  // outside this slice's file boundary: their overlaps are reported ADVISORY, so the
  // chrome verdict stays honest about what this slice can actually fix.
  const advisories = [];
  const isPiece = (el) => el.classList.contains('shoot-target');

  // 2. clipping / offscreen
  for (const el of blocks) {
    const clip = clippedBy(el);
    if (clip) {
      problems.push({ kind: 'clipped', el: desc(el), detail: `by ${clip.ancestor} (x:${clip.cutX} y:${clip.cutY} scroll:${clip.scrolls})`, text: (el.textContent || '').trim().slice(0, 40) });
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.right < -1 || r.left > vw + 1) {
      problems.push({ kind: 'offscreen', el: desc(el), detail: `x ${Math.round(r.left)}..${Math.round(r.right)} vs vw ${vw}`, text: (el.textContent || '').trim().slice(0, 40) });
    }
  }

  // 3. overlap between unrelated visible blocks. A rect that is clipped away by a
  // scrolling ancestor (e.g. a hub tile below the scrollport) is not visible and
  // cannot overlap anything on screen, so compare only the visible part.
  function visibleRect(el) {
    const r = el.getBoundingClientRect();
    const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    let a = el.parentElement;
    while (a && a !== document.documentElement) {
      const cs = getComputedStyle(a);
      const clipX = cs.overflowX !== 'visible';
      const clipY = cs.overflowY !== 'visible';
      if (clipX || clipY) {
        const ar = a.getBoundingClientRect();
        if (clipX) {
          box.left = Math.max(box.left, ar.left);
          box.right = Math.min(box.right, ar.right);
        }
        if (clipY) {
          box.top = Math.max(box.top, ar.top);
          box.bottom = Math.min(box.bottom, ar.bottom);
        }
        if (box.right - box.left <= 1 || box.bottom - box.top <= 1) return null;
      }
      a = a.parentElement;
    }
    return box;
  }
  const overlapTargets = blocks.filter((el) => {
    const tag = el.tagName;
    const cs = getComputedStyle(el);
    // containers are judged by their children; only leaf-ish blocks here
    const hasBlockChild = [...el.children].some((c) => c.getBoundingClientRect().height > 20);
    if (hasBlockChild && cs.display !== 'flex') return false;
    if (el.classList.contains('ethread')) return false; // decorative, sits behind type by design
    return tag === 'BUTTON' || tag === 'P' || /^H[123]$/.test(tag) || el.classList.contains('timer');
  });
  for (let i = 0; i < overlapTargets.length; i++) {
    for (let j = i + 1; j < overlapTargets.length; j++) {
      const a = overlapTargets[i];
      const b = overlapTargets[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = visibleRect(a);
      const rb = visibleRect(b);
      if (!ra || !rb) continue;
      const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ix > 2 && iy > 2) {
        const rec = { kind: 'overlap', el: `${desc(a)} × ${desc(b)}`, detail: `${Math.round(ix)}x${Math.round(iy)}px`, text: ((a.textContent || '') + ' / ' + (b.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 48) };
        (isPiece(a) && isPiece(b) ? advisories : problems).push(rec);
      }
    }
  }

  // 4. squeeze checks: a button you cannot comfortably hit, or text cut inside its box
  for (const el of blocks) {
    if (el.tagName === 'BUTTON') {
      const r = el.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) {
        problems.push({ kind: 'small-target', el: desc(el), detail: `${Math.round(r.width)}x${Math.round(r.height)}` });
      }
    }
    const cs = getComputedStyle(el);
    const hidden = /(hidden|clip)/.test(cs.overflowX + cs.overflowY);
    if (hidden && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)) {
      problems.push({ kind: 'text-truncated', el: desc(el), detail: `scroll ${el.scrollWidth}x${el.scrollHeight} vs client ${el.clientWidth}x${el.clientHeight}`, text: (el.textContent || '').trim().slice(0, 40) });
    }
  }

  return {
    vw,
    vh,
    problems,
    advisories,
    surfaces: [...document.querySelectorAll('.hub, .hub-scroll, .shoot-screen, .wheel-screen, .closer, .closer-card, .wheel, .ethread')].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        el: desc(el),
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        scrollH: el.scrollHeight,
        clientH: el.clientHeight,
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        overflowsY: el.scrollHeight > el.clientHeight + 2,
        overflowsX: el.scrollWidth > el.clientWidth + 2,
      };
    }),
  };
}

function report(tag, res, hard) {
  for (const p of res.problems) {
    console.log(`  ${p.kind.toUpperCase().padEnd(10)} ${tag}: ${p.el} — ${p.detail}${p.text ? ` "${p.text}"` : ''}`);
    hard.push({ surface: tag, ...p });
  }
  for (const a of res.advisories || []) {
    console.log(`  ADVISORY   ${tag}: ${a.el} — ${a.detail} (generated by src/lib/shoot.ts, outside this slice)`);
  }
  for (const s of res.surfaces || []) {
    console.log(`  geom       ${tag}: ${s.el} box=${s.box.join(',')} client=${s.clientW}x${s.clientH} scroll=${s.scrollW}x${s.scrollH}${s.overflowsY ? ' OVERFLOW-Y' : ''}${s.overflowsX ? ' OVERFLOW-X' : ''}`);
  }
}

/** Tab through the surface and verify a visible focus ring on the first 8 stops. */
async function auditFocus(page, tag, hard) {
  const stops = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        el: (el.getAttribute('data-testid') || el.className || el.tagName).toString().slice(0, 40),
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        boxShadow: cs.boxShadow,
        onScreen: r.width > 0 && r.height > 0 && r.top >= -1 && r.bottom <= innerHeight + 1,
      };
    });
    if (!info) break;
    const visibleRing =
      (info.outlineStyle !== 'none' && parseFloat(info.outlineWidth) >= 1) ||
      /rgb|inset/.test(info.boxShadow || '');
    stops.push({ ...info, visibleRing });
    if (!visibleRing) {
      console.log(`  FOCUS      ${tag}: no visible ring on ${info.el}`);
      hard.push({ surface: tag, kind: 'focus-invisible', el: info.el });
    }
  }
  return stops;
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const summary = { base: BASE, ranAt: new Date().toISOString(), viewports: {} };
  const hard = [];

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    const shot = async (name) => {
      await page.screenshot({ path: `${OUT}/${vp.name}-${name}.png` });
    };
    const geometry = [];
    const measure = async (tag) => {
      const res = await page.evaluate(auditInPage);
      report(`${vp.name} ${tag}`, res, hard);
      geometry.push({ tag, surfaces: res.surfaces ?? [], problems: res.problems.length, advisories: (res.advisories ?? []).length });
      return res.problems.length;
    };


    // Boot is splash-first on a fresh profile (persisted.nights empty):
    // step through the splash BEFORE looking for the setup fields. The old
    // flow filled name-a first and timed out (harness drift, repaired
    // 2026-12-16) — splash testid is 'begin'; role-based ready button is
    // the fallback the hub-grammar journey uses.
    const throughSplash = async (pg) => {
      // Fresh profile boots to the 18+ gate before the splash (2026-12-19).
      await passAgeGate(pg);
      for (let i = 0; i < 3; i++) {
        const begin = pg.getByTestId('begin');
        if (await begin.count()) { await begin.click().catch(() => {}); await pg.waitForTimeout(400); continue; }
        const ready = pg.getByRole('button', { name: /ready|begin/i }).first();
        if (await ready.count()) { await ready.click().catch(() => {}); await pg.waitForTimeout(400); continue; }
        break;
      }
    };
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await throughSplash(page);
    await page.getByTestId('name-a').fill('Fred');
    await page.getByTestId('name-b').fill('Christen');
    await page.getByTestId('start').click();
    await page.waitForTimeout(500);
    await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

    const surfaces = {};

    // ---- hub ----
    await (await dockOpen(page, 'games-open')).click();
    await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    surfaces.hub = await measure('hub');
    // X3 behavior migration (next-50 #41): thread geometry identity across surfaces.
    const threadGeom = async (label) => page.evaluate((label) => {
      const t = document.querySelector('[data-testid="ember-thread"]');
      const line = t?.querySelector('.ethread-line');
      return { label, present: !!t, d: line ? line.getAttribute('d') : null };
    }, label);
    surfaces.threadGeom = { hub: await threadGeom('hub') };
    await shot('hub');
    surfaces.hubFocus = await auditFocus(page, `${vp.name} hub`, hard);
    surfaces.hubRoster = await page.locator('[data-testid^="games-game-"]').count();
    // the pulse must actually travel in the default (animated) context ...
    const dashA = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"] .ethread-spark');
      return el ? getComputedStyle(el).strokeDashoffset : null;
    });
    await page.waitForTimeout(700);
    const dashB = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"] .ethread-spark');
      return el ? getComputedStyle(el).strokeDashoffset : null;
    });
    surfaces.hubPulse = { dashA, dashB, travels: dashA !== dashB };
    if (!surfaces.hubPulse.travels) {
      console.log(`  THREAD     ${vp.name}: the travelling pulse does not move (${dashA} -> ${dashB})`);
      hard.push({ surface: `${vp.name} hub`, kind: 'thread-pulse-stuck' });
    }
    // ... and the thread must answer the roster: hovering a game lifts its energy
    await page.getByTestId('games-game-hold-thought').hover(); // was games-game-mirror, pruned in D3 roster cut
    await page.waitForTimeout(150);
    surfaces.hubEnergyReach = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? Number(el.dataset.energy ?? getComputedStyle(el).getPropertyValue('--thread-energy')) : null;
    });
    await page.mouse.move(2, 2);

    // ---- shoot (no camera in headless → the reducer falls back to tap-the-shape) ----
    await page.getByTestId('games-shoot').click();
    await page.waitForSelector('[data-testid="shoot-screen"]', { state: 'visible', timeout: 10000 });
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="shoot-screen"]');
      return el && el.getAttribute('data-stage') === 'fallback';
    }, null, { timeout: 10000 }).catch(() => {});
    await page.waitForSelector('[data-testid="shoot-target"]', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    surfaces.shoot = await measure('shoot');
    surfaces.shootThread = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? el.style.getPropertyValue('--thread-energy').trim() : null;
    });
    surfaces.threadGeom.shoot = await threadGeom('shoot');
    if (!surfaces.threadGeom.shoot.present) hard.push({ surface: `${vp.name} shoot`, kind: 'thread-missing' });
    surfaces.shootFocus = await auditFocus(page, `${vp.name} shoot`, hard);
    await shot('shoot');
    await page.getByTestId('shoot-target').first().click().catch(() => {});
    await page.waitForTimeout(200);
    surfaces.shootEnergyAfterHit = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? Number(el.style.getPropertyValue('--thread-energy')) : null;
    });
    if (!(surfaces.shootEnergyAfterHit > Number(surfaces.shootThread))) {
      console.log(`  THREAD     ${vp.name} shoot: energy does not follow the round (${surfaces.shootThread} -> ${surfaces.shootEnergyAfterHit})`);
      hard.push({ surface: `${vp.name} shoot`, kind: 'thread-flat-progress', detail: `${surfaces.shootThread} -> ${surfaces.shootEnergyAfterHit}` });
    }
    await shot('shoot-hit');
    await page.getByTestId('shoot-exit').click();
    await page.waitForTimeout(400);

    // ---- wheel ----
    if (await (await dockOpen(page, 'games-open')).count()) {
      await (await dockOpen(page, 'games-open')).click();
      await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    }
    await page.getByTestId('games-wheel').click();
    await page.waitForSelector('[data-testid="wheel-screen"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(250);
    surfaces.wheelSpin = await measure('wheel-spin');
    surfaces.threadGeom.wheel = await threadGeom('wheel');
    if (!surfaces.threadGeom.wheel.present) hard.push({ surface: `${vp.name} wheel`, kind: 'thread-missing' });
    surfaces.wheelEnergy = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? el.style.getPropertyValue('--thread-energy').trim() : null;
    });
    await shot('wheel-spin');
    await page.waitForSelector('[data-testid="wheel-landed"]', { state: 'visible', timeout: 15000 });
    await page.waitForTimeout(400);
    surfaces.wheelLanded = await measure('wheel-landed');
    await shot('wheel-landed');
    surfaces.wheelFocus = await auditFocus(page, `${vp.name} wheel`, hard);
    await page.getByTestId('wheel-exit').click();
    await page.waitForTimeout(500);

    // ---- closer: every game's intro (the intro card is the one that can get tall:
    //      touch games add the comfort pick), then a full round on one of them ----
    // the hub-reachable prompt-runner game: minigames open their own surfaces and
    // the anchor closing ritual is reached through END, not the hub
    // (master roster: prompt-kind games are hold-thought + anchor; anchor is
    // closingRitual and is filtered out of the hub tiles)
    const GAMES = ['hold-thought'];
    surfaces.closerIntros = {};
    const openHub = async () => {
      // Hub may already be open (loop iterations) or need opening from the dock.
      if (await page.locator('[data-testid="games-hub"]').isVisible().catch(() => false)) return;
      const opener = (await dockOpen(page, 'games-open'));
      if (await opener.count()) {
        await opener.scrollIntoViewIfNeeded().catch(() => {});
        await opener.click().catch(() => {});
      }
      await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(300);
    };
    for (const id of GAMES) {
      await openHub();
      const tile = page.getByTestId(`games-game-${id}`);
      if (!(await tile.count())) {
        console.log(`  SURFACE    ${vp.name} closer-intro:${id}: hub tile missing`);
        hard.push({ surface: `${vp.name} closer-intro:${id}`, kind: 'hub-tile-missing' });
        continue;
      }
      await tile.scrollIntoViewIfNeeded().catch(() => {});
      await tile.click();
      // closer journey waits on closer-screen (intro text lives inside it).
      // Recorded as a hard defect instead of a throw so one drifted surface
      // cannot abort the whole audit (harness repair 2026-12-16).
      const screenOk = await page.waitForSelector('[data-testid="closer-screen"]', { state: 'visible', timeout: 10000 })
        .then(() => true).catch(() => false);
      if (!screenOk) {
        console.log(`  SURFACE    ${vp.name} closer-intro:${id}: closer-screen never appeared`);
        hard.push({ surface: `${vp.name} closer-intro:${id}`, kind: 'closer-screen-missing' });
        continue;
      }
      await page.waitForSelector('[data-testid="closer-intro"]', { state: 'attached', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(120);
      const n = await measure(`closer-intro:${id}`);
      surfaces.closerIntros[id] = n;
      if (id === GAMES[0]) {
        surfaces.threadGeom.closer = await threadGeom('closer');
        if (!surfaces.threadGeom.closer.present) hard.push({ surface: `${vp.name} closer`, kind: 'thread-missing' });
        // closer focus/+shot ride the first (now only) roster game; the old
        // anchor/slow-dance ids were removed from the roster (4465b81).
        await shot(`closer-intro-${id}`);
        surfaces.closerFocus = await auditFocus(page, `${vp.name} closer`, hard);
      }
      // leave: skip is free and lands on the warm close, then the way back
      await page.getByTestId('closer-skip-intro').click();
      await page.waitForTimeout(200);
      if (await page.getByTestId('closer-back').count()) await page.getByTestId('closer-back').click();
      await page.waitForTimeout(350);
    }

    // one full round: begin → run → skip → close
    try {
    await openHub();
    const roundTile = page.getByTestId('games-game-hold-thought'); // was games-game-mirror, pruned in D3 roster cut
    await roundTile.scrollIntoViewIfNeeded().catch(() => {});
    await roundTile.click();
    await page.waitForSelector('[data-testid="closer-begin"]', { state: 'visible', timeout: 10000 });
    await page.getByTestId('closer-begin').click();
    await page.waitForSelector('[data-testid="closer-run"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(1300);
    surfaces.closerRun = await measure('closer-run');
    const closerEnergyT0 = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? Number(el.style.getPropertyValue('--thread-energy')) : null;
    });
    await page.waitForTimeout(2500);
    const closerEnergyT1 = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? Number(el.style.getPropertyValue('--thread-energy')) : null;
    });
    surfaces.closerEnergy = { t0: closerEnergyT0, t1: closerEnergyT1, climbs: closerEnergyT1 > closerEnergyT0 };
    if (!surfaces.closerEnergy.climbs) {
      console.log(`  THREAD     ${vp.name} closer: energy does not follow the timer (${closerEnergyT0} -> ${closerEnergyT1})`);
      hard.push({ surface: `${vp.name} closer`, kind: 'thread-flat-timer', detail: `${closerEnergyT0} -> ${closerEnergyT1}` });
    }
    surfaces.closerRunThread = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? { energy: el.style.getPropertyValue('--thread-energy').trim(), turn: el.getAttribute('data-turn') } : null;
    });
    await shot('closer-run');
    await page.getByTestId('closer-skip').click();
    await page.waitForTimeout(500);
    surfaces.closerClose = await measure('closer-close');
    await shot('closer-close');
    await page.getByTestId('closer-back').click();
    await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    } catch (e) {
      console.log('  SURFACE    ' + vp.name + ' closer-round: harness threw (' + String(e.message || e).split('\n')[0] + ')');
      hard.push({ surface: `${vp.name} closer-round`, kind: 'harness-throw', detail: String(e.message || e).slice(0, 200) });
    }

    // ---- trade measurement
    if (await (await dockOpen(page, 'games-open')).count()) { await (await dockOpen(page, 'games-open')).click(); }
    await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await page.getByTestId('games-game-trade').click();
    await page.waitForSelector('[data-testid="trade"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(500);
    surfaces.trade = await measure('trade');
    surfaces.tradeThread = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? el.style.getPropertyValue('--thread-energy').trim() : null;
    });
    surfaces.tradeFocus = await auditFocus(page, `${vp.name} trade`, hard);
    await shot('trade');
    await page.getByTestId('trade-exit').click();
    await page.waitForTimeout(400);

    // ---- blind-draw measurement
    if (await (await dockOpen(page, 'games-open')).count()) { await (await dockOpen(page, 'games-open')).click(); }
    await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await page.getByTestId('games-game-blind-draw').click();
    await page.waitForSelector('[data-testid="blind-draw"]', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(500);
    surfaces.blindDraw = await measure('blindDraw');
    surfaces.blindDrawThread = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ember-thread"]');
      return el ? el.style.getPropertyValue('--thread-energy').trim() : null;
    });
    surfaces.blindDrawFocus = await auditFocus(page, `${vp.name} blind-draw`, hard);
    await shot('blind-draw');
    await page.getByTestId('blind-draw-exit').click();
    await page.waitForTimeout(400);

    // ---- reduced motion: the thread must still be there, just still ----
    const rmCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const rm = await rmCtx.newPage();
    await rm.goto(BASE, { waitUntil: 'networkidle' });
    await rm.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await rm.reload({ waitUntil: 'networkidle' });
    await rm.waitForTimeout(300);
    await throughSplash(rm);
    await rm.getByTestId('name-a').fill('Fred');
    await rm.getByTestId('name-b').fill('Christen');
    await rm.getByTestId('start').click();
    await rm.waitForTimeout(500);
    await rm.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
    await (await dockOpen(rm, 'games-open')).click();
    await rm.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    await rm.waitForTimeout(250);
    const rmThread = await rm.evaluate(() => {
      const t = document.querySelector('[data-testid="ember-thread"]');
      if (!t) return { present: false };
      const cs = getComputedStyle(t.querySelector('.ethread-line') || t);
      const path = t.querySelector('.ethread-spark');
      return {
        present: true,
        animations: t.getAnimations ? t.getAnimations({ subtree: true }).length : -1,
        dash: path ? getComputedStyle(path).strokeDashoffset : null,
        sparkOpacity: path ? getComputedStyle(path).opacity : null,
        strokeWidth: path ? getComputedStyle(path).strokeWidth : null,
        opacity: cs.opacity,
      };
    });
    if (!rmThread.present) {
      console.log(`  THREAD     ${vp.name}: no ember thread in the hub under reduced motion`);
      hard.push({ surface: `${vp.name} hub-reduced-motion`, kind: 'thread-missing' });
    }
    await rm.screenshot({ path: `${OUT}/${vp.name}-hub-reduced-motion.png` });
    await rmCtx.close();

    if (rmThread.present && (rmThread.animations !== 0 || !rmThread.dash || !(Number(rmThread.sparkOpacity) > 0.05))) {
      console.log(`  THREAD     ${vp.name}: reduced-motion thread is not a clean static fallback ${JSON.stringify(rmThread)}`);
      hard.push({ surface: `${vp.name} hub-reduced-motion`, kind: 'thread-not-static', detail: JSON.stringify(rmThread) });
    }
    // X3: one thread, four surfaces — identical geometry everywhere (was a
    // source-text pin in games-frame-contract; now a DOM behavior assert).
    // NOTE (2026-12-16): this audit currently times out at setup on gate
    // `name-a` (pre-existing, reproduced on unmodified gate code) — the
    // geometry asserts below are correct against the surfaces it measures
    // and will bite once the audit harness flow is repaired.
    const geoms = surfaces.threadGeom ?? {};
    const ds = Object.values(geoms).map((g) => g.d);
    if (ds.length >= 4 && !ds.every((d) => d && d === ds[0])) {
      console.log(`  THREAD     ${vp.name}: thread geometry differs across surfaces ${JSON.stringify(ds)}`);
      hard.push({ surface: `${vp.name} thread-geometry`, kind: 'thread-geometry-diff', detail: JSON.stringify(ds) });
    }
    for (const [label, g] of Object.entries(geoms)) {
      if (g.present && !g.d) hard.push({ surface: `${vp.name} ${label}`, kind: 'thread-geometry-empty' });
    }
    summary.viewports[vp.name] = { ...surfaces, geometry, errors, reducedMotionThread: rmThread };
    console.log(`\n${vp.name}: hub roster ${surfaces.hubRoster} games · console errors ${errors.length}`);
    if (errors.length) {
      for (const e of errors.slice(0, 6)) console.log('  ERROR ' + e);
      hard.push({ surface: vp.name, kind: 'console-error', detail: errors[0] });
    }
    await ctx.close();
  }

  await browser.close();
  summary.hard = hard;
  writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2));
  console.log(`\nwrote ${JSON_OUT} and ${OUT}/*.png`);
  if (hard.length) {
    console.log(`\nHARD DEFECTS: ${hard.length}`);
    process.exit(1);
  }
  console.log('\nFIT OK — no clipping, overlap, page hscroll, invisible focus or missing thread.');
})();
