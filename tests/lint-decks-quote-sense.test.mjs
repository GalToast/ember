/**
 * The sense gate forbids narrator first-person and slash constructions, but quoted speech is
 * explicitly legal. Apostrophes in contractions/possessives must not be mistaken for quote marks.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-decks-quote-sense-'));
const NL = String.fromCharCode(10);

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const card = (id, deck, level, text) => ({ id, deck, type: 'truth', level, text, love: 'words' });
const deckFile = (id, adult, cards) => ({ id, name: id, adult, cards });

const run = (text, deck = 'afterdark', level = 4) => {
  const d = mkdtempSync(path.join(dir, 'case-'));
  writeFileSync(path.join(d, `${deck}.json`), JSON.stringify(deckFile(deck, true, [card(`${deck}-001`, deck, level, text)])));
  try {
    return { code: 0, out: execFileSync('node', [LINT], { encoding: 'utf8', env: { ...process.env, EMBER_DECKS_DIR: d }, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};
const tail = (r) => r.out.trim().split(NL).slice(-2).join(' | ');

const quotedMy = run(`Don't stop. Say 'That's my safe word.'`);
ok('quoted first person with contractions PASSES', quotedMy.code === 0, tail(quotedMy));

const contractionBeforeQuote = run(`What's done is done; say 'I'm ready'.`);
ok('contraction before quoted first person PASSES', contractionBeforeQuote.code === 0, tail(contractionBeforeQuote));

const multipleQuotes = run(`You're ready: 'my toy', then don't stop; 'I mean it'.`);
ok('multiple quoted spans PASSES', multipleQuotes.code === 0, tail(multipleQuotes));

const narratorMy = run(`Take my time. Say 'slowly'.`);
ok('narrator my outside quotes FAILS', narratorMy.code === 1 && /sense bug/.test(narratorMy.out), tail(narratorMy));

const narratorI = run(`I call the pace. Say 'slowly'.`);
ok('narrator I outside quotes FAILS', narratorI.code === 1 && /sense bug/.test(narratorI.out), tail(narratorI));

const quotedSlash = run(`Say 'yes / no' once.`);
ok('slash inside quotes PASSES', quotedSlash.code === 0, tail(quotedSlash));

const outsideSlash = run(`Choose yes / no. Say 'slowly'.`);
ok('slash outside quotes FAILS', outsideSlash.code === 1 && /sense bug/.test(outsideSlash.out), tail(outsideSlash));

const unclosedQuote = run(`Say 'my safe word`);
ok('unclosed quote does not hide narrator first person', unclosedQuote.code === 1 && /sense bug/.test(unclosedQuote.out), tail(unclosedQuote));

console.log(failed === 0 ? `${NL}QUOTE-SENSE SCOPING PASS` : `${NL}${failed} quote-sense check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
