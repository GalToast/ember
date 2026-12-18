#!/usr/bin/env node
/**
 * Lint colour tokens in Svelte files.
 *
 * 1. Raw colours: finds raw hex #RRGGBB / #RGB and raw rgb()/rgba() literals NOT
 *    inside var() or token definitions. Reports count per file.
 * 2. Fallbacks: finds `var(--token, <colour>)` where the literal colour fallback
 *    does not equal the token's definition in src/app.css, or where the token is
 *    undefined in src/app.css. Non-colour fallbacks (lengths, angles, nested
 *    var()) are ignored.
 *
 * Usage:
 *   node scripts/lint-color-tokens.mjs                -- report counts against baseline
 *   node scripts/lint-color-tokens.mjs --write-baseline  -- write current counts as baseline
 *
 * Default: exit 0 when no file exceeds its baseline (no new raw colours or
 * stale colour fallbacks). Fails (exit 1) when any file's counts EXCEED its
 * baseline. A missing `fallbacks` baseline entry means 0.
 */

import { readdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// Helpers: detect if a colour match is inside var() or token context
// ---------------------------------------------------------------------------

function isInsideVar(text, pos) {
  let depth = 0;
  for (let i = pos - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === ')') depth++;
    else if (ch === '(') {
      depth--;
      if (depth <= 0 && /var\b/.test(text.substring(Math.max(0, i - 2), i + 1))) {
        return true;
      }
    }
  }
  return false;
}

function isRawHex(text, match) {
  return !isInsideVar(text, match.index + match[0].length);
}

function isRawRgb(text, match) {
  return !isInsideVar(text, match.index + match[0].length);
}

// ---------------------------------------------------------------------------
// Token definitions and var() fallback checks
// ---------------------------------------------------------------------------

function parseRootTokens() {
  const css = readFileSync(ROOT + '/src/app.css', 'utf-8');
  const tokens = new Map();
  const tokenRegex = /^\s*--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/gm;
  let m;
  while ((m = tokenRegex.exec(css)) !== null) {
    tokens.set(m[1], m[2].trim());
  }
  return tokens;
}

const ROOT_TOKENS = parseRootTokens();

// A fallback that is a literal colour (not a nested var() or a dimension).
const COLOUR_FALLBACK_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/i;

function normalizeColour(value) {
  return value.replace(/\s+/g, '').toLowerCase();
}

function findVarFallbackIssues(content) {
  const issues = [];
  const varRegex = /var\(\s*--([a-zA-Z0-9-]+)\s*,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))+)\)/g;
  let match;
  while ((match = varRegex.exec(content)) !== null) {
    const token = match[1];
    const fallback = match[2].trim();
    if (!COLOUR_FALLBACK_RE.test(fallback)) continue;
    const defined = ROOT_TOKENS.get(token);
    if (defined === undefined) {
      issues.push({ token, fallback, defined: null, kind: 'undefined-token' });
    } else if (normalizeColour(defined) !== normalizeColour(fallback)) {
      issues.push({ token, fallback, defined, kind: 'mismatch' });
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

function scanFile(filePath) {
  const content = readFileSync(filePath, 'utf-8');
  const results = { hex: 0, rgb: 0, fallbacks: 0, fallbackIssues: [] };

  // Match raw hex colours: # followed by exactly 3 or 6 hex digits.
  // (?<!\{) skips Svelte block tags like {#each} whose "#eac" is not a colour.
  const hexRegex = /(?<!\{)#([0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?)/g;
  let hexMatch;
  while ((hexMatch = hexRegex.exec(content)) !== null) {
    if (isRawHex(content, hexMatch)) {
      results.hex++;
    }
  }

  // Match raw rgb()/rgba() — but NOT inside var()
  const rgbRegex = /rgba?\(\s*[^)]*\)/g;
  let rgbMatch;
  while ((rgbMatch = rgbRegex.exec(content)) !== null) {
    if (isRawRgb(content, rgbMatch)) {
      results.rgb++;
    }
  }

  results.fallbackIssues = findVarFallbackIssues(content);
  results.fallbacks = results.fallbackIssues.length;

  return results;
}

function findSourceFiles() {
  const files = [];
  function walk(dir) {
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = dir + '/' + entry.name;
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.name.endsWith('.svelte')) {
          if (entry.name === 'app.css') continue;
          files.push(fullPath);
        }
      }
    } catch (e) {
      // skip inaccessible dirs
    }
  }
  walk(ROOT + '/src');
  return files;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const writeBaseline = args.includes('--write-baseline');
const baselinePath = ROOT + '/scripts/color-token-baseline.json';

