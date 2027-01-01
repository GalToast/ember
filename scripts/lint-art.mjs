/**
 * Card art conformance gate.
 *
 * WHY: the card art band will be generated (a Python rig emits SVG, one scene per card). Generated
 * art at scale is exactly where a phone WebView dies: a filter here, an animated `width` there, 600
 * uncompressed SVG blobs in the bundle, a missing aria-hidden on every silhouette. Those are
 * mechanical properties, so they get a mechanical check rather than a review by eye.
 *
 * The contract, per the engine design (2026-11-25):
 *   1. Animate transform and opacity ONLY. Everything else either triggers layout or forces paint;
 *      a single animated `fill` is fine once but not across 600 scenes on a mid-range phone.
 *   2. Every scene needs a prefers-reduced-motion rule that actually neutralises its animations.
 *   3. Decorative art must be hidden from assistive tech (aria-hidden or role=presentation).
 *   4. No external references — art ships in the bundle and must render offline.
 *   5. No script, no event handlers, no SMIL (<animate>/<set>): motion is declarative CSS so it
 *      obeys reduced-motion and can be measured.
 *   6. Bounded cost: file size, element count, and no filter/will-change tricks.
 *
 * Usage:
 *   node scripts/lint-art.mjs <file.svg> [more.svg ...]
 *   node scripts/lint-art.mjs --dir public/deck-faces --max-elements 600
 *   node scripts/lint-art.mjs --html page.html   # lint the <svg> blocks inside an HTML preview
 *
 * --max-elements raises the element cap for a named profile only. The default
 * 400 is the generated-scene contract (hundreds of scenes in one bundle).
 * The deck plates are static engravings loaded one-per-card via <img>; their
 * h9 tier measures 577 elements, so `npm run lint:art` checks them at 600 —
 * a ratchet just above measured reality, not an open door.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const MAX_BYTES = 120 * 1024;
const MAX_ELEMENTS = 400;
const maxElementsArg = process.argv.indexOf('--max-elements');
const MAX_ELEMENTS_OVERRIDE = maxElementsArg >= 0 ? Number(process.argv[maxElementsArg + 1]) : null;
if (maxElementsArg >= 0 && (!Number.isInteger(MAX_ELEMENTS_OVERRIDE) || MAX_ELEMENTS_OVERRIDE <= 0)) {
  console.error('lint-art: --max-elements needs a positive integer');
  process.exit(1);
}
const ALLOWED_ANIMATED = new Set(['transform', 'opacity']);

const LAYOUT_PROPS = new Set([
  'width', 'height', 'top', 'left', 'right', 'bottom', 'inset',
  'margin', 'margin-top', 'margin-left', 'margin-right', 'margin-bottom',
  'padding', 'padding-top', 'padding-left', 'padding-right', 'padding-bottom',
  'font-size', 'line-height', 'letter-spacing', 'gap', 'border-radius',
  'stroke-width', 'stroke-dasharray', 'stroke-dashoffset',
]);

/** Return the body of every `@keyframes name { ... }` in a stylesheet, brace-matched. */
function keyframeBodies(css) {
  const out = [];
  const re = /@keyframes\s+[\w-]+/g;
  let m;
  while ((m = re.exec(css))) {
    const open = css.indexOf('{', m.index);
    if (open === -1) continue;
    let depth = 0;
    let i = open;
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    out.push({ name: m[0].replace('@keyframes', '').trim(), body: css.slice(open + 1, i) });
  }
  return out;
}

/** Return the brace-matched body of the first block opened by `re`. */
function blockAfter(css, re) {
  const m = re.exec(css);
  if (!m) return null;
  const open = css.indexOf('{', m.index);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return null;
}

