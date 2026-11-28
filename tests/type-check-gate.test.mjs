import { spawnSync } from 'node:child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checker = resolve(root, 'scripts', 'check-types.mjs');
const baselinePath = resolve(root, 'scripts', 'type-check-baseline.json');
const probePath = resolve(root, 'src', '__typecheck_gate_probe__.ts');

function runChecker() {
  return spawnSync(process.execPath, [checker], {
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

try {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  check('baseline exists with stable signature metadata', baseline?.version === 1
    && typeof baseline?.signature === 'string'
    && Object.keys(baseline?.diagnostics || {}).length > 0);

  const clean = runChecker();
  check('clean tree passes the baseline gate', clean.status === 0, (clean.stdout + clean.stderr).slice(-500));

  writeFileSync(probePath, "export const probe: number = 'not a number';\n", 'utf8');
  const mutated = runChecker();
  const mutatedOutput = `${mutated.stdout || ''}${mutated.stderr || ''}`;
  check('new diagnostic fails the gate', mutated.status === 1, mutatedOutput.slice(-500));
  check('new diagnostic is named in the failure', mutatedOutput.includes('__typecheck_gate_probe__.ts')
    && mutatedOutput.includes('2322'), mutatedOutput.slice(-500));
} finally {
  try { unlinkSync(probePath); } catch { /* no probe file left behind */ }
}

const afterCleanup = runChecker();
check('probe cleanup restores green', afterCleanup.status === 0,
  `${afterCleanup.stdout || ''}${afterCleanup.stderr || ''}`.slice(-500));

console.log(`type-check-gate: ${ok} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
