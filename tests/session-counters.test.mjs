/**
 * Session-counters contract: distribution fields (#47/#48) default safely on
 * old/garbage persisted state, reducers are pure +1s, summarize carries them.
 * Bundles src/lib/instrument/session-counters.ts like the reducer suites.
 * Run: node tests/session-counters.test.mjs
 */
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir as mkdirP } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-counters-test');
const ENTRY = path.join(OUT, 'counters.mjs');
let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

async function main() {
  await mkdirP(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/instrument/session-counters.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent',
  });
  ok('counters bundle emitted', existsSync(ENTRY), ENTRY);
  const m = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { parse, serialize, summarize, recordComprehension } = m;

  // Defaults: null / garbage / pre-field JSON all yield zeros for new fields.
  for (const [label, raw] of [['null', null], ['empty', ''], ['garbage', '{nope'], ['old-shape', JSON.stringify({ nightsStarted: 2 })]]) {
    const s = parse(raw);
    eq(`${label}: installPromptShown 0`, s.installPromptShown, 0);
    eq(`${label}: recapShares 0`, s.recapShares, 0);
  }
  eq('old-shape keeps nightsStarted', parse(JSON.stringify({ nightsStarted: 2 })).nightsStarted, 2);

  // Reducers: pure +1, input untouched.
  const s0 = parse(null);
  const s1 = recordComprehension('installPromptShown', s0);
  eq('shown increments', s1.installPromptShown, 1);
  eq('input untouched', s0.installPromptShown, 0);
  const s2 = recordComprehension('installAccepted', recordComprehension('installPromptShown', s1));
  eq('accepted increments', s2.installAccepted, 1);
  eq('shown preserved', s2.installPromptShown, 2);
  const s3 = recordComprehension('installDismissed', s2);
  eq('dismissed increments', s3.installDismissed, 1);
  const s4 = recordComprehension('recapShares', recordComprehension('recapShares', s3));
  eq('recapShares increments twice', s4.recapShares, 2);

  // Tolerates a pre-field State object (runtime-legacy shape).
  const legacy = { nightsStarted: 1, nightsCompleted: 0, nightsAbandoned: 0, lastCardReached: 0, returningSessions: 0 };
  eq('legacy shape tolerated', recordComprehension('recapShares', legacy).recapShares, 1);

  // Summarize carries the new fields; serialize round-trips.
  const sum = summarize(s4);
  eq('summarize installAccepted', sum.installAccepted, 1);
  eq('summarize recapShares', sum.recapShares, 2);
  eq('serialize round-trip', parse(serialize(s4)).recapShares, 2);

  // Corrupt-state fuzz corpus (support #4): garbage in -> sane fresh/clamped
  // state out, never a throw. Negatives/floats clamp to non-negative ints.
  const garbage = ['', 'null', '[]', '"x"', '42', '{broken', '{"nightsStarted":-3}',
    '{"nightsStarted":1.7,"recapShares":"9"}', '{"collapsePending":"yes"}',
    '{"towerPulls":9007199254740993}', '{"coachSeen":null,"strikeToggles":true}'];
  for (const g of garbage) {
    const st = parse(g);
    const sane = ['nightsStarted','nightsCompleted','nightsAbandoned','lastCardReached','returningSessions','coachSeen','coachDismissed','strikeToggles','installPromptShown','installAccepted','installDismissed','recapShares','towerPulls','towerCollapses','towerRebuilds','towerRebuildPlacements']
      .every((k) => Number.isInteger(st[k]) && st[k] >= 0) && typeof st.collapsePending === 'boolean';
    ok('fuzz sane: ' + JSON.stringify(g).slice(0, 38), sane, st);
  }
  eq('negative clamps to 0', parse('{"nightsStarted":-3}').nightsStarted, 0);
  eq('float floors', parse('{"nightsStarted":1.7}').nightsStarted, 1);
  eq('string number coerces clamped', parse('{"recapShares":"9"}').recapShares, 9);
  eq('collapsePending strict-true only', parse('{"collapsePending":"yes"}').collapsePending, false);

  console.log(fails.length === 0 ? `\nSESSION-COUNTERS ALL PASS (${pass} ok)` : `\n${fails.length} FAILED, ${pass} ok`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(2); });
