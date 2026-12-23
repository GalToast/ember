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
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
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
  const gamesBtn = page.getByTestId('games-open');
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
  check(`[${tag}] roster is 9 games-game-* tiles, no anchor`, r.count === 9 && !r.anchor,
    `count=${r.count} anchor=${r.anchor} ids=${r.ids}`);
  check(`[${tag}] Shoot+Wheel intros use .chip-intro (11 total)`, r.intros === 11, `intros=${r.intros}`);
  const bad = await introViolations(page);
  check(`[${tag}] every .chip-intro unclamped & fully visible`, bad.length === 0, bad.slice(0, 5).join('; '));
  // S23 audit 2026-12-22 V3: the tower launcher is a compact grid (at most 2 rows on phones) so the
  // roster keeps its scrollport, its labels fit, and the "more below" fade hugs the scrollport.
  const tower = await page.evaluate(() => {
    const launch = document.querySelector('.tower-launch');
    const scroll = document.querySelector('.hub-scroll');
    const fade = document.querySelector('.hub-fade');
    if (!launch || !scroll) return null;
    const lr = launch.getBoundingClientRect();
    const sr = scroll.getBoundingClientRect();
    const btns = [...launch.querySelectorAll('button')].map((b) => {
      const br = b.getBoundingClientRect();
      return { t: b.textContent.trim(), h: Math.round(br.height), w: Math.round(br.width), x: Math.round(br.x), over: b.scrollWidth - b.clientWidth };
    });
    return {
      launchH: Math.round(lr.height), scrollH: Math.round(sr.height), btns,
      inScroll: scroll.contains(launch), labels: btns.map((b) => b.t),
      fadeBottom: fade ? Math.round(fade.getBoundingClientRect().bottom) : null,
      scrollBottom: Math.round(sr.bottom), vw: innerWidth,
    };
  });
  const phoneTag = !!tower && tower.vw <= 480;
  check(`[${tag}] tower launcher is inside the scrollable roster (not a permanent footer)`,
    !!tower && tower.inScroll === true, JSON.stringify(tower && { inScroll: tower.inScroll }));
  check(`[${tag}] tower launcher uses product names`,
    !!tower && ['Tower Pull', 'Practice Tower', 'Tower Pull — async', 'Gravity Tower'].every((n, i) => (tower.labels?.[i] || '').startsWith(n)),
    JSON.stringify(tower && tower.labels));
  check(`[${tag}] tower launcher is a compact grid (<= 2 rows on phones)`, !!tower && tower.launchH <= (phoneTag ? 150 : 84),
    JSON.stringify(tower && { launchH: tower.launchH, vw: tower.vw }));
  check(`[${tag}] tower buttons fit their labels and the viewport`,
    !!tower && tower.btns.length === 4 && tower.btns.every((b) => b.over <= 1 && b.x >= 0 && b.x + b.w <= tower.vw + 1),
    JSON.stringify(tower && tower.btns));
  check(`[${tag}] roster scrollport has a usable phone/desktop height`, !!tower && tower.scrollH >= (phoneTag ? 420 : 480), `scrollH=${tower && tower.scrollH}`);
  check(`[${tag}] more-below fade hugs the scrollport bottom`, !!tower && (tower.fadeBottom === null || Math.abs(tower.fadeBottom - tower.scrollBottom) <= 2),
    JSON.stringify(tower && { fadeBottom: tower.fadeBottom, scrollBottom: tower.scrollBottom }));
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
