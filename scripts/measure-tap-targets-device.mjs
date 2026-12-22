#!/usr/bin/env node
/**
 * Measure tap targets in the LIVE Ember WebView on the S23 over CDP.
 *
 * uiautomator cannot dump this app (WebView never idles — the dump came back 67 bytes), and eyeballing
 * a screenshot cannot measure a hit area. CDP gives the real DOM rects in CSS pixels, which is the only
 * honest check of the 44px floor on a 360x780 @ dpr3 device.
 *
 * Read-only: Runtime.evaluate of a measuring expression. No clicks, no navigation.
 */
const PORT = process.argv[2] || '9223';

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page' && (t.url || '').includes('ember')) || targets.find((t) => t.type === 'page');
if (!page) {
  console.error('no page target found:', targets.map((t) => `${t.type} ${t.url}`).join(', '));
  process.exit(2);
}
console.log(`page: ${page.title || '(no title)'} — ${page.url}`);

const expr = `(() => {
  const sel = 'button, a, input, select, textarea, label, [role="button"], [role="checkbox"], [role="switch"], [tabindex]:not([tabindex="-1"])';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    if (r.width < 1 || r.height < 1) continue;
    const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
    // for a checkbox wrapped in a label, the LABEL is the hit area — report the wrapper size too
    const wrap = el.closest('label');
    const wr = wrap ? wrap.getBoundingClientRect() : null;
    // A hit area can be expanded by an absolutely-positioned ::after (the release star and the
    // coach dismiss both do exactly that). The element rect alone would then UNDER-report the
    // real touch target and flag a fixed control as broken.
    let aw = r.width, ah = r.height;
    const af = getComputedStyle(el, '::after');
    if (af && af.content && af.content !== 'none' && af.position === 'absolute') {
      const t = parseFloat(af.top), l = parseFloat(af.left), rr = parseFloat(af.right), b = parseFloat(af.bottom);
      if ([t, l, rr, b].every((v) => !Number.isNaN(v))) {
        aw = Math.max(aw, r.width - l - rr);
        ah = Math.max(ah, r.height - t - b);
      }
    }
    out.push({
      tag: el.tagName.toLowerCase(),
      label,
      w: Math.round(aw * 10) / 10,
      h: Math.round(ah * 10) / 10,
      rectW: Math.round(r.width * 10) / 10,
      rectH: Math.round(r.height * 10) / 10,
      wrapW: wr ? Math.round(wr.width * 10) / 10 : null,
      wrapH: wr ? Math.round(wr.height * 10) / 10 : null,
    });
  }
  return JSON.stringify({ vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, els: out });
})()`;

const ws = new WebSocket(page.webSocketDebuggerUrl);
const done = new Promise((resolve, reject) => {
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id !== 1) return;
    if (msg.result?.exceptionDetails) return reject(new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 300)));
    resolve(JSON.parse(msg.result.result.value));
    ws.close();
  });
  ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))));
  setTimeout(() => reject(new Error('timeout 15s')), 15000);
});

const data = await done;
console.log(`viewport: ${data.vw}x${data.vh} CSS @ dpr ${data.dpr} — ${data.els.length} interactive elements`);

const below = [];
for (const el of data.els.sort((a, b) => Math.min(a.h, a.w) - Math.min(b.h, b.w))) {
  const effW = Math.max(el.w, el.wrapW ?? 0);
  const effH = Math.max(el.h, el.wrapH ?? 0);
  const small = Math.min(effW, effH) < 44;
  const line = `${effW.toFixed(1).padStart(6)} x ${effH.toFixed(1).padStart(5)}  ${el.tag.padEnd(7)} ${el.label}`;
  if (small) below.push(line);
  console.log((small ? '  BELOW ' : '  ok    ') + line);
}
console.log('');
if (below.length === 0) console.log(`TAP FLOOR PASS — every one of ${data.els.length} interactive elements is at least 44x44 CSS px`);
else {
  console.log(`TAP FLOOR FAIL — ${below.length} of ${data.els.length} below 44x44:`);
  for (const l of below) console.log('  ' + l);
  process.exitCode = 1;
}
