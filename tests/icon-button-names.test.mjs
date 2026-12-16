/**
 * Icon-button naming guard (support #44): every button element in svelte sources
 * must have an accessible name — visible text (including {expressions}),
 * aria-label, or aria-labelledby. Census at introduction (2026-12-16):
 * 235 buttons, 22 aria-labelled, 213 text-named, 0 icon-only-unlabelled.
 * A future icon-only button without a name fails here.
 *
 * Scanner is brace/quote-aware (attrs may contain `>` inside {…}).
 * Run: node tests/icon-button-names.test.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

function* svelteFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* svelteFiles(p);
    else if (e.name.endsWith('.svelte')) yield p;
  }
}

/** Find index of the `>` closing a tag starting before `from`, respecting quotes + {} depth. */
function tagEnd(s, from) {
  let depth = 0, quote = null;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  return -1;
}

const offenders = [];
let total = 0;
for (const file of svelteFiles(join(ROOT, 'src'))) {
  const s = readFileSync(file, 'utf8');
  let idx = 0;
  while (true) {
    const start = s.indexOf('<button', idx);
    if (start < 0) break;
    const gt = tagEnd(s, start);
    if (gt < 0) break;
    const attrs = s.slice(start, gt);
    const close = s.indexOf('</button>', gt);
    if (close < 0) break;
    const inner = s.slice(gt + 1, close);
    total++;
    const named = /aria-label|aria-labelledby/.test(attrs);
    const visible = inner.replace(/<[^>]+>/g, ' ');
    const hasText = /[A-Za-z0-9]/.test(visible);
    if (!named && !hasText) {
      offenders.push(`${file.replace(ROOT, '')}:${s.slice(0, start).split('\n').length}`);
    }
    idx = close + 9;
  }
}

ok(`census scanned ${total} buttons`, total > 200, `total=${total}`);
ok('every button has an accessible name (icon-only set empty)', offenders.length === 0, offenders.join(', '));
console.log(`\nicon-button-names: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
