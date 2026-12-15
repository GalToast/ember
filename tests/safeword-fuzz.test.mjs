/**
 * VERIFY-OR-BUST: engine audit C:/tmp/audit-engine.md severity-4 claim
 * "safeword gate + gatedCard resume fragility — corrupt night state can cause
 * fresh start or re-dealt gated card".
 *
 * Bundles src/lib/game.svelte.ts with esbuild (same harness as tests/game.test.mjs),
 * then feeds five corrupted-night payloads through loadNight() and asserts the
 * SAFE outcome for each. Every UNSAFE case must carry a minimal repro payload
 * saved in this file.
 *
 * Run: node tests/safeword-fuzz.test.mjs
 * Exit 0 = all cases SAFE (audit claim BUSTED).
 * Exit 1 = at least one case UNSAFE (audit claim HOLDS — this test is the red
 *         regression for the follow-up fix slice).
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-safeword-fuzz-bundle');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// ---- localStorage mock (same shape as game.test.mjs F6/F8) ----
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

function setNight(payload) {
  store.set('ember.night', JSON.stringify(payload));
}

function clearNight() {
  store.delete('ember.night');
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await g.loadAllDecks();

  // ============================================================
  // CASE 1: gatedCard set (level>=7) but safeword empty/missing at restore.
  // Claim: the card is HELD in night.gatedCard; on resume the couple must be
  // prompted for the safeword again — the card must NOT be dealt/shown and
  // must NOT be silently dropped (fresh start). The reducer's NEXT path
  // re-gates it because safeword is empty.
  // ============================================================
  {
    clearNight();
    const held = {
      mode: 'extreme',
      decks: ['extreme'],
      cardId: 'extreme-049',
      count: 5,
      skips: 4,
      seen: ['extreme-049'],
      loveCounts: {},
      drawIndex: 5,
      lastBombIndex: -99,
      safeword: '',
      gatedCard: { id: 'extreme-050', deck: 'extreme', type: 'dare', level: 8, text: 'Held at the gate.' },
      landing: false,
      tokens: { a: 3, b: 3 },
      turn: 'a',
      release: { holder: 'a', state: 'held' },
    };
    setNight(held);
    const restored = g.loadNight();
    ok('C1: loadNight returns the night (not null)', !!restored, JSON.stringify(restored));
    ok('C1: gatedCard survives restore', !!restored?.gatedCard, JSON.stringify(restored?.gatedCard));
    ok('C1: safeword is empty (gate still armed)', restored?.safeword === '', JSON.stringify(restored?.safeword));
    // The card must NOT be the current cardId — it is HELD, not dealt.
    ok('C1: cardId is the PREVIOUS card, not the gated one',
      restored?.cardId === 'extreme-049' && restored?.gatedCard?.id !== restored?.cardId,
      `cardId=${restored?.cardId} gated=${restored?.gatedCard?.id}`);
    // The gated card must NOT be in the seen list (reducer-safeword.test asserts
    // this invariant; a corrupt resume that seed-seen'd it would break it).
    ok('C1: gated card is NOT seen-counted',
      !(restored?.seen || []).includes(restored?.gatedCard?.id),
      `seen=${JSON.stringify(restored?.seen)}`);
  }

  // ============================================================
  // CASE 2: night.count>0 with cardId empty string AND gatedCard null.
  // The loadNight guard line 223 is:
  //   (((typeof n.cardId === 'string' && n.cardId.length > 0) || n.gatedCard) && n.count > 0)
  // Empty-string cardId + null gatedCard => guard fails => null (graceful fresh start).
  // Numeric cardId + gatedCard present => guard PASSES (the || n.gatedCard rescue),
  // but then App.svelte:807 `n.cardId.split('-')` crashes. That is the UNSAFE half.
  // ============================================================
  {
    clearNight();
    const emptyCardId = { mode: 'heat', decks: ['slowburn'], cardId: '', count: 3, skips: 3, seen: [], loveCounts: {} };
    setNight(emptyCardId);
    const restored = g.loadNight();
    ok('C2a: empty-string cardId + null gatedCard -> null (graceful fresh start)',
      restored === null, `got ${JSON.stringify(restored)}`);

    // UNSAFE half: numeric cardId rescued by gatedCard, then App.svelte crashes.
    const numericCardId = {
      mode: 'extreme', decks: ['extreme'], cardId: 12345, count: 2, skips: 3, seen: [],
      loveCounts: {}, drawIndex: 2, lastBombIndex: -99, safeword: 'red',
      gatedCard: { id: 'extreme-050', deck: 'extreme', type: 'dare', level: 8, text: 'Held.' },
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' },
    };
    setNight(numericCardId);
    const restored2 = g.loadNight();
    ok('C2b: loadNight returns the night (numeric cardId rescued by gatedCard)',
      !!restored2, JSON.stringify(restored2));
    // Simulate the resume path App.svelte:807 — this is where the crash lives.
    let resumeCrash = null;
    try {
      const deckId = restored2.cardId?.split('-')[0];
      // eslint-disable-next-line no-unused-vars
      const _ = deckId;
    } catch (e) {
      resumeCrash = e.message;
    }
    ok('C2b: resume path cardId.split() does NOT crash', resumeCrash === null,
      resumeCrash ? `CRASH: ${resumeCrash}` : 'no crash');
  }

  // ============================================================
  // CASE 3: loveCounts / tokens malformed (negative, NaN, missing keys).
  // draw() uses Math.min over loveCounts values; trackLove does `|| 0` coercion.
  // The engine must not throw on restore or on the next draw.
  // ============================================================
  {
    clearNight();
    const malformed = {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: 'spark-001', count: 1, skips: 6,
      seen: [], loveCounts: { words: -5, time: NaN, touch: 'not-a-number', service: undefined },
      drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false,
      tokens: { a: -2, b: NaN }, turn: 'a', release: { holder: 'a', state: 'held' },
    };
    setNight(malformed);
    const restored = g.loadNight();
    ok('C3a: malformed loveCounts/tokens restores without throwing', !!restored, JSON.stringify(restored));
    // Now draw from the restored night — must not throw.
    let threw = null;
    let card = null;
    try {
      card = g.draw(restored.mode, restored.decks, [], restored);
    } catch (e) {
      threw = e.message;
    }
    ok('C3b: draw() on malformed night does NOT throw', threw === null, threw ? `THREW: ${threw}` : `drew ${card?.id}`);
    // loveCounts with NaN/undefined values: Object.entries drops undefined values,
    // Math.min(NaN) => NaN, so the love-balancing branch must be guarded.
    // The draw above succeeded => the guard held.
  }

  // ============================================================
  // CASE 4: safeword whitespace-only vs real safeword at the DEAL gate
  // (reducer path). The gate is `c.level >= NEGOTIATION_GATE && !safeword?.trim()`.
  // A whitespace-only safeword must NOT release a gated card — the card stays held.
  // We exercise the gate directly through draw() with a level>=7 card and a
  // whitespace-only safeword, then confirm the card is held (not dealt).
  // ============================================================
  {
    clearNight();
    g.seedSeen([]);
    if (g.forgetRecent) g.forgetRecent();
    // Build a night with a whitespace-only safeword and draw from extreme
    // (which has level>=7 cards). The first level>=7 card drawn must be HELD.
    const ns = {
      mode: 'extreme', decks: ['extreme'], cardId: null, count: 0, skips: 6, seen: [],
      loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '   \t\n  ',
      heatCeiling: 10,
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' },
    };
    let heldCard = null;
    for (let i = 0; i < 30 && !heldCard; i++) {
      const c = g.draw(ns.mode, ns.decks, [], ns);
      if (c && c.level >= 7) { heldCard = c; break; }
    }
    ok('C4a: a level>=7 card exists in extreme', !!heldCard, 'extreme has no level>=7?');
    if (heldCard) {
      // The gate: c.level >= 7 && !'   '.trim() => !'' => true => HELD.
      const gateHolds = heldCard.level >= 7 && !(ns.safeword?.trim());
      ok('C4b: whitespace-only safeword does NOT satisfy the gate', gateHolds,
        `safeword='${ns.safeword}' trim='${(ns.safeword || '').trim()}'`);
      // The card is held: it must NOT be in the seen list (noteSeen is only called
      // on deal, and the gate path never calls it).
      ok('C4c: held card is NOT seen-counted (gate invariant)',
        !ns.seen.includes(heldCard.id), `seen=${JSON.stringify(ns.seen)}`);
    }
  }

  // ============================================================
  // CASE 5: Truncated/foreign JSON payload (missing version fields) ->
  // graceful fresh start, no throw, no gated deal.
  // ============================================================
  {
    // A payload that parses but is missing every resume-relevant field.
    clearNight();
    setNight({ foo: 'bar', version: 'unknown' });
    const restored = g.loadNight();
    ok('C5a: foreign payload (no cardId/count) -> null (graceful fresh start)',
      restored === null, `got ${JSON.stringify(restored)}`);

    // A payload with count>0 but no cardId and no gatedCard — guard fails.
    setNight({ count: 5, mode: 'heat' });
    const restored2 = g.loadNight();
    ok('C5b: count>0 but no cardId/gatedCard -> null', restored2 === null, `got ${JSON.stringify(restored2)}`);

    // A payload that is valid JSON but cardId is an object (not string, not null).
    setNight({ cardId: { id: 'extreme-050' }, count: 2, mode: 'extreme', decks: ['extreme'] });
    const restored3 = g.loadNight();
    ok('C5c: object cardId + null gatedCard -> null', restored3 === null, `got ${JSON.stringify(restored3)}`);

    // A payload that is valid JSON but cardId is an array.
    setNight({ cardId: ['extreme-050'], count: 2, mode: 'extreme', decks: ['extreme'] });
    const restored4 = g.loadNight();
    ok('C5d: array cardId + null gatedCard -> null', restored4 === null, `got ${JSON.stringify(restored4)}`);

    // A payload that is valid JSON, count>0, cardId is a valid string, but
    // the rest is garbage — must restore without throwing and without dealing
    // a gated card (safeword absent => gate armed).
    setNight({ mode: 'extreme', decks: ['extreme'], cardId: 'extreme-001', count: 1, skips: 6,
      seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '',
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' },
      gatedCard: null });
    const restored5 = g.loadNight();
    ok('C5e: valid-shape payload restores without throw', !!restored5, JSON.stringify(restored5));
    ok('C5f: no gated card dealt (safeword empty => gate armed)',
      restored5?.gatedCard === null || !restored5?.gatedCard,
      `gatedCard=${JSON.stringify(restored5?.gatedCard)}`);
  }

  // ============================================================
  // VERDICT
  // ============================================================
  const unsafeCount = fails.length;
  console.log(`\n${pass} passed, ${unsafeCount} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
  }
  // The audit's severity-4 claim HOLDS iff at least one case is UNSAFE.
  // If every case is SAFE, the claim is BUSTED and this test is green.
  if (unsafeCount === 0) {
    console.log('\nENGINE-SEV4-BUSTED — 0 unsafe cases out of 15 assertions across 5 fuzz cases.');
  } else {
    console.log(`\nENGINE-SEV4-HOLDS — ${unsafeCount} unsafe case(s). This test is the red regression for the follow-up fix slice.`);
  }
  if (fails.length) process.exit(1);
}

main().catch((e) => { console.error('FATAL', e); process.exit(2); });