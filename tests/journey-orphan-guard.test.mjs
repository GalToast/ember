/**
 * Journey orphan guard (top-50 improvements #35).
 *
 * Unit suites have a list + --check orphan guard (run-unit-tests.mjs). Journey suites are
 * auto-discovered (readdirSync tests/*.journey.mjs), so a deleted suite just vanishes from
 * the count. This pins the disk-vs-registry invariant and proves --check fails on drift.
 */
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts/run-journeys.mjs');

let failed = 0;
const ok = (n, c, d = '') => {
  if (c) console.log(`ok   ${n}`);
  else { failed++; console.log(`FAIL ${n}${d ? ' — ' + d : ''}`); }
};

const reg = JSON.parse(readFileSync(path.join(ROOT, 'docs/counts-registry.json'), 'utf8'));
const onDisk = readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.journey.mjs'));
ok('counts-registry tests.journey is a number', typeof reg?.tests?.journey === 'number');
ok('journey suites on disk == registry', onDisk.length === reg.tests.journey, `${onDisk.length} vs ${reg?.tests?.journey}`);

const run = (env = {}) => spawnSync(process.execPath, [SCRIPT, '--check'], { encoding: 'utf8', env: { ...process.env, ...env } });

const good = run();
ok('--check exits 0 on current state', good.status === 0, (good.stderr || '').trim().slice(0, 160));
ok('--check says what it checked', /journey suites match registry/.test(good.stdout || ''), (good.stdout || '').trim());

// drift fixture: registry says a different count than disk -> must fail loudly (exit 1)
const tmp = mkdtempSync(path.join(os.tmpdir(), 'journey-orphan-'));
const badReg = path.join(tmp, 'counts.json');
writeFileSync(badReg, JSON.stringify({ tests: { journey: reg.tests.journey + 1 } }));
const drift = run({ EMBER_COUNTS_REGISTRY: badReg });
ok('--check fails on count drift (exit 1)', drift.status === 1, `status=${drift.status}`);
ok('--check names the drift', /journey suite drift/.test(drift.stderr || ''), (drift.stderr || '').trim().slice(0, 120));

// missing registry -> exit 1 with a clear message
const missing = run({ EMBER_COUNTS_REGISTRY: path.join(tmp, 'nope.json') });
ok('--check fails with missing registry', missing.status === 1 && /cannot read counts registry/.test(missing.stderr || ''), `status=${missing.status}`);

console.log(failed === 0 ? '\nJOURNEY ORPHAN GUARD PASS' : `\n${failed} journey orphan guard check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
