/**
 * Self-test for scripts/lint-art.mjs.
 *
 * A linter nobody tests is a linter that quietly stops catching things — the same rot I just fixed
 * for the service-worker cache name. These cases are constructed, so both directions are proven:
 * a conformant scene must PASS, and a scene breaking every rule must FAIL and must name each break.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINTER = path.join(ROOT, 'scripts/lint-art.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-art-'));

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const run = (file) => {
  try {
    return { code: 0, out: execFileSync('node', [LINTER, file], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

const good = `<svg viewBox="0 0 100 100" aria-hidden="true"><style>
@keyframes loop { 0%{transform:scale(1);opacity:.6} 40%{transform:scale(1.1);opacity:.85} 72%{transform:scale(1.18);opacity:1} 88%{transform:scale(1.18);opacity:1} 100%{transform:scale(1);opacity:.6} }
@media (prefers-reduced-motion: reduce){ .scene{animation:none} }
.scene{animation:loop 7s ease-in-out infinite}
</style><g class="scene"><path d="M0 0h100v100H0z"/></g></svg>`;

const bad = `<svg viewBox="0 0 100 100"><style>
@keyframes wiggle { 0%{width:10px} 100%{width:20px} }
.b{animation:wiggle 3s infinite}
</style><script>1</script><g onclick="x()"><animate attributeName="x"/></g></svg>`;

const noRm = good.replace(/\@media[^\n]*\n/, '');

writeFileSync(path.join(dir, 'good.svg'), good);
writeFileSync(path.join(dir, 'bad.svg'), bad);
writeFileSync(path.join(dir, 'no-rm.svg'), noRm);

const g = run(path.join(dir, 'good.svg'));
ok('conformant scene passes', g.code === 0 && /ART CONTRACT PASS/.test(g.out), g.out.trim().split('\n').pop());

const b = run(path.join(dir, 'bad.svg'));
ok('non-conformant scene fails', b.code === 1, `exit ${b.code}`);
for (const [rule, re] of [
  ['layout property named', /animates layout\/paint-cost property "width"/],
  ['script named', /<script> present/],
  ['event handler named', /inline event handler present/],
  ['SMIL named', /SMIL animation present/],
  ['aria-hidden named', /assistive tech/],
]) {
  ok(`failure names the ${rule}`, re.test(b.out), b.out.slice(0, 120));
}

const n = run(path.join(dir, 'no-rm.svg'));
ok('missing reduced-motion block fails', n.code === 1 && /no prefers-reduced-motion block/.test(n.out), n.out.trim().split('\n').pop());

const missing = (() => {
  try {
    return { code: 0, out: execFileSync('node', [LINTER, '--dir', path.join(dir, 'does-not-exist')], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
})();
ok('absent art dir FAILS (no green-by-vacancy)', missing.code === 1 && /does not exist/.test(missing.out), missing.out.trim());

console.log(failed === 0 ? '\nLINT-ART SELF-TEST PASS' : `\n${failed} lint-art check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
