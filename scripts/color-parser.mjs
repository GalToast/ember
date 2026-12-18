#!/usr/bin/env node
/**
 * Pure colour-parse utility — zero dependencies, runnable or importable.
 *
 * Returns 'ok' if the string contains no raw hex / rgb()/rgba() literals.
 * Returns 'found raw hex=N rgb=M' if raw literals are detected.
 *
 * A raw literal is one NOT wrapped in var(...).
 */

function parseColour(rawString) {
  if (typeof rawString !== 'string') {
    throw new TypeError('parseColour expects a string');
  }

  let results = { hex: 0, rgb: 0 };

  // Raw hex: # followed by 3 or 6 hex digits, not inside var()
  const hexRegex = /#([0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?)/g;
  let hexMatch;
  while ((hexMatch = hexRegex.exec(rawString)) !== null) {
    // Walk backwards from the match to check if inside var()
    let depth = 0;
    let insideVar = false;
    for (let i = hexMatch.index + hexMatch[0].length - 1; i >= 0; i--) {
      const ch = rawString[i];
      if (ch === ')') depth++;
      else if (ch === '(') {
        depth--;
        if (depth === 0) {
          // We've exited all nested parens — check if this is var()
          const before = rawString.substring(Math.max(0, i - 3), i);
          if (/var\b/.test(before)) {
            insideVar = true;
          }
          break;
        }
      }
    }
    if (!insideVar) {
      results.hex++;
    }
  }

  // Raw rgb()/rgba(): not inside var()
  const rgbRegex = /rgba?\(\s*[^)]*\)/g;
  let rgbMatch;
  while ((rgbMatch = rgbRegex.exec(rawString)) !== null) {
    // Walk backwards from the match to check if inside var()
    let depth = 0;
    let insideVar = false;
    for (let i = rgbMatch.index + rgbMatch[0].length - 1; i >= 0; i--) {
      const ch = rawString[i];
      if (ch === ')') depth++;
      else if (ch === '(') {
        depth--;
        if (depth === 0) {
          // We've exited all nested parens — check if this is var()
          const before = rawString.substring(Math.max(0, i - 3), i);
          if (/var\b/.test(before)) {
            insideVar = true;
          }
          break;
        }
      }
    }
    if (!insideVar) {
      results.rgb++;
    }
  }

  if (results.hex === 0 && results.rgb === 0) return 'ok';
  return 'found raw hex=' + results.hex + ' rgb=' + results.rgb;
}

export { parseColour };