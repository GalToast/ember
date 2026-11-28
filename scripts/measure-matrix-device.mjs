/**
 * Measure what the heat matrix costs on the actual handset.
 *
 * WHY: the component puts 70 cells, ~70 box-shadows, two gradients and a blurred light plane on screen at
 * once, plus a breathing animation on sleeping cells. Desktop Chromium says nothing about a phone GPU, and
 * this project has already been burned by trusting a desktop number (the card-art band measured
 * indistinguishable from a null control on the desktop and was re-measured on the S23 for that reason).
 *
 * Method: sample requestAnimationFrame deltas in the LIVE WebView, twice —
 *   1. control: Advanced closed, matrix not mounted
 *   2. matrix:  Advanced open, matrix mounted with 70 cells
 * Comparing the two isolates the component from the rest of the app. A zero-frame run is refused as
 * INCONCLUSIVE rather than reported as fast: no frames measured is not a green.
 *
 * CAVEATS, from an independent review of this script (2026-11-28) — keep them attached to any claim:
 *  · it samples the FIRST CDP page target, which is right on a single-WebView handset and wrong in general;
 *  · it runs control-then-matrix sequentially rather than interleaved, so thermal or load drift could bias
 *    the second run. Drift would tend to make run 2 WORSE, so an equal-or-better matrix p95 cannot
 *    manufacture a false "no cost" — but the claim stays "indistinguishable on this device", not
 *    "zero cost everywhere".
 */
import { createRequire } from 'node:module';
const require = createRequire('file:///C:/Users/HP/repos/ember/');

const PORT = process.argv[2] || '9223';
const MS = Number(process.argv[3] || 4000);

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) {
  console.error('  no page target');
  process.exit(2);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let nextId = 1;
const send = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout ${method}`));
      }
    }, 20000);
  });
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
});
await new Promise((r) => ws.addEventListener('open', r));

const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
};

const sampler = (ms) => `new Promise((done) => {
  const t = [];
  let last = performance.now();
  const stop = last + ${ms};
  function tick(now) {
    t.push(now - last);
    last = now;
    if (now < stop) requestAnimationFrame(tick);
    else {
      const s = t.slice(1).sort((a, b) => a - b);
      const q = (p) => s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null;
      done(JSON.stringify({
        frames: s.length,
        p50: q(0.5), p95: q(0.95),
        over16: s.filter((d) => d > 16.7).length,
        over33: s.filter((d) => d > 33).length,
      }));
    }
  }
  requestAnimationFrame(tick);
})`;

async function state() {
  return evalJs(`(() => {
    const adv = document.querySelector('[data-testid="advanced-toggle"]');
    const mx = document.querySelector('[data-testid="heat-matrix"]');
    return JSON.stringify({
      hasToggle: !!adv,
      advancedOpen: !!mx,
      cells: document.querySelectorAll('.mx-cell').length,
      awake: document.querySelector('.mx-hero b')?.textContent ?? null,
    });
  })()`);
}

const s0 = JSON.parse(await state());
if (!s0.hasToggle) {
  console.error('  the setup screen is not mounted — open the app on Setup first');
  process.exit(3);
}

// make sure the matrix starts CLOSED so run 1 is a control
if (s0.advancedOpen) {
  await evalJs(`document.querySelector('[data-testid="advanced-toggle"]').click()`);
  await new Promise((r) => setTimeout(r, 400));
}

const control0 = JSON.parse(await state());
console.log(`  control: advanced ${control0.advancedOpen ? 'open' : 'closed'}, ${control0.cells} cells mounted`);
await new Promise((r) => setTimeout(r, 500));
const control = JSON.parse(await evalJs(sampler(MS)));

await evalJs(`document.querySelector('[data-testid="advanced-toggle"]').click()`);
await new Promise((r) => setTimeout(r, 700));
const withMatrix0 = JSON.parse(await state());
console.log(`  matrix : advanced ${withMatrix0.advancedOpen ? 'open' : 'closed'}, ${withMatrix0.cells} cells, awake=${withMatrix0.awake}`);
if (!withMatrix0.advancedOpen || withMatrix0.cells < 70) {
  console.error('  the matrix did not mount — refusing to report a number for a screen that is not there');
  process.exit(4);
}
const withMatrix = JSON.parse(await evalJs(sampler(MS)));

const fmt = (r) =>
  `frames=${String(r.frames).padStart(3)}  p50=${r.p50?.toFixed(1) ?? '—'}ms  p95=${r.p95?.toFixed(1) ?? '—'}ms  >16.7ms=${r.over16}  >33ms=${r.over33}`;

console.log('');
console.log(`  control (no matrix) : ${fmt(control)}`);
console.log(`  matrix  (70 cells)  : ${fmt(withMatrix)}`);

const noFrames = control.frames < 10 || withMatrix.frames < 10;
if (noFrames) {
  console.log('\n  INCONCLUSIVE — fewer than 10 frames sampled in one or both runs; not a verdict');
  process.exit(5);
}

const delta = (withMatrix.p50 ?? 0) - (control.p50 ?? 0);
const verdict = Math.abs(delta) <= 2 && withMatrix.p95 <= control.p95 + 4;
console.log(`\n  delta p50 ${delta >= 0 ? '+' : ''}${delta.toFixed(1)}ms · p95 delta ${((withMatrix.p95 ?? 0) - (control.p95 ?? 0)).toFixed(1)}ms`);
console.log(verdict ? '  MATRIX COST INDISTINGUISHABLE from the control on this device' : '  MATRIX COSTS MEASURABLE FRAME TIME — investigate before shipping');
ws.close();
process.exit(verdict ? 0 : 1);
