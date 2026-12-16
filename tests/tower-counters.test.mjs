/**
 * Tower counters on the session-counters surface (playtest-v2 §4.3).
 * THE metric: rebuild-after-collapse = num/den, credited exactly once per collapse.
 * Run: node --experimental-strip-types --no-warnings tests/tower-counters.test.mjs
 */
import {
  parse,
  serialize,
  recordTowerPull,
  recordTowerCollapse,
  recordTowerRebuild,
  rebuildAfterCollapseMetric,
} from '../src/lib/instrument/session-counters.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// defaults on fresh parse
{
  const s = parse(null);
  ok('fresh defaults tower fields 0/false', s.towerPulls === 0 && s.towerCollapses === 0 && s.towerRebuilds === 0 && s.collapsePending === false);
  ok('metric null when den=0', rebuildAfterCollapseMetric(s).metric === null);
}

// pull increments only pulls
{
  const s = recordTowerPull(parse(null));
  ok('recordTowerPull increments pulls only', s.towerPulls === 1 && s.towerCollapses === 0);
}

// collapse arms pending; first rebuild credits num once; second does not
{
  let s = parse(null);
  s = recordTowerCollapse(s);
  ok('collapse: den=1 pending=true', s.towerCollapses === 1 && s.collapsePending === true);
  s = recordTowerRebuild(s);
  ok('first rebuild credits num=1, clears pending', s.towerRebuilds === 1 && s.collapsePending === false && s.towerRebuildPlacements === 1);
  s = recordTowerRebuild(s);
  ok('second rebuild does NOT re-credit num', s.towerRebuilds === 1 && s.towerRebuildPlacements === 2);
  const m = rebuildAfterCollapseMetric(s);
  ok('metric = 1/1 = 1', m.num === 1 && m.den === 1 && m.metric === 1);
}

// two collapses, one rebuild -> 1/2
{
  let s = parse(null);
  s = recordTowerCollapse(s);
  s = recordTowerRebuild(s);
  s = recordTowerCollapse(s);
  const m = rebuildAfterCollapseMetric(s);
  ok('metric 1/2 across two collapses', m.num === 1 && m.den === 2 && m.metric === 0.5);
}

// serialize round-trip incl tower fields; legacy blob (no tower fields) defaults
{
  let s = parse(null);
  s = recordTowerPull(recordTowerCollapse(s));
  const round = parse(serialize(s));
  ok('round-trip preserves tower fields', round.towerPulls === 1 && round.towerCollapses === 1 && round.collapsePending === true);
  const legacy = parse(JSON.stringify({ nightsStarted: 3, coachSeen: 2 }));
  ok('legacy blob defaults tower fields', legacy.towerPulls === 0 && legacy.nightsStarted === 3 && legacy.coachSeen === 2);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
