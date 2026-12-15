/**
 * staging-queue unit: exact-set arithmetic (deck − corpus), filename shapes,
 * loud failures. Spawns the real script against fixtures.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SCRIPT = new URL('../scripts/build-staging-queue.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const root = mkdtempSync(join(tmpdir(), 'staging-queue-'));
const corpus = join(root, 'corpus');
mkdirSync(corpus, { recursive: true });
// keepers: one plain-form, one batch-form; one stray non-matching file
writeFileSync(join(corpus, 'EXA-001.png'), 'x');
writeFileSync(join(corpus, 'batch5_EXA-002_s7247_00001_.png'), 'x');
writeFileSync(join(corpus, 'README.txt'), 'ignore me');

const deckFile = join(root, 'extreme.json');
writeFileSync(deckFile, JSON.stringify({
  cards: [
    { id: 'extreme-EXA-001', deck: 'extreme', type: 'challenge', level: 9, text: 'one', art_spec: 'spec1' },
    { id: 'extreme-EXA-002', deck: 'extreme', type: 'challenge', level: 10, text: 'two', art_spec: 'spec2' },
    { id: 'extreme-EXA-003', deck: 'extreme', type: 'oral', level: 8, text: 'three', art_spec: 'spec3' },
  ],
}));
const out = join(root, 'queue.jsonl');
const r = await run(process.execPath, [SCRIPT, '--deck-file', deckFile, '--corpus', corpus, '--out', out]);
const rows = readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
ok('summary counts staged=2 unstaged=1', /staged=2 unstaged=1/.test(r.stdout), r.stdout.trim());
ok('queue has exactly the unstaged card', rows.length === 1 && rows[0].id === 'extreme-EXA-003', JSON.stringify(rows.map((x) => x.id)));
ok('row carries art_spec verbatim', rows[0].art_spec === 'spec3');
ok('stdout by-level L8=1', /L8=1/.test(r.stdout));

// Dry-run writes nothing.
const out2 = join(root, 'dry.jsonl');
await run(process.execPath, [SCRIPT, '--deck-file', deckFile, '--corpus', corpus, '--out', out2, '--dry-run']);
ok('dry-run writes no file', !existsSync(out2));

// Missing corpus / deck: loud non-zero.
for (const [label, args] of [
  ['missing corpus', ['--deck-file', deckFile, '--corpus', join(root, 'nope'), '--out', out]],
  ['missing deck', ['--deck-file', join(root, 'nope.json'), '--corpus', corpus, '--out', out]],
]) {
  let code = 0;
  try { await run(process.execPath, [SCRIPT, ...args]); } catch (e) { code = e.code; }
  ok(`${label} exits 1`, code === 1, `code=${code}`);
}

console.log(failed === 0 ? '\nSTAGING-QUEUE ALL PASS' : `\n${failed} STAGING-QUEUE CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
