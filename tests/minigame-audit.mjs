/**
 * M4 #15 + #32 — minigame viewport + flash/motion audit (standalone script,
 * NOT a *.journey.mjs). For each of the 7 minigames at 320x568 portrait and
 * 844x390 landscape:
 *   - page-level overflow: scrollWidth <= innerWidth
 *   - primary intro button fully in viewport
 *   - minimum visible font size >= 12px
 *   - default motion: animated elements recorded
 *   - prefers-reduced-motion: reduce -> no running animations / transitions
 *
 * Screenshots to C:/tmp/m4-audit/ (one default + one reduced-motion shot per
 * game/viewport, kept small). Prints a markdown summary and writes
 * C:/tmp/m4-audit/audit.json (machine readable). Exit 1 on a hard defect
 * (page overflow, begin button not fully in viewport, animation surviving
 * reduced motion); font-size and animation presence are recorded as findings.
 *
 * Run: BASE=http://127.0.0.1:4237 timeout 120 node tests/minigame-audit.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4237';
const OUT = process.env.OUT || 'C:/tmp/m4-audit';
mkdirSync(OUT, { recursive: true });

const GAMES = [
  { id: 'life', name: 'A Life', begin: '[data-testid="life-pass-to-b"],[data-testid="life-begin"]' },
  { id: 'cascade', name: 'Cascade', begin: '[data-testid="cascade-begin"]' },
  { id: 'the-read', name: 'The Read', begin: '[data-testid="the-read-begin"]' },
  { id: 'signal', name: 'Signal', begin: '[data-testid="signal-begin"]' },
  { id: 'blind-draw', name: 'Blind Draw', begin: '[data-testid="blind-draw-begin"]' },
  { id: 'hot-cold', name: 'Hot & Cold', begin: '[data-testid="hot-cold-begin"]' },
  { id: 'trade', name: 'Trade', begin: '[data-testid="trade-begin"]' },
  { id: 'stack', name: 'Stack', begin: '[data-testid="stack-begin"]' },
];

const VIEWPORTS = [
  { name: '320x568', w: 320, h: 568 },
  { name: '844x390', w: 844, h: 390 },
];

/** Measured inside the page. */
const auditInPage = () => {
  const desc = (el) => {
    const id = el.getAttribute('data-testid');
    const cls = el.className && typeof el.className === 'string'
      ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
      : '';
    return (el.tagName.toLowerCase() + cls + (id ? `[data-testid="${id}"]` : '')).slice(0, 60);
  };
  const de = document.documentElement;
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  let minFont = Infinity;
  let minFontEl = '';
  let minFontText = '';
  for (const el of [...document.querySelectorAll('*')]) {
    const t = (el.textContent || '').trim();
    if (!t) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const fs = parseFloat(cs.fontSize);
    if (fs > 0 && fs < minFont) { minFont = fs; minFontEl = desc(el); minFontText = t.slice(0, 40); }
  }
  const running = document.getAnimations().filter((a) => a.playState === 'running');
  const animatedCss = [];
  const transitioned = [];
  for (const el of [...document.querySelectorAll('*')].filter(visible)) {
    const cs = getComputedStyle(el);
    if (cs.animationName !== 'none' && cs.animationName !== '') animatedCss.push(desc(el));
    const td = parseFloat(cs.transitionDuration || '0');
    if (td > 0) transitioned.push({ el: desc(el), dur: td });
  }
  return {
    vw: window.innerWidth,
    vh: window.innerHeight,
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    bodyClientWidth: document.body.clientWidth,
    overflow: de.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > document.body.clientWidth + 1,
    minFont: minFont === Infinity ? null : minFont,
    minFontEl,
    minFontText,
    runningAnimations: running.length,
    runningAnimationTargets: running.map((a) => (a.effect ? a.effect.target.getAttribute('data-testid') || a.effect.target.tagName : '?')).slice(0, 10),
    animatedCssElements: animatedCss.length,
    animatedCssSample: animatedCss.slice(0, 10),
    transitionedElements: transitioned.length,
  };
};

const hard = [];
const findings = [];
const cases = [];

const openGame = async (page, g) => {
  await page.getByTestId(`games-game-${g.id}`).click();
  await page.waitForSelector(`[data-testid="${g.id}"]`, { state: 'visible', timeout: 15000 });
};

const closeGame = async (page, g) => {
  await page.getByTestId(`${g.id}-exit`).click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
};

