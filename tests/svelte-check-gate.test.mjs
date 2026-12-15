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
// current diagnostic new, and --strict must fail.
const dir = mkdtempSync(path.join(tmpdir(), 'svelte-gate-'));
const emptyBaseline = path.join(dir, 'empty-baseline.json');
writeFileSync(emptyBaseline, `${JSON.stringify({ version: 1, counts: {}, totals: { errors: 0, warnings: 0 } })}\n`);
const strict = spawnSync(process.execPath, [checker, '--strict', '--baseline', emptyBaseline], {
  cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});
const strictOut = `${strict.stdout || ''}${strict.stderr || ''}`;
// Zero-baseline era (burned to 0, 2026-12-15): with no current diagnostics there
// is nothing for strict+empty-baseline to flag — it must PASS. The bite-proof
// above only applies while inherited diagnostics exist.
if (inheritedErrors > 0) {
  check('strict gate fails on new diagnostics', strict.status === 1, strictOut.slice(-500));
  check('strict gate names NEW diagnostics', strictOut.includes('NEW component diagnostics'), strictOut.slice(-500));
} else {
  check('strict gate passes at zero baseline (nothing new to flag)', strict.status === 0, strictOut.slice(-500));
}
rmSync(dir, { recursive: true, force: true });

const after = spawnSync(process.execPath, [checker], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
check('advisory gate remains green after strict probe', after.status === 0, `${after.stdout || ''}${after.stderr || ''}`.slice(-500));

console.log(`svelte-check-gate: ${ok} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
