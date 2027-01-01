// Coverage recovery (#13 follow-up): focused asserts for seeds/themes/closer
// pure logic + counters bump, lifting block coverage back over the 83.1% floor.
// Run: node --experimental-strip-types --no-warnings tests/coverage-recovery.test.mjs
import { loadSeeds, saveSeeds, clearSeeds, dueSeed, seedToCard, seedCardById, plantedLine, SEED_AT } from '../src/lib/seeds.ts';
import { sanitizeNames, loadThemes, saveThemes, recordRun, recordFinishedRun, clearThemes, themeLines } from '../src/lib/themes.ts';
import { makeRound, runPrompt, tick, revealText, warmLine, pickGames, isCloserScreen, GAMES, GAME_LIST } from '../src/lib/closer.ts';
import { bumpComprehension, parse as parseCounters } from '../src/lib/instrument/session-counters.ts';
import { get } from 'svelte/store';
import { storageHealth } from '../src/lib/storage-health.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` \u2014 ${detail}` : '')); } };

// ---- localStorage stub (mutable store + failure switch) ----
const mem = new Map();
let storageThrows = false;
globalThis.localStorage = {
  getItem: (k) => { if (storageThrows) throw new Error('denied'); return mem.has(k) ? mem.get(k) : null; },
  setItem: (k, v) => { if (storageThrows) throw new Error('denied'); mem.set(k, String(v)); },
  removeItem: (k) => { if (storageThrows) throw new Error('denied'); mem.delete(k); },
};
const HEALTH = () => get(storageHealth).failed;

// ---- seeds ----
ok('loadSeeds empty storage -> []', loadSeeds().length === 0);
mem.set('ember.seeds', 'not json{');
ok('loadSeeds garbage -> []', loadSeeds().length === 0);
mem.set('ember.seeds', JSON.stringify({ nope: true }));
ok('loadSeeds non-array -> []', loadSeeds().length === 0);
mem.set('ember.seeds', JSON.stringify([
  { who: 'a', wish: '  more walks  ', boundary: '  early mornings ' },
  { who: 'x', wish: 'bad who' },
  { who: 'b', wish: '   ' },
  null,
  { who: 'b', wish: 'x'.repeat(300) },
]));
const loaded = loadSeeds();
ok('loadSeeds filters + trims', loaded.length === 2 && loaded[0].wish === 'more walks' && loaded[0].boundary === 'early mornings', JSON.stringify(loaded));
ok('loadSeeds slices wish to 180', loaded[1].wish.length === 180);
saveSeeds([]);
ok('saveSeeds([]) removes key + health ok', !mem.has('ember.seeds') && HEALTH() === false);
saveSeeds([{ who: 'a', wish: 'w', boundary: '' }]);
ok('saveSeeds writes + round-trips', loadSeeds()[0]?.wish === 'w');
storageThrows = true;
saveSeeds([{ who: 'a', wish: 'w', boundary: '' }]);
ok('saveSeeds throwing storage flags health, never throws', HEALTH() === true);
ok('loadSeeds throwing storage -> []', loadSeeds().length === 0);
storageThrows = false;
clearSeeds();
ok('clearSeeds removes + health cleared by next good write', !mem.has('ember.seeds'));
saveSeeds([{ who: 'a', wish: 'w', boundary: '' }]);
ok('good write clears health flag', HEALTH() === false);

const s1 = { who: 'a', wish: 'slow mornings', boundary: '' };
const s2 = { who: 'b', wish: 'dancing', boundary: '', at: 3 };
ok('SEED_AT is [3,7]', JSON.stringify(SEED_AT) === '[3,7]');
ok('dueSeed undefined seeds -> undefined', dueSeed(undefined, 3) === undefined);
ok('dueSeed overdue seed stays due (#7 deferral)', dueSeed([s1], 4) === s1);
ok('dueSeed before slot -> undefined', dueSeed([s1], 2) === undefined);
ok('dueSeed second slot waits for card 7', dueSeed([s2, s1], 3) === undefined && dueSeed([s2, s1], 7) === s1);
ok('dueSeed all planted -> undefined', dueSeed([s2], 7) === undefined);
const card = seedToCard(s1, 3);
ok('seedToCard id/deck/shape', /^seed-a-3-[a-z0-9]+$/.test(card.id) && card.deck === 'custom' && card.type === 'truth' && card.level === 2);
ok('seedToCard text carries wish, never author name', card.text.includes('slow mornings') && !card.text.includes('Sam'));
ok('seedCardById null id -> null', seedCardById(null, [s1]) === null);
ok('seedCardById no seeds -> null', seedCardById('seed-a-3', undefined) === null);
ok('seedCardById by cardId rebuilds', seedCardById('seed-b-3', [{ ...s2, cardId: 'seed-b-3' }])?.text.includes('dancing') === true);
ok('seedCardById by at-pattern (legacy id rebuilds)', seedCardById('seed-b-3', [s2])?.text.includes('dancing') === true);
ok('seedCardById miss -> null', seedCardById('seed-a-9', [s1, s2]) === null);
ok('plantedLine a uses name a', plantedLine(s1, { a: 'Alex', b: 'Sam' }) === 'Alex');
ok('plantedLine b falls back to They', plantedLine(s2, { a: 'Alex', b: '' }) === 'They');

