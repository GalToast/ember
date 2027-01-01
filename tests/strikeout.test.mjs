/**
 * Strike-out draw filter tests (top50-v2 #6 consumer).
 *
 * Spine: a couple's strike-out is a hard boundary like the heat ceiling —
 * struck cards never deal while any unstruck card remains, exhaustion
 * retries shed seen/recent but NEVER struck cards, and untagged decks
 * (spark/closer — the warm-landing base) are unaffected.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-strike');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const NS = (over = {}) => ({
  mode: 'extreme', decks: ['extreme'], cardId: null, count: 0, skips: 6, seen: [],
  loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false,
  heatCeiling: 10, ...over,
});

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);
  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await g.loadAllDecks();

  const extreme = g.DECKS.extreme.cards;
  const tagged = extreme.filter((c) => c.tags?.length);
  ok('extreme deck carries tags', tagged.length > 400, tagged.length);
  if (g.forgetRecent) g.forgetRecent();

  // 1. Struck tag never deals while unstruck pool remains (200 draws).
  const topTag = Object.entries(tagged.reduce((m, c) => {
    for (const t of c.tags) m[t] = (m[t] || 0) + 1;
    return m;
  }, {})).sort((a, b) => b[1] - a[1])[0][0];
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  let struckDealt = 0;
  let drawn = 0;
  for (let i = 0; i < 200; i++) {
    const c = g.draw('extreme', ['extreme'], [], NS({ strikeOut: [topTag], drawIndex: i }));
    if (!c) break;
    drawn++;
    if (c.tags?.includes(topTag)) struckDealt++;
  }
  ok(`struck tag '${topTag}' never dealt in ${drawn} draws`, struckDealt === 0 && drawn > 150, `struck=${struckDealt} drawn=${drawn}`);

  // 2. No strikeOut (absent) = pre-feature behavior: tagged cards deal freely.
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  let taggedDrawn = 0;
  for (let i = 0; i < 40; i++) {
    const c = g.draw('extreme', ['extreme'], [], NS({ drawIndex: i }));
    if (c?.tags?.length) taggedDrawn++;
    if (!c) break;
  }
  ok('absent strikeOut deals tagged cards normally', taggedDrawn > 20, taggedDrawn);

  // 3. Hard boundary: strike EVERY tag present -> draw returns null (no shed).
  const allTags = [...new Set(extreme.flatMap((c) => c.tags ?? []))];
  ok('taxonomy present on deck', allTags.length >= 12, allTags.join(','));
  // Untagged cards (e.g. extreme-EXG-030, feet+hands+mouth — no vocab tag
  // fits) legitimately survive any strike-out; mark them seen so the pool
  // under test is genuinely all-struck.
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  const untagged = extreme.filter((c) => !(c.tags ?? []).length).map((c) => c.id);
  const none = g.draw('extreme', ['extreme'], untagged, NS({ strikeOut: allTags }));
  ok('all-struck pool returns null (never sheds struck)', none === null, none?.id);

  // 4. Untagged decks unaffected: spark cards carry no tags field.
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  const spark = g.draw('mixup', ['spark'], [], NS({ decks: ['spark'], strikeOut: allTags, heatCeiling: 10 }));
  ok('untagged spark still deals under full strike-out', !!spark, spark?.id);

  // 5. Custom cards with tags obey the filter too.
  const custom = [
    { id: 'custom-t1', deck: 'custom', type: 'dare', level: 3, text: 'with tag', love: 'touch', tags: [topTag] },
    { id: 'custom-t2', deck: 'custom', type: 'dare', level: 3, text: 'clean', love: 'touch', tags: [] },
  ];
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  const seenCustom = new Set();
  for (let i = 0; i < 10; i++) {
    const c = g.draw('mixup', ['spark'], [], NS({ strikeOut: [topTag], drawIndex: i }), undefined, custom);
    if (c) seenCustom.add(c.id);
  }
  ok('tagged custom card never dealt', !seenCustom.has('custom-t1'), [...seenCustom].join(','));

  console.log(fails.length === 0 ? `\nSTRIKEOUT PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
