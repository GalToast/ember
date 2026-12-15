/**
 * Machine ↔ reducer parity (top-50 v2 #27 — "48 declared events, 44 implemented").
 *
 * The Event union in src/lib/machine.ts is the vocabulary the reducer answers.
 * Before this pin: 10 dead variants sat in the union with NO reducer case
 * (BROWSE, BROWSE_CLOSE, CUSTOM, CUSTOM_CLOSE, PTP_START, PTP_NEXT, PTP_DONE,
 * PTP_HANDOFF_DONE, PTP_END, RESTART) — they silently fell into reducer default,
 * and nothing noticed (grep = 0 uses outside machine.ts). Removed 2026-12-15.
 *
 * Pin: declared Event types === reducer case labels. If either drifts, this fails.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const machine = readFileSync(path.join(ROOT, 'src/lib/machine.ts'), 'utf8');
const reducer = readFileSync(path.join(ROOT, 'src/lib/reducer.ts'), 'utf8');

let failed = 0;
const ok = (n, c, d = '') => {
  if (c) console.log(`ok   ${n}`);
  else { failed++; console.log(`FAIL ${n}${d ? ' — ' + d : ''}`); }
};

// ---- parse the Event union (from 'export type Event =' up to the next export) ----
const start = machine.indexOf('export type Event =');
const end = machine.indexOf('\nexport ', start + 10);
const evBlock = start === -1 ? '' : machine.slice(start, end === -1 ? undefined : end);
const declared = [...evBlock.matchAll(/\{\s*type:\s*'([A-Z_]+)'/g)].map((m) => m[1]);

// ---- parse reducer switch case labels ----
const cases = [...reducer.matchAll(/case\s+'([A-Z_]+)'/g)].map((m) => m[1]);

const declaredSet = new Set(declared);
const caseSet = new Set(cases);
const missing = [...declaredSet].filter((e) => !caseSet.has(e));
const extra = [...caseSet].filter((e) => !declaredSet.has(e));

ok('machine.ts Event union parsed', declared.length > 0, `declared=${declared.length}`);
ok('reducer case labels parsed', cases.length > 0, `cases=${cases.length}`);
ok('no duplicate Event declarations', declared.length === declaredSet.size,
  `${declared.length} entries / ${declaredSet.size} unique`);
ok('every declared Event has a reducer case', missing.length === 0, missing.join(', '));
ok('every reducer case is a declared Event', extra.length === 0, extra.join(', '));
ok('declared === cases (count)', declaredSet.size === caseSet.size,
  `declared ${declaredSet.size} vs cases ${caseSet.size}`);

console.log(failed === 0 ? '\nMACHINE-REDUCER PARITY PASS' : `\n${failed} parity check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