// ---- themes ----
ok('sanitizeNames null -> {}', Object.keys(sanitizeNames(null)).length === 0);
ok('sanitizeNames non-object -> {}', Object.keys(sanitizeNames('junk')).length === 0);
ok('sanitizeNames drops unknown cats + bad shapes', Object.keys(sanitizeNames({ money: { split: 2, agreed: 1 }, bogus: { split: 9, agreed: 9 }, family: { split: 'x', agreed: 1 } })).join() === 'money');
ok('sanitizeNames clamps negatives', sanitizeNames({ money: { split: -3, agreed: 2 } }).money.split === 0);
mem.clear(); storageThrows = false;
ok('loadThemes empty -> {}', Object.keys(loadThemes()).length === 0);
saveThemes({ money: { split: 1, agreed: 2 } });
ok('saveThemes round-trips sanitized', loadThemes().money.agreed === 2 && HEALTH() === false);
storageThrows = true;
ok('loadThemes throwing -> {}', Object.keys(loadThemes()).length === 0);
saveThemes({ money: { split: 1, agreed: 1 } });
ok('saveThemes throwing flags health', HEALTH() === true);
storageThrows = false;
const r0 = {};
const r1 = recordRun(r0, { split: { money: 2 }, agreed: { money: 1, family: 3 } });
ok('recordRun folds new cats', r1.money.split === 2 && r1.money.agreed === 1 && r1.family.agreed === 3);
ok('recordRun does not mutate input', Object.keys(r0).length === 0);
const r2 = recordRun(r1, { split: { money: 1 }, agreed: {} });
ok('recordRun accumulates', r2.money.split === 3 && r2.money.agreed === 1);
const r3 = recordRun(r2, { split: {}, agreed: {} });
ok('recordRun zero run is identity-ish', r3.money.split === 3);
mem.clear();
const fin = recordFinishedRun({ split: { work: 1 }, agreed: { work: 2 } });
ok('recordFinishedRun persists', fin.work.agreed === 2 && loadThemes().work.split === 1);
clearThemes();
ok('clearThemes removes + health ok', !mem.has('ember.themes') && HEALTH() === false);
storageThrows = true;
clearThemes();
ok('clearThemes throwing flags health, never throws', HEALTH() === true);
storageThrows = false;
ok('themeLines empty -> []', themeLines({}).length === 0);
ok('themeLines split-majority branch', themeLines({ money: { split: 3, agreed: 1 } })[0].includes('split more') && themeLines({ money: { split: 3, agreed: 1 } })[0].includes('(3 of 4)'));
ok('themeLines agreed-majority branch', themeLines({ money: { split: 1, agreed: 3 } })[0].includes('agreed more'));
ok('themeLines even branch', themeLines({ money: { split: 2, agreed: 2 } })[0].includes('evenly'));
ok('themeLines skips zero counts', themeLines({ money: { split: 0, agreed: 0 } }).length === 0);