function lintSvg(source, label) {
  const errs = [];
  const warns = [];
  const bytes = Buffer.byteLength(source, 'utf8');

  if (bytes > MAX_BYTES) errs.push(`${Math.round(bytes / 1024)}KB exceeds the ${MAX_BYTES / 1024}KB per-scene cap`);
  if (!/viewBox\s*=/.test(source)) errs.push('no viewBox (scene cannot scale)');
  if (!/aria-hidden\s*=\s*["']true["']/.test(source) && !/role\s*=\s*["']presentation["']/.test(source))
    errs.push('decorative art is exposed to assistive tech (needs aria-hidden="true" or role="presentation")');
  if (/<script[\s>]/i.test(source)) errs.push('<script> present');
  if (/\son[a-z]+\s*=/i.test(source)) errs.push('inline event handler present');
  if (/<animate[\s>]|<set[\s>]|<animateTransform[\s>]/i.test(source)) errs.push('SMIL animation present (use CSS keyframes)');
  // xmlns="http://www.w3.org/2000/svg" is a namespace name, never fetched —
  // every plate failed this rule on that string alone (overflow 30/30).
  const fetchable = source.replace(/\sxmlns(?::[\w-]+)?\s*=\s*["'][^"']*["']/gi, '');
  if (/https?:\/\/|\burl\(\s*["']?(https?:)?\/\//i.test(fetchable)) errs.push('external reference (art must render offline)');
  if (/filter\s*:/.test(source)) errs.push('CSS filter (expensive paint)');
  if (/will-change\s*:/.test(source)) warns.push('will-change present (transform/opacity are already composited)');

  const elements = (source.match(/<[a-zA-Z][\w:-]*/g) || []).length;
  const cap = MAX_ELEMENTS_OVERRIDE ?? MAX_ELEMENTS;
  if (elements > cap) errs.push(`${elements} elements exceeds the ${cap} cap`);

  const styleBlocks = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const frames = keyframeBodies(styleBlocks);

  if (frames.length) {
    const seen = new Map();
    for (const { name, body } of frames) {
      for (const prop of body.matchAll(/([a-z-]+)\s*:/g)) {
        const p = prop[1];
        if (LAYOUT_PROPS.has(p)) errs.push(`@keyframes ${name} animates layout/paint-cost property "${p}"`);
        else if (!ALLOWED_ANIMATED.has(p) && p !== 'animation' && p !== 'animation-timing-function') {
          seen.set(p, (seen.get(p) || 0) + 1);
        }
      }
    }
    for (const [p, n] of seen) {
      errs.push(`@keyframes animates "${p}" ${n}x — the contract allows transform/opacity only`);
    }
    const rm = blockAfter(styleBlocks, /@media\s*\(prefers-reduced-motion\s*:\s*reduce\)/i);
    if (!rm) errs.push('animations present but no prefers-reduced-motion block');
    else if (!/animation\s*:\s*none/i.test(rm)) errs.push('prefers-reduced-motion block does not neutralise animation (needs animation: none)');
  }

  return { label, errs, warns, bytes, elements, frames: frames.length, animated: frames.length > 0 };
}

function svgsFromHtml(html) {
  const out = [];
  const re = /<svg[\s\S]*?<\/svg>/gi;
  let m;
  let i = 0;
  while ((m = re.exec(html))) out.push({ label: `embedded svg #${++i}`, source: m[0] });
  return out;
}

const args = process.argv.slice(2);
const inputs = [];

if (args.includes('--dir')) {
  const dir = args[args.indexOf('--dir') + 1];
  if (!existsSync(dir)) {
    // Green-by-vacancy is how this gate lied: a nonexistent dir checked
    // nothing and exited 0. Fail loud until the art pipeline produces it.
    console.error(`lint-art: ${dir} does not exist — nothing was checked; refusing to pass`);
    process.exit(1);
  }
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
    inputs.push({ label: path.join(dir, f), source: readFileSync(path.join(dir, f), 'utf8') });
  }
  if (inputs.length === 0) {
    console.error(`lint-art: ${dir} has no .svg files — nothing was checked; refusing to pass`);
    process.exit(1);
  }
} else if (args.includes('--html')) {
  const file = args[args.indexOf('--html') + 1];
  if (!existsSync(file)) {
    console.error(`lint-art: no such file ${file}`);
    process.exit(1);
  }
  inputs.push(...svgsFromHtml(readFileSync(file, 'utf8')));
  if (inputs.length === 0) {
    console.error('lint-art: no <svg> blocks found in that HTML — nothing was checked; refusing to pass');
    process.exit(1);
  }
} else {
  const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--max-elements');
  if (files.length === 0) {
    console.error('usage: node scripts/lint-art.mjs <file.svg|--dir DIR|--html PAGE.html>');
    process.exit(1);
  }
  for (const f of files) {
    if (!existsSync(f) || statSync(f).isDirectory()) {
      console.error(`lint-art: not a file: ${f}`);
      process.exit(1);
    }
    inputs.push({ label: f, source: readFileSync(f, 'utf8') });
  }
}

let failed = 0;
let warned = 0;
for (const { label, source } of inputs) {
  const r = lintSvg(source, label);
  const kib = Math.round(r.bytes / 1024);
  if (r.errs.length === 0) {
    console.log(`ok   ${label} — ${r.frames} keyframes, ${r.elements} elements, ${kib}KB`);
  } else {
    failed++;
    console.log(`FAIL ${label} — ${r.frames} keyframes, ${r.elements} elements, ${kib}KB`);
    for (const e of r.errs) console.log(`       ${e}`);
  }
  if (r.warns.length) {
    warned++;
    for (const w of r.warns) console.log(`       note: ${w}`);
  }
}

console.log(
  failed === 0
    ? `\nART CONTRACT PASS — ${inputs.length} scene(s) checked${warned ? `, ${warned} with notes` : ''}`
    : `\n${failed} of ${inputs.length} scene(s) FAILED the art contract`,
);
process.exit(failed === 0 ? 0 : 1);
