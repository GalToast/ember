/**
 * D1 theme record unit checks — counts only, by construction.
 * Run: node --experimental-strip-types --no-warnings tests/themes.test.mjs
 */
import { recordRun, sanitizeNames, themeLines, loadThemes, saveThemes, clearThemes, THEMES_KEY } from '../src/lib/themes.ts';
import { CATEGORIES as CASCADE_CATEGORIES } from '../src/lib/minigames/cascade.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// localStorage stub (saveThemes/loadThemes/clearThemes touch it)
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const run = {
  split: { money: 0, family: 2, time: 0, mess: 0, play: 0, work: 0 },
  agreed: { money: 1, family: 0, time: 0, mess: 0, play: 0, work: 0 },
};
const rec = recordRun({}, run);
ok('split counted per category', rec.family?.split === 2, JSON.stringify(rec));
ok('agreed counted per category', rec.money?.agreed === 1);
ok('zero categories omitted', !('time' in rec));
const rec2 = recordRun(rec, run);
ok('records accumulate across runs', rec2.family?.split === 4 && rec2.money?.agreed === 2);

const lines = themeLines(rec);
ok('counted sentence with denominator (split)', lines.some((l) => /split more than you agreed on family \(2 of 2\)/.test(l)), lines.join(' | '));
ok('counted sentence with denominator (agreed)', lines.some((l) => /agreed more than you split on money \(1 of 1\)/.test(l)), lines.join(' | '));
ok('no compatibility/verdict language', !/compatib|score|%|better|worse/i.test(lines.join(' ')), lines.join(' | '));

// sanitize: unknown categories and malformed shapes never reach storage
const clean = sanitizeNames({ bogus: { split: 9, agreed: 9 }, family: { split: 'x', agreed: 1 }, time: { split: 1, agreed: 2 } });
ok('unknown category dropped', !('bogus' in clean));
ok('malformed entry dropped', !('family' in clean));
ok('valid entry kept', clean.time?.split === 1 && clean.time?.agreed === 2);

// storage round-trip + clear
saveThemes(recordRun(loadThemes(), run));
const loaded = loadThemes();
ok('persisted record loads back', loaded.family?.split === 2, JSON.stringify(loaded));
clearThemes();
ok('clear removes the record', localStorage.getItem(THEMES_KEY) === null);

// next-50 #19: saveThemes failure wiring is covered in game.test.mjs
// (storageHealth lives in game.svelte.ts, which strip-types cannot load
// extensionless — the esbuild-bundled harness owns that assertion).

// chunk-budget pin: themes.ts mirrors cascade.ts's CATEGORIES as a local constant
// so the eager themes module doesn't drag the Cascade engine into the first-paint
// chunk. If cascade.ts ever adds a category, this fails and the mirror list in
// themes.ts must be updated together.
const mirroredAll = recordRun(
  {},
  {
    split: Object.fromEntries(CASCADE_CATEGORIES.map((c) => [c, 1])),
    agreed: Object.fromEntries(CASCADE_CATEGORIES.map((c) => [c, 1])),
  },
);
ok(
  `themes CATEGORIES mirror covers all ${CASCADE_CATEGORIES.length} cascade categories`,
  CASCADE_CATEGORIES.length > 0 && CASCADE_CATEGORIES.every((c) => mirroredAll[c]?.split === 1 && mirroredAll[c]?.agreed === 1),
  JSON.stringify(Object.keys(mirroredAll)),
);

// 100-bug #93: Infinity counts -> NaN weight / "Infinity of Infinity" / dropped on resave
{
  const inf = sanitizeNames({ money: { split: Infinity, agreed: Infinity }, family: { split: NaN, agreed: 1 }, time: { split: 1e308, agreed: 2 } });
  ok('#93 Infinity category dropped', !('money' in inf), JSON.stringify(inf));
  ok('#93 NaN category dropped', !('family' in inf));
  ok('#93 huge finite count capped', inf.time.split <= 100000 && Number.isFinite(inf.time.split + inf.time.agreed));
  ok('#93 themeLines never prints Infinity/NaN', !/Infinity|NaN/.test(themeLines({ money: { split: Infinity, agreed: Infinity } }).join(' ')));
  saveThemes({ money: { split: Infinity, agreed: 3 }, family: { split: 1, agreed: 1 } });
  const reloaded = loadThemes();
  ok('#93 resave keeps valid category, drops Infinity one', reloaded.family?.split === 1 && !('money' in reloaded), JSON.stringify(reloaded));
  const runInf = recordRun({}, { split: { money: Infinity }, agreed: { money: 1 } });
  ok('#93 recordRun ignores non-finite run counts', runInf.money.split === 0 && runInf.money.agreed === 1, JSON.stringify(runInf));
  clearThemes();
}

console.log(fails.length === 0 ? `\nTHEMES PASS (${pass} checks)` : `\nTHEMES FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
