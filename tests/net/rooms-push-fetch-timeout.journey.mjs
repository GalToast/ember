/**
 * Push register-fetch wedge pin (support #2 follow-up, S21 device-proof
 * 2026-12-16): after permission grant + subscribe, togglePush registers the
 * subscription per room via fetch. Those fetches had NO timeout — a stalled
 * funnel left pushBusy=true forever (toggle disabled, no error, no subs).
 * Fix: AbortSignal.timeout(5000) on subscribe/unsubscribe/register fetches.
 *
 * This journey stalls the register endpoint for 30s (route interception) and
 * asserts the toggle re-enables within 8s. Without the fix it stays disabled
 * (test fails); with it, the 5s abort unwinds through finally.
 *
 * pushManager is stubbed (headless Chromium has no FCM): serviceWorker.ready
 * resolves a fake registration whose subscribe() returns a fake subscription.
 * Needs: preview at BASE (env-baked VITE_ROOMS_URL) + store at ROOMS_URL.
 * PORT DISCIPLINE: isolation preview port (scripts/ports.mjs) — verify the
 * served chunk is YOUR build (see rooms-double-submit header).
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const STORE = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  permissions: ['notifications'],
});
const page = await ctx.newPage();

// Fake push surface: ready + subscribe resolve immediately with a stub sub.
await page.addInitScript(() => {
  const fakeSub = {
    endpoint: 'https://push.example.test/sub-stub',
    toJSON: () => ({ endpoint: 'https://push.example.test/sub-stub', keys: { p256dh: 'stub', auth: 'stub' } }),
    unsubscribe: async () => true,
  };
  const fakeReg = {
    scope: location.origin + '/',
    pushManager: {
      subscribe: async () => fakeSub,
      getSubscription: async () => fakeSub,
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      ready: Promise.resolve(fakeReg),
      register: async () => fakeReg,
      getRegistration: async () => fakeReg,
      getRegistrations: async () => [fakeReg],
      controller: null,
      addEventListener: () => {},
    },
  });
  Object.defineProperty(window, 'PushManager', {
    configurable: true,
    value: function PushManager() {},
  });
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: {
      permission: 'granted',
      requestPermission: async () => 'granted',
    },
  });
});

// Stall ONLY the register endpoints; everything else passes through.
await page.route('**/room/*/subscribe', async (route) => {
  await new Promise((r) => setTimeout(r, 30000));
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }).catch(() => {});
});

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(page);
const open = (await dockOpen(page, 'games-open'));
const ready = await open.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false);
if (!ready) await page.getByTestId('begin').first().click({ timeout: 10000 });
await open.click();
await page.getByTestId('games-hub').waitFor({ timeout: 20000 });

// Create a real room so the register loop has a token-bearing room to stall on.
await page.getByTestId('rooms-new').click();
await page.waitForTimeout(200);
await page.getByTestId('rooms-new-hot-cold').click();
await page.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
const code = (await page.getByTestId('hot-cold-room-code').textContent())?.trim() ?? '';
check('room created for register loop', /^[A-Z2-9]{4}$/.test(code), code);
// Return to the hub via fresh load (same context: identity + tokens persist).
await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(page);
const open2 = (await dockOpen(page, 'games-open'));
const ready2 = await open2.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false);
if (!ready2) await page.getByTestId('begin').first().click({ timeout: 10000 }).catch(() => {});
await open2.click();
await page.getByTestId('games-hub').waitFor({ timeout: 20000 });

// Toggle ON: subscribe(stubbed, instant) -> register fetch stalls 30s ->
// 5s AbortSignal must unwind pushBusy well before the stall ends.
const toggle = page.getByTestId('rooms-push-toggle');
// The toggle only renders when the build has a VAPID public key. A build without it
// cannot exercise push at all - say so loudly instead of crashing with no summary.
const hasToggle = await toggle.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
if (!hasToggle) {
  console.log('SKIP rooms-push-fetch-timeout: push toggle absent (VITE_VAPID_PUBLIC not baked into this build)');
  process.exit(0);
}
await toggle.click();
const t0 = Date.now();
let reenabledAt = -1;
for (let i = 0; i < 16; i++) {
  await page.waitForTimeout(500);
  const disabled = await toggle.isDisabled().catch(() => false);
  if (!disabled) { reenabledAt = Date.now() - t0; break; }
}
check('toggle un-buses despite 30s-stalled register endpoint', reenabledAt >= 0 && reenabledAt < 8000, { reenabledAt });

await browser.close();
console.log(`rooms-push-fetch-timeout: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
