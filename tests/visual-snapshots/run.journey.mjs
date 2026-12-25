#!/usr/bin/env node
/**
 * QA2 (#42) — visual regression snapshots for key Ember frames.
 *
 * Captures each frame at 390x844 against the built dist served by a local
 * preview and sharp-compares it to a win32-generated baseline under
 * tests/visual-baselines/.
 *
 * CI safety: baselines are generated on this Windows machine; Chromium/font
 * rendering differs across OS (fonts, subpixel AA), so pixel comparison only
 * runs on win32. On any other platform this prints a clear SKIP message and
 * exits 0 (no compare, no fail):
 *
 *   SKIP visual snapshots: baselines are win32-generated (platform is linux)
 *
 * Draws are determinized by stubbing Math.random to a constant (Playwright
 * init script) so the same card renders every run; baselines are therefore
 * stable across re-runs on win32.
 *
 *   UPDATE_VISUALS=1  regenerate every baseline from the current capture, exit 0
 *   VISUAL_TOL        per-channel abs-diff tolerance, 0-255 (default 30)
 *   VISUAL_MAX_PCT    max % of pixels allowed to differ beyond tolerance (default 1.0)
 *   BASE              preview URL (default http://127.0.0.1:4246)
 *
 * Frames (390x844): setup, play (card stage), pause-recap, celebration,
 * games hub, stack-intro, stack-run, stack-end, privacy, recovery.
 *
 * Run (this worktree, preview already serving the built dist on :4246):
 *   BASE=http://127.0.0.1:4246 node tests/visual-snapshots/run.journey.mjs
 *   UPDATE_VISUALS=1 BASE=http://127.0.0.1:4246 node tests/visual-snapshots/run.journey.mjs   # regen baselines
 *
 * Preview:
 *   node node_modules/vite/bin/vite.js build
 *   node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4246 --strictPort
 *
 * This suite lives under tests/visual-snapshots/ (not a top-level *.journey.mjs)
 * so run-journeys auto-discovery and the journey orphan-guard count stay
 * untouched (docs/counts-registry.json is not edited by this ticket).
 */
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { stepThroughSplash } from '../lib/splash.mjs';
import { finishToCelebration } from '../lib/closing.mjs';
import { comparePng } from './compare.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4246';
const VIEWPORT = { width: 390, height: 844 };
const ROOT = process.cwd();
const BASELINE_DIR = path.join(ROOT, 'tests/visual-baselines');
const ACTUAL_DIR = path.join(ROOT, 'tests/.visual-actual');
const UPDATE = process.env.UPDATE_VISUALS === '1';
const IS_WIN32 = process.platform === 'win32';
const TOL = Number(process.env.VISUAL_TOL || 30);
const MAX_PCT = Number(process.env.VISUAL_MAX_PCT || 1.0);

mkdirSync(ACTUAL_DIR, { recursive: true });
mkdirSync(BASELINE_DIR, { recursive: true });

let pass = 0, fail = 0, created = 0;

