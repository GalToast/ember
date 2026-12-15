import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checker = resolve(root, 'scripts', 'check-types.mjs');
const baselinePath = resolve(root, 'scripts', 'type-check-baseline.json');

function runChecker(extraArgs = []) {
  return spawnSync(process.execPath, [checker, ...extraArgs], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}

let ok = 0;
let fail = 0;
function check(name, condition, detail) {
  if (condition) {
    ok += 1;
    console.log(`ok   ${name}`);
  } else {
    fail += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
// Zero-diagnostic baseline is the goal state (burned to 0, 2026-12-15): the
// metadata shape matters, entry count does not. Non-empty is asserted nowhere.
check('baseline exists with stable signature metadata', baseline?.version === 1
  && typeof baseline?.signature === 'string'
  && typeof baseline?.diagnostics === 'object' && baseline.diagnostics !== null);

const clean = runChecker();
check('clean tree passes the baseline gate', clean.status === 0,
  `${clean.stdout || ''}${clean.stderr || ''}`.slice(-500));

// In-memory probe: no source file is written, so parallel lanes cannot see a
// transient error in their own `npm run check`.
const injected = runChecker(['--inject-probe']);
const injectedOutput = `${injected.stdout || ''}${injected.stderr || ''}`;
check('injected new diagnostic fails the gate', injected.status === 1, injectedOutput.slice(-500));
check('new diagnostic is named in the failure', injectedOutput.includes('__type_check_injected_probe__.ts')
  && injectedOutput.includes('99999'), injectedOutput.slice(-500));

const afterProbe = runChecker();
check('gate remains green after in-memory probe', afterProbe.status === 0,
  `${afterProbe.stdout || ''}${afterProbe.stderr || ''}`.slice(-500));

console.log(`type-check-gate: ${ok} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
