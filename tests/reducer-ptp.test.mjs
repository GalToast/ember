/**
 * Unit tests for reducer PTP cases — pure logic, no DOM.
 * Ported from 024f9dc tests/reducer-ptp.test.mjs to the current API at db6620a:
 * the Event union keeps only PTP_NEXT, PTP_DONE and PTP_EXIT (PTP_START,
 * PTP_HANDOFF_DONE and PTP_END were removed 2026-12-15 by machine-reducer-parity;
 * the App lifecycle owns start/handoff/end, and State no longer has a `ptp` flag
 * or `commanding` field).
 * Bundles src/lib/reducer.ts with esbuild (same harness as reducer-screen.test.mjs).
 * Run: node --experimental-strip-types --no-warnings tests/reducer-ptp.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-reducer-ptp-bundle');
const ENTRY = path.join(OUT, 'reducer.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

function sameRef(name, got, want) {
  ok(name, got === want, 'expected same reference (identity), got different object');
}

function sameScreen(name, got, want) {
  ok(name, got?.type === want, `got screen.type=${got?.type}, want ${want}`);
}

const privateCard = { id: 'spark-5', deck: 'spark', text: 'Private test card.', type: 'truth', level: 1, soften: 'Soft' };
const publicCard = { id: 'spark-1', deck: 'spark', text: 'Public test card.', type: 'truth', level: 1, soften: 'Soft' };

// Minimal valid State factory (inline, no import needed)
function baseState(overrides = {}) {
  const night = {
    mode: 'mixup',
    decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
    cardId: null,
    count: 0,
    skips: 6,
    seen: [],
    loveCounts: {},
    drawIndex: 0,
    lastBombIndex: -99,
    safeword: '',
    landing: false,
    tokens: { a: 3, b: 3 },
    turn: 'a',
    release: { holder: 'b', state: 'held' },
    ...(overrides.night || {}),
  };
  return {
    screen: overrides.screen ?? { type: 'setup' },
    night,
    persisted: overrides.persisted ?? { names: { a: '', b: '' }, nights: [], retired: [], custom: [] },
    stageMode: overrides.stageMode ?? false,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
    external: [],
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer, loadAllDecks } = mod;
  await loadAllDecks();

  // ---- PTP_NEXT: enters private flow and deals a private card ----
  // 1. PTP_NEXT from play enters private screen and deals the first private card
  {
    const state = baseState({ screen: { type: 'play', card: publicCard, soft: false, landing: false } });
    const next = reducer(state, { type: 'PTP_NEXT' });
    sameScreen('PTP_NEXT: from play -> private', next.screen, 'private');
    ok('PTP_NEXT: private card dealt', !!next.screen.card && typeof next.screen.card.id === 'string');
    eq('PTP_NEXT: count advanced by 1', next.night.count, 1);
    eq('PTP_NEXT: drawIndex advanced by 1', next.night.drawIndex, 1);
    eq('PTP_NEXT: seen has one card', next.night.seen.length, 1);
    ok('PTP_NEXT: seen includes dealt card', next.night.seen.includes(next.screen.card.id));
    eq('PTP_NEXT: cardId mirrors dealt card', next.night.cardId, next.screen.card.id);
    eq('PTP_NEXT: night.turn NOT flipped (stays a)', next.night.turn, 'a');
    eq('PTP_NEXT: screen.turn follows night.turn', next.screen.turn, 'a');
    ok('PTP_NEXT: returns a new night object', next.night !== state.night);
  }

  // 1b. PTP_NEXT honors seeded authorship (#7): a seed arrives as the
  // PARTNER's private card, never its author's — a's seed due at card 3
  // (a's turn) defers, then deals to b after the handoff.
  {
    const state = baseState({ night: { drawIndex: 2, seeds: [{ who: 'a', wish: 'say it once', boundary: 'no cameras' }] } });
    const next = reducer(state, { type: 'PTP_NEXT' });
    ok('PTP_NEXT: seed does not land on its author', !next.screen.card?.id.startsWith('seed-'), next.screen.card?.id);
    const handed = reducer(next, { type: 'PTP_DONE' });
    const partners = reducer(handed, { type: 'PTP_NEXT' });
    ok('PTP_NEXT: deferred seed dealt to the partner', /^seed-a-4-[a-z0-9]+$/.test(partners.screen.card?.id ?? ''), partners.screen.card?.id);
    eq('PTP_NEXT: seed marked with its card number', partners.night.seeds?.[0]?.at, 4);
  }

  // 1c. PTP_NEXT honors the safeword gate (the extreme deck is levels 7-10, so any draw is gated)
  {
    const state = baseState({ night: { decks: ['extreme'], safeword: '', heatCeiling: 10 } });
    const gated = reducer(state, { type: 'PTP_NEXT' });
    ok('PTP_NEXT: a level>=7 card is held in gatedCard without a safeword', !!gated.night.gatedCard);
    eq('PTP_NEXT: gated draw does not advance drawIndex', gated.night.drawIndex, state.night.drawIndex);
    eq('PTP_NEXT: gated draw does not add to seen', gated.night.seen.length, state.night.seen.length);
    const released = reducer({ ...state, night: { ...state.night, safeword: 'red' } }, { type: 'PTP_NEXT' });
    ok('PTP_NEXT: with a safeword the card deals', !released.night.gatedCard && released.night.drawIndex === state.night.drawIndex + 1);
  }

  // 1d. SET_SAFEWORD releases back to the screen the hold came from
  {
    const ptp = reducer(baseState({ night: { decks: ['extreme'], safeword: '', heatCeiling: 10 } }), { type: 'PTP_NEXT' });
    ok('private gate holds the card', !!ptp.night.gatedCard);
    const released = reducer(ptp, { type: 'SET_SAFEWORD', word: 'red' });
    sameScreen('SET_SAFEWORD after a private hold -> private screen', released.screen, 'private');
    eq('SET_SAFEWORD after a private hold does NOT flip the turn', released.night.turn, ptp.night.turn);
    const play = reducer(baseState({ screen: { type: 'play', card: publicCard, soft: false, landing: false }, night: { decks: ['extreme'], safeword: '', heatCeiling: 10 } }), { type: 'NEXT' });
    ok('play gate holds the card', !!play.night.gatedCard);
    const released2 = reducer(play, { type: 'SET_SAFEWORD', word: 'red' });
    sameScreen('SET_SAFEWORD after a play hold -> play screen', released2.screen, 'play');
    eq('SET_SAFEWORD after a play hold flips the turn', released2.night.turn, play.night.turn === 'a' ? 'b' : 'a');
  }

  // 1e. "Stay under" after a PRIVATE hold deals privately to the same holder
  {
    // Construct the held state directly: an extreme-only deck would end the night at
    // ceiling 6 (nothing under the gate), which is the documented un-count path, not this one.
    const held = baseState({ night: { decks: ['extreme', 'spark'], safeword: '', heatCeiling: 10,
      gatedCard: { id: 'extreme-1', deck: 'extreme', text: 'x', type: 'dare', level: 9 }, gatedFrom: 'ptp' } });
    ok('stay-under: a private hold exists first', !!held.night.gatedCard);
    const under = reducer(held, { type: 'GATE_STAY_UNDER' });
    sameScreen('stay-under after a private hold -> private screen', under.screen, 'private');
    eq('stay-under after a private hold keeps the holder', under.night.turn, held.night.turn);
    eq('stay-under after a private hold lowers the ceiling', under.night.heatCeiling, 6);
  }

  // 2. PTP_NEXT from setup works too (no current-screen guard)
  {
    const state = baseState({ screen: { type: 'setup' }, night: { count: 5 } });
    const next = reducer(state, { type: 'PTP_NEXT' });
    sameScreen('PTP_NEXT: from setup -> private', next.screen, 'private');
    eq('PTP_NEXT: from setup advances count', next.night.count, 6);
  }

  // 3. PTP_NEXT from private deals another private card and advances counters
  {
    const first = reducer(baseState({ screen: { type: 'setup' }, night: { turn: 'b' } }), { type: 'PTP_NEXT' });
    const next = reducer(first, { type: 'PTP_NEXT' });
    sameScreen('PTP_NEXT: from private stays private', next.screen, 'private');
    ok('PTP_NEXT: new private card differs from previous', !!next.screen.card && next.screen.card.id !== first.screen.card.id);
    eq('PTP_NEXT: count advanced to 2', next.night.count, 2);
    eq('PTP_NEXT: drawIndex advanced to 2', next.night.drawIndex, 2);
    eq('PTP_NEXT: seen has two cards', next.night.seen.length, 2);
    eq('PTP_NEXT: night.turn NOT flipped (stays b)', next.night.turn, 'b');
    eq('PTP_NEXT: screen.turn follows night.turn (b)', next.screen.turn, 'b');
  }

  // 4. PTP_NEXT applies trackLove for the dealt card (loveCounts, lastType, typeRun)
  {
    const state = baseState({ screen: { type: 'play', card: publicCard, soft: false, landing: false } });
    const expectedLove = { ...state.night.loveCounts };
    const next = reducer(state, { type: 'PTP_NEXT' });
    const dealt = next.screen.card;
    if (dealt.love) expectedLove[dealt.love] = (expectedLove[dealt.love] ?? 0) + 1;
    eq('PTP_NEXT: loveCounts matches trackLove for dealt card', JSON.stringify(next.night.loveCounts), JSON.stringify(expectedLove));
    eq('PTP_NEXT: lastType mirrors dealt card type', next.night.lastType, dealt.type);
    eq('PTP_NEXT: typeRun follows pacing rule', next.night.typeRun, state.night.lastType === dealt.type ? (state.night.typeRun ?? 0) + 1 : 1);
  }

  // ---- PTP_DONE: clears private card, flips turn, keeps cardId, goes to handoff ----
  // 5. PTP_DONE from private screen flips turn exactly once, keeps cardId, screen -> handoff
  {
    const state = baseState({
      screen: { type: 'private', card: privateCard, turn: 'a' },
      night: { count: 1, drawIndex: 1, seen: [privateCard.id], cardId: privateCard.id, turn: 'a' },
    });
    const next = reducer(state, { type: 'PTP_DONE' });
    sameScreen('PTP_DONE: screen becomes handoff', next.screen, 'handoff');
    eq('PTP_DONE: handoff turn is flipped (b)', next.screen.turn, 'b');
    eq('PTP_DONE: handoff screen carries ptp=true', next.screen.ptp, true);
    eq('PTP_DONE: night.turn flipped to b', next.night.turn, 'b');
    eq('PTP_DONE: cardId KEPT (spark-5)', next.night.cardId, 'spark-5');
    eq('PTP_DONE: count unchanged', next.night.count, 1);
    eq('PTP_DONE: drawIndex unchanged', next.night.drawIndex, 1);
    eq('PTP_DONE: seen unchanged', next.night.seen.length, 1);
    ok('PTP_DONE: private card cleared from screen', !('card' in next.screen));
    sameRef('PTP_DONE: persisted identity preserved', next.persisted, state.persisted);
  }

  // 6. PTP_DONE from non-private screens returns identity
  {
    const setup = baseState({ screen: { type: 'setup' } });
    sameRef('PTP_DONE: from setup returns same state (identity)', reducer(setup, { type: 'PTP_DONE' }), setup);
    const play = baseState({ screen: { type: 'play', card: publicCard, soft: false, landing: false } });
    sameRef('PTP_DONE: from play returns same state (identity)', reducer(play, { type: 'PTP_DONE' }), play);
    const handoff = baseState({ screen: { type: 'handoff', turn: 'a', ptp: true } });
    sameRef('PTP_DONE: from handoff returns same state (identity)', reducer(handoff, { type: 'PTP_DONE' }), handoff);
  }

  // ---- PTP_EXIT: leaves private flow, deals a public card ----
  // 7. PTP_EXIT from handoff deals public card, advances count, flips turn
  {
    const state = baseState({
      screen: { type: 'handoff', turn: 'b', ptp: true },
      night: { count: 2, drawIndex: 2, seen: [privateCard.id], cardId: privateCard.id, turn: 'b' },
    });
    const next = reducer(state, { type: 'PTP_EXIT' });
    sameScreen('PTP_EXIT: handoff -> play', next.screen, 'play');
    ok('PTP_EXIT: public card dealt', !!next.screen.card);
    eq('PTP_EXIT: count advances by 1', next.night.count, 3);
    eq('PTP_EXIT: drawIndex advances by 1', next.night.drawIndex, 3);
    ok('PTP_EXIT: seen includes public card', next.night.seen.includes(next.screen.card.id));
    eq('PTP_EXIT: cardId mirrors public card', next.night.cardId, next.screen.card.id);
    eq('PTP_EXIT: public deal flips turn to a', next.night.turn, 'a');
    eq('PTP_EXIT: screen.soft false', next.screen.soft, false);
    eq('PTP_EXIT: screen.landing false', next.screen.landing, false);
  }

  // 8. PTP_EXIT works from private screen too
  {
    const state = baseState({
      screen: { type: 'private', card: privateCard, turn: 'a' },
      night: { count: 1, drawIndex: 1, seen: [privateCard.id], cardId: privateCard.id, turn: 'a' },
    });
    const next = reducer(state, { type: 'PTP_EXIT' });
    sameScreen('PTP_EXIT: private -> play', next.screen, 'play');
    eq('PTP_EXIT: from private advances count', next.night.count, 2);
    // fix200 #64: a just read the private card, so the public card goes to
    // b (pre-flip) and the post-deal turn is a again — not two in a row for a.
    eq('PTP_EXIT: from private deals public card to partner', next.night.turn, 'a');
  }

  // ---- PRIVACY INVARIANT: private card never in NightState, never in persisted payload ----
  // 9. After PTP_NEXT, night.cardId is set but the private card OBJECT is only in screen
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'PTP_NEXT' });
    ok('PRIVACY: private card in screen.card', next.screen.type === 'private' && !!next.screen.card);
    ok('PRIVACY: night has cardId but not card object', next.night.cardId === next.screen.card.id && !('card' in next.night));
    ok('PRIVACY: private card text is absent from NightState JSON', !JSON.stringify(next.night).includes(next.screen.card.text));
    sameRef('PRIVACY: persisted payload untouched by PTP_NEXT', next.persisted, state.persisted);
  }

  // 10. After PTP_DONE, private card cleared from screen, night.cardId kept for resume
  {
    const state = baseState({
      screen: { type: 'private', card: privateCard, turn: 'a' },
      night: { cardId: privateCard.id, turn: 'a' },
    });
    const next = reducer(state, { type: 'PTP_DONE' });
    ok('PRIVACY: private card cleared from screen', next.screen.type === 'handoff' && !('card' in next.screen));
    eq('PRIVACY: night.cardId preserved for resume', next.night.cardId, privateCard.id);
  }

  // 11. PTP_NEXT: private card never enters NightState (no 'card' field on NightState)
  {
    const state = baseState({ screen: { type: 'private', card: privateCard, turn: 'a' } });
    const next = reducer(state, { type: 'PTP_NEXT' });
    ok('PRIVACY: NightState has no card field after second deal', !('card' in next.night));
    ok('PRIVACY: private card only in screen after second deal', next.screen.type === 'private' && !!next.screen.card);
  }

  // ---- Flow across screens: private -> handoff -> private ----
  // 12. PTP flow spans screens: PTP_NEXT -> PTP_DONE -> PTP_NEXT
  {
    let state = baseState({ screen: { type: 'play', card: publicCard, soft: false, landing: false } });
    state = reducer(state, { type: 'PTP_NEXT' }); // private
    ok('FLOW: private screen dealt', state.screen.type === 'private');
    state = reducer(state, { type: 'PTP_DONE' }); // handoff
    ok('FLOW: handoff screen after PTP_DONE', state.screen.type === 'handoff');
    eq('FLOW: turn flipped at handoff', state.night.turn, 'b');
    state = reducer(state, { type: 'PTP_NEXT' }); // private again
    ok('FLOW: second private screen dealt', state.screen.type === 'private');
    eq('FLOW: second private card goes to turn holder b', state.screen.turn, 'b');
    eq('FLOW: count advanced across two deals', state.night.count, 2);
    eq('FLOW: drawIndex advanced across two deals', state.night.drawIndex, 2);
  }

  // 13. TURN FLIP only in PTP_DONE, not in the private deal
  {
    const state = baseState({
      screen: { type: 'private', card: privateCard, turn: 'a' },
      night: { turn: 'a', count: 1, drawIndex: 1, seen: [privateCard.id], cardId: privateCard.id },
    });
    const afterNext = reducer(state, { type: 'PTP_NEXT' });
    eq('TURN: PTP_NEXT does not flip turn', afterNext.night.turn, 'a');
    const afterDone = reducer(afterNext, { type: 'PTP_DONE' });
    eq('TURN: PTP_DONE flips turn to b', afterDone.night.turn, 'b');
    const afterNext2 = reducer(afterDone, { type: 'PTP_NEXT' });
    eq('TURN: second PTP_NEXT does not flip (still b)', afterNext2.night.turn, 'b');
    const afterDone2 = reducer(afterNext2, { type: 'PTP_DONE' });
    eq('TURN: second PTP_DONE flips turn to a', afterDone2.night.turn, 'a');
  }

  // ---- PURITY: no side effects, input state not mutated ----
  // 14. PTP_NEXT purity
  {
    const state = baseState({ screen: { type: 'setup' } });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_NEXT' });
    eq('PURITY: PTP_NEXT input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_NEXT returns new state', next !== state);
  }
  // 15. PTP_DONE purity
  {
    const state = baseState({ screen: { type: 'private', card: privateCard, turn: 'a' }, night: { cardId: privateCard.id, turn: 'a' } });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_DONE' });
    eq('PURITY: PTP_DONE input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_DONE returns new state', next !== state);
  }
  // 16. PTP_EXIT purity
  {
    const state = baseState({ screen: { type: 'handoff', turn: 'b', ptp: true }, night: { count: 2, drawIndex: 2, seen: [privateCard.id], cardId: privateCard.id, turn: 'b' } });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_EXIT' });
    eq('PURITY: PTP_EXIT input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_EXIT returns new state', next !== state);
  }

  // ---- API pin: the historical removed events stay removed ----
  const machineSrc = await readFile(path.join(ROOT, 'src/lib/machine.ts'), 'utf8');
  ok('API: removed PTP_START/PTP_HANDOFF_DONE/PTP_END are not declared',
    !/'(PTP_START|PTP_HANDOFF_DONE|PTP_END)'/.test(machineSrc));
  ok('API: PTP_EXIT, PTP_NEXT, PTP_DONE are declared',
    ['PTP_EXIT', 'PTP_NEXT', 'PTP_DONE'].every((e) => machineSrc.includes(`'${e}'`)));

  // ---- RESTORE_SWIPE: the one-step swipe undo restores night + screen exactly ----
  {
    const playCard = { id: 'spark-1', deck: 'spark', text: 'Test', type: 'truth', level: 1, soften: 'Soft' };
    const s0 = baseState({ screen: { type: 'play', card: playCard, soft: false, landing: false } });
    const s1 = reducer(s0, { type: 'HOME' });
    ok('HOME leaves the play screen', s1.screen.type === 'setup');
    const s2 = reducer(s1, { type: 'RESTORE_SWIPE', night: s0.night, screen: s0.screen });
    eq('RESTORE_SWIPE restores the screen', s2.screen, s0.screen);
    ok('RESTORE_SWIPE restores the night', JSON.stringify(s2.night) === JSON.stringify(s0.night));
  }

  // ---- Summary ----
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });
