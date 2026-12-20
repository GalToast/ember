// Motion thresholds: the numbers are real and the fallback is universal.
// A doc that drifts from the tree is worse than no doc, so every claim is asserted here.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const rd = (p) => readFileSync(p, 'utf8');

test('motion tokens are defined once in app.css', () => {
  const css = rd('src/app.css');
  assert.match(css, /--motion-glow:\s*60ms/, 'warmth glow token');
  assert.match(css, /--motion-flash:\s*400ms/, 'glimpse flash token');
  assert.match(css, /--motion-summit:\s*650ms/, 'summit pulse token');
});

test('the universal reduced-motion fallback still kills every animation and transition', () => {
  const css = rd('src/app.css');
  const block = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
  assert.ok(block, 'a prefers-reduced-motion block must exist');
  assert.match(block[1], /\*,\s*\*::before,\s*\*::after\s*\{\s*animation:\s*none\s*!important;\s*transition:\s*none\s*!important;/, 'the global !important kill rule is the fallback every component relies on');
  assert.match(block[1], /--motion-glow:\s*0ms/, 'tokens are zeroed under reduced motion');
});

test('measured thresholds match the documented numbers', () => {
  assert.match(rd('src/lib/minigames/blind-draw.ts'), /export const GLIMPSE_MS = 400;/);
  const doc = rd('docs/motion-thresholds.md');
  for (const n of ['400 ms', '60 ms', '650 ms']) assert.ok(doc.includes(n), `doc names ${n}`);
});

test('minigame motion consumes tokens instead of raw durations', () => {
  const tower = rd('src/components/minigames/TowerPull.svelte');
  assert.match(tower, /animation: summit-pulse var\(--motion-summit\) ease-out/);
  assert.doesNotMatch(tower, /summit-pulse 650ms/);
  const blind = rd('src/components/minigames/BlindDraw.svelte');
  assert.match(blind, /transition: transform var\(--motion-glow\) linear, opacity var\(--motion-glow\) linear/);
  assert.doesNotMatch(blind, /transition: transform 60ms/);
});
