/**
 * Partner-left practice prompts (solo spec §3): consent fail-closed, skill
 * binding, expiry, heat-ceiling validation, corrupt-safe parse.
 * Run: node --experimental-strip-types --no-warnings tests/practice-prompts.test.mjs
 */
import {
  createPrompt,
  parsePrompts,
  serializePrompts,
  drawablePrompts,
  pruneExpired,
  SKILL_IDS,
  PROMPT_TTL_MS,
} from '../src/lib/practice-prompts.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const NOW = 1_700_000_000_000;
const consent = { from: 'partner', optedIn: true };
const base = { id: 'pr-1', skill: 'name-the-tension', text: 'name what shakes before you pull', consent };

// consent fail-closed (spec §3.2)
{
  ok('no consent field -> rejected', createPrompt({ ...base, consent: null }, { now: NOW }).reason === 'no-consent');
  ok('optedIn false -> rejected', createPrompt({ ...base, consent: { from: 'partner', optedIn: false } }, { now: NOW }).reason === 'no-consent');
  ok('wrong consent source -> rejected', createPrompt({ ...base, consent: { from: 'self', optedIn: true } }, { now: NOW }).reason === 'no-consent');
  const good = createPrompt(base, { now: NOW });
  ok('explicit opt-in accepted', good.ok === true);
  ok('default TTL = 7 days', good.ok && good.prompt.expiresAt === NOW + PROMPT_TTL_MS);
  ok('at stamped from now', good.ok && good.prompt.at === NOW);
}

// skill binding (spec §2: 1:1 to drills)
{
  ok('all 7 spec skills accepted', SKILL_IDS.every((s) => createPrompt({ ...base, skill: s }, { now: NOW }).ok === true));
  ok('unknown skill rejected', createPrompt({ ...base, skill: 'telepathy' }, { now: NOW }).reason === 'bad-skill');
}

// text hygiene
{
  ok('empty text rejected', createPrompt({ ...base, text: '   ' }, { now: NOW }).reason === 'empty-text');
  ok('overlong text rejected', createPrompt({ ...base, text: 'x'.repeat(281) }, { now: NOW }).reason === 'text-too-long');
  const trimmed = createPrompt({ ...base, text: '  padded  ' }, { now: NOW });
  ok('text trimmed on create', trimmed.ok && trimmed.prompt.text === 'padded');
}

// heat-ceiling validation (spec §3.4)
{
  ok('needs > ceiling rejected', createPrompt({ ...base, needsPlacements: 30 }, { now: NOW, ceiling: 24 }).reason === 'over-ceiling');
  ok('needs == ceiling accepted', createPrompt({ ...base, needsPlacements: 24 }, { now: NOW, ceiling: 24 }).ok === true);
  ok('no ceiling = unbounded accepted', createPrompt({ ...base, needsPlacements: 999 }, { now: NOW }).ok === true);
}

// expiry (spec §3.3)
{
  const a = createPrompt({ ...base, id: 'a' }, { now: NOW }).prompt;
  const b = createPrompt({ ...base, id: 'b', expiresAt: NOW + 1000 }, { now: NOW }).prompt;
  const all = [b, a];
  ok('drawable excludes expired', drawablePrompts(all, NOW + 2000).length === 1 && drawablePrompts(all, NOW + 2000)[0].id === 'a');
  ok('drawable sorted oldest first', drawablePrompts(all, NOW)[0].id === 'b');
  ok('pruneExpired drops past-TTL', pruneExpired(all, NOW + 2000).length === 1);
}

// parse discipline: corrupt/consent-less dropped, valid kept
{
  const good = createPrompt(base, { now: NOW }).prompt;
  const raw = JSON.stringify({ version: 1, prompts: [good, { ...good, id: 'x', consent: { from: 'partner', optedIn: false } }, { bogus: 1 }] });
  const parsed = parsePrompts(raw);
  ok('consent-less + bogus entries dropped on parse', parsed.length === 1 && parsed[0].id === 'pr-1');
  ok('garbage -> empty', parsePrompts('nope{{').length === 0);
  ok('wrong version -> empty', parsePrompts(JSON.stringify({ version: 2, prompts: [good] })).length === 0);
  const round = parsePrompts(serializePrompts([good]));
  ok('serialize round-trip identical', JSON.stringify(round) === JSON.stringify([good]));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
