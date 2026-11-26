/**
 * Self-test for scripts/preflight-extreme-import.mjs.
 *
 * The preflight is the thing that decides whether a 600-card drop is ingestable, so it must be right
 * about the difference between "field missing" and "field named differently", and it must count length
 * caps exactly. A fixture with known numbers proves both; the real drop cannot, because its numbers
 * move as the file is edited.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts/preflight-extreme-import.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'preflight-'));

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const short = 'A short prompt that fits the cap.';
const long = 'x'.repeat(200);
const fixture = `# header

### EXA-001
- Deck: extreme
- Heat: 8
- Card: ${short}
- Animation: something

### EXA-002
- Deck: extreme
- Heat: 10
- Card: ${long}
- Animation: something

### EXA-003
- Deck: extreme
- Heat: 9
- Card: ${long}
- Animation: something
`;
const file = path.join(dir, 'drop.md');
writeFileSync(file, fixture);

const run = (args) => {
  try {
    return { code: 0, out: execFileSync('node', [SCRIPT, '--file', file, ...args], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

const r = run(['--json']);
ok('runs and exits 0', r.code === 0, `exit ${r.code}`);
const rep = JSON.parse(r.out);
ok('counts cards and unique ids', rep.cards === 3 && rep.uniqueIds === 3, `${rep.cards}/${rep.uniqueIds}`);
ok('text field is NOT reported missing when the bullet is labelled "card"', !rep.missingRequiredFields.includes('text'), JSON.stringify(rep.missingRequiredFields));
ok('type IS reported missing (absent from the drop)', rep.missingRequiredFields.includes('type'));
ok('counts over-cap prompts exactly', rep.promptLength.overLintCap === 2, String(rep.promptLength.overLintCap));
ok('heat histogram is exact', JSON.stringify(rep.heat.histogram) === '{"8":1,"9":1,"10":1}', JSON.stringify(rep.heat.histogram));
ok('verdict is NOT ingestable as-is', rep.verdict.ingestableAsIs === false);
ok('blockers name the type field and the cap', rep.verdict.blockers.some((b) => /type: absent/.test(b)) && rep.verdict.blockers.some((b) => /exceed the 160/.test(b)), JSON.stringify(rep.verdict.blockers));

const human = run([]);
ok('human output never prints card text', !human.out.includes(short) && !human.out.includes('xxxx'), 'card text leaked into output');

console.log(failed === 0 ? '\nPREFLIGHT SELF-TEST PASS' : `\n${failed} preflight check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
