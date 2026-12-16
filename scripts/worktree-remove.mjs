/**
 * Junction-safe worktree removal guard (born 2026-12-15 incident #8691).
 *
 * `git worktree remove --force` on a worktree containing a directory
 * JUNCTION (art-local -> main tree, node_modules junctions) traverses the
 * junction on Windows and deletes the TARGET's contents — 195 staged webp
 * were lost that way (recovered from a built APK, verified vs registry).
 *
 * This wrapper refuses to remove any worktree that CONTAINS a junction or
 * symlink at its top two levels, naming the offending links and the safe
 * remedy (rmdir each junction first — rmdir removes the link, not the
 * target — then remove). --dry-run reports verdicts without removing.
 *
 * Usage:
 *   node scripts/worktree-remove.mjs <worktree-path> [--force]
 *   node scripts/worktree-remove.mjs --dry-run [--all]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Find junction/symlink entries at depth 1-2 of a worktree (fast, no full walk). */
export function findLinks(root, maxDepth = 2) {
  const hits = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      try {
        // Windows junctions report as symbolic links via lstat (verified
        // 2026-12-16 against art-local) — no fsutil spawn needed per entry.
        if (lstatSync(p).isSymbolicLink()) { hits.push(p); continue; }
      } catch { continue; }
      if (depth < maxDepth && e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') walk(p, depth + 1);
    }
  };
  walk(root, 1);
  return hits;
}

export function listWorktrees(repoRoot) {
  const out = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' });
  return out.split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length).trim());
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
  const targets = args.filter((a) => !a.startsWith('--'));
  const check = (wt) => {
    if (!existsSync(wt)) return { wt, verdict: 'missing' };
    const links = findLinks(wt);
    return { wt, verdict: links.length ? 'BLOCKED' : 'clean', links };
  };
  const report = (r) => {
    if (r.verdict === 'BLOCKED') {
      console.error(`BLOCKED ${r.wt} — contains junctions/symlinks (recursive delete would traverse them):`);
      for (const l of r.links) console.error(`  ${l}`);
      console.error('Remedy: rmdir each link first (removes the link, preserves the target), then remove the worktree.');
    } else {
      console.log(`${dryRun ? 'would-remove' : 'checked'} ${r.wt} [${r.verdict}]`);
    }
  };
  if (args.includes('--all') || (!targets.length && dryRun)) {
    const wts = listWorktrees(repoRoot);
    let blocked = 0;
    for (const wt of wts) { const r = check(wt); report(r); if (r.verdict === 'BLOCKED') blocked++; }
    console.log(`worktree-remove: ${wts.length} worktrees, ${blocked} blocked`);
    process.exit(blocked ? 1 : 0);
  }
  if (!targets.length) { console.error('usage: worktree-remove.mjs <path> [--force] | --dry-run [--all]'); process.exit(2); }
  let failed = false;
  for (const wt of targets) {
    const r = check(wt);
    report(r);
    if (r.verdict === 'BLOCKED') { failed = true; continue; }
    if (r.verdict === 'missing') { failed = true; continue; }
    if (dryRun) continue;
    try {
      execFileSync('git', ['worktree', 'remove', ...(force ? ['--force'] : []), wt], { cwd: repoRoot, stdio: 'inherit' });
    } catch (e) {
      failed = true;
      console.error(`worktree-remove: git failed for ${wt} (exit ${e.status}) — if it contains junctions, unlink them first (see BLOCKED remedy).`);
    }
  }
  process.exit(failed ? 1 : 0);
}
