/**
 * The journey runner's selection logic — proven, because "0 suites ran" printing as "ALL ... PASS" is the
 * exact fake-green this repo has been bitten by three times (script reading a hardcoded directory; lint
 * scoped by a constant that never carried the value). A filter must be able to FAIL.
 *
 * No browser here: --list prints the selection and exits, so this runs in the unit chain in milliseconds.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const all = readdirSync('tests')
  .filter((f) => f.endsWith('.journey.mjs'))
  .sort();
let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const run = (...args) => {
  const r = spawnSync('node', ['scripts/run-journeys.mjs', ...args], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), stdout: r.stdout ?? '' };
};

// 1. the real list is the real directory
{
  const r = run('--list');
  const lines = r.stdout.trim().split('\n').filter((l) => l.endsWith('.journey.mjs'));
  check('--list selects exactly the journey files on disk', r.code === 0 && lines.length === all.length, `${lines.length} of ${all.length}`);
  check('--list names them, not a count alone', lines.every((l) => all.includes(l)));
}

// 2. a filter narrows to what it names
{
  const r = run('--list', '--only=a11y');
  const lines = r.stdout.trim().split('\n').filter((l) => l.endsWith('.journey.mjs'));
  check('--only selects the named suite', r.code === 0 && lines.length === 1 && lines[0] === 'a11y.journey.mjs', lines.join(','));
}

// 3. THE ASSERTION THAT MATTERS: a filter matching nothing must fail loudly
{
  const r = run('--list', '--only=does-not-exist');
  check('--only with no match exits non-zero', r.code === 2, `code=${r.code}`);
  check('and says which filter failed', /--only=does-not-exist/.test(r.out));
  check('and lists what was available', r.out.includes(all[0]));
  check('and never claims a pass', !/PASS/.test(r.out));
}

// 4. running with a bad filter never reaches the browser either
{
  const r = run('--only=nope');
  check('a bad filter exits before spawning any suite', r.code === 2);
}

// 5. port-gated suites selected EXPLICITLY must fail loud on precondition-skip,
//    never hide inside an ALL-PASS summary (critique C3). --allow-stale bypasses
//    the preview-trust gate so the suite itself is reached (it exits 3 fast,
//    before any browser launch, on the default :4173 BASE).
for (const gated of ['card-art-treatment', 'adult-art']) {
  const r = run(`--only=${gated}`, '--allow-stale');
  check(`explicit ${gated} skip exits non-zero`, r.code !== 0, `code=${r.code}`);
  check(`explicit ${gated} skip is named loud`, /EXPLICITLY selected/.test(r.out) && r.out.includes(gated));
  check(`explicit ${gated} never claims PASS`, !/ALL \d+ SELECTED.*PASS/.test(r.out));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