function log(...a) { console.log(...a); }
function ok(name, cond, detail = '') {
  if (cond) { pass++; log(`  ok  ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail++; log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

async function snap(page, name) {
  const buf = await page.screenshot(); // viewport = 390x844
  writeFileSync(path.join(ACTUAL_DIR, `${name}.png`), buf);
  const baseFile = path.join(BASELINE_DIR, `${name}.png`);
  let haveBase = false;
  try { readFileSync(baseFile); haveBase = true; } catch { /* no baseline yet */ }
  if (UPDATE || !haveBase) {
    writeFileSync(baseFile, buf);
    created++;
    log(`  BASELINE ${name} ${haveBase ? 'regenerated' : 'created'} (tests/visual-baselines/${name}.png)`);
    return;
  }
  const res = await comparePng(buf, readFileSync(baseFile), { perChannelTol: TOL, maxPctDiff: MAX_PCT });
  const good = res.pass;
  if (good) pass++; else fail++;
  log(`  ${good ? 'ok  ' : 'FAIL'} visual ${name} diff=${(res.pctDiff ?? 0).toFixed(3)}% (${res.diffCount ?? 0}/${res.total ?? 0}) tol=${TOL} max=${MAX_PCT}%${res.reason ? ' | ' + res.reason : ''}`);
}

async function bootToSetup(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  // Cache Storage (offline prefetch) persists across runs and flips the
  // night-ready-badge on setup; clear it so setup renders identically every run.
  try {
    await page.evaluate(async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }).catch(() => { });
  } catch { /* cache API may not be ready yet */ }
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.waitForFunction(() => !!document.querySelector('[data-testid="name-a"]'), { timeout: 10000 }).catch(() => { });
}

async function newPage(context) {
  const page = await context.newPage();
  page.on('pageerror', (e) => log(`  pageerror: ${e.message}`));
  await page.emulateMedia({ reducedMotion: 'reduce' }); // keep frames static across re-runs
  return page;
}

(async () => {
  // Platform gate: win32-only pixel comparison; everything else skips cleanly.
  if (!IS_WIN32) {
    console.log(`SKIP visual snapshots: baselines are win32-generated (platform is ${process.platform}), pixel comparison disabled, exit 0`);
    process.exit(0);
  }

  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: false });
  // Determinize card draws so baselines are stable across re-runs.
  await context.addInitScript(() => { Math.random = () => 0.42; });

  // ---- Page A: setup -> play -> pause-recap -> celebration ----
  {
    const page = await newPage(context);
    await bootToSetup(page);
    await page.getByTestId('name-a').fill('Fred');
    await page.getByTestId('name-b').fill('Christen');
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid="start"]'); return !!b && !b.disabled; }, { timeout: 15000 });
    await snap(page, 'setup');                                  // setup, names filled, start enabled
    await page.getByTestId('start').click();
    await page.getByTestId('card').waitFor({ state: 'visible', timeout: 15000 });
    await snap(page, 'play');                                   // card/play stage, first card dealt
    await page.getByTestId('pause').click();
    await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 5000 });
    await snap(page, 'pause-recap');                            // pause recap overlay
    await page.getByTestId('pause-resume').click();
    await page.getByTestId('pause-overlay').waitFor({ state: 'detached', timeout: 5000 });
    for (let i = 0; i < 2; i++) {                               // deal two more cards (3 total)
      const before = await page.locator('[data-testid="card"]').first().innerText().catch(() => '');
      await page.waitForFunction(() => { const b = document.querySelector('[data-testid="next"]'); return !!b && !b.disabled; }, { timeout: 15000 });
      await page.getByTestId('next').click();
      await page.waitForFunction((p) => { const el = document.querySelector('[data-testid="card"]'); return !!el && (el.innerText || '').trim() !== p; }, before.trim(), { timeout: 10000 }).catch(() => { });
    }
    await page.getByTestId('dock-more').click();
    await page.locator('.icon-btn.end').click();
    await page.getByTestId('end-confirm-yes').click();
    await finishToCelebration(page, { timeout: 10000 });        // warm landing -> closing ritual -> celebration
    await snap(page, 'celebration');                            // celebration / finale recap
    await page.close();
  }

  // ---- Page B: games hub -> stack intro -> stack run -> stack end ----
  {
    const page = await newPage(context);
    await bootToSetup(page);
    await (await dockOpen(page, 'games-open')).click();
    await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
    await snap(page, 'hub');                                    // games hub
    await page.getByTestId('games-game-stack').click();
    await page.getByTestId('stack').waitFor({ timeout: 15000 });
    await snap(page, 'stack-intro');                            // stack intro (data-phase intro)
    await page.getByTestId('stack-begin').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="stack"]').getAttribute('data-phase') === 'run', { timeout: 10000 });
    await snap(page, 'stack-run');                              // stack run
    await page.getByTestId('stack-end').waitFor({ timeout: 25000 }); // ~6.2s: 8 missed beats in act 1
    await snap(page, 'stack-end');                              // stack end (loss)
    await page.close();
  }

  // ---- Page C: privacy screen ----
  {
    const page = await newPage(context);
    await bootToSetup(page);
    await (await dockOpen(page, 'privacy-open')).click();
    await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 10000 });
    await snap(page, 'privacy');                                // privacy screen
    await page.close();
  }

  // ---- Page D: recovery screen (uncaught error, easily triggered) ----
  {
    const page = await newPage(context);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await stepThroughSplash(page);
    await page.waitForFunction(() => (document.querySelector('#app')?.children.length ?? 0) > 0, { timeout: 10000 });
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'qa2 visual recovery boom', error: new Error('qa2 visual recovery boom') }));
    });
    await page.getByTestId('recovery-screen').waitFor({ state: 'visible', timeout: 5000 });
    await snap(page, 'recovery');                               // recovery screen
    await page.close();
  }

  await browser.close();

  const frames = ['setup', 'play', 'pause-recap', 'celebration', 'hub', 'stack-intro', 'stack-run', 'stack-end', 'privacy', 'recovery'];
  log(`\n${fail === 0 ? 'VISUAL SNAPSHOTS PASS' : 'VISUAL SNAPSHOTS FAIL'} (${pass} pass, ${fail} fail, ${created} baseline${created === 1 ? '' : 's'} created)  tol=${TOL} maxPct=${MAX_PCT}%`);
  log(`frames: ${frames.join(', ')}`);
  log(`baselines: tests/visual-baselines/  actual: tests/.visual-actual/`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('VISUAL SNAPSHOTS ERROR', e); process.exit(2); });
