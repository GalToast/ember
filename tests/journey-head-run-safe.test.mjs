#!/usr/bin/env node
/**
 * Journey-head-safe wrapper unit tests (base-25 #X).
 *
 * Tests the installed `scripts/journey-head-run-safe.sh` script
 * non-vacuously by spawning `bash` and checking exit codes and output.
 *
 * Run: node --experimental-strip-types --no-warnings tests/journey-head-run-safe.test.mjs
 */
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mkdirSync, existsSync, readFileSync, rmSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/journey-head-run-safe.sh');
const TEST_REPO = path.join(tmpdir(), 'ember-test-repo-wt');
if (!existsSync(TEST_REPO)) mkdirSync(TEST_REPO, { recursive: true });

const BASH = process.env.BASH || 'bash';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// --- helper: run the wrapper --------------------------------

function runWrapper(args, env = {}) {
  const mergedEnv = { ...process.env, ...env };
  const result = spawnSync(BASH, [SCRIPT, ...args], {
    env: mergedEnv,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

// --- tests --------------------------------------------------

// 1. missing args -> rc 2
{
  const r = runWrapper([]);
  ok('missing args -> rc 2', r.status === 2, `rc=${r.status} stdout=${JSON.stringify(r.stdout)} stderr=${JSON.stringify(r.stderr)}`);
}

// 2. missing repo -> rc 2 (use non-existent path)
{
  const nonexistent = path.join(tmpdir(), 'definitely-does-not-exist-12345');
  const r = runWrapper([nonexistent]);
  ok('missing repo dir -> rc 2', r.status === 2, `rc=${r.status} stdout=${JSON.stringify(r.stdout)} stderr=${JSON.stringify(r.stderr)}`);
}

// 3. BASE_URL only with default command -> rc 2
{
  const r = runWrapper([TEST_REPO], { BASE_URL: 'http://127.0.0.1:4173' });
  ok('BASE_URL only with default command -> rc 2', r.status === 2, `rc=${r.status} stdout=${JSON.stringify(r.stdout)} stderr=${JSON.stringify(r.stderr)}`);
  ok('stderr mentions BASE when BASE_URL set without BASE', /BASE/.test(r.stderr), `stderr=${r.stderr}`);
}

// 4. explicit command node -e "..." forwards output and prints journey command rc=0
{
  const r = runWrapper([TEST_REPO, 'node', '-e', 'console.log("hello world")']);
  ok('explicit command forwards output', r.stdout.includes('hello world'), `stdout=${r.stdout}`);
  ok('explicit command prints rc=0', r.stdout.includes('journey command rc=0'), `stdout=${r.stdout}`);
}

// 5. failure exit code propagation: node -e "process.exit(3)" -> rc 3
{
  const r = runWrapper([TEST_REPO, 'node', '-e', 'process.exit(3)']);
  ok('failure exit code propagated rc=3', r.status === 3, `rc=${r.status} stdout=${JSON.stringify(r.stdout)} stderr=${JSON.stringify(r.stderr)}`);
}

// 6. JOURNEY_LOG=/tmp/... writes command output to the log
{
  const logPath = path.join(tmpdir(), 'journey-test-log.txt');
  const r = runWrapper([TEST_REPO, 'node', '-e', 'console.log("log-test-output")'], { JOURNEY_LOG: logPath });
  ok('JOURNEY_LOG writes output to log', r.status === 0, `rc=${r.status}`);
  const logExists = existsSync(logPath);
  ok('log file was created', logExists, 'log file existence');
  if (logExists) {
    const logContent = readFileSync(logPath, 'utf8');
    ok('log contains expected output', logContent.includes('log-test-output'), `logContent=${logContent}`);
  }
  rmSync(logPath, { force: true, recursive: true });
}

// 7. JOURNEY_LOG with empty args exits 2 first
{
  const logPath = path.join(tmpdir(), 'journey-test-log3.txt');
  const r = runWrapper([], { JOURNEY_LOG: logPath });
  ok('JOURNEY_LOG with empty args exits 2 first', r.status === 2, `rc=${r.status}`);
  rmSync(logPath, { force: true, recursive: true });
}

console.log(fails.length === 0 ? `\nJOURNEY-HEAD-RUN-SAFE TESTS PASS (${pass} checks)` : `\nJOURNEY-HEAD-RUN-SAFE TESTS FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);