// ---- closer pure functions ----
const someGame = GAME_LIST[0];
ok('GAME_LIST non-empty + GAMES indexed', GAME_LIST.length > 0 && GAMES[someGame.id] === someGame);
const def2p = GAME_LIST.find((g) => g.players === 2) || someGame;
const def1p = GAME_LIST.find((g) => g.players === 1);
const round = makeRound(someGame.id);
ok('makeRound defaults from def', round.secondsLeft === someGame.seconds && round.turn === 'a' && round.rally === 0);
const custom = makeRound(someGame.id, { seconds: 5, turn: 'b', players: 1 });
ok('makeRound honors opts', custom.secondsLeft === 5 && custom.secondsTotal === 5 && custom.turn === 'b' && custom.players === 1);
ok('runPrompt at elapsed with prompt', (() => { const r = { ...round, secondsLeft: round.secondsTotal }; const p = someGame.prompts?.[0]; if (!p) return true; const hit = runPrompt(someGame.id, { ...round, secondsLeft: round.secondsTotal - p.at }); return hit === p.text; })());
ok('runPrompt no prompts -> null', (() => { const g = GAME_LIST.find((x) => !x.prompts?.length); return g ? runPrompt(g.id, makeRound(g.id)) === null : true; })());
const t1 = tick(someGame.id, { ...round, secondsLeft: 2 });
ok('tick decrements purely', t1.round.secondsLeft === 1 && t1.stage === undefined && round.secondsLeft !== 1);
const t0 = tick(someGame.id, { ...round, secondsLeft: 1 });
ok('tick to zero closes/reveals', t0.round.secondsLeft === 0 && t0.stage === (someGame.needsReveal ? 'reveal' : 'close'));
const rev = GAME_LIST.find((g) => g.needsReveal);
ok('revealText reveal game falls back', rev ? typeof revealText(rev.id, makeRound(rev.id)) === 'string' : true);
ok('revealText explicit result wins', revealText('trade', { ...makeRound('trade'), result: 'yes we matched' }) === 'yes we matched');
ok('warmLine returns def warm', warmLine(someGame.id) === someGame.warm);
ok('pickGames one-player restricts', def1p ? pickGames(50, false).every((id) => GAMES[id].players === 1) : true);
ok('pickGames count slices', pickGames(2, true).length === Math.min(2, GAME_LIST.length));
ok('isCloserScreen guard', isCloserScreen({ type: 'closer' }) === true && isCloserScreen({ type: 'play' }) === false && isCloserScreen({}) === false);

// ---- counters bump (storage-backed) ----
mem.clear(); storageThrows = false;
bumpComprehension('coachSeen');
bumpComprehension('coachSeen');
bumpComprehension('strikeToggles');
const after = parseCounters(mem.get('ember.counters') ?? null);
ok('bumpComprehension persists increments', after.coachSeen === 2 && after.strikeToggles === 1 && after.nightsStarted === 0, JSON.stringify(after));
storageThrows = true;
let threw = false;
try { bumpComprehension('coachSeen'); } catch { threw = true; }
ok('bumpComprehension never throws on dead storage', threw === false);
storageThrows = false;


// ---- round 2: branch-targeted asserts (CI coverage 82.8% < floor after tower growth) ----
{
  const g = GAME_LIST[0];
  const p0 = g.prompts?.[0];
  if (p0) ok('runPrompt miss at unmatched elapsed -> null', runPrompt(g.id, { ...makeRound(g.id), secondsLeft: makeRound(g.id).secondsTotal - (p0.at + 1) }) === null || runPrompt(g.id, { ...makeRound(g.id), secondsLeft: makeRound(g.id).secondsTotal - (p0.at + 1) }) === (g.prompts.find((p) => p.at === p0.at + 1)?.text ?? null));
  ok('revealText default branch returns warm', revealText(g.id, makeRound(g.id)) === g.warm);
  ok('makeRound partial opts keep def seconds', makeRound(g.id, { turn: 'b' }).secondsLeft === g.seconds);
  ok('pickGames one-device slice shorter than count ok', pickGames(999, false).every((id) => GAMES[id].players === 1));
  ok('tick at 1 -> stage set', tick(g.id, { ...makeRound(g.id), secondsLeft: 1 }).stage !== undefined);
  mem.set('ember.themes', '{bad json');
  ok('loadThemes invalid JSON -> {}', Object.keys(loadThemes()).length === 0);
  mem.set('ember.themes', JSON.stringify({ money: { split: 1, agreed: 0 } }));
  ok('loadThemes parses valid record', loadThemes().money.split === 1);
  mem.set('ember.seeds', JSON.stringify([{ who: 'b', wish: 'no boundary field' }]));
  const sb = loadSeeds();
  ok('loadSeeds missing boundary -> empty string', sb.length === 1 && sb[0].boundary === '');
  ok('seedCardById by at-pattern miss -> null', seedCardById('seed-b-99', [sb[0]]) === null);
  ok('dueSeed respects planted first seed', dueSeed([{ ...sb[0], at: 3 }], 7) === undefined);
}


console.log(`
coverage-recovery: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);