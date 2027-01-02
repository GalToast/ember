/**
 * Ember hub grammar journey — round-5 #13.
 * The hub used to spend a screen-third each on single-tile sections
 * ("Camera", "Let chance choose") above the GAMES grid. One grammar:
 * Shoot + Wheel are tiles IN the Games grid, no single-tile sections.
 *
 * Added 2026-12-19 (test-strategy gap for fix 4b7f1d2): the unclamped
 * tile intros were pinned only by a source-regex contract test; this journey
 * now proves it in the REAL DOM on the built app at 360x780 AND 1280x720 —
 * every .chip-intro must show no line-clamp, no -webkit-box, no hidden
 * overflow, and no clipped scroll geometry; the roster must be 9
 * games-game-* tiles with no anchor (anchor is closingRitual, filtered out).
 * Run: node scripts/run-journeys.mjs --only=hub-grammar  (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { dockOpen } from './lib/dock.mjs';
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

// Boot splash-first and open the Games hub on a fresh context/page.
async function openHub(browser, viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const { passAgeGate } = await import('./lib/splash.mjs');
  await passAgeGate(page);
  // splash-first boot: step through if present
  for (let i = 0; i < 3; i++) {
    const ready = page.getByRole('button', { name: /ready|begin/i }).first();
    if (await ready.count()) { await ready.click().catch(() => {}); await page.waitForTimeout(400); }
  }
  const gamesBtn = (await dockOpen(page, 'games-open'));
  if (await gamesBtn.count()) await gamesBtn.click();
  await page.getByTestId('games-hub').waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  // The waitFor above is caught: without this check the suite silently grades a missing hub.
  check('hub present', (await page.getByTestId('games-hub').count()) === 1);
  return { page, errors };
}

// Real computed-style + geometry probe for the intro-clamp fix (4b7f1d2):
// every .chip-intro (Shoot, Wheel, and all roster tiles share the class) must
// be unclamped and fully visible. Returns violation strings (empty = pass).
async function introViolations(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.chip-intro')) {
      const cs = getComputedStyle(el);
      const tile = el.closest('.game');
      const who = (tile && tile.dataset.testid) || `"${el.textContent.trim().slice(0, 24)}"`;
      const clamp = cs.getPropertyValue('-webkit-line-clamp') || cs.webkitLineClamp;
      if (clamp !== 'none' && clamp !== '') bad.push(`${who}: -webkit-line-clamp=${clamp}`);
      if (cs.display === '-webkit-box') bad.push(`${who}: display=${cs.display}`);
      if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') bad.push(`${who}: overflow=${cs.overflow}/${cs.overflowY}`);
      if (el.scrollHeight > el.clientHeight + 1) bad.push(`${who}: scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight}`);
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`${who}: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
    }
    return bad;
  });
}

// Roster probe: the hub renders GAME_LIST minus closingRitual (anchor), so
// exactly 9 games-game-* tiles, plus Shoot+Wheel carrying .chip-intro too.
async function rosterState(page) {
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid^="games-game-"]')];
    return {
      count: tiles.length,
      ids: tiles.map((t) => t.dataset.testid).sort().join(','),
      anchor: !!document.querySelector('[data-testid="games-game-anchor"]'),
      intros: document.querySelectorAll('.chip-intro').length,
    };
  });
}

async function assertHubLayout(page, errors, tag) {
  const r = await rosterState(page);
  check(`[${tag}] roster is 10 games-game-* tiles, no anchor`, r.count === 10 && !r.anchor,
    `count=${r.count} anchor=${r.anchor} ids=${r.ids}`);
  check(`[${tag}] hub intros use .chip-intro (14 total: Shoot+Wheel+Tower+Pulse+10 roster)`, r.intros === 14, `intros=${r.intros}`);
  const bad = await introViolations(page);
  check(`[${tag}] every .chip-intro unclamped & fully visible`, bad.length === 0, bad.slice(0, 5).join('; '));
  const art = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.game')];
    return tiles.map((el) => ({
      game: el.dataset.game || '',
      motif: el.querySelector('.game-art svg[data-art]')?.getAttribute('data-art') || '',
      hasBand: !!el.querySelector('.game-art .game-motif'),
    }));
  });
  check(`[${tag}] all 14 tiles carry their own Game Boxes art band + motif`,
    art.length === 14 && art.every((a) => a.hasBand && a.motif === a.game) && new Set(art.map((a) => a.motif)).size === 14,
    JSON.stringify(art));
  const layout = await page.evaluate(() => {
    const scroll = document.querySelector('.hub-scroll');
    const fade = document.querySelector('.hub-fade');
    const tower = document.querySelector('[data-testid="games-tower"]');
    const pulse = document.querySelector('[data-testid="games-pulse"]');
    const shoot = document.querySelector('[data-testid="games-shoot"]');
    if (!scroll || !tower || !pulse || !shoot) return null;
    const sr = scroll.getBoundingClientRect();
    return {
      inScroll: scroll.contains(tower) && scroll.contains(pulse),
      sameSection: tower.closest('section') === shoot.closest('section') && pulse.closest('section') === shoot.closest('section'),
      scrollH: Math.round(sr.height),
      fadeBottom: fade ? Math.round(fade.getBoundingClientRect().bottom) : null,
      fadeTop: fade ? Math.round(fade.getBoundingClientRect().top) : null,
      scrollBottom: Math.round(sr.bottom),
      vw: innerWidth,
      legacyFooter: !!document.querySelector('.tower-launch'),
    };
  });
  const phoneTag = !!layout && layout.vw <= 480;
  check(`[${tag}] Tower + Pulse are first-class Games-grid tiles (no legacy tower footer)`,
    !!layout && layout.inScroll && layout.sameSection && !layout.legacyFooter, JSON.stringify(layout));
  check(`[${tag}] roster scrollport has a usable phone/desktop height`, !!layout && layout.scrollH >= (phoneTag ? 420 : 480), `scrollH=${layout && layout.scrollH}`);
  // 2026-12-30: the More-games pill is a reserved strip below the scrollport,
  // never an overlay on tile copy — pin non-overlap instead of hugging.
  check(`[${tag}] more-below strip never overlaps the scrollport`, !!layout && (layout.fadeTop === null || layout.fadeTop >= layout.scrollBottom - 2),
    JSON.stringify(layout && { fadeTop: layout.fadeTop, fadeBottom: layout.fadeBottom, scrollBottom: layout.scrollBottom }));

  // Tower card opens a mode chooser; all four product names are real controls that fit.
  await page.getByTestId('games-tower').click();
  await page.getByTestId('tower-chooser-veil').waitFor({ state: 'visible', timeout: 3000 });
  const chooser = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.tower-modes button')].map((b) => {
      const br = b.getBoundingClientRect();
      return { t: b.textContent.replace(/\s+/g, ' ').trim(), h: Math.round(br.height), w: Math.round(br.width), x: Math.round(br.x), over: b.scrollWidth - b.clientWidth };
    });
    const close = document.querySelector('[data-testid="tower-chooser-close"]')?.getBoundingClientRect();
    return { btns, vw: innerWidth, close: close ? { h: Math.round(close.height), w: Math.round(close.width) } : null };
  });
  const names = ['Tower Pull', 'Practice Tower', 'Tower Pull — async', 'Gravity Tower'];
  check(`[${tag}] Tower mode chooser opens with 4 product-named modes`,
    chooser.btns.length === 4 && names.every((n, i) => chooser.btns[i].t.startsWith(n)), JSON.stringify(chooser.btns.map((b) => b.t)));
  check(`[${tag}] Tower mode buttons and close hit the 44px floor and fit viewport`,
    chooser.btns.every((b) => b.h >= 44 && b.over <= 1 && b.x >= 0 && b.x + b.w <= chooser.vw + 1) && !!chooser.close && chooser.close.h >= 44 && chooser.close.w >= 44,
    JSON.stringify(chooser));
  await page.getByTestId('tower-chooser-close').click();
  check(`[${tag}] Tower chooser closes back to the hub`,
    (await page.getByTestId('tower-chooser-veil').count()) === 0 && (await page.getByTestId('games-hub').count()) === 1);
  check(`[${tag}] no page errors during layout checks`, errors.length === 0, errors[0] || '');
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });

  // ---- 360x780: the original grammar checks ----
  const { page, errors } = await openHub(browser, { width: 360, height: 780 });
  check('hub loads without page errors', errors.length === 0, errors[0] || '');
  check('no Camera section heading', (await page.getByText('Camera', { exact: true }).count()) === 0);
  check('no Let chance choose heading', (await page.getByText('Let chance choose', { exact: true }).count()) === 0);
  const shoot = page.getByTestId('games-shoot');
  const wheel = page.getByTestId('games-wheel');
  check('shoot tile present', (await shoot.count()) === 1);
  check('wheel tile present', (await wheel.count()) === 1);
  const sameGrid = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="games-shoot"]');
    const w = document.querySelector('[data-testid="games-wheel"]');
    const g = document.querySelector('[data-testid^="games-game-"]');
    if (!s || !w || !g) return false;
    const sec = (el) => el.closest('section');
    return sec(s) === sec(g) && sec(w) === sec(g);
  });
  check('shoot+wheel tiles share the Games grid section', sameGrid);
  const tileCopy = await page.evaluate(() => {
    const text = (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent || '').toLowerCase();
    return {
      shootMeta: text('games-shoot').split('\n').map((s) => s.trim()).filter(Boolean),
      wheelMeta: text('games-wheel').split('\n').map((s) => s.trim()).filter(Boolean),
    };
  });
  check('Shoot copy is not duplicated between meta and intro',
    (tileCopy.shootMeta.join(' ').match(/camera (is )?optional/g) || []).length === 1, JSON.stringify(tileCopy.shootMeta));
  check('Wheel copy is not duplicated between meta and intro',
    (tileCopy.wheelMeta.join(' ').match(/you decide/g) || []).length === 1, JSON.stringify(tileCopy.wheelMeta));

  // Start-here is a single row above the roster, not a badge buried on the 6th tile.
  const startHere = page.getByTestId('games-first-night');
  check('first-night Start here row is present once', (await startHere.count()) === 1);
  const hero = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="games-first-night"]');
    const cascade = document.querySelector('[data-testid="games-game-cascade"]');
    if (!s) return null;
    const r = s.getBoundingClientRect();
    return {
      text: s.textContent.replace(/\s+/g, ' ').trim(),
      h: Math.round(r.height), w: Math.round(r.width),
      tileBadge: !!(cascade && cascade.querySelector('.chip-badge')),
    };
  });
  check('Start here points at Cascade without re-badging its roster tile',
    !!hero && /start here/i.test(hero.text) && /cascade/i.test(hero.text) && !hero.tileBadge, JSON.stringify(hero));
  check('Start here row is a full-width >=44px control',
    !!hero && hero.h >= 44 && hero.w > 200, JSON.stringify(hero));

  // Pulse parity: clicking the hub tile opens the room game picker with Pulse highlighted.
  await page.getByTestId('games-pulse').click();
  await page.getByTestId('rooms-gamepick').waitFor({ state: 'visible', timeout: 3000 });
  const pulsePick = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="rooms-new-pulse"]');
    return { present: !!btn, picked: !!btn?.classList.contains('picked'), focused: document.activeElement === btn };
  });
  check('Pulse tile opens the room picker with Pulse highlighted/focused',
    pulsePick.present && pulsePick.picked && pulsePick.focused, JSON.stringify(pulsePick));
  await page.getByTestId('rooms-new-cancel').click();
  check('room game picker cancels back to hub', (await page.getByTestId('rooms-gamepick').count()) === 0);

  // --- X3 behavior assertions migrated from games-frame-contract ---
  // the hub renders every roster row EXCEPT closingRitual games (anchor is
  // the closing ritual and is filtered out of the hub tiles — see the 9-tile
  // assertion above). The content roster is read from disk (the preview does
  // not serve /content/*.json — SPA fallback returns HTML), the RENDER is read
  // from DOM.
  const rosterRows = await page.locator('[data-testid^="games-game-"]').count();
  const { readFileSync } = await import('node:fs');
  const jsonGames = JSON.parse(readFileSync(new URL('../content/games.json', import.meta.url), 'utf8'));
  const rosterContent = (jsonGames.games ?? jsonGames).filter((g) => !g.closingRitual);
  check('every roster row renders (count matches content/games.json minus closingRitual)', rosterRows === rosterContent.length, `rows=${rosterRows} content=${rosterContent.length} (total=${(jsonGames.games ?? jsonGames).length})`);

  // grouping headers: each group section with prompt cards shows its label
  // (bare <h3> in GamesHub — no testid by design; count headings in the hub)
  const groupLabels = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="games-hub"] h3')].map((h) => h.textContent.trim()));
  check('grouping headers present for each game group', groupLabels.length >= 1 && groupLabels.every((t) => t.length > 0), `headings=${JSON.stringify(groupLabels)}`);

  // ember thread present in hub
  const hubThread = await page.locator('[data-testid="ember-thread"]').count();
  check('ember thread present in hub', hubThread === 1);

  await assertHubLayout(page, errors, '360x780');
  await page.context().close();

  // ---- 1280x720: same layout invariants on a desktop viewport ----
  const desk = await openHub(browser, { width: 1280, height: 720 });
  await assertHubLayout(desk.page, desk.errors, '1280x720');
  await desk.page.context().close();

  console.log(fail === 0 ? '\nJOURNEY PASS' : `\nJOURNEY FAIL (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
