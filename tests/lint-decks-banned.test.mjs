/**
 * The banned-vocabulary list is therapy-speak, and it used to match 'repair' as a bare word.
 *
 * On 2026-11-27 that flagged a real card whose narrator is "the repair tech" — an occupation in a
 * role-play scenario, not a couple repairing their relationship. The rule now allows the noun
 * compounds and still catches the sense the list exists for.
 *
 * Tested through the real linter with fixture decks, so the rule cannot drift from what ships.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-banned-'));

let failed = 0;
const ok = (n, c, d = '') => {
  if (c) console.log(`ok   ${n}`);
  else {
    failed++;
    console.log(`FAIL ${n}${d ? ' — ' + d : ''}`);
  }
};

const card = (id, text) => ({ id, deck: 'spark', type: 'dare', level: 1, text, soften: 'A softer version.', love: 'words' });
const deckFor = (id, text) => ({ id, name: id, adult: false, cards: [card(`${id}-001`, text)] });

const run = (text) => {
  const d = mkdtempSync(path.join(dir, 'case-'));
  writeFileSync(path.join(d, 'spark.json'), JSON.stringify(deckFor('spark', text)));
  try {
    return { code: 0, out: execFileSync('node', [LINT], { encoding: 'utf8', env: { ...process.env, EMBER_DECKS_DIR: d }, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

// the false positive that started this
const tech = run('The repair tech: knock on your own door and let her answer in a towel.');
ok('an OCCUPATION ("repair tech") is allowed', tech.code === 0, tech.out.trim().split('\n').slice(-2).join(' | '));
ok('and so is a repair shop', run('Set the scene at a repair shop counter and stay in character.').code === 0);

// the sense the rule exists for
const therapy = run('Take ten minutes to repair the relationship after the argument.');
ok('therapy-speak "repair the relationship" is still BANNED', therapy.code === 1 && /banned clinical word/.test(therapy.out), therapy.out.trim().split('\n').slice(-1)[0]);
ok('"reconnect" is still banned', run('Reconnect with each other for ten minutes.').code === 1);
ok('"healing" is still banned', run('Spend the evening healing together.').code === 1);
ok('"therapist" is still banned', run('Talk like a therapist for two minutes.').code === 1);
ok('"emotional intimacy" is still banned', run('Describe emotional intimacy out loud.').code === 1);

console.log(failed === 0 ? '\nBANNED-VOCAB REFINEMENT PASS' : `\n${failed} banned-vocab check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
