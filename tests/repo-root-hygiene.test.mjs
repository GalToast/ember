/**
 * Repo root hygiene test — asserts that repo root *.md files are a subset of
 * the allowed list: README.md, CONTENT-GUIDE.md, CRITIQUES.md, DISPATCH.md.
 *
 * Usage: node --experimental-strip-types --no-warnings tests/repo-root-hygiene.test.mjs
 */

import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('C:/tmp/ember-g0-wt');
const ALLOWED_ROOT_MD = new Set(['README.md', 'CONTENT-GUIDE.md', 'CRITIQUES.md', 'DISPATCH.md']);

// ———————————————————————————————————————————————————————————————————————————
// Main
// ———————————————————————————————————————————————————————————————————————————

const mdFiles = readdirSync(ROOT).filter(
  (f) => f.endsWith('.md') && !ALLOWED_ROOT_MD.has(f),
);

if (mdFiles.length > 0) {
  console.error('FAIL: unexpected root *.md files (not in allowed list):');
  for (const f of mdFiles.sort()) {
    console.error('  - ' + f);
  }
  console.error(
    '\nAllowed root *.md files: ' + Array.from(ALLOWED_ROOT_MD).join(', '),
  );
  process.exit(1);
} else {
  console.log('PASS: all root *.md files are in the allowed list');
  process.exit(0);
}