const beginBox = async (page, g) => {
  return page.evaluate((g) => {
    const begin = document.querySelector(g.id === 'life' ? '[data-testid="life-pass-to-b"],[data-testid="life-begin"]' : `[data-testid="${g.id}-begin"]`);
    if (!begin) return { testid: g.id === 'life' ? 'life-pass-to-b / life-begin' : `${g.id}-begin`, inViewport: false, reason: 'not found' };
    const box = begin.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    return {
      testid: g.id === 'life' ? 'life-pass-to-b / life-begin' : `${g.id}-begin`,
      x: Math.round(box.x), y: Math.round(box.y),
      w: Math.round(box.width), h: Math.round(box.height),
      inViewport: box.x >= -1 && box.y >= -1 && box.x + box.width <= vw + 1 && box.y + box.height <= vh + 1,
    };
  }, g);
};

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--mute-audio'] });
  const summary = { base: BASE, ranAt: new Date().toISOString(), viewports: {}, hard: [], findings: [] };

  for (const vp of VIEWPORTS) {
    const ctx = await b.newContext({ viewport: { width: vp.w, height: vp.h }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
    await stepThroughSplash(page);
    await (await dockOpen(page, 'games-open')).click();
    await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 15000 });

    const vpCases = [];
    for (const g of GAMES) {
      await openGame(page, g);
      await page.waitForTimeout(150);

      // default (motion on): reset reduced-motion emulation first
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(250);
      const def = await page.evaluate(auditInPage);
      await page.screenshot({ path: `${OUT}/${vp.name}-${g.id}-default.png` });

      // reduced motion
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(350); // style recalc + at least one raf
      const red = await page.evaluate(auditInPage);
      await page.screenshot({ path: `${OUT}/${vp.name}-${g.id}-reduced.png` });

      const box = await beginBox(page, g);

      const caseRes = {
        game: g.id, name: g.name, viewport: vp.name, w: vp.w, h: vp.h,
        ...{ overflow: def.overflow, scrollWidth: def.scrollWidth, clientWidth: def.clientWidth },
        begin: box,
        minFontDefault: def.minFont, minFontEl: def.minFontEl, minFontText: def.minFontText,
        animationsDefault: def.runningAnimations, animationTargetsDefault: def.runningAnimationTargets,
        animatedCssDefault: def.animatedCssElements, transitionedDefault: def.transitionedElements,
        animationsReduced: red.runningAnimations, animationTargetsReduced: red.runningAnimationTargets,
        animatedCssReduced: red.animatedCssElements, transitionedReduced: red.transitionedElements,
      };
      // receipt checks
      caseRes.overflowOk = !def.overflow;
      caseRes.beginOk = !!box.inViewport;
      caseRes.fontOk = def.minFont === null || def.minFont >= 12;
      caseRes.motionOk = red.runningAnimations === 0 && red.animatedCssElements === 0 && red.transitionedElements === 0;

      const hardDefects = [];
      if (!caseRes.overflowOk) hardDefects.push(`page overflow scrollWidth ${def.scrollWidth} > inner ${def.vw}`);
      if (!caseRes.beginOk) hardDefects.push(`begin button not fully in viewport: ${JSON.stringify(box)}`);
      if (!caseRes.motionOk) hardDefects.push(`animation survives reduced motion: ${red.runningAnimations} running, ${red.animatedCssElements} css-animated, ${red.transitionedElements} transitioned`);
      caseRes.hard = hardDefects;

      const finding = [];
      if (!caseRes.fontOk) finding.push(`min visible font ${def.minFont}px < 12px (${def.minFontEl} "${def.minFontText}")`);
      if (def.runningAnimations > 0) finding.push(`${def.runningAnimations} running animation(s) in default motion: ${def.runningAnimationTargets.join(', ')}`);
      caseRes.findings = finding;

      vpCases.push(caseRes);
      hardDefects.forEach((d) => { hard.push({ viewport: vp.name, game: g.id, defect: d }); summary.hard.push({ viewport: vp.name, game: g.id, defect: d }); });
      finding.forEach((f) => { findings.push({ viewport: vp.name, game: g.id, finding: f }); summary.findings.push({ viewport: vp.name, game: g.id, finding: f }); });
      console.log(`  ${caseRes.overflowOk && caseRes.beginOk && caseRes.motionOk ? 'ok  ' : 'FAIL'} [${vp.name} ${g.id}] overflow=${caseRes.overflowOk} beginInViewport=${caseRes.beginOk} minFont=${def.minFont === null ? 'n/a' : def.minFont.toFixed(2)}px runningAnim(default/reduced)=${def.runningAnimations}/${red.runningAnimations} motionReducedOk=${caseRes.motionOk}${hardDefects.length ? ` HARD: ${hardDefects.join('; ')}` : ''}${finding.length ? ` FINDING: ${finding.join('; ')}` : ''}`);

      await closeGame(page, g);
    }
    summary.viewports[vp.name] = vpCases;
    await ctx.close();
  }

  await b.close();

  const md = [];
  md.push('# M4 minigame audit — raw numbers (see docs/audits/2026-12-18/M4-MINIGAME-AUDITS.md for the readout)');
  md.push(`\nBase: ${BASE}  ·  Ran: ${summary.ranAt}`);
  md.push(`\nHard defects: ${hard.length}  ·  Findings: ${findings.length}\n`);
  for (const vp of VIEWPORTS) {
    md.push(`\n## ${vp.name} (${vp.w}x${vp.h})`);
    md.push('| game | scrollWidth | clientWidth | overflow | begin in viewport | begin box (x,y,w,h) | min font | running anim (default→reduced) | motion OK under reduced |');
    md.push('|---|---|---|---|---|---|---|---|---|');
    for (const c of summary.viewports[vp.name]) {
      md.push(`| ${c.name} (${c.game}) | ${c.scrollWidth} | ${c.clientWidth} | ${c.overflowOk ? 'ok' : 'OVERFLOW'} | ${c.beginOk ? 'ok' : 'OUT'} | ${c.begin.x},${c.begin.y},${c.begin.w},${c.begin.h} | ${c.minFontDefault === null ? 'n/a' : c.minFontDefault.toFixed(2)}px | ${c.animationsDefault}→${c.animationsReduced} | ${c.motionOk ? 'ok' : 'ANIMATION SURVIVES'} |`);
    }
  }
  if (hard.length) {
    md.push('\n### Hard defects');
    for (const d of hard) md.push(`- ${d.viewport} / ${d.game}: ${d.defect}`);
  }
  if (findings.length) {
    md.push('\n### Findings (non-hard, recorded for the report)');
    for (const f of findings) md.push(`- ${f.viewport} / ${f.game}: ${f.finding}`);
  }
  const mdText = md.join('\n');
  console.log('\n' + mdText);
  writeFileSync(`${OUT}/audit.json`, JSON.stringify(summary, null, 2));
  writeFileSync(`${OUT}/audit.md`, mdText);
  console.log(`\nwrote ${OUT}/audit.json and ${OUT}/audit.md`);
  process.exit(hard.length ? 1 : 0);
})();
