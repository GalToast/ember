/**
 * The anatomy exemption must be SCOPED, not global.
 *
 * Owner decisions 2026-11-26 (Fred via muse-vm):
 *   msg 1794520594080 — extreme deck (heat 7-10) may carry explicit anatomy and vulgar slang.
 *   msg 1794520594087 — "Inferno is already extreme, should have vulgar anatomy" (widened scope).
 *
 * An exemption that leaks to the base decks would rewrite Ember's house style by accident, and one
 * that silently shrinks would quietly censor the two decks the owner opened. So both directions are
 * pinned: the SAME anatomy-bearing fixture text must PASS in extreme and inferno, and FAIL in each of
 * the five base decks - asserted per deck, not once.
 *
 * Also pinned: "adult" is NOT the exemption key. afterdark, curious and inferno are all adult: true;
 * only inferno is exempt.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-decks-anatomy-'));
const NL = String.fromCharCode(10);

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// The vocabulary the house style bans, used as fixture data in a temp dir — never in a shipped deck.
const ANATOMY_TEXT = 'Name the cock and the pussy out loud, once each.';

const card = (id, deck, level, text) => ({ id, deck, type: 'dare', level, text, soften: 'Say it softer.' });
const deckFile = (id, adult, cards) => ({ id, name: id, adult, cards });

const runIn = (files) => {
  const d = mkdtempSync(path.join(dir, 'case-'));
  for (const [name, obj] of Object.entries(files)) writeFileSync(path.join(d, name), JSON.stringify(obj));
  try {
    return {
      code: 0,
      out: execFileSync('node', [LINT], {
        encoding: 'utf8',
        env: { ...process.env, EMBER_DECKS_DIR: d },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

const tail = (r) => r.out.trim().split(NL).slice(-2).join(' | ');

// 1. base deck carrying anatomy must FAIL
const baseBad = runIn({
  'afterdark.json': deckFile('afterdark', true, [card('afterdark-001', 'afterdark', 4, ANATOMY_TEXT)]),
});
ok('base deck with anatomy still FAILS', baseBad.code === 1 && /gendered anatomy/.test(baseBad.out), tail(baseBad));

// 2. extreme deck carrying the SAME text must PASS
const extremeOk = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 8, ANATOMY_TEXT)]),
});
ok('extreme deck with anatomy PASSES', extremeOk.code === 0, tail(extremeOk));

// 3. extreme deck still obeys every OTHER gate (level band 7-10)
const extremeBadLevel = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 3, 'Plain text with no anatomy at all.')]),
});
ok('extreme deck still enforces its level band (3 rejected)', extremeBadLevel.code === 1 && /level 3 not allowed/.test(extremeBadLevel.out), tail(extremeBadLevel));

// 4. inferno IS exempt (owner ruling 2026-11-26, msg 1794520594087). This assertion was previously
//    the opposite; it is INVERTED rather than deleted so the ruling is recorded in the test too.
const infernoOk = runIn({
  'inferno.json': deckFile('inferno', true, [card('inferno-001', 'inferno', 9, ANATOMY_TEXT)]),
});
ok('inferno inherits the exemption (owner ruling)', infernoOk.code === 0, tail(infernoOk));

// 5. every REMAINING base deck must still fail — one assertion per deck, not a single spot check
const BASE = [
  ['spark', 1, false],
  ['closer', 2, false],
  ['slowburn', 3, false],
  ['afterdark', 4, true],
  ['curious', 4, true],
];
for (const [deck, level, adult] of BASE) {
  const r = runIn({ [`${deck}.json`]: deckFile(deck, adult, [card(`${deck}-001`, deck, level, ANATOMY_TEXT)]) });
  ok(
    `${deck} still FAILS anatomy${adult ? ' (adult, but not exempt)' : ''}`,
    r.code === 1 && /gendered anatomy/.test(r.out),
    tail(r),
  );
}

// 6. mixed run: both exempt decks pass, the base card is the only failure
const mixed = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 9, ANATOMY_TEXT)]),
  'inferno.json': deckFile('inferno', true, [card('inferno-001', 'inferno', 9, ANATOMY_TEXT)]),
  'slowburn.json': deckFile('slowburn', false, [card('slowburn-001', 'slowburn', 3, ANATOMY_TEXT)]),
});
ok(
  'mixed run fails ONLY on the base card (both exempt decks pass)',
  mixed.code === 1 &&
    /slowburn-001/.test(mixed.out) &&
    !/extreme-001.*gendered anatomy/.test(mixed.out) &&
    !/inferno-001.*gendered anatomy/.test(mixed.out),
  mixed.out.trim().split(NL).filter((l) => /anatomy/.test(l)).join(' | '),
);

console.log(failed === 0 ? `${NL}ANATOMY SCOPING PASS` : `${NL}${failed} anatomy-scoping check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
