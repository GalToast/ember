/**
 * fix300 lane A regression suite — bugs #2-5, #9 (2026-12-30 third hundred).
 * #2 wheel/shoot deal into unresumed/finished night, bypassing consent renewal
 * #3 safeword-gate release ignores tightened boundaries; stay-under raises ceiling
 * #4 seed wishes unrated: explicit wish deals level-2 at ceiling 2, no consent
 * #5 custom cards level 4-6 deal with no adult consent
 * #9 resume-renewal edits discarded if vibe/deck chip tapped
 * Run: node --experimental-strip-types --no-warnings tests/fix300-lane-a.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { setupZeroCards } from '../src/lib/setup-pool.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0; const fails = [];
const ok = (name, cond, detail) => { if (cond) { pass++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };
const src = (p) => readFileSync(path.join(ROOT, p), 'utf8');

const OUT = path.join(os.tmpdir(), 'ember-fix300-lane-a-test');
await mkdir(OUT, { recursive: true });
const entry = path.join(OUT, 'entry.ts');
await writeFile(entry, `
export { reducer } from ${JSON.stringify(path.join(ROOT, 'src/lib/reducer.ts'))};
export { loadAllDecks, draw, sanitizeNight, customNeedsConsent, seedSeen, forgetRecent } from ${JSON.stringify(path.join(ROOT, 'src/lib/game.svelte.ts'))};
export { seedStruck, seedToCard, wishLevel, seedNeedsConsent, BOUNDARY_TAGS } from ${JSON.stringify(path.join(ROOT, 'src/lib/seeds.ts'))};
`);
const outfile = path.join(OUT, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: true, outfile, logLevel: 'silent', loader: { '.json': 'json' } });
const m = await import(pathToFileURL(outfile).href + '?v=' + Date.now());
const { reducer, loadAllDecks, draw, sanitizeNight, customNeedsConsent, seedSeen, forgetRecent,
  seedStruck, seedToCard, wishLevel, seedNeedsConsent, BOUNDARY_TAGS } = m;
await loadAllDecks();
forgetRecent(); seedSeen([]);

const playCard = { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'x' };
function makeState(over = {}) {
  return {
    screen: over.screen ?? { type: 'play', card: playCard, soft: false, landing: false },
    night: {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: 'spark-001', count: 3, skips: 6,
      seen: ['spark-001'], loveCounts: {}, drawIndex: 3, lastBombIndex: -99, safeword: 'amber',
      gatedCard: null, gatedFrom: null, landing: false, tokens: { a: 3, b: 3 }, turn: 'a',
      release: { holder: 'b', state: 'held' }, heatCeiling: 6, adultConsent: false,
      strikeOut: [], seeds: [], ...(over.night ?? {}),
    },
    persisted: over.persisted ?? { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: [], custom: [] },
    stageMode: false,
  };
}
const wheelScreen = (returnTo) => ({ type: 'wheel', stage: 'landed', targetId: 'H01', landedId: 'H01', returnTo });
const playReturn = { type: 'play', card: playCard, soft: false, landing: false };

// ---- #2: wheel/shoot cannot deal into unresumed/finished/unconsented nights ----
{
  // Saved Extreme night, consent never renewed, wheel opened from setup.
  const s = makeState({
    screen: wheelScreen({ type: 'setup' }),
    night: { mode: 'extreme', decks: ['extreme'], heatCeiling: 10, adultConsent: false, count: 5, drawIndex: 5 },
  });
  const n = reducer(s, { type: 'WHEEL_ACCEPT' });
  ok('#2 wheel accept into unresumed unconsented extreme night deals nothing',
    n.screen.type === 'setup' && n.night.count === 5 && n.night.drawIndex === 5, JSON.stringify(n.screen));
  ok('#2 wheel start into that night is refused',
    reducer({ ...s, screen: { type: 'games' } }, { type: 'WHEEL_START', returnTo: { type: 'setup' } }).screen.type === 'games');
  const shoot = makeState({
    screen: { type: 'shoot', mode: 'target', stage: 'fallback', shotCount: 1, returnTo: { type: 'setup' } },
    night: { mode: 'extreme', decks: ['extreme'], heatCeiling: 10, adultConsent: false, count: 5, drawIndex: 5 },
  });
  const sn = reducer(shoot, { type: 'SHOOT_ROUND_END' });
  ok('#2 shoot payoff into unresumed unconsented extreme night deals nothing',
    sn.screen.type === 'setup' && sn.night.count === 5, JSON.stringify(sn.screen));
  // Even with consent recorded, an unresumed night (returnTo setup, cards
  // already dealt) is not dealable — renewal/resume comes first.
  const consented = makeState({
    screen: wheelScreen({ type: 'setup' }),
    night: { mode: 'extreme', decks: ['extreme'], heatCeiling: 10, adultConsent: true, count: 5, drawIndex: 5 },
  });
  ok('#2 wheel accept into unresumed (consented) night still deals nothing',
    reducer(consented, { type: 'WHEEL_ACCEPT' }).screen.type === 'setup');
  // Finished night in its warm landing, wheel opened from play: no resurrection.
  const landing = makeState({ screen: wheelScreen(playReturn), night: { landing: true } });
  ok('#2 wheel accept during landing deals nothing',
    reducer(landing, { type: 'WHEEL_ACCEPT' }).night.count === 3);
  // Silent-begin night (nothing dealt yet) still opens via the wheel.
  const fresh = makeState({
    screen: wheelScreen({ type: 'setup' }),
    night: { count: 0, drawIndex: 0, cardId: null, seen: [] },
  });
  const fn = reducer(fresh, { type: 'WHEEL_ACCEPT' });
  ok('#2 silent-begin wheel payoff still deals the first card',
    fn.screen.type === 'play' && fn.night.count === 1, JSON.stringify(fn.screen));
  // Live night from play deals as before.
  const live = makeState({ screen: wheelScreen(playReturn) });
  ok('#2 live-night wheel payoff still deals', reducer(live, { type: 'WHEEL_ACCEPT' }).screen.type === 'play');
  // App entry + Restart wiring.
  const app = src('src/App.svelte');
  ok('#2 App routes games entry from setup with a live night back to setup',
    (app.match(/gamesFrom !== 'play' && nightLive\(\)/g) ?? []).length === 2);
  ok('#2 Restart clears in-memory night + gate',
    /onRestart=\{\(\) => \{[\s\S]*?gatedCard: null/.test(app) && app.includes('resumeConsentPending = false;'));
}

// ---- #3: gate release re-checks boundaries; stay-under never raises ----
{
  const gated = { id: 'extreme-EXL-022', deck: 'extreme', type: 'dare', level: 9, text: 'held', tags: ['anal'] };
  const base = {
    screen: { type: 'play', card: gated, soft: false, landing: false },
    night: {
      mode: 'extreme', decks: ['extreme', 'spark'], heatCeiling: 2, adultConsent: true,
      safeword: '', gatedCard: gated, gatedFrom: 'play', strikeOut: ['anal'],
      seen: ['spark-001', gated.id], count: 4, drawIndex: 3,
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: [gated.id], custom: [] },
  };
  const n = reducer(makeState(base), { type: 'SET_SAFEWORD', word: 'amber' });
  ok('#3 release past tightened ceiling/strike/retired/seen does not deal the held card',
    n.screen.type === 'play' && n.screen.card.id !== gated.id && n.night.gatedCard === null,
    JSON.stringify(n.screen.card?.id));
  ok('#3 replacement respects the tightened ceiling', n.screen.card.level <= 2, String(n.screen.card.level));
  eqSafeword(n);
  function eqSafeword(x) { ok('#3 safeword still sets when hold is dropped', x.night.safeword === 'amber'); }
  // A hold that still fits releases exactly as before.
  const fits = makeState({
    screen: { type: 'play', card: gated, soft: false, landing: false },
    night: {
      mode: 'extreme', decks: ['extreme'], heatCeiling: 10, adultConsent: true,
      safeword: '', gatedCard: gated, gatedFrom: 'play', strikeOut: [], seen: [], count: 4, drawIndex: 3,
    },
  });
  const rn = reducer(fits, { type: 'SET_SAFEWORD', word: 'amber' });
  ok('#3 fitting hold still releases', rn.screen.card?.id === gated.id && rn.night.cardId === gated.id);
  // Stay-under: ceiling 1 stays 1 (never raised to 6); ceiling 10 lowers to 6.
  const low = makeState({
    screen: { type: 'play', card: gated, soft: false, landing: false },
    night: { decks: ['spark'], heatCeiling: 1, safeword: '', gatedCard: gated, gatedFrom: 'play', count: 4 },
  });
  const underLow = reducer(low, { type: 'GATE_STAY_UNDER' });
  ok('#3 stay-under never raises ceiling 1', underLow.night.heatCeiling === 1, String(underLow.night.heatCeiling));
  ok('#3 stay-under at ceiling 1 deals at/under it',
    underLow.screen.type !== 'play' || underLow.screen.card.level <= 1, String(underLow.screen.card?.level));
  const high = makeState({
    screen: { type: 'play', card: gated, soft: false, landing: false },
    night: { decks: ['spark', 'extreme'], heatCeiling: 10, safeword: '', gatedCard: gated, gatedFrom: 'play', count: 4 },
  });
  ok('#3 stay-under lowers ceiling 10 to 6', reducer(high, { type: 'GATE_STAY_UNDER' }).night.heatCeiling === 6);
  // Sanitizer drops the forged hold from the audit.
  const forged = sanitizeNight({
    mode: 'chill', decks: ['spark'], cardId: 'spark-001', count: 2, drawIndex: 1,
    seen: ['spark-001'], heatCeiling: 1, adultConsent: false, strikeOut: ['anal'],
    gatedCard: { id: 'spark-999', deck: 'spark', type: 'dare', level: 10, text: 'forged', tags: ['anal'] },
    gatedFrom: 'play',
  });
  ok('#3 sanitizer drops forged gated spark-999 at ceiling 1', forged?.gatedCard === null,
    JSON.stringify(forged?.gatedCard));
  const legit = sanitizeNight({
    mode: 'extreme', decks: ['extreme'], cardId: 'extreme-EXL-001', count: 2, drawIndex: 1,
    seen: ['extreme-EXL-001'], heatCeiling: 10, adultConsent: true, strikeOut: [],
    gatedCard: { id: 'extreme-EXL-022', deck: 'extreme', type: 'dare', level: 9, text: 'held' },
    gatedFrom: 'play',
  });
  ok('#3 sanitizer keeps a legit gated hold', legit?.gatedCard?.id === 'extreme-EXL-022');
}

// ---- #4: seed wishes are rated; strike keywords cover plain phrasings ----
{
  const wish = (w) => ({ who: 'a', wish: w, boundary: '' });
  ok('#4 explicit wish rates adult', wishLevel(wish('fuck me slowly')) >= 4 && seedNeedsConsent(wish('fuck me slowly')));
  ok('#4 explicit wish card is not level 2', seedToCard(wish('fuck me slowly'), 3).level >= 4);
  ok('#4 gentle wish stays level 2', wishLevel(wish('slow mornings where nobody reaches for a phone')) === 2);
  ok('#4 kitchen dance is not explicit', wishLevel(wish('twenty minutes of dancing in the kitchen')) === 2);
  const cases = [
    ['fuck me slowly', 'penetration'], ['go down on me', 'oral'], ['pegging', 'anal'],
    ['pin me down', 'restraint'], ['record us', 'photos-video'], ['on the couch', 'outside-bedroom'],
    ['talk filthy', 'dirty-talk'], ['strangers at a bar', 'watched'],
    ["don't let me finish", 'teasing-denial'], ['boss me around', 'power-play'],
    ['tie me up with the rope', 'hands-mouth-only'], ['strip for me, naked', 'underwear-on'],
  ];
  for (const [w, tag] of cases) {
    ok(`#4 seedStruck "${w}" vs ${tag}`, seedStruck(wish(w), [tag]) === true);
  }
  ok('#4 every boundary tag has a strike keyword read',
    BOUNDARY_TAGS.every((tag) => seedStruck(wish('fuck me with a vibrator, pegging, go down on me, pin me down, record us on the couch, talk filthy, naked, blindfold me, watch you, strangers, pretend, tease me'), [tag])));
  // Deal path: explicit seed defers at ceiling 2 / without consent, deals with both.
  const seedNight = (over) => makeState({
    night: {
      decks: ['spark'], heatCeiling: 2, adultConsent: false, count: 2, drawIndex: 2, turn: 'b',
      seeds: [{ who: 'a', wish: 'fuck me slowly', boundary: '' }], ...over,
    },
  });
  const deferred = reducer(seedNight({}), { type: 'NEXT' });
  ok('#4 explicit seed does not deal at ceiling 2 without consent',
    !deferred.screen.card?.id.startsWith('seed-') && !deferred.night.seeds[0].at, deferred.screen.card?.id);
  const noConsent = reducer(seedNight({ heatCeiling: 6 }), { type: 'NEXT' });
  ok('#4 explicit seed does not deal at ceiling 6 without consent',
    !noConsent.screen.card?.id.startsWith('seed-'));
  const consented = reducer(seedNight({ heatCeiling: 6, adultConsent: true }), { type: 'NEXT' });
  ok('#4 explicit seed deals with ceiling + consent',
    consented.screen.card?.id.startsWith('seed-') && consented.screen.card.level >= 4,
    JSON.stringify(consented.screen.card));
}

// ---- #5: custom level 4-6 needs adult consent ----
{
  const hot = { id: 'custom-hot', deck: 'custom', type: 'dare', level: 6, text: 'hot custom', soften: 'softer' };
  const ns = (adultConsent) => ({
    mode: 'chill', decks: ['spark'], cardId: null, count: 0, skips: 6, seen: [], loveCounts: {},
    drawIndex: 0, lastBombIndex: -99, safeword: 'amber', landing: false,
    tokens: { a: 3, b: 3 }, turn: 'a', heatCeiling: 6, adultConsent, strikeOut: [],
  });
  // Retire every spark card so custom is the only pool member.
  const retiredSpark = Array.from({ length: 100 }, (_, i) => `spark-${String(i + 1).padStart(3, '0')}`);
  forgetRecent(); seedSeen([]);
  ok('#5 level-6 custom does not deal without consent',
    draw('chill', ['spark'], retiredSpark, ns(false), undefined, [hot]) === null);
  forgetRecent(); seedSeen([]);
  ok('#5 level-6 custom deals with consent',
    draw('chill', ['spark'], retiredSpark, ns(true), undefined, [hot])?.id === 'custom-hot');
  const mild = { ...hot, id: 'custom-mild', level: 3 };
  forgetRecent(); seedSeen([]);
  ok('#5 level-3 custom still deals without consent',
    draw('chill', ['spark'], retiredSpark, ns(false), undefined, [mild])?.id === 'custom-mild');
  ok('#5 customNeedsConsent sees hot custom in reach', customNeedsConsent([hot], 6) === true
    && customNeedsConsent([hot], 3) === false && customNeedsConsent([mild], 6) === false);
  ok('#5 setup pool: hot custom does not rescue zero-card without consent',
    setupZeroCards({ decks: ['extreme'], loaded: { extreme: { cards: [{ id: 'extreme-1', level: 8 }] } },
      custom: [{ id: 'custom-hot', level: 6 }], heatCeiling: 6, retired: [], strikeOut: [], adultConsent: false }) === true);
  const app = src('src/App.svelte'); const setup = src('src/components/Setup.svelte');
  ok('#5 setup gate keys off extra adult content too',
    app.includes('extraAdultContent={customNeedsConsent(loadCustom(), heatCeiling)')
    && setup.includes('hasAdultDeck(decks) || extraAdultContent'));
}

// ---- #9: renewal edits survive vibe/deck chips ----
{
  const app = src('src/App.svelte');
  const setMode = app.slice(app.indexOf('function setMode'), app.indexOf('function toggleDeck'));
  const toggleDeck = app.slice(app.indexOf('function toggleDeck'), app.indexOf('</script>'));
  ok('#9 setMode does not clear resumeConsentPending', !setMode.includes('resumeConsentPending = false'));
  ok('#9 toggleDeck does not clear resumeConsentPending', !toggleDeck.includes('resumeConsentPending = false'));
  const lifecycle = src('src/lib/engine/night-lifecycle.svelte.ts');
  ok('#9 resume pending return preserves renewal edits',
    lifecycle.includes('if (!renewalEdits) {') && lifecycle.includes('host.strikeOut = [...(n.strikeOut ?? [])];'));
  ok('#9 begin clears the renewal flag for the fresh night',
    /function begin\(silent = false, snap\?: StartSnapshot\) \{\s*\/\/ A fresh night[\s\S]*?host\.resumeConsentPending = false;/.test(lifecycle));
}

console.log(fails.length === 0 ? `\nFIX300 LANE A PASS (${pass} assertions)` : `\nFIX300 LANE A FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
