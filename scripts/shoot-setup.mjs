/**
 * Capture the Ember setup screen for the UI/UX ITEM 1 receipt.
 * Owns its own preview on a dedicated port (no collision with a lane's dev server),
 * clears the profile so every shot is a CLEAN first screen, then stops the preview.
 *
 * Run: node scripts/shoot-setup.mjs
 * Out: C:/tmp/ember-item1/*.png
 */
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || 'C:/Users/HP/repos/semantic-explorer';
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const PORT = Number(process.env.EMBER_JOURNEY_PORT || 4180);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'C:/tmp/ember-item1';
mkdirSync(OUT, { recursive: true });

const viteBin = 'node_modules/vite/bin/vite.js';
const preview = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
preview.stdout.on('data', (d) => { log += d; });
preview.stderr.on('data', (d) => { log += d; });

let up = false;
for (let i = 0; i < 60; i++) {
  if (preview.exitCode !== null) break;
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) });
    if (r.ok) { up = true; break; }
  } catch { /* not up yet */ }
  await sleep(500);
}
if (!up) {
  console.error(`preview never came up on ${BASE}\n${log.slice(-600)}`);
  try { preview.kill(); } catch { /* gone */ }
  process.exit(1);
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });

async function shot(name, viewport, prep) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  if (prep) await prep(page);
  await page.waitForTimeout(350);
  const path = `${OUT}/${name}.png`;
  await page.screenshot({ path, fullPage: true });
  console.log(`shot ${path}`);
  await ctx.close();
}

await shot('setup-clean-phone', { width: 390, height: 844 });
await shot('setup-clean-desktop', { width: 1280, height: 900 });
await shot('setup-players-phone', { width: 390, height: 844 }, async (page) => {
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
});
await shot('setup-advanced-phone', { width: 390, height: 844 }, async (page) => {
  await page.getByTestId('advanced-toggle').click();
});

await browser.close();
try { preview.kill(); } catch { /* gone */ }
console.log('done');
