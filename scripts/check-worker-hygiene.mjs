/**
 * scripts/check-worker-hygiene.mjs
 *
 * Reject a diff range that looks like worker churn rather than reviewable change.
 *
 *   node scripts/check-worker-hygiene.mjs                 range HEAD~1..HEAD
 *   node scripts/check-worker-hygiene.mjs --base 02eefd9   range 02eefd9..HEAD
 *
 * Exit 1 if:
 *   (a) any repo-root new `*.md` outside the allowlist
 *       [README.md, CONTENT-GUIDE.md, CRITIQUES.md, DISPATCH.md]
 *   (b) any text file with numstat churn (add+del) > 50 while
 *       `--ignore-space-at-eol` churn is < 20% of it (EOL-only churn)
 */
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const ROOT_MD_ALLOWLIST = new Set(['README.md', 'CONTENT-GUIDE.md', 'CRITIQUES.md', 'DISPATCH.md']);

function rangeFor(argv) {
  const baseIdx = argv.indexOf('--base');
  const base = baseIdx !== -1 ? argv[baseIdx + 1] : 'HEAD~1';
  return `${base}..HEAD`;
}

function numstat(range, extra = []) {
  const out = spawnSync('git', ['diff', '--numstat', ...extra, range], { cwd: ROOT, encoding: 'utf8' }).stdout;
  const rows = [];
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    const p = line.split('\t');
    if (p.length < 3) continue;
    const add = Number(p[0]), del = Number(p[1]);
    if (!Number.isFinite(add) || !Number.isFinite(del)) continue; // binary / unreadable
    // rename entries carry oldpath and newpath; take the last tab field
    rows.push({ file: p[p.length - 1], add, del, churn: add + del });
  }
  return rows;
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const argv = process.argv.slice(2);
  const range = rangeFor(argv);
  const violations = [];

  // (a) repo-root new *.md outside the allowlist
  try {
    const status = spawnSync('git', ['diff', '--name-status', '--diff-filter=A', range, '--', '*.md'], { cwd: ROOT, encoding: 'utf8' }).stdout;
    for (const line of status.split('\n')) {
      const m = line.match(/^A\s+(.+)$/);
      if (!m) continue;
      const file = m[1];
      if (file.includes('/') || file.includes('\\')) continue; // not repo-root
      if (!ROOT_MD_ALLOWLIST.has(file)) violations.push(`root new *.md outside allowlist: ${file}`);
    }
  } catch (e) {
    violations.push(`could not list added root *.md: ${e.message}`);
  }

  // (b) EOL-only churn: real churn > 50 but mostly whitespace/EOL
  const rows = numstat(range);
  const ignored = new Map(numstat(range, ['--ignore-space-at-eol']).map((r) => [r.file, r.churn]));
  for (const r of rows) {
    if (r.churn <= 50) continue;
    const i = ignored.get(r.file) ?? 0;
    if (i < 0.2 * r.churn) {
      violations.push(`EOL-only churn: ${r.file} (add+del=${r.churn}, --ignore-space-at-eol=${i})`);
    }
  }

  if (violations.length) {
    console.error(`check-worker-hygiene: FAIL (${range})`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(`check-worker-hygiene: ok (${range}) — ${rows.length} text file(s), no root *.md violations, no EOL-only churn`);
  process.exit(0);
}
