/**
 * scripts/release-notes.mjs
 *
 * Print markdown bullets from git log.
 *
 *   node scripts/release-notes.mjs                 last 20 commits
 *   node scripts/release-notes.mjs 02eefd9         range 02eefd9..HEAD
 *   node scripts/release-notes.mjs 02eefd9 --out release-notes.md
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
let outFile = null;
const filtered = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') { outFile = argv[++i]; continue; }
  filtered.push(argv[i]);
}
const base = filtered.find((a) => !a.startsWith('--'));

const gitArgs = ['log', '--no-merges', '--pretty=- %h %s'];
if (base) gitArgs.push(`${base}..HEAD`);
else gitArgs.push('-20');

const res = spawnSync('git', gitArgs, { encoding: 'utf8' });
if (res.status !== 0) { console.error(res.stderr || res.stdout); process.exit(1); }
const body = res.stdout.trim();
console.log(body || '(no commits)');
if (outFile) {
  writeFileSync(outFile, body ? `${body}\n` : '');
  console.log(`\nwrote ${outFile}`);
}
