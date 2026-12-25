import { noteFailure, failureTotal, failures } from '../src/lib/diagnostics.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { get } from 'svelte/store';
let pass = 0; const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
ok('zero failures initially', failureTotal() === 0, failureTotal());
noteFailure('audio');
noteFailure('audio');
noteFailure('net');
ok('counts per domain', get(failures).audio === 2 && get(failures).net === 1, JSON.stringify(get(failures)));
ok('total sums domains', failureTotal() === 3, failureTotal());
// W1 #473: no component may hand-roll an Object.values($failures).reduce total.
const components = readdirSync('src/components', { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? readdirSync(`src/components/${e.name}`).map((f) => `src/components/${e.name}/${f}`) : [`src/components/${e.name}`])
  .filter((f) => f.endsWith('.svelte'));
const handRolls = components.filter((f) => /Object\.values\(\$?failures?\)\.reduce/.test(readFileSync(f, 'utf8')));
ok('no component hand-rolls the failure total', handRolls.length === 0, handRolls.join(', '));
console.log(fails.length === 0 ? `\nDIAGNOSTICS PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
process.exit(fails.length === 0 ? 0 : 1);
