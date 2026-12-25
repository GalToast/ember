#!/usr/bin/env node
/**
 * assert-no-art-in-git.mjs — G2 gate (filename kept for deploy.yml compatibility).
 *
 * Owner ruling 2026-12-25 supersedes board 5864's sideload-only policy:
 * "I think we should use images anywhere that they help." PWA/Pages now renders
 * lazy per-card keeper art via `@art-manifest` -> src/lib/art.apk.ts.
 *
 * The POLICY THAT REMAINS: art-local/ is gitignored and must NEVER be tracked by
 * git (tracked art would be committed to the public repo and survive in history).
 * Built output is allowed and expected to contain registered keeper .webp assets;
 * vite.config.ts still refuses to inline art-local/ as data: URIs so first-paint
 * JS chunk budgets stay green.
 *
 * CONTRACT
 *   node scripts/assert-no-art.mjs [distDir]   (distDir ignored; kept for CI compatibility)
 *   exit 0 -> nothing under art-local/ is tracked by git
 *   exit 1 -> tracked art found
 */
import { execSync } from 'node:child_process';

let tracked = '';
try {
  tracked = execSync('git ls-files art-local', { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout (CI tarball, etc.) — nothing to assert */
}
if (tracked) {
  console.error('FAIL: art-local/ must never be tracked in the public repo.');
  console.error('      keeper art stays gitignored and is injected at build time only.');
  for (const f of tracked.split('\n').slice(0, 20)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('ok: no art-local/ files tracked in git (PWA art allowed by owner ruling 2026-12-25)');
