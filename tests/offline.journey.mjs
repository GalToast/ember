/**
 * Ember offline contract journey (wave-0 #27).
 *
 * First load populates the SW caches; then the context is taken offline, the page
 * is reloaded from scratch, and the app shell must render entirely from cache —
 * no network, no page errors. The splash surface is the first-night boot (no
 * completed night in persisted storage), so a fresh context renders the splash;
 * a returning context renders setup — either way the app shell must be visible.
 *
 * Run: node tests/offline.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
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

const shellTestIds = ['begin', 'names', 'modes', 'stage', 'night-ready-badge', 'setup-returning'];

async function shellVisible(page, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const tid of shellTestIds) {
      const n = await page.getByTestId(tid).count();
      if (n > 0) return { visible: true, via: `testid=${tid}` };
    }
    const rootText = await page.evaluate(() => (document.querySelector('#app')?.textContent || '').trim()).catch(() => '');
    if (rootText.length > 0) return { visible: true, via: '#app-text' };
    await page.waitForTimeout(250);
  }
  return { visible: false, via: 'timeout' };
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));

  try {
    // --- online load + SW settle ---
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await stepThroughSplash(page); // first-night splash; safe no-op otherwise
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
    // state-based: wait until the SW cache actually holds the shell document. caches.keys()
    // alone is too early — install opens the cache before addAll() populates it, so a fast
    // wait let the offline reload race the precache (Q0's original replacement flaked offline).
    await page.waitForFunction(async () => {
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        if (await cache.match('./index.html', { ignoreVary: true })) return true;
      }
      return false;
    }, null, { timeout: 20000 });
    check('service worker is controlling the page online', true);

    const cacheCount = await page.evaluate(async () => (await caches.keys()).length).catch(() => 0);
    check('caches are populated online', cacheCount > 0, `${cacheCount} cache(s)`);

    // --- offline reload from scratch ---
    await ctx.setOffline(true);
    const reload = await page.reload({ waitUntil: 'domcontentloaded' }).catch((e) => ({ error: e }));
    check('offline reload does not throw', !reload.error, String(reload.error || '').slice(0, 200));

    const shell = await shellVisible(page, 15000);
    check('app shell renders offline', shell.visible, shell.via);

    check('zero page errors (online + offline)', errors.length === 0, errors.join(' | ').slice(0, 300));
  } finally {
    await ctx.setOffline(false).catch(() => {});
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  console.log(fail === 0 ? 'OFFLINE JOURNEY PASS' : `OFFLINE JOURNEY FAIL (${fail} checks)`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('OFFLINE JOURNEY ERROR', e); process.exit(1); });
