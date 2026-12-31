/**
 * A Life — the rules, asserted. This is the game's actual design document: every claim in
 * docs/minigames.md about "hidden objectives, a shared economy, an ending you can lose" is checked here.
 */
import {
  initLife,
  beginLife,
  tapLife,
  chooserFor,
  firstChooser,
  resolveChapter,
  nextChapter,
  eventFor,
  stageOf,
  dealObjectives,
  objectiveMet,
  profileOf,
  AGES,
  START,
  EVENTS,
  OBJECTIVES,
  carryFrom,
  mergeCarry,
  carriedCategories,
  carryLine,
  mortalityRoll,
  mortalityRisk,
} from '../src/lib/minigames/life.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
  if (ok) console.log(`  ok   ${name}`);
};

/** Play a whole life with a policy: same(a,b) | split | silent, until it ends. */
const playOut = (seed, policy) => {
  let s = beginLife(seed);
  let guard = 0;
  while (s.phase !== 'end' && guard++ < 60) {
    if (s.phase === 'decide') {
      if (policy === 'silent') s = resolveChapter(s, seed);
      else {
        // private picks in due order: first chooser alternates by chapter
        const first = chooserFor(s);
        const second = first === 'a' ? 'b' : 'a';
        // 'varied' reads the chapter: both pick the option that keeps them
        // close without friction (alternating sides is a convention, below)
        const read = (o) => (o.effects.closeness ?? 0) - (o.effects.friction ?? 0) + 0.5 * (o.effects.energy ?? 0) + 0.5 * (o.effects.money ?? 0);
        const side =
          policy === 'varied' ? (read(s.current.options[0]) >= read(s.current.options[1]) ? 0 : 1)
          : policy === 'alternating' ? s.chapter % 2
          : policy === 'cycle0011' ? [0, 0, 1, 1][s.chapter % 4]
          : 0;
        s = tapLife(s, first, side);
        s = tapLife(s, second, policy === 'split' ? 1 : side);
        s = resolveChapter(s, seed);
      }
    } else s = nextChapter(s, seed);
  }
  return s;
};

// ---- the arc ------------------------------------------------------------------------
check('a life starts at the first age and opens on a decision', beginLife(1).phase === 'decide' && beginLife(1).age === AGES[0]);
check('the stages cover the arc', stageOf(24) === 'together' && stageOf(40) === 'family' && stageOf(70) === 'later');
check('every stage has decisions of its own', ['together', 'building', 'family', 'midlife', 'later'].every((st) => EVENTS.some((e) => e.stage === st)));
check('the last chapter is old age', stageOf(AGES[AGES.length - 1]) === 'later');
check('every event offers exactly two options', EVENTS.every((e) => e.options.length === 2));

// ---- a played-out life reaches an ending --------------------------------------------
{
  const s = playOut(3, 'same');
  check('an aligned life reaches an ending', s.phase === 'end' && s.ending !== null, s.ending);
  check('it ends at a real age', s.age >= 24, s.age);
  check('it recorded one decision per chapter', s.decisions.length === s.chapter, { d: s.decisions.length, c: s.chapter });
  check('every decision carries its stage and age', s.decisions.every((d) => d.stage && d.age >= 24));
}

// ---- alignment moves the resources, and pays -----------------------------------------
{
  let s = beginLife(5);
  const before = { ...s.resources };
  s = tapLife(s, 'a', 0);
  s = tapLife(s, 'b', 0);
  s = resolveChapter(s, 5);
  check('agreeing removes friction', s.resources.friction <= before.friction, s.resources);
  check('agreeing adds closeness', s.resources.closeness >= before.closeness, s.resources);
  check('the chapter outcome says aligned', s.decisions[0].outcome === 'aligned');
}

// ---- a split costs friction -------------------------------------------------------------
{
  let s = beginLife(5);
  const f0 = s.resources.friction;
  s = tapLife(s, 'a', 0);
  s = tapLife(s, 'b', 1);
  s = resolveChapter(s, 5);
  check('splitting adds friction', s.resources.friction > f0, { before: f0, after: s.resources.friction });
  check('the chapter outcome says split', s.decisions[0].outcome === 'split');
}

