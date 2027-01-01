/**
 * Content/data slice of the 100-bug audit (2026-12-30): #4 penetration tags,
 * #5 photos-video, #6 soften escalation, #32 extreme/mindfuck metadata,
 * #100 contradictory tags, plus overflow (brace placeholder, lowercase starts,
 * duplicate soften, soften banned words, afterdark-129 type, mindfuck motif).
 * Corpus assertions so a future content edit cannot silently regress them;
 * lint-decks/lint-deck-tags/lint-copy carry the general guards.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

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

// #4: the 14 audit-listed penetration cards are tagged
const LISTED_14 = [
  'afterdark-048', 'afterdark-055', 'afterdark-078', 'afterdark-088',
  'extreme-EXB-022', 'extreme-EXD-010', 'extreme-EXH-005', 'extreme-EXH-010',
  'extreme-EXI-016', 'extreme-EXI-022', 'extreme-EXI-024', 'extreme-EXJ-036',
  'extreme-EXL-018', 'extreme-EXL-023',
];
ok('#4 listed 14 carry penetration', LISTED_14.every((id) => has(id, 'penetration')),
  LISTED_14.filter((id) => !has(id, 'penetration')).join(','));

// #5: photos-video both ways
ok('#5 false photos-video removed', !has('slowburn-067', 'photos-video') && !has('curious-144', 'photos-video'));
ok('#5 missed photos-video tagged',
  ['spark-051', 'spark-064', 'spark-070', 'inferno-118'].every((id) => has(id, 'photos-video')));
ok('#5 spark coverage explicit (tags field on every card)',
  cards.filter((c) => c.deck === 'spark').every((c) => Array.isArray(c.tags)));

// #6: afterdark-095 soften no longer escalates
ok('#6 afterdark-095 soften has no penetration escalation',
  !/\bfuck\w*\b/i.test(byId.get('afterdark-095').soften), byId.get('afterdark-095').soften);

// #100: no contradictory tag pairs anywhere
const contradictory = cards.filter((c) => c.tags?.includes('hands-mouth-only')
  && c.tags.some((t) => ['penetration', 'anal', 'toys'].includes(t)));
ok('#100 zero hands-mouth-only + penetration/anal/toys', contradictory.length === 0,
  contradictory.map((c) => c.id).join(','));

// #32: extreme + mindfuck metadata present
for (const deck of ['extreme', 'mindfuck']) {
  const cs = cards.filter((c) => c.deck === deck);
  ok(`#32 ${deck} love on every card`, cs.every((c) => c.love));
  ok(`#32 ${deck} bomb boolean on every card, true only at level 10`,
    cs.every((c) => typeof c.bomb === 'boolean' && c.bomb === (c.level === 10)));
  // fix300 #69: speak derivation retired (extracted lines duplicated the
  // prompt); extreme/mindfuck speak is hand-authored or absent, never derived.
  ok(`#32 ${deck} has derived timebox/together, speak never duplicated`,
    cs.some((c) => c.timebox) && cs.some((c) => c.together)
    && cs.every((c) => !c.speak || !c.text.toLowerCase().includes(c.speak.trim().toLowerCase())));
  const loves = new Set(cs.map((c) => c.love));
  ok(`#32 ${deck} all five love languages represented`, loves.size === 5, [...loves].join(','));
}

// Overflow
const games = readFileSync(path.join(ROOT, 'content/games.json'), 'utf8');
ok('overflow no {brace} placeholder in games.json', !/\{[^}]*\}/.test(games.replace(/^\s*[{}],?\s*$/gm, '')));
ok('overflow no lowercase-start card text', cards.every((c) => !/^[a-z]/.test(c.text)),
  cards.filter((c) => /^[a-z]/.test(c.text)).map((c) => c.id).join(','));
const softens = new Map();
let dupSoften = 0;
for (const c of cards) {
  if (!c.soften) continue;
  const key = c.soften.toLowerCase().trim();
  if (softens.has(key)) dupSoften++;
  softens.set(key, c.id);
}
ok('overflow zero duplicate soften text', dupSoften === 0);
ok('overflow closer-042/-082 soften free of banned "repair"',
  !/\brepair\b/i.test(byId.get('closer-042').soften) && !/\brepair\b/i.test(byId.get('closer-082').soften));
ok('overflow afterdark-129 is a challenge, not ice', byId.get('afterdark-129').type === 'challenge');
const motifs = readFileSync(path.join(ROOT, 'src/lib/deck-motifs.ts'), 'utf8');
const appCss = readFileSync(path.join(ROOT, 'src/app.css'), 'utf8');
ok('overflow mindfuck motif + --deck-mindfuck token exist',
  /mindfuck:/.test(motifs) && appCss.includes('--deck-mindfuck'));

console.log(failed === 0 ? '\nCONTENT-AUDIT-100B PASS' : `\n${failed} content-audit-100b check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
