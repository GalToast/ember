/**
 * check-corpus unit: parity pass, drift failures, empty-corpus wipe signature,
 * warn-only downgrade. Spawns the real script against fixture dirs.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SCRIPT = new URL('../scripts/check-corpus.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const root = mkdtempSync(join(tmpdir(), 'check-corpus-'));
const corpus = join(root, 'corpus');
const artLocal = join(root, 'art-local');
mkdirSync(corpus, { recursive: true });
mkdirSync(artLocal, { recursive: true });
writeFileSync(join(corpus, 'EXA-001.png'), 'x');
writeFileSync(join(corpus, 'batch5_EXA-002_s1_00001_.png'), 'x');
writeFileSync(join(artLocal, 'EXA-001.webp'), 'x');
writeFileSync(join(artLocal, 'EXA-002.webp'), 'x');
const registry = join(root, 'art-registry.json');
writeFileSync(registry, JSON.stringify({ totals: { staged: 2 } }));

const base = ['--corpus', corpus, '--art-local', artLocal, '--registry', registry];
let r = await run(process.execPath, [SCRIPT, ...base]).catch((e) => e);
ok('parity passes exit 0', r.code === undefined || r.code === 0, String(r.code ?? ''));
ok('parity prints PASS', String(r.stdout).includes('PASS'));

// Drift: registry count off by one.
writeFileSync(registry, JSON.stringify({ totals: { staged: 99 } }));
let code = 0;
try { await run(process.execPath, [SCRIPT, ...base]); } catch (e) { code = e.code; }
ok('registry drift fails exit 1', code === 1, `code=${code}`);

// Same drift under --warn-only passes.
code = 0;
try { await run(process.execPath, [SCRIPT, ...base, '--warn-only']); } catch (e) { code = e.code; }
ok('warn-only downgrades drift to exit 0', code === 0, `code=${code}`);

// Empty corpus (wipe signature) fails even though seed set also shrinks.
writeFileSync(registry, JSON.stringify({ totals: { staged: 0 } }));
code = 0;
try { await run(process.execPath, [SCRIPT, '--corpus', join(root, 'empty'), '--art-local', artLocal, '--registry', registry]); }
catch (e) { code = e.code; }
ok('missing/empty corpus fails exit 1', code === 1, `code=${code}`);

console.log(failed === 0 ? '\nCHECK-CORPUS ALL PASS' : `\n${failed} CHECK-CORPUS CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
