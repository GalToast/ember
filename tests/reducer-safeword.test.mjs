/**
 * Safeword gate contract (P0): a level>=7 draw with no safeword set is HELD in
 * night.gatedCard (never seen-counted, cardId/turn untouched), deal-shaped
 * events no-op while held, and SET_SAFEWORD releases it with full bookkeeping
 * and no double-count. Bundles src/lib/reducer.ts like command-reducer.test.mjs.
 * Run: node tests/reducer-safeword.test.mjs
 */
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir as mkdirP, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-safeword-reducer-test');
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

const firstCard = { id: 'gate-first', deck: 'spark', type: 'truth', level: 1, text: 'Neutral first card.' };
function makeState({ safeword = '', decks = ['extreme'], mode = 'extreme', screen = 'play', gatedCard = null } = {}) {
  return {
    screen: screen === 'play'
      ? { type: 'play', card: firstCard, soft: false, landing: false }
      : { type: 'setup' },
    night: {
      mode,
      decks,
      cardId: firstCard.id,
      count: 1,
      skips: 6,
      seen: [],
      loveCounts: {},
      drawIndex: 0,
      lastBombIndex: -99,
      safeword,
      gatedCard,
      landing: false,
      tokens: { a: 3, b: 3 },
      turn: 'a',
      release: { holder: 'b', state: 'held' },
      heatCeiling: 10,
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [], custom: [] },
    stageMode: false,
  };
}

