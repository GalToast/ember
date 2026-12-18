#!/usr/bin/env node
/**
 * Check text floor guard — scans <style> blocks for font-size declarations below 12px.
 *
 * Scans: src/components/minigames/*.svelte, src/components/*Room.svelte, src/components/GamesHub.svelte
 *
 * Usage:
 *   node scripts/check-text-floor.mjs                -- report counts against baseline
 *   node scripts/check-text-floor.mjs --write-baseline  -- write current counts as baseline
 *
 * Default: exit 0 when no file has new sub-12px declarations below baseline.
 * Fails (exit 1) when any file has a sub-12px declaration NOT in its baseline.
 */

import { readdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Target file patterns
const TARGET_PATTERNS = [
  'src/components/minigames/*.svelte',
  'src/components/*Room.svelte',
  'src/components/GamesHub.svelte',
];

const BASELINE_PATH = ROOT + '/scripts/text-floor-baseline.json';

// --- Extract font-size declarations from style text ---

/** Scan style text for font-size: <number>px declarations below 12px. */
function findSub12px(fontText) {
  const results = [];
  // Match font-size: <number>px — capture the number
  const regex = /font-size:\s*([0-9.]+)px/gi;
  let match;
  while ((match = regex.exec(fontText)) !== null) {
    const value = parseFloat(match[1]);
    if (value < 12) {
      results.push({
        value: match[1],
        numeric: value,
        line: match.index, // approximate line
      });
    }
  }
  return results;
}

/** Find all target svelte files. */
function findTargetFiles() {
  const files = [];
  const walk = (dir) => {
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = dir + '/' + entry.name;
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.name.endsWith('.svelte')) {
          // Check patterns
          const relPath = fullPath.replace(ROOT + '/', '');
          let matches = false;
          for (const pattern of TARGET_PATTERNS) {
            if (fnMatch(pattern, relPath)) {
              matches = true;
              break;
            }
          }
          if (matches) {
            files.push(fullPath);
          }
        }
      }
    } catch (e) {
      // skip
    }
  };
  walk(ROOT + '/src');
  return files;
}

/** Simple pattern matching for * and glob-style patterns. */
function fnMatch(pattern, str) {
  // Convert glob to regex: * -> .*, ? -> .
  let regexStr = '^' + pattern.replace(/\?/g, '.').replace(/\*/g, '.*') + '$';
  return new RegExp(regexStr).test(str);
}

/** Extract <style> block content from a svelte file. */
function extractStyle(filePath) {
  const content = readFileSync(filePath, 'utf-8');
  const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/i;
  const match = content.match(styleRegex);
  return match ? match[1] : '';
}

// --- Main ---

const args = process.argv.slice(2);
const writeBaseline = args.includes('--write-baseline');

let baseline = {};
if (writeBaseline) {
  // Scan all target files and write baseline
  const files = findTargetFiles();
  const baseline = {};
  for (const file of files) {
    const styleText = extractStyle(file);
    const sub12px = findSub12px(styleText);
    const relPath = file.replace(ROOT + '/', '');
    baseline[relPath] = sub12px.map(m => m.value).sort();
  }
  writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2), 'utf-8');
  console.log('Baseline written to ' + BASELINE_PATH + ' for ' + Object.keys(baseline).length + ' files.');
  process.exit(0);
} else {
  // Load baseline
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf-8'));
  } catch (e) {
    console.error('ERROR: Cannot read baseline from ' + BASELINE_PATH);
    process.exit(1);
  }
}

// Scan all target files
const files = findTargetFiles();
let exitCode = 0;
const offenders = [];

for (const file of files) {
  const styleText = extractStyle(file);
  const sub12px = findSub12px(styleText);
  const relPath = file.replace(ROOT + '/', '');
  const baselineValues = baseline[relPath] || [];

  // Check if any sub-12px declaration is new (not in baseline)
  for (const dep of sub12px) {
    if (!baselineValues.includes(dep.value)) {
      exitCode = 1;
      offenders.push({
        file: relPath,
        value: dep.value,
        baseline: baselineValues,
      });
    }
  }
}

// Print per-file results
console.log('=== Sub-12px font-size declarations ===');
for (const file of files) {
  const styleText = extractStyle(file);
  const sub12px = findSub12px(styleText);
  const relPath = file.replace(ROOT + '/', '');
  const baselineValues = baseline[relPath] || [];
  console.log(relPath + ':');
  if (sub12px.length === 0) {
    console.log('  (no sub-12px declarations)');
  } else {
    for (const dep of sub12px) {
      const inBaseline = baselineValues.includes(dep.value);
      console.log('  font-size: ' + dep.value + 'px ' + (inBaseline ? '(baseline)' : '(NEW!)'));
    }
  }
}

if (offenders.length > 0) {
  console.error('\nFAIL: ' + offenders.length + ' file(s) have new sub-12px declarations not in baseline:');
  for (const o of offenders) {
    console.error('  - ' + o.file + ': font-size: ' + o.value + 'px (baseline has: ' + o.baseline.join(', ') + ')');
  }
}

process.exit(exitCode);