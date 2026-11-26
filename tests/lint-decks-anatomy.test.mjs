/**
 * The anatomy exemption must be SCOPED, not global.
 *
 * Owner decision 2026-11-26 (Fred via muse-vm, msg 1794520594080) approved explicit anatomy and
 * vulgar slang for the EXTREME DECK ONLY. An exemption that leaks to the base decks would rewrite
 * Ember's house style by accident, so this test exists to make that leak impossible: the same
 * anatomy-bearing card text must FAIL in a base deck and PASS in the extreme deck.
 */
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-decks-anatomy-'));

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// The exact vocabulary the house style bans, used as data in a fixture — never in a shipped deck.
const ANATOMY_TEXT = 'Name the cock and the pussy out loud, once each.';

const card = (id, deck, level, text) => ({ id, deck, type: 'dare', level, text, soften: 'Say it softer.' });

const deckFile = (id, adult, cards) => ({ id, name: id, adult, cards });

const runIn = (files) => {
  const d = mkdtempSync(path.join(dir, 'case-'));
  for (const [name, obj] of Object.entries(files)) writeFileSync(path.join(d, name), JSON.stringify(obj));
  try {
    return { code: 0, out: execFileSync('node', [LINT], { encoding: 'utf8', env: { ...process.env, EMBER_DECKS_DIR: d }, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

// 1. base deck carrying anatomy must FAIL
const baseBad = runIn({
  'afterdark.json': deckFile('afterdark', true, [card('afterdark-001', 'afterdark', 4, ANATOMY_TEXT)]),
});
ok('base deck with anatomy still FAILS', baseBad.code === 1 && /gendered anatomy/.test(baseBad.out), baseBad.out.trim().split('\n').slice(-2).join(' | '));

// 2. extreme deck carrying the SAME text must PASS
const extremeOk = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 8, ANATOMY_TEXT)]),
});
ok('extreme deck with anatomy PASSES (owner exemption)', extremeOk.code === 0, extremeOk.out.trim().split('\n').slice(-2).join(' | '));

// 3. extreme deck must still obey every other gate (level band, type, soften, length)
const extremeBadLevel = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 3, 'Plain text with no anatomy at all.')]),
});
ok('extreme deck still enforces its level band (3 rejected)', extremeBadLevel.code === 1 && /level 3 not allowed/.test(extremeBadLevel.out), extremeBadLevel.out.trim().split('\n').slice(-2).join(' | '));

// 4. a non-extreme adult deck gets no benefit from being adult
const infernoBad = runIn({
  'inferno.json': deckFile('inferno', true, [card('inferno-001', 'inferno', 9, ANATOMY_TEXT)]),
});
ok('inferno (adult but base) does NOT inherit the exemption', infernoBad.code === 1 && /gendered anatomy/.test(infernoBad.out));

// 5. two decks, one exempt one not: the failure must name the base card only
const mixed = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 9, ANATOMY_TEXT)]),
  'slowburn.json': deckFile('slowburn', false, [card('slowburn-001', 'slowburn', 3, ANATOMY_TEXT)]),
});
ok('mixed run fails on the base card and not the extreme one', mixed.code === 1 && /slowburn-001/.test(mixed.out) && !/extreme-001.*gendered anatomy/.test(mixed.out), mixed.out.trim().split('\n').filter((l) => /anatomy/.test(l)).join(' | '));

console.log(failed === 0 ? '\nANATOMY SCOPING PASS' : `\n${failed} anatomy-scoping check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
