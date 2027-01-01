/** Room projection hardening: reset starts a new run; tap claims are bounded by arrival. */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-rooms-reset');
await mkdir(OUT, { recursive: true });
const ENTRY = path.join(OUT, 'entry.mjs');
await build({
  stdin: {
    contents: `export { projectPulse } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/games/pulse-room.ts'))};
export { projectCascade } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/games/cascade-room.ts'))};`,
    resolveDir: ROOT,
  },
  bundle: true, format: 'esm', outfile: ENTRY, logLevel: 'silent',
});
const { projectPulse, projectCascade } = await import(pathToFileURL(ENTRY).href);

let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };
const ev = (seq, type, seat, at, payload) => ({ seq, type, seat, at, payload });

// Pulse: a reset after start returns to intro — pre-reset start must not project.
{
  const events = [ev(1, 'move', 'a', 1000, { kind: 'start' }), ev(2, 'reset', 'a', 2000, {})];
  const v = projectPulse(events, 'a', 3000);
  check('pulse reset clears the old run', v.phase === 'intro', v.phase);
}
// Pulse: forged tappedAt exactly on the click but arriving at the deadline is rejected.
{
  const click = 1000 + 2000 + 750; // lead-in (fix300 #91) + 80bpm beat
  const events = [
    ev(1, 'move', 'a', 1000, { kind: 'start' }),
    ev(2, 'move', 'a', click + 390, { kind: 'tap', beat: 0, tappedAt: click }),
    ev(3, 'move', 'b', click + 390, { kind: 'tap', beat: 0, tappedAt: click }),
  ];
  const v = projectPulse(events, 'a', click + 500);
  check('pulse backdated tap claim rejected', v.history[0]?.verdict === 'skipped', v.history);
}
// Pulse: honest taps near arrival still count together.
{
  const click = 1000 + 2000 + 750;
  const events = [
    ev(1, 'move', 'a', 1000, { kind: 'start' }),
    ev(2, 'move', 'a', click + 80, { kind: 'tap', beat: 0, tappedAt: click }),
    ev(3, 'move', 'b', click + 90, { kind: 'tap', beat: 0, tappedAt: click + 10 }),
  ];
  const v = projectPulse(events, 'a', click + 500);
  check('pulse honest taps still together', v.history[0]?.verdict === 'together', v.history);
}
// Cascade: reset clears pre-reset rounds.
{
  const events = [
    ev(1, 'move', 'a', 1000, { round: 0, kind: 'open' }),
    ev(2, 'move', 'a', 1100, { round: 0, kind: 'tap', choice: 0, tappedAt: 1100 }),
    ev(3, 'move', 'b', 1100, { round: 0, kind: 'tap', choice: 0, tappedAt: 1100 }),
    ev(4, 'reset', 'a', 5000, {}),
  ];
  const v = projectCascade(events, 'a', 6000, 1);
  check('cascade reset clears chain', v.chain === 0 && v.phase === 'open', { chain: v.chain, phase: v.phase });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
