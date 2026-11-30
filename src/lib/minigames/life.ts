/**
 * A Life — one shared life, played chapter by chapter.
 *
 * SoulCycle's shape, bent into two players: a generated life with eras, a risk curve that turns at the
 * end, decisions that carry consequences, and a record that survives the ending. What is different is
 * whose life it is: you are not steering one soul through history, you are steering a COUPLE through
 * decades, and every chapter is decided twice — privately — by two people who cannot see each other's
 * hand.
 *
 * Why it is a game and not a questionnaire:
 *  - HIDDEN OBJECTIVES. Each partner is dealt one for the whole life, and the pair is deliberately in
 *    tension (one wants money kept, the other wants rest). Neither is told the other's.
 *  - A SHARED ECONOMY that can run out: friction past 10 and the life ends badly; closeness at 0 and it
 *    ends cold; money at 0 forces the next chapter's hand.
 *  - AN ENDING YOU CAN REACH OR LOSE, and a J-curve that can end the story early once you are old.
 *  - A REPLAY with memory: the categories you split on come back harder next life (anchors).
 *
 * Pure and deterministic: same seed + same choices = same life. No DOM, no storage, no clock.
 */

export type Category = 'money' | 'family' | 'work' | 'home' | 'time' | 'play' | 'health';
export type Style = 'direct' | 'guarded' | 'generous' | 'practical' | 'playful' | 'soft';
export type Resource = 'closeness' | 'friction' | 'energy' | 'money';
export type Stage = 'together' | 'building' | 'family' | 'midlife' | 'later';

export interface Option {
  label: string;
  /** what the choice reveals about the person making it — profile material, never a score */
  style: Style;
  effects: Partial<Record<Resource, number>>;
}

export interface LifeEvent {
  id: string;
  stage: Stage;
  category: Category;
  /** the chapter's decision, one line */
  text: string;
  options: [Option, Option];
}

export const RESOURCES: Resource[] = ['closeness', 'friction', 'energy', 'money'];
export const START: Record<Resource, number> = { closeness: 6, friction: 2, energy: 8, money: 5 };

/** The ages a life is played through. Each is one decision; the gaps are the years that just happen. */
export const AGES = [24, 27, 30, 34, 38, 42, 46, 50, 55, 60, 66, 72, 78, 84];

export function stageOf(age: number): Stage {
  if (age < 30) return 'together';
  if (age < 38) return 'building';
  if (age < 50) return 'family';
  if (age < 66) return 'midlife';
  return 'later';
}

const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n)));

/**
 * The chapters. Each stage carries its own kinds of decisions: what you are building at 30 is not what
 * you are deciding at 72. Two real options each, with the consequences the choice actually carries.
 */