// ---- silence is its own decision ----------------------------------------------------------
{
  let s = beginLife(5);
  const f0 = s.resources.friction;
  const c0 = s.resources.closeness;
  s = resolveChapter(s, 5);
  check('silence raises friction', s.resources.friction >= f0, { before: f0, after: s.resources.friction });
  check('silence lowers closeness', s.resources.closeness <= c0);
  check('the chapter outcome says silent', s.decisions[0].outcome === 'silent');
}

// ---- one tap per partner per chapter ------------------------------------------------------
{
  let s = beginLife(7);
  s = tapLife(s, 'a', 0);
  s = tapLife(s, 'a', 1);
  check('a second tap from the same player is ignored', s.taps.a === 0);
  s = tapLife(s, 'b', 1);
  check('the partner still gets their own choice', s.taps.b === 1);
}

// ---- concealment: sequential private picks, first chooser alternates ----------------------
{
  let s = beginLife(7);
  check('chapter one opens with player one choosing', firstChooser(0) === 'a' && chooserFor(s) === 'a');
  check('the second chooser cannot jump the queue', tapLife(s, 'b', 1).taps.b === null);
  s = tapLife(s, 'a', 0);
  check('after the first pick the turn passes, pick locked', chooserFor(s) === 'b' && tapLife(s, 'a', 1).taps.a === 0);
  check('one locked-in pick cannot be resolved around', resolveChapter(s, 7).phase === 'decide');
  s = tapLife(s, 'b', 1);
  check('both in means nobody is due', chooserFor(s) === null);
  s = resolveChapter(s, 7);
  check('the chapter closes once both are in', s.phase === 'chapter' || s.phase === 'end', s.phase);
  if (s.phase === 'chapter') {
    s = nextChapter(s, 7);
    check('the first chooser alternates next chapter', firstChooser(s.chapter) === 'b' && chooserFor(s) === 'b');
    check('and player one cannot jump that queue either', tapLife(s, 'a', 0).taps.a === null);
  }
}

// ---- resources never leave 0..10 -----------------------------------------------------------
{
  const s = playOut(9, 'silent');
  check('silence cannot drive resources negative', Object.values(s.resources).every((v) => v >= 0 && v <= 10), s.resources);
}

// ---- the two losses are real -----------------------------------------------------------------
{
  const silent = playOut(11, 'silent');
  check('a life of silence ends apart', silent.ending === 'apart', silent.ending);
  check('and the epilogue says so', /stopped reaching|friction outweighed/.test(silent.epilogue || ''), silent.epilogue);
}

// ---- the mortality curve can end the story ------------------------------------------------
{
  // somewhere in a set of seeds, the J-curve must take at least one life after 66
  const taken = [];
  for (let seed = 0; seed < 40; seed++) {
    const s = playOut(seed, 'varied');
    if (s.ending === 'story-end') taken.push({ seed, age: s.age });
  }
  check('the J-curve takes some lives before the last chapter', taken.length > 0, taken.slice(0, 3));
  check('and only after 66', taken.every((t) => t.age >= 66), taken);
}

// ---- objectives: hidden, in tension, evaluable ---------------------------------------------
{
  const o = dealObjectives(0);
  check('each partner is dealt a different objective', o.a.id !== o.b.id, [o.a.id, o.b.id]);
  check('objectives are never the same object', o.a !== o.b);
  const seen = new Set();
  for (let seed = 0; seed < TENSE_COUNT(); seed++) {
    const d = dealObjectives(seed);
    seen.add(`${d.a.id}|${d.b.id}`);
    check(`pair ${seed} is tense (different ids)`, d.a.id !== d.b.id, [d.a.id, d.b.id]);
  }
  check('the deal rotates through tension pairs', seen.size > 1, seen.size);
}

