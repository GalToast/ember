/**
 * fix300 lane B (2026-12-30): bugs #6-8, #61-70 — content/tags/soften/metadata.
 * Corpus pins + fixture spawns (lint-decks, apply-reviews) + unit checks for
 * the shared gate lib and the soften timer, so none of these can regress
 * silently: hard bans, strike-tag signals, soften escalation/identity,
 * underwear-on/hands-mouth-only semantics, together/timebox/speak/love.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cardGateErrors, deriveLove, statedDurationSeconds } from '../scripts/lib/content-gates.mjs';
import { softenTimebox, statedDurationSeconds as tsDuration } from '../src/lib/card-timebox.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const cards = [];
for (const f of readdirSync(path.join(ROOT, 'content/decks')).filter((x) => x.endsWith('.json'))) {
  cards.push(...JSON.parse(readFileSync(path.join(ROOT, 'content/decks', f), 'utf8')).cards);
}
const byId = new Map(cards.map((c) => [c.id, c]));
const has = (id, tag) => (byId.get(id)?.tags || []).includes(tag);
const textOf = (id) => [byId.get(id)?.text, byId.get(id)?.soften, byId.get(id)?.speak, byId.get(id)?.art_spec].filter(Boolean).join(' ');

// ---- corpus: the whole gate is clean ----
{
  const bad = cards.flatMap((c) => cardGateErrors(c, c.deck).map((e) => `${c.id}: ${e}`));
  ok('corpus passes every content gate', bad.length === 0, bad.slice(0, 8).join('; '));
}

// ---- #6 third parties / public acts rewritten private ----
ok('#6 named cards carry no third-party/public staging',
  !/friends two feet away|produce aisle|neighbors hear|neighbors' lights/.test(
    ['afterdark-089', 'extreme-EXI-017', 'afterdark-139', 'extreme-EXL-043'].map(textOf).join(' ')));
ok('#6 window cards are curtained/private',
  ['curious-121', 'extreme-EXF-042', 'extreme-EXL-044', 'inferno-183']
    .every((id) => /curtains closed|blinds closed|mirror/.test(byId.get(id).text)));

// ---- #7 hand-on-throat gone, act kept ----
ok('#7 EXC-027 hand moved to chest, pace rule kept',
  /hand flat on your chest/.test(byId.get('extreme-EXC-027').text)
  && !/throat/.test(textOf('extreme-EXC-027')));
ok('#7 no hand-on-throat staging anywhere in text/soften/speak/art',
  !cards.some((c) => /\bhands?\b[^.]{0,30}\bthroat\b|hand on (their|her|his) neck|cover (their|her|his) mouth/i.test(textOf(c.id))));

// ---- #8 + #62 strike-tag misses retagged ----
ok('#8 oral misses now tagged oral',
  ['extreme-EXB-005', 'extreme-EXB-020', 'extreme-EXB-027', 'extreme-EXB-049',
    'extreme-EXC-007', 'extreme-EXC-043', 'extreme-EXL-015'].every((id) => has(id, 'oral')));
ok('#62 dirty-talk/power-play/teasing/watching clear misses retagged',
  has('extreme-EXA-018', 'dirty-talk') && has('extreme-EXA-013', 'power-play')
  && has('extreme-EXA-016', 'teasing-denial') && has('inferno-039', 'watching')
  && has('extreme-EXL-034', 'power-play') && has('afterdark-039', 'watched'));

// ---- #63 underwear-on semantics ----
ok('#63 socks/stockings/shirt cards are not underwear-on',
  ['extreme-EXG-005', 'extreme-EXG-009', 'extreme-EXG-041', 'extreme-EXG-045',
    'extreme-EXG-046', 'mindfuck-101', 'curious-126'].every((id) => !has(id, 'underwear-on')));
ok('#63 barrier acts are underwear-on',
  ['inferno-116', 'extreme-EXB-030', 'extreme-EXG-029', 'slowburn-056', 'afterdark-108']
    .every((id) => has(id, 'underwear-on')));

// ---- #64 hands-mouth-only object cards ----
ok('#64 wax/ice/spoon/towel cards are not hands-mouth-only',
  ['curious-104', 'curious-137', 'extreme-EXE-001', 'extreme-EXE-013', 'extreme-EXE-016',
    'extreme-EXK-013', 'extreme-EXK-042', 'inferno-005', 'inferno-109', 'slowburn-084']
    .every((id) => !has(id, 'hands-mouth-only')));

// ---- #65/#66 soften escalation + identity ----
ok('#65 named soften escalations removed',
  !/slow oral/.test(byId.get('mindfuck-100').soften)
  && !/fingers deep/i.test(byId.get('afterdark-075').soften));
ok('#66 no identical soften remains',
  !cards.some((c) => c.soften && c.soften.trim() === c.text.trim()));

// ---- #67 together semantics + consumer ----
ok('#67 together is dare/challenge/ice only, never sequential',
  cards.filter((c) => c.together).every((c) => ['dare', 'challenge', 'ice'].includes(c.type)
    && !/\b(take turns|trade places|swap (places|roles)|alternat\w+ (rounds|sentences|lines))\b/i.test(c.text)));
ok('#67 simultaneous cards carry together',
  ['extreme-EXB-027', 'curious-132', 'slowburn-024', 'afterdark-083'].every((id) => byId.get(id).together === true));
{
  const meta = readFileSync(path.join(ROOT, 'src/components/CardMeta.svelte'), 'utf8');
  const face = readFileSync(path.join(ROOT, 'src/components/CardFace.svelte'), 'utf8');
  ok('#67 together has a consumer (CardMeta chip via CardFace)',
    meta.includes('together-chip') && face.includes('together={card.together}'));
}

// ---- #68 timebox gaps + soften timer ----
ok('#68 curious duration cards carry timeboxes',
  [['curious-022', 30], ['curious-053', 600], ['curious-057', 30], ['curious-023', 60], ['curious-089', 180]]
    .every(([id, tb]) => byId.get(id).timebox === tb));
ok('#68 soften keeps a timer (own duration, else card timebox)',
  softenTimebox({ soften: 'One slow minute, then stop.', timebox: 120 }) === 60
  && softenTimebox({ soften: 'Slower, softer, no clock.', timebox: 120 }) === 120
  && softenTimebox({ soften: 'Begging earns ten seconds at a time.', timebox: 90 }) === 90
  && softenTimebox({ soften: 'A second line, then rest.' }) === undefined);
{
  const card = readFileSync(path.join(ROOT, 'src/components/Card.svelte'), 'utf8');
  const browse = readFileSync(path.join(ROOT, 'src/components/Browse.svelte'), 'utf8');
  ok('#68 Card/Browse no longer clear soften timebox',
    card.includes('timebox: softenTimebox(card)') && browse.includes('timebox: softenTimebox(card)')
    && !card.includes('timebox: undefined'));
}
ok('#68 duration parser ignores ordinals, reads real durations',
  statedDurationSeconds('A second line of honey.') === undefined
  && statedDurationSeconds('Hold for thirty seconds.') === 30
  && tsDuration('for a full minute') === 60);

// ---- #69 speak duplication ----
ok('#69 no speak line duplicates its prompt',
  !cards.some((c) => c.speak && c.text.toLowerCase().includes(c.speak.trim().toLowerCase().replace(/[.!?]$/, ''))));

// ---- #70 derived love labels ----
ok('#70 begging/worship/mirror no longer route to gifts/service/time',
  byId.get('mindfuck-017').love === 'words'
  && byId.get('extreme-EXJ-031').love !== 'service'
  && byId.get('extreme-EXB-026').love !== 'time'
  && deriveLove({ text: 'Beg in full sentences while they keep the pace.', type: 'dare', tags: ['dirty-talk'] }) === 'words'
  && deriveLove({ text: 'Worship the mess with both hands, slow.', type: 'dare', tags: [] }) === 'touch'
  && deriveLove({ text: 'Watch in the mirror while fingers work.', type: 'dare', tags: ['watched'] }) === 'touch');

// ---- fixture: lint-decks rejects each gate class ----
function lintFixture(cardExtra, deckId = 'spark') {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-fix300-'));
  try {
    const deck = {
      id: deckId, name: deckId, adult: deckId !== 'spark',
      cards: [{
        id: `${deckId}-001`, deck: deckId, type: 'dare', level: deckId === 'spark' ? 1 : 8,
        text: 'Hold hands and breathe together for thirty seconds.',
        soften: 'Hold hands for a moment.', love: 'touch', tags: [], timebox: 30, ...cardExtra,
      }],
    };
    writeFileSync(path.join(dir, `${deckId}.json`), JSON.stringify(deck));
    try {
      const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/lint-decks.mjs')],
        { cwd: ROOT, env: { ...process.env, EMBER_DECKS_DIR: dir }, encoding: 'utf8', stdio: 'pipe' });
      return { code: 0, out };
    } catch (e) { return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` }; }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const lintCases = [
  ['#6 lint rejects friends-present act', { text: 'Blanket on the couch, friends two feet away, fingers working.' }, 'hard ban (third-party-present)'],
  ['#7 lint rejects hand around throat', { text: 'Wrap one hand around your throat, not squeezing, and ride slow.' }, 'hard ban (hand-on-throat)'],
  ['#8 lint rejects untagged oral', { text: 'Eat her pussy slow until she shakes.' }, 'text signals "oral"'],
  ['#63 lint rejects socks as underwear-on', { text: 'They stay in their socks the whole time you fuck them.', tags: ['underwear-on', 'penetration'] }, 'underwear-on tagged but'],
  ['#64 lint rejects wax as hands-mouth-only', { text: 'Drip candle wax across their back, one line at a time.', tags: ['hands-mouth-only'] }, 'object is the stimulus'],
  ['#65 lint rejects soften oral escalation', { soften: 'Whisper it during slow oral instead.' }, 'soften introduces "oral"'],
  ['#66 lint rejects identical soften', { soften: 'Hold hands and breathe together for thirty seconds.' }, 'near-identical'],
  ['#67 lint rejects sequential together', { text: 'Take turns undressing one item from each other.', together: true }, 'sequential'],
  ['#68 lint rejects duration without timebox', { timebox: undefined }, 'no timebox'],
  ['#69 lint rejects speak quoted in text', { text: "Say it plainly: 'Stay with me.' Then breathe.", speak: 'Stay with me.' }, 'speak line already quoted'],
];
for (const [name, extra, needle] of lintCases) {
  const r = lintFixture(extra);
  ok(name, r.code === 1 && r.out.includes(needle), r.out.slice(0, 240));
}
{
  const r = lintFixture({ love: 'gifts', text: 'Beg in full sentences for every touch tonight.' }, 'mindfuck');
  ok('#70 lint rejects derived gifts misroute', r.code === 1 && r.out.includes('love=gifts'), r.out.slice(0, 240));
}
{
  const r = lintFixture({});
  ok('lint passes a clean fixture card', r.code === 0, r.out.slice(0, 240));
}

// ---- fixture: apply-reviews whole-card recheck (#61) ----
function reviewFixture(verdicts) {
  const root = mkdtempSync(path.join(tmpdir(), 'apply-fix300-'));
  const decksDir = path.join(root, 'decks');
  const reviewDir = path.join(root, 'review');
  mkdirSync(decksDir, { recursive: true });
  mkdirSync(reviewDir, { recursive: true });
  const deck = {
    id: 'spark', name: 'Spark', adult: false,
    cards: [{ id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'Name a song you love.', love: 'words', tags: [] }],
  };
  writeFileSync(path.join(decksDir, 'spark.json'), JSON.stringify(deck, null, 2) + '\n');
  writeFileSync(path.join(reviewDir, 'a-reviews.jsonl'), verdicts.map((v) => JSON.stringify(v)).join('\n') + '\n');
  const run = (args = []) => {
    try {
      const out = execFileSync(process.execPath,
        [path.join(ROOT, 'scripts/apply-reviews.mjs'), '--review-dir', reviewDir, '--decks-dir', decksDir, ...args],
        { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
      return { code: 0, out };
    } catch (e) { return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` }; }
  };
  const readDeck = () => JSON.parse(readFileSync(path.join(decksDir, 'spark.json'), 'utf8'));
  return { root, run, readDeck };
}
{
  // The #61 repro: tie/blindfold/film/vibrator onto a level-1 spark card.
  const fx = reviewFixture([{
    id: 'spark-001', verdict: 'rewrite',
    rewrite: { text: 'Tie them up, blindfold on, film it while the vibrator runs.' },
  }]);
  try {
    const r = fx.run(['--apply']);
    ok('#61 apply-reviews rejects act-changing rewrite without tags/level',
      r.code === 1 && r.out.includes('without rewrite.tags'), r.out.slice(0, 320));
    ok('#61 rejected rewrite is not written', fx.readDeck().cards[0].text === 'Name a song you love.');
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}
{
  const fx = reviewFixture([{
    id: 'spark-001', verdict: 'rewrite',
    rewrite: {
      text: 'Tie them up, blindfold on, film it while the vibrator runs.',
      tags: ['restraint', 'blindfold', 'photos-video', 'toys'], level: 2,
    },
  }]);
  try {
    const r = fx.run(['--apply']);
    const c = fx.readDeck().cards[0];
    ok('#61 explicit tags+level rewrite applies with both',
      r.code === 0 && c.level === 2 && c.tags.includes('toys'), r.out.slice(0, 320));
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}
{
  const fx = reviewFixture([{
    id: 'spark-001', verdict: 'rewrite',
    rewrite: { text: 'Friends two feet away, fingers under the blanket.' },
  }]);
  try {
    const r = fx.run(['--apply']);
    ok('#61 apply-reviews rejects hard-ban rewrite',
      r.code === 1 && r.out.includes('hard ban'), r.out.slice(0, 320));
  } finally { rmSync(fx.root, { recursive: true, force: true }); }
}

console.log(failed === 0 ? '\nFIX300-LANE-B PASS' : `\n${failed} fix300-lane-b check(s) FAILED`);
process.exit(failed ? 1 : 0);
