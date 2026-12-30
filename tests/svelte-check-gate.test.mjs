import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checker = path.join(root, 'scripts', 'check-svelte.mjs');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
let ok = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { ok += 1; console.log(`ok   ${name}`); }
  else { fail += 1; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};

check('svelte-check script is wired advisory', pkg.scripts?.['check:svelte'] === 'node scripts/check-svelte.mjs');
check('blocking check remains tsc-only', pkg.scripts?.check === 'node scripts/check-types.mjs');
check('svelte config exists', !!readFileSync(path.join(root, 'svelte.config.js'), 'utf8').includes('vitePreprocess'));

const advisory = spawnSync(process.execPath, [checker], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const advisoryOut = `${advisory.stdout || ''}${advisory.stderr || ''}`;
check('advisory gate exits 0 on inherited baseline', advisory.status === 0, advisoryOut.slice(-500));
// Expected count comes from the baseline itself — the old hardcoded '34' drifted
// to 18 and sat orphaned; a baseline-derived number cannot go stale.
const baselineCounts = JSON.parse(readFileSync(path.join(root, 'scripts', 'svelte-check-baseline.json'), 'utf8')).counts || {};
const inheritedErrors = Object.values(baselineCounts).reduce((n, c) => n + (c.errors || 0), 0);
check('advisory gate names the inherited error count', advisoryOut.includes(`${inheritedErrors} errors`), advisoryOut.slice(-500));

// Prove the gate bites without mutating src: an empty baseline makes every
// current diagnostic new, and --strict must fail. 2026-12-28 (pi-main): the old
// premise "after warning burnout current diagnostics = 0" was falsified — the
// wrapper's parser missed svelte-check 4.7.8's "Warn:" prefix, so the burnout
// measured 0 that was never real (28 warnings across 4 files). With nonzero real
// diagnostics the correct clean-path-adjacent assertion is the BITE: strict +
// empty baseline must exit nonzero and name NEW diagnostics. If a future burnout
// truly zeroes the tree, flip these two checks back to the status===0 form.
const dir = mkdtempSync(path.join(tmpdir(), 'svelte-gate-'));
const emptyBaseline = path.join(dir, 'empty-baseline.json');
writeFileSync(emptyBaseline, `${JSON.stringify({ version: 1, counts: {}, totals: { errors: 0, warnings: 0 } })}\n`);
const strict = spawnSync(process.execPath, [checker, '--strict', '--baseline', emptyBaseline], {
  cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});
const strictOut = `${strict.stdout || ''}${strict.stderr || ''}`;
check('strict gate BITES on empty baseline (nonzero current diagnostics)', strict.status !== 0, strictOut.slice(-500));
check('strict bite names the NEW diagnostics', strictOut.includes('NEW component diagnostics'), strictOut.slice(-500));

// Crash + clean-tree handling via a fake checker (EMBER_SVELTE_CHECK_BIN).
{
  const fake = (body) => {
    const p = path.join(dir, `fake-${Math.random().toString(36).slice(2)}.mjs`);
    writeFileSync(p, body);
    return p;
  };
  const runFake = (bin, extra = []) => spawnSync(process.execPath, [checker, '--strict', ...extra], {
    cwd: root, encoding: 'utf8', env: { ...process.env, EMBER_SVELTE_CHECK_BIN: bin },
  });
  const crashBin = fake("console.log('src/App.svelte:1:1'); console.log('Warn: something'); process.exit(2);");
  const crash = runFake(crashBin);
  check('checker crash fails --strict', crash.status === 1 && /CRASHED/.test(`${crash.stdout}${crash.stderr}`), `${crash.status}`);
  const truncBin = fake("console.log('partial'); process.exit(0);");
  check('missing summary fails', runFake(truncBin).status === 1);
  const cleanBin = fake("console.log('svelte-check found 0 errors and 0 warnings'); process.exit(0);");
  const clean = runFake(cleanBin);
  check('clean tree passes --strict', clean.status === 0, `${clean.stdout}${clean.stderr}`.slice(-300));
}

rmSync(dir, { recursive: true, force: true });

const after = spawnSync(process.execPath, [checker], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
check('advisory gate remains green after strict probe', after.status === 0, `${after.stdout || ''}${after.stderr || ''}`.slice(-500));

console.log(`svelte-check-gate: ${ok} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
