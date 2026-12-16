import { noteFailure, failureTotal, failures } from '../src/lib/diagnostics.ts';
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
console.log(fails.length === 0 ? `\nDIAGNOSTICS PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
process.exit(fails.length === 0 ? 0 : 1);