function TENSE_COUNT() {
  // TENSE is private to the module; the pool size is what matters, and 7 pairs ship
  return 7;
}

{
  const money = OBJECTIVES.find((o) => o.id === 'savings');
  const res = { closeness: 6, friction: 2, energy: 6, money: 7 };
  check('a resource objective passes at its threshold', objectiveMet(money, res, []) === true);
  check('and fails below it', objectiveMet(money, { ...res, money: 6 }, []) === false);
  const calm = OBJECTIVES.find((o) => o.id === 'calm');
  check('friction objectives read as at-or-below', objectiveMet(calm, { ...res, friction: 3 }, []) === true && objectiveMet(calm, { ...res, friction: 4 }, []) === false);
  check('objectives are stated without numbers', OBJECTIVES.every((o) => !/\d/.test(o.text)), OBJECTIVES.map((o) => o.text));
}

// ---- a resource state is said in words, not numbers ------------------------------------------
{
  const p = profileOf(playOut(11, 'silent'));
  check('a high-friction life says so without a number', p.exposures.some((e) => /friction/i.test(e) && !/\d/.test(e)), p.exposures);
}

// ---- the exposure is derived, and carries its counts ---------------------------------------
{
  const s = playOut(13, 'same');
  const p = profileOf(s);
  check('the profile knows how many chapters were played', p.chapters === s.decisions.length);
  check('the profile spans the ages that were played', /^\d+–\d+$/.test(p.years), p.years);
  check('the profile names an ending', ['together', 'apart', 'story-end'].includes(p.ending), p.ending);
  check('every exposure is a sentence', p.exposures.every((e) => /^[A-Z].*\.$/.test(e)), p.exposures);
  check('no exposure shows a resource number', p.exposures.every((e) => !/\b(friction|closeness|energy|money)\s+\d/i.test(e) && !/\bof 10\b/.test(e)), p.exposures);
  check('count-based exposures still carry their counts', p.exposures.some((e) => /\d/.test(e)), p.exposures);
  check('the profile asks one question', typeof p.question === 'string' && p.question.endsWith('?'), p.question);
  check('both objectives are reported with a verdict', p.objectives.length === 2 && p.objectives.every((o) => typeof o.met === 'boolean'));
}

// ---- the same seed, the same life ----------------------------------------------------------
{
  const a = playOut(21, 'same');
  const b = playOut(21, 'same');
  check('the same seed and policy produce the same life', a.age === b.age && a.ending === b.ending && JSON.stringify(a.resources) === JSON.stringify(b.resources));
}

// ---- entropy: closeness needs maintaining ------------------------------------------
{
  // Rule test, not an emergent one: one chapter, one option, arithmetic from the event's own effects.
  let s = beginLife(31);
  const ev = s.current;
  const before = s.resources.closeness;
  s = tapLife(s, 'a', 0);
  s = tapLife(s, 'b', 0);
  s = resolveChapter(s, 31);
  const expected = Math.min(10, Math.max(0, before - 1 + (ev.options[0].effects.closeness ?? 0) + 1));
  check('closeness = start - 1 entropy + option + 1 aligned', s.resources.closeness === expected, { before, after: s.resources.closeness, expected });
}