const srcFiles = findSourceFiles();

// --- Write baseline ---
if (writeBaseline) {
  const baseline = {};
  for (const file of srcFiles) {
    const rel = file.replace(ROOT + '/', '');
    const counts = scanFile(file);
    const entry = { hex: counts.hex, rgb: counts.rgb };
    if (counts.fallbacks > 0) entry.fallbacks = counts.fallbacks;
    baseline[rel] = entry;
  }
  writeFileSync(baselinePath, JSON.stringify(baseline, null, 2), 'utf-8');
  console.log('Baseline written to ' + baselinePath + ' for ' + Object.keys(baseline).length + ' files.');
  process.exit(0);
}

// --- Load baseline ---
let baseline = {};
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf-8'));
} catch (e) {
  console.error('ERROR: Cannot read baseline from ' + baselinePath);
  process.exit(1);
}

// --- Scan and check ---
let exitCode = 0;
const offenders = [];

for (const file of srcFiles) {
  const rel = file.replace(ROOT + '/', '');
  const counts = scanFile(file);
  const baselineCounts = baseline[rel] || { hex: 0, rgb: 0 };

  const hexExceeds = counts.hex > (baselineCounts.hex || 0);
  const rgbExceeds = counts.rgb > (baselineCounts.rgb || 0);
  const baselineFallbacks = baselineCounts.fallbacks || 0;
  const fallbackExceeds = counts.fallbacks > baselineFallbacks;

  if (hexExceeds || rgbExceeds || fallbackExceeds) {
    exitCode = 1;
    offenders.push({
      file: rel,
      hexCount: counts.hex,
      baselineHex: baselineCounts.hex || 0,
      rgbCount: counts.rgb,
      baselineRgb: baselineCounts.rgb || 0,
      fallbackCount: counts.fallbacks,
      baselineFallbacks,
      fallbackIssues: counts.fallbackIssues,
    });
  }
}

// Print per-file counts
console.log('=== Per-file colour token counts ===');
for (const file of srcFiles) {
  const rel = file.replace(ROOT + '/', '');
  const counts = scanFile(file);
  const baselineCounts = baseline[rel] || { hex: 0, rgb: 0 };
  console.log(
    rel +
      ': hex=' + counts.hex + ' (base:' + (baselineCounts.hex || 0) + ')' +
      ' rgb=' + counts.rgb + ' (base:' + (baselineCounts.rgb || 0) + ')' +
      ' fallbacks=' + counts.fallbacks + ' (base:' + (baselineCounts.fallbacks || 0) + ')'
  );
}

if (offenders.length > 0) {
  console.error('\nFAIL: ' + offenders.length + ' file(s) exceed raw-colour or fallback baseline:');
  for (const o of offenders) {
    const parts = [];
    if (o.hexCount > o.baselineHex) parts.push('hex ' + o.hexCount + ' > ' + o.baselineHex);
    if (o.rgbCount > o.baselineRgb) parts.push('rgb ' + o.rgbCount + ' > ' + o.baselineRgb);
    if (o.fallbackCount > o.baselineFallbacks) parts.push('fallbacks ' + o.fallbackCount + ' > ' + o.baselineFallbacks);
    console.error('  - ' + o.file + ': ' + parts.join(', '));
    if (o.fallbackCount > o.baselineFallbacks) {
      for (const issue of o.fallbackIssues) {
        console.error(
          '      * var(--' + issue.token + ', ' + issue.fallback + ')' +
            (issue.kind === 'undefined-token'
              ? ' — token undefined in src/app.css'
              : ' — defined as ' + issue.defined)
        );
      }
    }
  }
}

// Pure parse function for testing: returns 'ok' if no raw colours, lists them otherwise
function parseColour(rawString) {
  const results = { hex: 0, rgb: 0 };

  const hexRegex = /(?<!\{)#([0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?)/g;
  let hexMatch;
  while ((hexMatch = hexRegex.exec(rawString)) !== null) {
    if (isRawHex(rawString, hexMatch)) {
      results.hex++;
    }
  }

  const rgbRegex = /rgba?\(\s*[^)]*\)/g;
  let rgbMatch;
  while ((rgbMatch = rgbRegex.exec(rawString)) !== null) {
    if (isRawRgb(rawString, rgbMatch)) {
      results.rgb++;
    }
  }

  if (results.hex === 0 && results.rgb === 0) return 'ok';
  return 'found raw hex=' + results.hex + ' rgb=' + results.rgb;
}

// Export for test import (ESM default + named)
export { scanFile, findSourceFiles, parseColour, findVarFallbackIssues, parseRootTokens };

process.exit(exitCode);