async function main() {
  await mkdirP(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await loadAllDecks();

  // NEXT into an empty-safeword extreme pool: the deal is HELD, not dealt.
  const s0 = makeState();
  const held = reducer(s0, { type: 'NEXT' });
  ok('level>=7 draw with no safeword is held', !!held.night.gatedCard);
  ok('held card is level>=7', (held.night.gatedCard?.level ?? 0) >= 7, String(held.night.gatedCard?.level));
  eq('held card is not seen-counted', held.night.seen.includes(held.night.gatedCard.id), false);
  eq('held card does not become cardId', held.night.cardId, firstCard.id);
  eq('turn does not flip on hold', held.night.turn, 'a');
  eq('drawIndex does not advance on hold', held.night.drawIndex, 0);
  eq('caller pre-count stands (count=2)', held.night.count, 2);

  // Deal-shaped events cannot bypass while held (same object back).
  ok('NEXT while gated is a no-op', reducer(held, { type: 'NEXT' }) === held);
  ok('SKIP while gated is a no-op (skips unspent)', reducer(held, { type: 'SKIP' }) === held);
  ok('SOFTEN while gated is a no-op', reducer(held, { type: 'SOFTEN' }) === held);
  ok('blank SET_SAFEWORD is a no-op', reducer(held, { type: 'SET_SAFEWORD', word: '   ' }) === held);

  // Setting the word releases the held card exactly once.
  const released = reducer(held, { type: 'SET_SAFEWORD', word: ' amber ' });
  eq('gate clears on set', released.night.gatedCard, null);
  eq('safeword stored trimmed', released.night.safeword, 'amber');
  eq('released card becomes cardId', released.night.cardId, held.night.gatedCard.id);
  eq('released card is seen-counted', released.night.seen.includes(held.night.gatedCard.id), true);
  eq('drawIndex advances on release', released.night.drawIndex, 1);
  eq('turn flips on release', released.night.turn, 'b');
  eq('count is not double-counted on release', released.night.count, 2);
  eq('screen deals the held card', released.screen.card?.id, held.night.gatedCard.id);

  // With a safeword already set, extreme deals straight through.
  const s1 = makeState({ safeword: 'amber' });
  const dealt = reducer(s1, { type: 'NEXT' });
  eq('no gate when safeword preset', dealt.night.gatedCard ?? null, null);
  ok('preset safeword deals a card', dealt.screen.type === 'play' && dealt.screen.card.id !== firstCard.id, dealt.screen.card?.id);

  // Chill pool never gates (level<7 draws pass with empty safeword).
  const s2 = makeState({ safeword: '', decks: ['spark'], mode: 'chill' });
  const chill = reducer(s2, { type: 'NEXT' });
  eq('chill draw is not gated', chill.night.gatedCard ?? null, null);

  // START_NIGHT gates the first card too (Extreme first-run path).
  const s3 = makeState({ screen: 'setup' });
  const started = reducer(s3, { type: 'START_NIGHT' });
  ok('START_NIGHT into extreme is held at the gate', !!started.night.gatedCard);
  // START_NIGHT pre-increments count (1->2 with this fixture's count=1); the hold keeps it, release does not re-count.
  eq('START_NIGHT hold keeps caller count', started.night.count, 2);

  // END from the gate un-counts the never-dealt card; the warm landing that
  // replaces it counts itself (#71), so the tally is the held slot again —
  // one shown landing card, zero phantom held cards.
  const ended = reducer(held, { type: 'END' });
  eq('END from gate: landing inherits the held count slot', ended.night.count, 2);
  ok('END from gate lands warm', ended.screen.type === 'play' && ended.screen.landing === true);
  eq('END from gate clears the hold', ended.night.gatedCard, null);

  // Stay-under escape: from a held card, ceiling drops to 6 and the next deal is <=6.
  // (Loop to a held state first — the first draw may land <=6 and not gate.)
  {
    let st = makeState({ decks: ['extreme', 'spark'], mode: 'mixup' });
    let heldState = null;
    // Deterministic setup. The deal order is random in production, so this loop
    // used to depend on luck: it drew until a level>=7 card appeared and gave up
    // after 12 tries. Measured 2026-12-16 over 60 random runs the gate landed on
    // draw 1 (46x), 2 (5x), 3 (2x), 4 (5x), 5 (1x), 6 (1x) - a tail the 12-draw
    // bound did not cover, and CI hit exactly that (gate run 49930900759: 'FAIL
    // stay-under setup reaches a held card'). Pin the draw order for the setup
    // only: a counter sweeps the pool so every draw is reproducible and the
    // walk reaches the first level>=7 card on draw 18 (measured). Production
    // randomness is restored immediately afterwards.
    const realRandom = Math.random;
    let sweep = 0;
    Math.random = () => { sweep += 1; return (sweep % 997) / 997; };
    try {
      for (let i = 0; i < 80 && !heldState?.night.gatedCard; i++) {
        st = reducer(st, { type: 'NEXT' });
        if (st.night.gatedCard) heldState = st;
      }
    } finally {
      Math.random = realRandom;
    }
    ok('stay-under setup reaches a held card', !!heldState?.night.gatedCard);
    if (heldState) {
      const heldCount = heldState.night.count;
      const under = reducer(heldState, { type: 'GATE_STAY_UNDER' });
      eq('stay-under lowers ceiling to 6', under.night.heatCeiling, 6);
      eq('stay-under clears the gate', under.night.gatedCard ?? null, null);
      ok('stay-under deals a level<=6 card', under.screen.type === 'play' && under.screen.card.level <= 6, `${under.screen.type} lvl=${under.screen.card?.level}`);
      eq('stay-under count transfers the held slot (no double count)', under.night.count, heldCount);
    }
  }
  // Extreme-only stay-under: pool empty at ceiling 6, so the warm landing card
  // deals instead (landing pool is level<=2, under the lowered ceiling) and inherits the held
  // card's count slot — no phantom count, no celebration needed.
  {
    const s = makeState();
    const held = reducer(s, { type: 'NEXT' });
    const under = reducer(held, { type: 'GATE_STAY_UNDER' });
    eq('extreme-only stay-under clears gate + lowers ceiling', under.night.heatCeiling, 6);
    eq('extreme-only stay-under clears gatedCard', under.night.gatedCard ?? null, null);
    ok('extreme-only stay-under lands warm (play+landing)', under.screen.type === 'play' && under.screen.landing === true, JSON.stringify(under.screen));
    eq('extreme-only stay-under count slot transfers to landing card', under.night.count, 2);
  }
  // Stay-under without a gate is a no-op.
  {
    const s = makeState({ safeword: 'amber' });
    ok('GATE_STAY_UNDER without gate is a no-op', reducer(s, { type: 'GATE_STAY_UNDER' }) === s);
  }
  // Pass-the-phone stay-under (#467): a PTP hold was NOT counted, and the
  // replacement must be another PRIVATE card when the pool has level<=6 cards.
  // (Extreme has none at ceiling 6, so use spark for the private re-deal; the
  // synthetic gatedCard keeps the hold shape without drawing until the gate.)
  {
    const s = makeState({ decks: ['spark'], mode: 'spark' });
    const heldPtp = { ...s, night: { ...s.night, gatedCard: { id: 'held-1', deck: 'extreme', type: 'dare', level: 8, text: 'held' }, gatedFrom: 'ptp' } };
    const underPtp = reducer(heldPtp, { type: 'GATE_STAY_UNDER' });
    eq('ptp stay-under lowers ceiling to 6', underPtp.night.heatCeiling, 6);
    eq('ptp stay-under clears the gate', underPtp.night.gatedCard ?? null, null);
    eq('ptp stay-under clears gatedFrom', underPtp.night.gatedFrom ?? null, null);
    ok('ptp stay-under deals a PRIVATE card', underPtp.screen.type === 'private', underPtp.screen.type);
    ok('ptp stay-under card is level<=6', underPtp.screen.type === 'private' && underPtp.screen.card.level <= 6, String(underPtp.screen.card?.level));
    eq('ptp stay-under counts exactly one deal', underPtp.night.count, heldPtp.night.count + 1);
    ok('ptp stay-under input is not mutated', !!heldPtp.night.gatedCard);
  }
  // Abandoning a PTP hold without dealing (#467 gateEnd path).
  {
    const s = makeState({ decks: ['spark'], mode: 'spark' });
    const heldPtp = { ...s, night: { ...s.night, gatedCard: { id: 'held-2', deck: 'extreme', type: 'dare', level: 8, text: 'held' }, gatedFrom: 'ptp' } };
    const abandoned = reducer(heldPtp, { type: 'GATE_ABANDON' });
    eq('abandon clears the gate', abandoned.night.gatedCard ?? null, null);
    eq('abandon clears gatedFrom', abandoned.night.gatedFrom ?? null, null);
    ok('abandon returns to setup', abandoned.screen.type === 'setup', abandoned.screen.type);
    eq('abandon does not deal or count', abandoned.night.count, heldPtp.night.count);
    ok('abandon input is not mutated', !!heldPtp.night.gatedCard);
    const publicHold = { ...s, night: { ...s.night, gatedCard: { id: 'held-3', deck: 'extreme', type: 'dare', level: 8, text: 'held' }, gatedFrom: 'play' } };
    ok('abandon refuses a public hold (returns same state)', reducer(publicHold, { type: 'GATE_ABANDON' }) === publicHold);
  }

  // Pass-the-phone gate: PTP_NEXT while held must not re-roll the private
  // draw until a sub-gate card deals (re-roll evasion), and a fresh PTP
  // night held at the gate (count 0, never counted) counts its first deal
  // on release so the persisted night is not dropped as corrupt on reload.
  {
    const s = makeState({ screen: 'setup' });
    const fresh = {
      ...s,
      screen: { type: 'handoff', turn: 'a', ptp: true },
      night: { ...s.night, count: 0, cardId: null, ptp: true },
    };
    const gated = reducer(fresh, { type: 'PTP_NEXT' });
    ok('fresh PTP level>=7 draw is held at the gate', !!gated.night.gatedCard && gated.night.gatedFrom === 'ptp');
    eq('fresh PTP hold is uncounted', gated.night.count, 0);
    ok('PTP hold leaves the handoff screen up', gated.screen.type === 'handoff', gated.screen.type);
    ok('PTP_NEXT while gated is a no-op (no re-roll evasion)', reducer(gated, { type: 'PTP_NEXT' }) === gated);
    const releasedPtp = reducer(gated, { type: 'SET_SAFEWORD', word: 'amber' });
    ok('PTP gate release deals privately', releasedPtp.screen.type === 'private', releasedPtp.screen.type);
    eq('PTP gate release counts the first deal', releasedPtp.night.count, 1);
    eq('PTP gate release card becomes cardId', releasedPtp.night.cardId, gated.night.gatedCard.id);
    // Ending from a PTP hold un-counts nothing (the hold was never counted);
    // the warm landing counts itself (#71).
    const endedPtp = reducer(gated, { type: 'END' });
    eq('END from PTP gate counts only the landing', endedPtp.night.count, 1);
  }

  // Source-level: the gate is wired where the UI can reach it.
  const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
  ok('Night lifecycle dispatches SET_SAFEWORD', lifecycle.includes("dispatch({ type: 'SET_SAFEWORD', word })"));
  // #467: the gate is reducer truth now; the lifecycle must only dispatch and must not own a second gate.
  ok('Night lifecycle delegates the private draw to the reducer', lifecycle.includes("dispatch({ type: 'PTP_NEXT' })"));
  ok('Night lifecycle no longer owns a private gate', !lifecycle.includes('gatePrivate') && !lifecycle.includes('finishPrivate('));
  // The PTP hold leaves the handoff screen up, so the gate prompt must render
  // there too - setup/play alone stranded the couple with no way to answer it.
  const appSrc = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
  const handoffBlock = appSrc.slice(appSrc.indexOf("screen === 'handoff'"), appSrc.indexOf("screen === 'private'"));
  ok('handoff screen renders the safeword gate prompt', handoffBlock.includes('{#if gateCardNow}') && handoffBlock.includes('{@render gatePrompt()}'));
  ok('resume restores gatedFrom with gatedCard', lifecycle.includes('night.gatedFrom = n.gatedFrom ?? null;'));
  const setup = await readFile(path.join(ROOT, 'src/components/Setup.svelte'), 'utf8');
  const gorow = await readFile(path.join(ROOT, 'src/components/GoRow.svelte'), 'utf8');
  ok('Setup renders GoRow with the safeword field', setup.includes('<GoRow') && gorow.includes('data-testid="safeword-input"'));
}

await main();
console.log(fails.length === 0 ? `\nREDUCER SAFEWORD PASS (${pass} assertions)` : `\nREDUCER SAFEWORD FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