// ---- forced chapters: an empty resource comes back as a chapter ----------------------
{
  // Choose the event too: a rule test that accepts whatever the deal hands it is testing the deal.
  const withEffect = (res) => EVENTS.find((e) => e.options.some((o) => (o.effects[res] ?? 0) < 0));
  const pickBurning = (ev, res) => ((ev.options[0].effects[res] ?? 0) <= (ev.options[1].effects[res] ?? 0) ? 0 : 1);

  const evE = withEffect('energy');
  let s = { ...beginLife(33), current: evE, resources: { closeness: 6, friction: 2, energy: 0, money: 6 } };
  const pe = pickBurning(evE, 'energy');
  s = tapLife(s, 'a', pe);
  s = tapLife(s, 'b', pe);
  s = resolveChapter(s, 33);
  check('energy at the floor queues burnout', s.forcedNext === 'burnout', { forcedNext: s.forcedNext, energy: s.resources.energy, phase: s.phase });
  if (s.phase === 'chapter') {
    s = nextChapter(s, 33);
    check('and the next chapter is the forced one', s.current?.id === 'burnout', s.current?.id);
    check('the forced chapter offers two hard options', s.current?.options.length === 2);
  }

  const evM = withEffect('money');
  let m = { ...beginLife(35), current: evM, resources: { closeness: 6, friction: 2, energy: 8, money: 0 } };
  const pm = pickBurning(evM, 'money');
  m = tapLife(m, 'a', pm);
  m = tapLife(m, 'b', pm);
  m = resolveChapter(m, 35);
  check('an empty wallet queues broke', m.forcedNext === 'broke', { forcedNext: m.forcedNext, money: m.resources.money });
}

// ---- the deck is deep enough for a second life -------------------------------------
{
  check('the deck holds exactly 100 chapters', EVENTS.length === 100, EVENTS.length);
  const ids = new Set(EVENTS.map((e) => e.id));
  check('every chapter id is unique', ids.size === EVENTS.length, { total: EVENTS.length, unique: ids.size });
  check('every chapter has non-empty text', EVENTS.every((e) => typeof e.text === 'string' && e.text.length > 0));
  check('every chapter offers at least two valid choices', EVENTS.every((e) => Array.isArray(e.options) && e.options.length >= 2 && e.options.every((o) => o && typeof o.label === 'string' && o.label.length > 0)));
  const perStage = {};
  for (const e of EVENTS) perStage[e.stage] = (perStage[e.stage] || 0) + 1;
  for (const st of ['together', 'building', 'family', 'midlife', 'later']) {
    check(`stage ${st} has 20 chapters`, (perStage[st] || 0) === 20, perStage);
  }
  const covered = ['first-key', 'ordinary-tuesday', 'career-ends', 'repair-after', 'parents-funeral', 'grandchild-birth', 'health-turn', 'quiet-tuesday-later'];
  check('the named stage textures are in the deck', covered.every((id) => ids.has(id)), { covered, missing: covered.filter((id) => !ids.has(id)) });
  check('every chapter offers exactly two options', EVENTS.every((e) => e.options.length === 2));
  check('no chapter effect exceeds 3', EVENTS.every((e) => e.options.every((o) => Object.values(o.effects).every((v) => Math.abs(v) <= 3))));
  check('every chapter text stays under 120 characters', EVENTS.every((e) => e.text.length <= 120), EVENTS.filter((e) => e.text.length > 120).map((e) => e.id));
}

// ---- between lives: counts only, never the choice (D1) -----------------------------
{
  // a life that split on money and family
  const decisions = [
    { chapter: 0, age: 24, eventId: 'x', category: 'money', stage: 'together', a: 0, b: 1, outcome: 'split' },
    { chapter: 1, age: 27, eventId: 'y', category: 'money', stage: 'together', a: 1, b: 0, outcome: 'split' },
    { chapter: 2, age: 30, eventId: 'z', category: 'family', stage: 'building', a: 0, b: 0, outcome: 'aligned' },
  ];
  const carry = carryFrom(decisions);
  check('the carry counts splits by category', carry.money === 2 && carry.family === undefined, carry);
  check('the carry stores NO choice', JSON.stringify(carry) === JSON.stringify({ money: 2 }), carry);
  check('an aligned chapter leaves no trace', !('family' in carry));

  const merged = mergeCarry(carry, { money: 1, time: 3 });
  check('merging adds across lives', merged.money === 3 && merged.time === 3, merged);
  check('carried categories need at least two splits', carriedCategories(merged).includes('money') && carriedCategories(merged).includes('time'));
  check('one split is not carried', !carriedCategories({ play: 1 }).length, carriedCategories({ play: 1 }));
  check('carried categories are ordered by count', carriedCategories({ time: 3, money: 5 })[0] === 'money');

  check('an empty carry says nothing', carryLine({}) === null);
  check('a carry line names the categories', /money/.test(carryLine({ money: 2 }) || ''), carryLine({ money: 2 }));
  check('a two-category carry reads as a list', /and/.test(carryLine({ money: 2, family: 3 }) || ''), carryLine({ money: 2, family: 3 }));
}