export const EVENTS: LifeEvent[] = [
  // ---- together -------------------------------------------------------------------
  {
    id: 'move-in', stage: 'together', category: 'home',
    text: 'One lease ends in six weeks. Do you take one together?',
    options: [
      { label: 'Move in', style: 'direct', effects: { closeness: 1, money: -1, energy: -1 } },
      { label: 'Keep two places', style: 'guarded', effects: { money: -1, closeness: -1 } },
    ],
  },
  {
    id: 'first-trip', stage: 'together', category: 'play',
    text: 'Cheap flights, four days, no plan.',
    options: [
      { label: 'Go now, be broke', style: 'playful', effects: { money: -2, energy: -1, closeness: 2 } },
      { label: 'Save it for later', style: 'practical', effects: { money: 1 } },
    ],
  },
  {
    id: 'sunday-family', stage: 'together', category: 'family',
    text: 'Their family expects you every Sunday now.',
    options: [
      { label: 'Go, every week', style: 'generous', effects: { closeness: 1, energy: -2 } },
      { label: 'Say twice a month', style: 'direct', effects: { friction: 1, energy: 1 } },
    ],
  },
  // ---- building -------------------------------------------------------------------
  {
    id: 'promotion', stage: 'building', category: 'work',
    text: 'One of you is offered the job that eats evenings.',
    options: [
      { label: 'Take it', style: 'direct', effects: { money: 2, closeness: -1, energy: -1 } },
      { label: 'Turn it down', style: 'soft', effects: { money: -1, closeness: 1 } },
    ],
  },
  {
    id: 'buy-flat', stage: 'building', category: 'money',
    text: 'A deposit is possible, but only at the edge of what you can afford.',
    options: [
      { label: 'Stretch for it', style: 'direct', effects: { money: 2, energy: -2, friction: 1 } },
      { label: 'Keep renting, keep room', style: 'practical', effects: { money: -1, energy: 1 } },
    ],
  },
  {
    id: 'friend-wedding', stage: 'building', category: 'play',
    text: 'A wedding falls on your only free weekend in months.',
    options: [
      { label: 'Show up for them', style: 'generous', effects: { energy: -1, closeness: 1 } },
      { label: 'Keep the weekend', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  // ---- family ---------------------------------------------------------------------
  {
    id: 'kids', stage: 'family', category: 'family',
    text: 'The question stops being hypothetical.',
    options: [
      { label: 'Try', style: 'generous', effects: { closeness: 2, energy: -3, money: -1 } },
      { label: 'Not for us', style: 'direct', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'career-move', stage: 'family', category: 'work',
    text: 'A move would be good for one career and bad for the other.',
    options: [
      { label: 'Move', style: 'direct', effects: { money: 2, closeness: -1, energy: -1 } },
      { label: 'Stay put', style: 'soft', effects: { money: -1, closeness: 1 } },
    ],
  },
  {
    id: 'rent-rise', stage: 'family', category: 'money',
    text: 'Costs are up again and something has to give.',
    options: [
      { label: 'Cut the fun budget', style: 'practical', effects: { money: 2, energy: -1 } },
      { label: 'Earn more, sleep less', style: 'direct', effects: { money: 1, energy: -2, closeness: -1 } },
    ],
  },
  // ---- midlife --------------------------------------------------------------------
  {
    id: 'quiet', stage: 'midlife', category: 'time',
    text: 'One of you has been quiet for two weeks.',
    options: [
      { label: 'Ask what is wrong', style: 'direct', effects: { closeness: 1, friction: -1 } },
      { label: 'Give them space', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'parents', stage: 'midlife', category: 'family',
    text: 'A parent needs someone nearby, soon.',
    options: [
      { label: 'Take them in', style: 'generous', effects: { energy: -2, closeness: 1, money: -1 } },
      { label: 'Find help, share the load', style: 'practical', effects: { money: -2, energy: 1 } },
    ],
  },
  {
    id: 'rekindle', stage: 'midlife', category: 'play',
    text: 'You have not done anything new together in a year.',
    options: [
      { label: 'Book something silly', style: 'playful', effects: { energy: -1, closeness: 2, money: -1 } },
      { label: 'Say "we should"', style: 'guarded', effects: { friction: 1 } },
    ],
  },
  // ---- later ----------------------------------------------------------------------
  {
    id: 'health', stage: 'later', category: 'health',
    text: 'A scare, and a doctor saying "change something".',
    options: [
      { label: 'Change it together', style: 'direct', effects: { energy: 1, closeness: 1, money: -1 } },
      { label: 'Carry on, watch', style: 'guarded', effects: { energy: -1, friction: 1 } },
    ],
  },
  {
    id: 'retire', stage: 'later', category: 'money',
    text: 'Retirement is a number, and you are close to it.',
    options: [
      { label: 'Stop early, live smaller', style: 'soft', effects: { money: -2, energy: 2, closeness: 1 } },
      { label: 'Work two more years', style: 'direct', effects: { money: 2, energy: -2 } },
    ],
  },
  {
    id: 'legacy', stage: 'later', category: 'time',
    text: 'Someone asks what you want to leave behind.',
    options: [
      { label: 'The people', style: 'generous', effects: { closeness: 1 } },
      { label: 'The work', style: 'practical', effects: { friction: 1, money: 1 } },
    ],
  },
];

/**
 * Chapters you do not choose. They arrive when a resource is bottomed out — burnout when energy is gone,
 * broke when money is gone — and they only offer hard options. This is what makes the economy bite: a
 * resource at 0 stops being a number and starts being a chapter.
 */
export const FORCED: Record<'burnout' | 'broke', LifeEvent> = {
  burnout: {
    id: 'burnout', stage: 'midlife', category: 'health',
    text: 'You have nothing left. Something has to stop.',
    options: [
      { label: 'Take a month off, properly', style: 'soft', effects: { energy: 4, money: -2, closeness: 1 } },
      { label: 'Keep going on fumes', style: 'guarded', effects: { energy: 1, friction: 2, closeness: -1 } },
    ],
  },
  broke: {
    id: 'broke', stage: 'midlife', category: 'money',
    text: 'The money ran out. This month is a scramble.',
    options: [
      { label: 'Ask for help', style: 'soft', effects: { money: 2, closeness: -1, friction: 1 } },
      { label: 'Sell something you like', style: 'practical', effects: { money: 2, energy: -1 } },
    ],
  },
};

/**
 * A secret objective for the whole life. The pair is always dealt objects in tension, so agreement is
 * never free — that is the game, and it is also the exposure: what each of you wanted, unsaid.
 */
export interface Objective {
  id: string;
  text: string;
  kind: 'resource' | 'align';
  resource?: Resource;
  category?: Category;
  min: number;
}

export const OBJECTIVES: Objective[] = [
  { id: 'savings', text: 'Finish the life with money at 7 or more.', kind: 'resource', resource: 'money', min: 7 },
  { id: 'rest', text: 'Finish the life with energy at 6 or more.', kind: 'resource', resource: 'energy', min: 6 },
  { id: 'warmth', text: 'Finish the life with closeness at 8 or more.', kind: 'resource', resource: 'closeness', min: 8 },
  { id: 'calm', text: 'Finish the life with friction at 3 or less.', kind: 'resource', resource: 'friction', min: 3 },
  { id: 'family', text: 'Agree about family at least twice.', kind: 'align', category: 'family', min: 2 },
  { id: 'house', text: 'Agree about the home at least twice.', kind: 'align', category: 'home', min: 2 },
  { id: 'play', text: 'Agree about play at least twice.', kind: 'align', category: 'play', min: 2 },
];

const TENSE: Array<[string, string]> = [
  ['savings', 'rest'],
  ['savings', 'warmth'],
  ['calm', 'family'],
  ['calm', 'house'],
  ['rest', 'play'],
  ['warmth', 'calm'],
  ['family', 'play'],
];

export function dealObjectives(seed = 0): { a: Objective; b: Objective } {
  const pair = TENSE[Math.abs(seed) % TENSE.length];
  const find = (id: string) => OBJECTIVES.find((o) => o.id === id)!;
  return { a: find(pair[0]), b: find(pair[1]) };
}

export function objectiveMet(o: Objective, res: Record<Resource, number>, decisions: Decision[]): boolean {
  if (o.kind === 'resource') {
    if (!o.resource) return false;
    return o.resource === 'friction' ? res.friction <= o.min : res[o.resource] >= o.min;
  }
  if (!o.category) return false;
  return decisions.filter((d) => d.category === o.category && d.a !== null && d.a === d.b).length >= o.min;
}

export interface Decision {
  chapter: number;
  age: number;
  eventId: string;
  category: Category;
  stage: Stage;
  /** null = the chapter passed without a decision */
  a: 0 | 1 | null;
  b: 0 | 1 | null;
  /** the pair's outcome for this chapter */
  outcome: 'aligned' | 'split' | 'silent';
}

export type Ending = 'together' | 'apart' | 'story-end';

export interface LifeState {
  chapter: number;
  phase: 'intro' | 'decide' | 'chapter' | 'end';
  age: number;
  current: LifeEvent | null;
  taps: { a: 0 | 1 | null; b: 0 | 1 | null };
  resources: Record<Resource, number>;
  decisions: Decision[];
  lastOutcome: string | null;
  objectives: { a: Objective; b: Objective };
  /** a chapter that arrives because a resource ran out, not because you picked it */
  forcedNext: 'burnout' | 'broke' | null;
  ending: Ending | null;
  /** the line that closes the story */
  epilogue: string | null;
}

export function initLife(seed = 0): LifeState {
  return {
    chapter: 0,
    phase: 'intro',
    age: AGES[0],
    current: null,
    taps: { a: null, b: null },
    resources: { ...START },
    decisions: [],
    lastOutcome: null,
    objectives: dealObjectives(seed),
    forcedNext: null,
    ending: null,
    epilogue: null,
  };
}

/** The chapter's event. Deterministic per stage + seed, so a life is repeatable. */
/** The next chapter's event, including a forced one if a resource bottomed out. */
export function eventForState(state: LifeState, seed = 0): LifeEvent {
  if (state.forcedNext) return FORCED[state.forcedNext];
  return eventFor(state.chapter, seed);
}

export function eventFor(chapter: number, seed = 0): LifeEvent {
  const age = AGES[Math.min(chapter, AGES.length - 1)];
  const stage = stageOf(age);
  const pool = EVENTS.filter((e) => e.stage === stage);
  if (!pool.length) return EVENTS[EVENTS.length - 1];
  return pool[(chapter * 3 + seed) % pool.length];
}

export function beginLife(seed = 0): LifeState {
  return { ...initLife(seed), phase: 'decide', current: eventForState(initLife(seed), seed) };
}

export function tapLife(state: LifeState, player: 'a' | 'b', option: 0 | 1): LifeState {
  if (state.phase !== 'decide' || !state.current) return state;
  if (state.taps[player] !== null) return state;
  return { ...state, taps: { ...state.taps, [player]: option } };
}

/**
 * Close the chapter. Aligned choices land whole and pull the pair together; a split lands both
 * consequences at half weight and adds friction; silence costs more than disagreeing, because a life
 * where nobody decides is a life that happens to you.
 */
export function resolveChapter(state: LifeState, seed = 0): LifeState {
  if (state.phase !== 'decide' || !state.current) return state;
  const ev = state.current;
  const { a, b } = state.taps;
  const res = { ...state.resources };
  // ENTROPY: closeness drifts down by one every chapter. Relationships are maintenance, not a ratchet —
  // without this, agreeing twice pins closeness at 10 for the rest of the life and stops meaning anything.
  res.closeness -= 1;
  let outcome: Decision['outcome'];
  let line: string;

  if (a !== null && b !== null && a === b) {
    outcome = 'aligned';
    const o = ev.options[a];
    for (const r of RESOURCES) res[r] += o.effects[r] ?? 0;
    res.closeness += 1;
    res.friction -= 1;
    line = `You both chose "${o.label.toLowerCase()}".`;
  } else if (a !== null && b !== null) {
    outcome = 'split';
    for (const opt of [ev.options[a], ev.options[b]]) {
      for (const r of RESOURCES) res[r] += Math.trunc((opt.effects[r] ?? 0) / 2);
    }
    res.friction += 1;
    line = `You split: "${ev.options[a].label.toLowerCase()}" and "${ev.options[b].label.toLowerCase()}".`;
  } else {
    outcome = 'silent';
    res.friction += 2;
    res.closeness -= 1;
    line = 'Neither of you said anything. The years decided for you.';
  }
  for (const r of RESOURCES) res[r] = clamp(res[r]);

  // The neglect comes back: an empty resource queues its own chapter. Checked before the ending states so a
  // couple can be broke and still together, which is the honest order of things.
  const forcedNext: 'burnout' | 'broke' | null = res.energy <= 0 ? 'burnout' : res.money <= 0 ? 'broke' : null;

  const decision: Decision = {
    chapter: state.chapter,
    age: state.age,
    eventId: ev.id,
    category: ev.category,
    stage: ev.stage,
    a,
    b,
    outcome,
  };
  const decisions = [...state.decisions, decision];
  const nextChapter = state.chapter + 1;
  const nextAge = AGES[nextChapter] ?? state.age;

  // ---- the two ways a life ends early -------------------------------------------
  if (res.friction >= 10 || res.closeness <= 0) {
    return {
      ...state,
      chapter: nextChapter,
      age: nextAge,
      phase: 'end',
      current: null,
      taps: { a: null, b: null },
      resources: res,
      decisions,
      lastOutcome: line,
      forcedNext,
      ending: 'apart',
      epilogue:
        res.closeness <= 0
          ? `You stopped reaching for each other at ${nextAge}. The life continued; the two of you did not.`
          : `At ${nextAge} the friction outweighed everything else. You left, and the record kept the reasons.`,
    };
  }

  // ---- the mortality curve: the story can end on its own once you are old --------
  // J-curve: no risk before 66, then rising. The seed makes it repeatable, never random per render.
  if (nextAge >= 66) {
    const risk = (nextAge - 60) / 100; // 0.06 at 66 -> 0.24 at 84
    const roll = ((seed * 2654435761 + nextAge * 40503) >>> 0) % 1000 / 1000;
    if (roll < risk) {
      return {
        ...state,
        chapter: nextChapter,
        age: nextAge,
        phase: 'end',
        current: null,
        taps: { a: null, b: null },
        resources: res,
        decisions,
        lastOutcome: line,
        forcedNext,
        ending: 'story-end',
        epilogue: `The story ends at ${nextAge}. Not a choice either of you made.`,
      };
    }
  }

  if (nextChapter >= AGES.length) {
    return {
      ...state,
      chapter: nextChapter,
      age: nextAge,
      phase: 'end',
      current: null,
      taps: { a: null, b: null },
      resources: res,
      decisions,
      lastOutcome: line,
      forcedNext,
      ending: 'together',
      epilogue: `You reach ${nextAge} still in it together. That is the whole game.`,
    };
  }

  return {
    ...state,
    chapter: nextChapter,
    age: nextAge,
    phase: 'chapter',
    current: null,
    taps: { a: null, b: null },
    resources: res,
    decisions,
    lastOutcome: line,
    forcedNext,
  };
}

export function nextChapter(state: LifeState, seed = 0): LifeState {
  if (state.phase !== 'chapter') return state;
  return { ...state, phase: 'decide', current: eventForState(state, seed), forcedNext: null };
}

// -----------------------------------------------------------------------------------
// The exposure: what the life says about how you move together. Counted, never judged.
// -----------------------------------------------------------------------------------

export interface CategoryLine {
  category: Category;
  decided: number;
  aligned: number;
  split: number;
  silent: number;
}

export interface Profile {
  chapters: number;
  years: string;
  resources: Record<Resource, number>;
  lines: CategoryLine[];
  exposures: string[];
  question: string;
  objectives: { text: string; met: boolean }[];
  ending: Ending;
}

const CAT_LABEL: Record<Category, string> = {
  money: 'money',
  family: 'family',
  work: 'work',
  home: 'the home',
  time: 'time',
  play: 'play',
  health: 'health',
};

export function profileOf(state: LifeState): Profile {
  const byCat = new Map<Category, CategoryLine>();
  for (const d of state.decisions) {
    const line = byCat.get(d.category) ?? { category: d.category, decided: 0, aligned: 0, split: 0, silent: 0 };
    line.decided += 1;
    line[d.outcome] += 1;
    byCat.set(d.category, line);
  }
  const lines = [...byCat.values()].sort((x, y) => y.decided - x.decided);
  const exposures: string[] = [];

  const splitHeavy = lines.filter((l) => l.decided >= 2 && l.split > l.aligned);
  if (splitHeavy.length) {
    exposures.push(
      `You split more than you agreed on ${splitHeavy.map((l) => CAT_LABEL[l.category]).join(' and ')} (${splitHeavy
        .map((l) => `${l.split} of ${l.decided}`)
        .join(', ')}).`,
    );
  }
  const silent = lines.reduce((n, l) => n + l.silent, 0);
  if (silent) exposures.push(`${silent} chapter${silent === 1 ? '' : 's'} passed without either of you deciding.`);
  const tight = lines.filter((l) => l.decided >= 2 && l.aligned === l.decided);
  if (tight.length) {
    // carries its n like every other line: a claim about "never" needs the denominator
    const chapters = tight.reduce((n, l) => n + l.decided, 0);
    exposures.push(
      `You never once disagreed about ${tight.map((l) => CAT_LABEL[l.category]).join(' or ')} — ${chapters} chapter${chapters === 1 ? '' : 's'} of it.`,
    );
  }
  if (state.resources.friction >= 8) exposures.push(`You ended at friction ${state.resources.friction} of 10.`);
  else if (state.resources.closeness >= 8) exposures.push(`You ended at closeness ${state.resources.closeness} of 10.`);
  if (!exposures.length) exposures.push('Nothing dominated. You moved through a life without a pattern that owns you.');

  let question = 'What did this life get right about you two?';
  if (silent) question = 'What is the thing neither of you ever brought up?';
  else if (splitHeavy.length) question = `What would it take to agree about ${CAT_LABEL[splitHeavy[0].category]}?`;

  const objectives = [
    { text: state.objectives.a.text, met: objectiveMet(state.objectives.a, state.resources, state.decisions) },
    { text: state.objectives.b.text, met: objectiveMet(state.objectives.b, state.resources, state.decisions) },
  ];

  const first = state.decisions[0]?.age ?? AGES[0];
  const last = state.decisions[state.decisions.length - 1]?.age ?? AGES[0];
  return {
    chapters: state.decisions.length,
    years: `${first}–${last}`,
    resources: state.resources,
    lines,
    exposures,
    question,
    objectives,
    ending: state.ending ?? 'together',
  };
}
