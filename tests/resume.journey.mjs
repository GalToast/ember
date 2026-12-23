/**
 * Ember resume journey — proves the mid-night state survives a real reload.
 * Run: node tests/resume.journey.mjs   (needs the preview server on :4173)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';

let fail = 0;
function check(name, cond, detail) {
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

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('button, input').length > 0, null, { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page); // splash-first boot
  check('loads without console/page errors', errors.length === 0, errors[0] || '');

  // 1. setup: names + mode
  const nameInputs = page.locator('input');
  check('setup has name inputs', await nameInputs.count() >= 2, `${await nameInputs.count()} inputs`);
  if ((await nameInputs.count()) >= 2) {
    await nameInputs.nth(0).fill('Fred');
  await nameInputs.nth(1).fill('Christen');
  }
  await acceptAdultConsent(page);
  // trust defect (b) 2026-12-23: strike-outs are persisted on the night; a resume must not erase them.
  // Toggle one when the pool exposes tag chips, and assert it after the resume below.
  const railsSummary = page.locator('[data-testid="rails"] summary').first();
  if (await railsSummary.count()) await railsSummary.click().catch(() => {});
  const tagChip = page.locator('[data-testid^="tag-"]').first();
  const struckTag = (await tagChip.count()) ? ((await tagChip.getAttribute('data-testid')) || '').replace(/^tag-/, '') : null;
  if (struckTag) await tagChip.click().catch(() => {});
  await page.getByTestId('start').click();
await page.locator('[data-testid="card"] .text').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});

  // 2. play to a card, then advance twice and assert a resume offer exists
  for (let guard = 0; guard < 4; guard++) {
    const playVisible = await page.locator('[data-testid="card"]').count();
    if (playVisible) break;
    await page.keyboard.press('Space').catch(() => {});
    const anyBtn = page.locator('button:visible').first();
    if (await anyBtn.count()) await anyBtn.click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="card"]').length > 0, null, { timeout: 3000 }).catch(() => {});
  }
  const firstCard = await page.locator('[data-testid="card"] .text').first().textContent().catch(() => null);
  check('a card was dealt', !!firstCard, (firstCard || '').slice(0, 40));

  // 3. AUTHORED CARD STATE: use swipe/next handler to advance
  const nextBtn = page.getByRole('button', { name: /next|swipe/i }).first();
  const beforeText = firstCard;
  if (await nextBtn.count()) {
    await nextBtn.click();
await page.waitForFunction((before) => { const el = document.querySelector('[data-testid="card"] .text'); return el && (el.textContent || '').trim() !== before; }, beforeText, { timeout: 8000 }).catch(() => {});
    const secondText = await page.locator('[data-testid="card"] .text').first().textContent();
    check('advance deals a different card (no immediate repeat)', secondText !== beforeText, `${(secondText || '').slice(0, 30)}`);
  } else {
    // robust fallback: mouse gesture that Card.svelte bound
    const box = await page.locator('[data-testid="card"]').boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 140, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
      await page.waitForFunction((before) => { const el = document.querySelector('[data-testid="card"] .text'); return el && (el.textContent || '').trim() !== before; }, beforeText, { timeout: 8000 }).catch(() => {});
    }
  }

  // 4. THE REGRESSION: persisted seen-set must exclude served cards
  const stored = await page.evaluate(() => {
    const night = JSON.parse(localStorage.getItem('ember.night') || 'null');
    return { seen: night?.seen || [], count: night?.count ?? 0, cardId: night?.cardId ?? null };
  });
  check('night persisted count > 0', stored.count > 0, JSON.stringify(stored));
  check('night persisted seen[] non-empty', stored.seen.length > 0, `${stored.seen.length} ids`);
  check('current card is in seen (so it cannot repeat)', stored.seen.includes(stored.cardId), stored.cardId || 'no cardId');
  check('seen ids are unique', new Set(stored.seen).size === stored.seen.length);

  // 5. reload -> quick-continue prompt, then continue and assert NO repeats
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  const resumeVisible = await page.locator('button:visible', { hasText: /resume|continue|tonight/i }).count();
  check('offer to resume after reload', resumeVisible > 0, `${resumeVisible} visible button(s)`);
  // S23 audit 2026-12-22 V9: the screen-change focus effect parks focus on #app h1; the heading is
  // not tab-reachable, so the browser's default focus ring must be suppressed (WebView painted a
  // white box around the resume h1 on cold start).
  const headingFocus = await page.evaluate(() => {
    const h1 = document.querySelector('#app h1');
    if (!h1) return null;
    const cs = getComputedStyle(h1);
    return { outline: cs.outlineStyle, tabindex: h1.getAttribute('tabindex'), active: document.activeElement?.tagName || '' };
  });
  check('resume heading takes focus without a UA focus ring', !!headingFocus && headingFocus.outline === 'none', JSON.stringify(headingFocus));
  // ROUND-4 #8 (2026-12-12): with a resumable night present, the new-night form must be
  // collapsed behind a disclosure so Resume is the single primary path on setup.
  const freshToggle = page.getByTestId('fresh-form-toggle');
  check('fresh-form toggle shown when resume exists', (await freshToggle.count()) > 0 && (await freshToggle.isVisible()));
  check('new-night names collapsed by default', !(await page.getByTestId('names').isVisible()));
  if ((await freshToggle.count()) > 0) {
    await freshToggle.click();
    await page.getByTestId('names').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    check('toggle reveals new-night form', await page.getByTestId('names').isVisible());
    // S23 audit 2026-12-22 V4: the fresh form's Start keeps the primary fill while a night can resume.
    const startStyle = await page.getByTestId('start').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bgImage: cs.backgroundImage, bgColor: cs.backgroundColor };
    });
    check('fresh-form Start keeps the primary button fill', /gradient/.test(startStyle.bgImage) || startStyle.bgColor !== 'rgba(0, 0, 0, 0)', JSON.stringify(startStyle));
    await freshToggle.click();
    await page.getByTestId('names').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    check('toggle re-collapses new-night form', !(await page.getByTestId('names').isVisible()));
  }

  // WCAG contrast assertions on the resume screen (before clicking resume). Both the
  // button and the hint must paint an OPAQUE background: over the hero photo a
  // translucent fill cannot be measured from computed styles, so we refuse to score it.
  if (resumeVisible > 0) {
    const contrast = await page.evaluate(() => {
      const btn = document.querySelector('.resume');
      const hint = document.querySelector('.resume-or');
      if (!btn || !hint) return null;
      const read = (el) => ({ color: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor });
      function parse(c) {
        const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
        if (!m) return null;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
      }
      function lum(c) {
        const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
      }
      function score(el) {
        const s = read(el);
        const bg = parse(s.bg); const fg = parse(s.color);
        if (!bg || !fg || bg.a < 1) return { ...s, opaque: false, ratio: 0 };
        const l1 = lum(fg), l2 = lum(bg);
        return { ...s, opaque: true, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) };
      }
      return { btn: score(btn), hint: score(hint) };
    });
    if (contrast) {
      for (const [name, s] of [['resume button', contrast.btn], ['resume hint', contrast.hint]]) {
        console.log(`  contrast: ${name} = ${s.ratio.toFixed(2)}:1 (bg=${s.bg}, text=${s.color}, opaque=${s.opaque})`);
        check(`${name} has an opaque background and >= 4.5:1 contrast`, s.opaque && s.ratio >= 4.5, `ratio=${s.ratio.toFixed(2)} bg=${s.bg}`);
      }
    } else {
      check('contrast measurement available', false, 'could not find .resume or .resume-or');
    }
  }

  if (resumeVisible > 0) {
    await page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first().click();
    await page.locator('[data-testid="card"] .text').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
    const resumedCard = await page.locator('[data-testid="card"] .text').first().textContent().catch(() => null);
    check('resume returns to play without errors', !errors.some((e) => e.includes('pageerror')), errors[0] || '');
    const liveIds = await page.evaluate(() => {
      const n = JSON.parse(localStorage.getItem('ember.night') || 'null');
      return n ? n.seen || [] : [];
    });
    check('resumed night kept seen[] intact', liveIds.length >= stored.seen.length, `${liveIds.length} >= ${stored.seen.length}`);
    const texts = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || 'null')?.seen || []);
    check('resumed card id is not in the seen set repeated', new Set(texts).size === texts.length);
    if (struckTag) {
      const resumedStrike = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || 'null')?.strikeOut || []);
      check('resumed night kept strike-outs', resumedStrike.includes(struckTag), `${struckTag} in [${resumedStrike.join(',')}]`);
    } else {
      console.log('  SKIP strike-out resume pin: no tag chips rendered in this pool');
    }
  }

  // 6. deck integrity in the served bundle
  const cardCount = await page.evaluate(async () => {
    const m = await import('/src/lib/game.svelte.ts').catch(() => null);
    return m ? Object.values(m.DECKS).reduce((a, d) => a + d.cards.length, 0) : 0;
  });
  console.log('(dev-path import report, nonzero only in dev server:', cardCount, ')');

  // 7. first-night reload BEFORE first deal must not reset to splash:
  // names persisted on edit -> boot lands on setup with names intact.
  {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2 = await ctx2.newPage();
    await p2.goto(BASE, { waitUntil: 'networkidle' });
    await p2.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await p2.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(p2);
    await p2.getByTestId('name-a').fill('Robin');
    await p2.getByTestId('name-b').fill('Casey');
    await p2.waitForTimeout(300); // persist-on-edit fires
    await p2.reload({ waitUntil: 'networkidle' });
    await p2.waitForTimeout(600);
    const splashShown = await p2.getByTestId('begin').count() > 0;
    check('mid-first-night-setup reload does NOT land on splash', !splashShown);
    const nameA = await p2.getByTestId('name-a').inputValue().catch(() => '');
    check('entered names survive the reload', nameA === 'Robin', `name-a="${nameA}"`);
    await ctx2.close();
  }

  console.log(fail === 0 ? '\nJOURNEY PASS' : `\nJOURNEY FAIL (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();