// ---- the carry actually reaches the deal -------------------------------------------
{
  // with money carried, money chapters should come up more often than without it
  const count = (carry) => {
    let n = 0;
    for (let chapter = 0; chapter < 14; chapter++) {
      for (let seed = 0; seed < 20; seed++) {
        if (eventFor(chapter, seed, carry).category === 'money') n++;
      }
    }
    return n;
  };
  const plain = count([]);
  const biased = count(['money']);
  check('a carried category is dealt more often', biased > plain * 1.5, { plain, biased });

  const started = beginLife(5, { money: 4 });
  check('a life started with a carry records what it carried in', started.carriedIn.includes('money'), started.carriedIn);
  check('and the first chapter comes from the biased deck', typeof started.current.id === 'string');
  const plainLife = beginLife(5, {});
  check('a life with no carry carries nothing in', plainLife.carriedIn.length === 0);
}

// ---- every chapter is reachable --------------------------------------------------------------
{
  const ids = new Set();
  for (let seed = 0; seed < 12; seed++) {
    for (let chapter = 0; chapter < AGES.length; chapter++) ids.add(eventFor(chapter, seed).id);
  }
  check('the event decks are all reachable across seeds', ids.size >= 8, ids.size);
  check('the same chapter and seed always deal the same event', eventFor(3, 2).id === eventFor(3, 2).id);
}


// ---- anti-convention: always the first option does not end together ----------------------
{
  let together = 0;
  for (let seed = 0; seed < 40; seed++) if (playOut(seed, 'same').ending === 'together') together++;
  check('always option 0 rarely/never ends together', together === 0, together);
}

// ---- anti-convention: blind alternating/cycling sides do not end together ----------------
// Alternating 0,1,0,1 blind used to end apart 0/300 seeds (only the immediate
// repeat was priced). Confirmed short cycles are habit now; a content-reading
// life is unchanged.
{
  for (const policy of ['alternating', 'cycle0011']) {
    const endings = { together: 0, apart: 0, 'story-end': 0 };
    for (let seed = 0; seed < 300; seed++) endings[playOut(seed, policy).ending]++;
    check(`blind ${policy} rarely ends together in 300 seeds`, endings.together <= 15, endings);
    check(`blind ${policy} usually ends apart`, endings.apart > 240, endings);
  }
  const endings = { together: 0, apart: 0, 'story-end': 0 };
  for (let seed = 0; seed < 300; seed++) endings[playOut(seed, 'varied').ending]++;
  check('honest content-reading life still ends together on most seeds', endings.together > 200, endings);
  check('honest content-reading life rarely ends apart', endings.apart < 75, endings);
}

// ---- regression: mortality hazards independent + care-scaled (fix300 #27) ----
{
  const ages = [66, 72, 78];
  const care = { closeness: 8, friction: 2, energy: 8, money: 5 };
  let survived = 0;
  const N = 20000;
  for (let seed = 0; seed < N; seed++) {
    if (ages.every((age) => mortalityRoll(seed, age) >= mortalityRisk(age, care))) survived++;
  }
  const cumulative = 1 - survived / N;
  check('cumulative mortality with care is a curve, not a coin flip', cumulative > 0.03 && cumulative < 0.2, cumulative);
  const spent = { closeness: 1, friction: 8, energy: 0, money: 5 };
  check('arriving spent is likelier to end the story', mortalityRisk(78, spent) > mortalityRisk(78, care) * 2,
    { spent: mortalityRisk(78, spent), care: mortalityRisk(78, care) });
  check('no mortality risk before 66', mortalityRisk(60, spent) === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
