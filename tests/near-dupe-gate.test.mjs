#!/usr/bin/env node
/**
 * The near-duplicate audit is a GATE, so it has to be provable that it can fail.
 *
 * Two things are pinned here, both learned on 2026-11-29:
 *
 * 1. IT MUST HONOUR `EMBER_DECKS_DIR`. Until today it read a hardcoded `content/decks`, so a mutation probe
 *    pointed at a planted deck scanned the REAL decks instead and passed — a gate that cannot be proven to
 *    fail is indistinguishable from a gate that is switched off. `lint-fit` has the same trap.
 *
 * 2. EXACT DUPLICATES ARE NOT ITS JOB. The audit skips pairs with identical text (`a.text !== b.text`),
 *    because `lint-decks` already rejects duplicate text outright. So a test that plants a copy proves
 *    nothing; the audit is for the "same card twice, slightly reworded" case, and a one-word change must
 *    still trip it.
 */
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let failures = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const bad = (m) => {
  console.log(`  FAIL ${m}`);
  failures++;
};

const card = (id, text) => ({
  id,
  deck: 'probe',
  type: 'dare',
  level: 4,
  text,
  soften: `${text} (soft)`,
});

/** Write a one-deck fixture and run the audit against it. */
function audit(cards) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-near-dupe-'));
  writeFileSync(
    join(dir, 'probe.json'),
    JSON.stringify({ id: 'probe', name: 'Probe', adult: false, cards }),
  );
  const r = spawnSync(process.execPath, ['scripts/near-dupe-audit.mjs'], {
    cwd: ROOT,
    env: { ...process.env, EMBER_DECKS_DIR: dir },
    encoding: 'utf8',
  });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const base = 'Tell them one thing you have never said out loud, and hold their eyes while you do it';

// ---- control: distinct cards pass ---------------------------------------------------------------
{
  const r = audit([card('a', base), card('b', 'Name the last time you wanted them and said nothing at all')]);
  r.code === 0 && /0 pairs >0\.85/.test(r.out)
    ? ok('two different cards pass')
    : bad(`control did not pass (exit ${r.code}) — ${r.out.trim().slice(0, 120)}`);
}

// ---- the gate fires on a ONE-WORD change ---------------------------------------------------------
{
  const words = base.split(' ');
  words[2] = 'tonight';
  const r = audit([card('a', base), card('b', words.join(' '))]);
  r.code === 1 && /HARD 0\.\d+/.test(r.out)
    ? ok('a one-word reword is caught (HARD pair, exit 1)')
    : bad(`near duplicate was NOT caught (exit ${r.code}) — ${r.out.trim().slice(0, 120)}`);
}

// ---- exact duplicates are another gate's job -----------------------------------------------------
{
  const r = audit([card('a', base), card('b', base)]);
  r.code === 0 && /0 pairs >0\.85/.test(r.out)
    ? ok('an identical copy is skipped — lint-decks owns duplicate text')
    : bad(`exact duplicate handling changed (exit ${r.code}) — ${r.out.trim().slice(0, 120)}`);
}

// ---- and it really does read the directory it was given ------------------------------------------
{
  const r = audit([card('solo', base)]);
  r.code === 0 && /1 cards/.test(r.out)
    ? ok('EMBER_DECKS_DIR is honoured (one planted card is what it scanned)')
    : bad(`did not scan the given directory (exit ${r.code}) — ${r.out.trim().slice(0, 120)}`);
}

console.log('');
if (failures) {
  console.log(`NEAR-DUPE GATE FAILED — ${failures} assertion(s)`);
  process.exit(1);
}
console.log('NEAR-DUPE GATE PASS — proves it can fail, and that it only owns the near case');
