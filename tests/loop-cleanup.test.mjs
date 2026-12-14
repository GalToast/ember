/**
 * Loop-cleanup contract (next-50 B11).
 *
 * A setInterval started in a component without a clearInterval leaks for the
 * app's lifetime after the component unmounts (Svelte does not auto-clear it).
 * Mesh.svelte shipped exactly that (audit 2026-12-13). This pin is deliberately
 * coarse and honest: any source file that STARTS an interval must also have the
 * matching clear (typically in onMount's cleanup). It cannot prove the pairing
 * is correct at runtime, but it makes the leak class impossible to reintroduce
 * silently.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.(svelte|ts|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]):/, '$1:'));
let offenders = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  if (!src.includes('setInterval(')) continue;
  const hasClear = src.includes('clearInterval(');
  ok(`${f.replace(/.*src[\\/]/, 'src/')} clears its interval`, hasClear);
  if (!hasClear) offenders++;
}

ok('interval-starter audit ran (not vacuous)', files.length > 0, `${files.length} files scanned`);
console.log(failed ? `\nLOOP-CLEANUP FAIL (${failed})` : '\nLOOP-CLEANUP PASS');
process.exit(failed ? 1 : 0);
