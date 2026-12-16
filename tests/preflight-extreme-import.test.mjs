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

const run = (args, target = file) => {
  const out = (() => {
    try {
      return { code: 0, out: execFileSync('node', [SCRIPT, '--file', target, '--skip-disk-floor', ...args], { encoding: 'utf8' }) };
    } catch (e) {
      return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
    }
  })();
  if (args.includes('--json')) {
    try {
      out.json = JSON.parse(out.out);
    } catch {
      out.json = null;
    }
  }
  return out;
};

const r = run(['--json']);
ok('runs and exits 0', r.code === 0, `exit ${r.code}`);
const rep = JSON.parse(r.out);
ok('counts cards and unique ids', rep.cards === 3 && rep.uniqueIds === 3, `${rep.cards}/${rep.uniqueIds}`);
ok('text field is NOT reported missing when the bullet is labelled "card"', !rep.missingRequiredFields.includes('text'), JSON.stringify(rep.missingRequiredFields));
ok('type IS reported missing (absent from the drop)', rep.missingRequiredFields.includes('type'));
ok('a 200-char prompt is UNDER the new 260 cap (was over 160)', rep.promptLength.overLintCap === 0, String(rep.promptLength.overLintCap));
ok('heat histogram is exact', JSON.stringify(rep.heat.histogram) === '{"8":1,"9":1,"10":1}', JSON.stringify(rep.heat.histogram));
ok('verdict is NOT ingestable as-is', rep.verdict.ingestableAsIs === false);
ok('blockers name the missing type field', rep.verdict.blockers.some((b) => /type: absent/.test(b)), JSON.stringify(rep.verdict.blockers));

const human = run([]);
ok('human output never prints card text', !human.out.includes(short) && !human.out.includes('xxxx'), 'card text leaked into output');


// ---- owner-approved contract (2026-11-27): 260 cap, type on every card, soften on dare/challenge ----
const typedCard = (id, heat, len, type, soften) => {
  const text = 'y'.repeat(len);
  return `### ${id}\n- Deck: extreme\n- Heat: ${heat}\n- Card: ${text}\n- Type: ${type}\n${soften ? `- Soften: ${soften}\n` : ''}- Animation: a\n`;
};
const contractOk = `# h\n\n${typedCard('EXA-001', 7, 200, 'truth', '')}${typedCard('EXA-002', 8, 259, 'dare', 'A gentler version.')}${typedCard('EXA-003', 9, 260, 'challenge', 'Easier ask.')}\n`;
const okFile = path.join(dir, 'contract-ok.md');
writeFileSync(okFile, contractOk);
const okRun = run(['--json'], okFile);
ok('contract-satisfying drop is ingestable', okRun.code === 0 && okRun.json?.verdict?.ingestableAsIs === true, JSON.stringify(okRun.json?.verdict?.blockers ?? okRun.out.slice(0, 120)));
ok('type coverage counted per card', okRun.json?.verdict?.typeCoverage === '3/3', okRun.json?.verdict?.typeCoverage);
ok('soften coverage counted over dare/challenge only', okRun.json?.verdict?.softenCoverage === '2/2 dare|challenge', okRun.json?.verdict?.softenCoverage);
ok('260 chars is allowed (the cap is 260, not 160)', okRun.json?.promptLength?.overLintCap === 0, String(okRun.json?.promptLength?.overLintCap));

const msFile = path.join(dir, 'missing-soften.md');
writeFileSync(msFile, `# h\n\n${typedCard('EXB-001', 8, 150, 'dare', '')}\n`);
const msRun = run(['--json'], msFile);
ok('a dare without soften blocks the import', msRun.json?.verdict?.ingestableAsIs === false, JSON.stringify(msRun.json?.verdict?.blockers));
ok('the blocker names soften', (msRun.json?.verdict?.blockers || []).some((b) => /soften/.test(b)), JSON.stringify(msRun.json?.verdict?.blockers));

const btFile = path.join(dir, 'bad-type.md');
writeFileSync(btFile, `# h\n\n${typedCard('EXC-001', 9, 150, 'doggy', '')}\n`);
const btRun = run(['--json'], btFile);
ok('an invalid type value is reported by name', (btRun.json?.verdict?.badTypeValues || []).includes('doggy'), JSON.stringify(btRun.json?.verdict?.badTypeValues));

const ocFile = path.join(dir, 'over-cap.md');
writeFileSync(ocFile, `# h\n\n${typedCard('EXD-001', 9, 261, 'truth', '')}\n`);
const ocRun = run(['--json'], ocFile);
ok('a 261-char prompt still blocks at the new cap', ocRun.json?.promptLength?.overLintCap === 1, String(ocRun.json?.promptLength?.overLintCap));

console.log(failed === 0 ? '\nPREFLIGHT SELF-TEST PASS' : `\n${failed} preflight check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
