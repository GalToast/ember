// Near-duplicate card audit — trigram similarity across ALL decks.
// Exit 1 if any pair > 0.85 (the "same card twice" feeling), warn 0.62-0.85.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const tri = (s) => { s = s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); const t = new Set(); for (let i = 0; i < s.length - 2; i++) t.add(s.slice(i, i + 3)); return t; };
const entries = [];
// EMBER_DECKS_DIR, so a mutation test can point this audit at a planted deck instead of the real ones.
// Two other scripts (lint-fit, and this one until 2026-11-29) silently ignored it, which makes a gate
// impossible to mutation-prove: the probe passes because it never saw the fixture.
const DECKS_DIR = process.env.EMBER_DECKS_DIR || 'content/decks';
for (const f of readdirSync(DECKS_DIR).filter(f => f.endsWith('.json'))) {
  const d = JSON.parse(readFileSync(`${DECKS_DIR}/${f}`, 'utf8'));
  for (const c of d.cards) entries.push({ id: c.id, deck: d.id, text: c.text, g: tri(c.text) });
}
const out = [];
for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
  const a = entries[i], b = entries[j];
  const inter = [...a.g].filter(x => b.g.has(x)).length;
  const sim = inter / Math.max(1, Math.min(a.g.size, b.g.size));
  if (sim > 0.62 && a.text !== b.text) out.push({ a: a.id, b: b.id, sim: +sim.toFixed(2) });
}
out.sort((x, y) => y.sim - x.sim);
const hard = out.filter(p => p.sim > 0.85);
console.log(`near-dupe audit: ${entries.length} cards, ${out.length} pairs >0.62, ${hard.length} pairs >0.85`);
hard.forEach(p => console.log(`  HARD ${p.sim} ${p.a} vs ${p.b}`));
// The report goes OUTSIDE the repo by default. Writing it to tmp/ (a tracked path) meant every gate run
// dirtied the working tree, which makes `git status` noisy for every lane and invites an accidental commit
// of a generated file. Override with EMBER_NEAR_DUPE_OUT if you want it somewhere specific.
const outPath = process.env.EMBER_NEAR_DUPE_OUT || join(tmpdir(), 'ember-near-dupes.json');
writeFileSync(outPath, JSON.stringify(out, null, 2));
process.exit(hard.length ? 1 : 0);
