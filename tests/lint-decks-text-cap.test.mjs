/**
 * Text caps are per deck, not a global constant.
 *
 * Owner decision 2026-11-27 (Fred via muse-vm, board msg 1794520594261):
 * extreme may carry prompts up to 260 characters; every other deck remains at 160.
 * Inferno's anatomy exemption does NOT widen its text cap, and `adult: true` is not the key.
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-decks-text-cap-'));
const NL = String.fromCharCode(10);

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const card = (id, deck, level, text) => ({ id, deck, type: 'dare', level, text, soften: 'Say it softer.', love: 'words' });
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

const extremeAtCap = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 8, 'X'.repeat(260))]),
});
ok('extreme accepts exactly 260 characters', extremeAtCap.code === 0, tail(extremeAtCap));

const extremeOverCap = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 8, 'X'.repeat(261))]),
});
ok('extreme rejects 261 characters with the 260 cap in the error', extremeOverCap.code === 1 && /261 > 260/.test(extremeOverCap.out), tail(extremeOverCap));

const BASE = [
  ['spark', 1, false],
  ['closer', 2, false],
  ['slowburn', 3, false],
  ['afterdark', 4, true],
  ['curious', 4, true],
  ['inferno', 9, true],
];
for (const [deck, level, adult] of BASE) {
  const atCap = runIn({ [`${deck}.json`]: deckFile(deck, adult, [card(`${deck}-001`, deck, level, 'X'.repeat(160))]) });
  ok(`${deck} accepts exactly 160 characters`, atCap.code === 0, tail(atCap));

  const overCap = runIn({ [`${deck}.json`]: deckFile(deck, adult, [card(`${deck}-001`, deck, level, 'X'.repeat(161))]) });
  ok(`${deck} rejects 161 characters`, overCap.code === 1 && /161 > 160/.test(overCap.out), tail(overCap));
}

const mixed = runIn({
  'extreme.json': deckFile('extreme', true, [card('extreme-001', 'extreme', 8, 'X'.repeat(260))]),
  'inferno.json': deckFile('inferno', true, [card('inferno-001', 'inferno', 9, 'X'.repeat(161))]),
});
ok(
  'mixed run applies both caps: extreme passes, inferno fails',
  mixed.code === 1 && /inferno-001.*161 > 160/.test(mixed.out) && !/extreme-001.*text too long/.test(mixed.out),
  mixed.out.trim().split(NL).filter((l) => /text too long/.test(l)).join(' | '),
);

console.log(failed === 0 ? `${NL}TEXT CAP SCOPING PASS` : `${NL}${failed} text-cap check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
