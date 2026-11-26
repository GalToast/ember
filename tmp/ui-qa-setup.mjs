// Shared non-self visual QA gate for the Ember UI campaign.
// Run from a worktree: BASE=http://127.0.0.1:4173 PW_ROOT=C:/Users/HP/repos/semantic-explorer node C:/tmp/ember-ui-20261125/ui-qa.mjs <label>
// Checks subject-derived signature, no clipping, focus, reduced motion, and console health.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || 'C:/Users/HP/repos/ember';
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const label = process.argv[2] || 'ui';
let fail = 0;
const check = (name, cond, detail = '') => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
};

async function auditPage(page, vpLabel) {
  const m = await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight, doc = document.documentElement;
    const out = { vw, vh, overflowX: doc.scrollWidth - vw, issues: [] };
    const all = [...document.querySelectorAll('body *')];
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.matches('[data-testid], button, input, .dchip, .ember-thread, .ember-path, .ethread, .ethread-line')) {
        // Horizontal overflow is a layout defect UNLESS the element is inside a real
        // horizontal scroller: those children are reachable by swiping, as the Setup
        // secondary-actions row is designed to be. Never excuse a plain clipped element.
        const inHorizontalScroller = (() => {
          let p = el.parentElement;
          while (p && p !== document.body) {
            const ps = getComputedStyle(p);
            if ((ps.overflowX === 'auto' || ps.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
            p = p.parentElement;
          }
          return false;
        })();
        if ((r.left < -1 || r.right > vw + 1) && !inHorizontalScroller) {
          out.issues.push(`${el.tagName.toLowerCase()}.${el.className || el.dataset.testid || ''} outside viewport horizontally`);
        }
        if (r.top < -1) out.issues.push(`${el.tagName.toLowerCase()}.${el.className || el.dataset.testid || ''} clipped above top`);
      }
    }
    const thread = document.querySelector('.ember-thread, .ember-path, [data-ember-thread], .ethread, [data-testid="ember-thread"]');
    out.thread = !!thread;
    out.threadFixed = thread ? getComputedStyle(thread).position === 'fixed' : false;
    // Setup's signature must anchor to the two player dots; the games frame uses
    // a row-spanning connector instead, so only require a visible wide path there.
    const path = document.querySelector('.ember-path, .ethread-line');
    const isSetupSignature = !!document.querySelector('.ember-path[data-ember-thread], .ember-path');
    out.surfaceKind = isSetupSignature ? 'setup' : 'games';
    const labels = [...document.querySelectorAll('.plabel, [data-testid="names"] .pname')];
    const dots = [...document.querySelectorAll('.dot.p1, .dot.p2')];
    const pr = path ? path.getBoundingClientRect() : null;
    const lr = labels.map(el => el.getBoundingClientRect());
    const dr = dots.map(el => el.getBoundingClientRect());
    out.path = pr ? { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height) } : null;
    out.dots = dr.map(r => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }));
    if (isSetupSignature && pr && dr.length >= 2) {
      const dx0 = Math.abs(pr.x - dr[0].x), dx1 = Math.abs((pr.x + pr.width) - dr[1].x);
      const yOverlap = lr.length >= 2 && pr.y + pr.height >= Math.min(...lr.map(r => r.top)) - 8
        && pr.y <= Math.max(...lr.map(r => r.bottom)) + 8;
      out.threadAnchored = dx0 <= 24 && dx1 <= 24 && yOverlap;
      out.anchorDetail = `dx=${Math.round(dx0)}/${Math.round(dx1)} yOverlap=${yOverlap}`;
    } else if (!isSetupSignature && pr) {
      out.threadAnchored = pr.width >= vw * 0.5 && pr.height >= 2;
      out.anchorDetail = `rowConnector w=${Math.round(pr.width)}/${vw}`;
    } else out.threadAnchored = false;
    out.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return out;
  });
  check(`${vpLabel}: no horizontal overflow`, m.overflowX <= 0, `${m.overflowX}px`);
  check(`${vpLabel}: no viewport-boundary violations`, m.issues.length === 0, m.issues.slice(0, 3).join('; '));
  check(`${vpLabel}: ember signature present`, m.thread, m.thread ? '' : 'no ember-thread selector found');
  check(`${vpLabel}: thread ${m.surfaceKind === 'setup' ? 'anchored to both players' : 'spans its row'}`, m.threadAnchored, m.anchorDetail || `path=${JSON.stringify(m.path)} dots=${JSON.stringify(m.dots)}`);
  return m;
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [vpLabel, vp] of [
    ['phone-360x780', { width: 360, height: 780 }],
    ['tv-1280x720', { width: 1280, height: 720 }],
  ]) {
    const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'no-preference' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    if (label.includes('games')) {
      const hub = page.getByRole('button', { name: /Play a game/i });
      if (await hub.count()) { await hub.first().click(); await page.waitForTimeout(800); }
    }
    const ready = await page.evaluate(() => ({
      controls: [...document.querySelectorAll('button,input,h1,h2')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
      }).length,
      text: (document.body.innerText || '').trim().length,
    }));
    check(`${vpLabel}: app mounted before capture`, ready.controls >= 5 && ready.text > 100,
      `controls=${ready.controls} text=${ready.text}`);
    await auditPage(page, vpLabel);
    await page.screenshot({ path: `C:/tmp/ember-ui-20261125/${label}-${vpLabel}.png`, fullPage: false });

    // keyboard focus (programmatic .focus() does not trigger :focus-visible)
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { ok: false, why: 'no focused element after Tab' };
      const cs = getComputedStyle(el);
      const ok = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth || '0') > 0)
        || (cs.boxShadow && cs.boxShadow !== 'none');
      return { ok, tag: el.tagName, outline: cs.outline, shadow: cs.boxShadow };
    });
    check(`${vpLabel}: keyboard focus visible`, focus.ok, focus.why || `${focus.tag}: ${focus.outline} / ${focus.shadow}`);
    check(`${vpLabel}: zero console/page errors`, errors.length === 0, errors[0] || '');
    await ctx.close();
  }

  // reduced-motion pass
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  if (label.includes('games')) {
    const hub = page.getByRole('button', { name: /Play a game/i });
    if (await hub.count()) { await hub.first().click(); await page.waitForTimeout(600); }
  }
  const still = await page.evaluate(() => {
    const el = document.querySelector('.ember-path, .ember-thread, [data-ember-thread], .ethread, .ethread-line, [data-testid="ember-thread"]');
    if (!el) return { ok: false, why: 'no signature element' };
    const cs = getComputedStyle(el);
    return { ok: cs.animationName === 'none' || cs.transitionDuration === '0s', animation: cs.animationName, transition: cs.transitionDuration };
  });
  check('reduced-motion: signature static', still.ok, still.why || `${still.animation} / ${still.transition}`);
  await page.screenshot({ path: `C:/tmp/ember-ui-20261125/${label}-reduced-motion.png` });
  await ctx.close();
  await browser.close();
  console.log(fail ? `\nUI QA FAIL (${fail})` : '\nUI QA PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('UI QA error:', e.message); process.exit(2); });
