/** Measure the setup screen's vertical budget at several viewports. */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || 'C:/Users/HP/repos/semantic-explorer';
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const PORT = 4193;
const BASE = `http://127.0.0.1:${PORT}`;
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); if (r.ok) break; } catch { /* wait */ }
  await sleep(500);
}
const browser = await chromium.launch({ args: ['--no-sandbox'] });
for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }, { width: 1280, height: 720 }]) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const out = await page.evaluate(() => {
    const wrap = document.querySelector('.wrap');
    const kids = [...wrap.children].map((el) => {
      const r = el.getBoundingClientRect();
      const label = el.className?.toString().split(' ')[0] || el.tagName.toLowerCase();
      return `${label}:${Math.round(r.height)}`;
    });
    const btn = document.querySelector('[data-testid="start"]')?.getBoundingClientRect();
    const reason = document.querySelector('[data-testid="start-reason"]')?.getBoundingClientRect();
    const cs = getComputedStyle(wrap);
    return {
      contentH: Math.round(wrap.scrollHeight),
      viewH: window.innerHeight,
      overflow: Math.max(0, wrap.scrollHeight - window.innerHeight),
      justify: cs.justifyContent,
      kids,
      button: btn ? { top: Math.round(btn.top), bottom: Math.round(btn.bottom) } : null,
      reason: reason ? { top: Math.round(reason.top), bottom: Math.round(reason.bottom) } : null,
    };
  });
  console.log(`\n=== ${vp.width}x${vp.height} ===`);
  console.log(`content=${out.contentH} view=${out.viewH} overflow=${out.overflow} justify=${out.justify}`);
  console.log(`button  ${out.button ? `${out.button.top}..${out.button.bottom}` : 'n/a'}  reason ${out.reason ? `${out.reason.top}..${out.reason.bottom}` : 'n/a'}`);
  console.log('sections ' + out.kids.join(' '));
  await ctx.close();
}
await browser.close();
try { preview.kill(); } catch { /* gone */ }
