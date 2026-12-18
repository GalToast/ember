/**
 * scripts/worktree-prune.mjs — classify git worktrees and (optionally) prune the safe ones.
 *
 *   node scripts/worktree-prune.mjs          # DRY-RUN: list every worktree (excl. main repo) with classification
 *   node scripts/worktree-prune.mjs --apply  # remove safe candidates only
 *
 * Safe candidate = clean (git status --porcelain empty) AND remote-backed
 * (git branch -r --contains HEAD non-empty) AND not locked.
 * Never touches: dirty, missing, locked, or in-use worktrees.
 *
 * Windows note: `git worktree remove` can leave the directory behind ('Invalid argument'
 * deregistration bug). If the directory remains after removal it is deleted with
 * `cmd /c rmdir /s /q` — only for worktrees we just deregistered.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

function git(args, { cwd } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed (cwd=${cwd || '.'}): ${r.stderr}`);
  return r.stdout || '';
}

function listWorktrees(root) {
  const out = git(['worktree', 'list', '--porcelain'], { cwd: root });
  const worktrees = [];
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (cur) worktrees.push(cur);
      cur = { path: line.slice('worktree '.length).trim(), locked: false };
    } else if (cur) {
      if (line.startsWith('HEAD ')) cur.head = line.slice('HEAD '.length).trim();
      else if (line.startsWith('branch ')) cur.branch = line.slice('branch '.length).trim();
      else if (line === 'locked') cur.locked = true;
    }
  }
  if (cur) worktrees.push(cur);
  return worktrees;
}

/** Is there a running process whose command line mentions this path? (best-effort, Windows, --apply only) */
function isInUse(winPath) {
  if (process.platform !== 'win32') return false;
  const esc = winPath.replace(/'/g, "''");
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${esc}*' } | Measure-Object | Select-Object -ExpandProperty Count`;
  try {
    const r = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true });
    const n = Number((r.stdout || '').trim());
    return Number.isFinite(n) && n > 0;
  } catch { return false; }
}

function classify(wt, root, containsCache) {
  const info = { ...wt, missing: false, clean: false, remoteBacked: false, inUse: false, reasons: [] };
  if (!existsSync(wt.path)) { info.missing = true; info.reasons.push('missing directory'); return info; }
  if (path.resolve(wt.path) === path.resolve(root)) { info.reasons.push('main repository'); return info; }
  info.clean = git(['status', '--porcelain'], { cwd: wt.path }).trim() === '';
  if (!info.clean) info.reasons.push('dirty (uncommitted changes)');
  if (wt.locked) { info.reasons.push('locked'); return info; } // locked is never safe; skip contains check
  if (containsCache.has(wt.head)) info.remoteBacked = containsCache.get(wt.head);
  else {
    const contains = git(['branch', '-r', '--contains', 'HEAD'], { cwd: wt.path }).trim();
    info.remoteBacked = contains.length > 0;
    containsCache.set(wt.head, info.remoteBacked);
  }
  if (!info.remoteBacked) info.reasons.push('not remote-backed (HEAD not on any remote branch)');
  return info;
}

const CONCURRENCY = 8;

async function classifyAll(worktrees, root, containsCache) {
  const results = new Array(worktrees.length);
  let i = 0;
  const worker = () => {
    const idx = i++;
    if (idx >= worktrees.length) return Promise.resolve();
    return Promise.resolve(classify(worktrees[idx], root, containsCache)).then((r) => { results[idx] = r; return worker(); });
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, worktrees.length) }, worker));
  return results;
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const apply = process.argv.includes('--apply');
  const root = git(['rev-parse', '--show-toplevel']).trim();
  const worktrees = listWorktrees(root);
  const containsCache = new Map();
  const classified = await classifyAll(worktrees, root, containsCache);

  if (apply) {
    for (const w of classified) {
      if (!w.missing && w.path !== root && w.clean && w.remoteBacked && !w.locked && !w.inUse && isInUse(w.path)) {
        w.reasons.push('in use (running process references path)');
        w.inUse = true;
      }
    }
  }

  const others = classified.filter((w) => w.reasons.length === 0 || !w.reasons.some((r) => r === 'main repository'));
  const safe = classified.filter((w) => !w.missing && w.clean && w.remoteBacked && !w.locked && !w.inUse && w.path !== root);
  const skipped = classified.filter((w) => w.path !== root && !safe.includes(w));

  const excludingMain = classified.filter((w) => w.path !== root);
  console.log(`worktree-prune: ${excludingMain.length} worktree(s) registered (main repo excluded) — ${apply ? 'APPLY' : 'DRY-RUN'}`);
  for (const w of classified) {
    if (w.path === root) continue;
    const tag = safe.includes(w) ? 'SAFE' : 'skip ';
    console.log(`  [${tag}] ${w.path}`);
    for (const reason of w.reasons) console.log(`        - ${reason}`);
    if (w.head) console.log(`        HEAD ${w.head}${w.branch ? ` (${w.branch})` : ''}`);
  }

  console.log(`\n  safe candidates: ${safe.length}   skipped: ${skipped.length}`);

  if (!apply) {
    console.log('  (dry-run — nothing removed. Re-run with --apply to remove safe candidates only.)');
    process.exit(0);
  }

  let removed = 0;
  for (const w of safe) {
    const r = spawnSync('git', ['worktree', 'remove', w.path], { encoding: 'utf8' });
    if (r.status !== 0) {
      console.error(`  FAIL git worktree remove ${w.path}: ${r.stderr || r.stdout}`);
      continue;
    }
    if (existsSync(w.path)) {
      // Windows 'Invalid argument' deregistration bug: directory survives removal.
      const rm = spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', w.path], { encoding: 'utf8' });
      if (rm.status !== 0) {
        console.error(`  FAIL rmdir ${w.path}: ${rm.stderr || rm.stdout}`);
        continue;
      }
    }
    console.log(`  removed ${w.path}`);
    removed++;
  }
  console.log(`worktree-prune: applied — ${removed} removed, ${skipped.length} skipped`);
  process.exit(0);
}
