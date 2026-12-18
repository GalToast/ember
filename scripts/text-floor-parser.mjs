#!/usr/bin/env node
/** Pure text-floor finder — extracts sub-12px font-size px declarations from CSS text. */

function findSub12px(fontText) {
  const results = [];
  const regex = /font-size:\s*([0-9.]+)px/gi;
  let match;
  while ((match = regex.exec(fontText)) !== null) {
    const value = parseFloat(match[1]);
    if (value < 12) {
      results.push({ value: match[1], numeric: value });
    }
  }
  return results;
}

export { findSub12px };