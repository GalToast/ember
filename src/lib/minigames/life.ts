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
// The deck. Sixty chapters across fourteen slots: the fifteen that carry the spine of a life, and
// forty-five that carry its texture. They live in this module rather than a sibling content file
// because the repo runs the same module through two toolchains — Vite (extensionless imports) and
// plain `node --experimental-strip-types` (explicit .ts required) — and only one of those can be
// satisfied by an import specifier. One module per mode sidesteps the split.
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

  // ---- the forty-five ----

  // ---------------------------------------------------------------- together (under 30)
  {
    id: 'two-month-deposit',
    stage: 'together',
    category: 'home',
    text: 'The flat needs two months up front and is only free this week.',
    options: [
      { label: 'Pay it together', style: 'direct', effects: { money: -2, closeness: 1, energy: -1 } },
      { label: 'Let it go, keep saving', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'friends-or-us',
    stage: 'together',
    category: 'play',
    text: 'Your friends are out on the one night you both have free.',
    options: [
      { label: 'Go out with them', style: 'playful', effects: { energy: -1, closeness: -1, money: -1 } },
      { label: 'Stay in, just you two', style: 'soft', effects: { closeness: 1, energy: 1 } },
    ],
  },
  {
    id: 'parents-meet',
    stage: 'together',
    category: 'family',
    text: 'The parents want to meet. All four of them. At once.',
    options: [
      { label: 'Do it, get it over with', style: 'direct', effects: { energy: -2, closeness: 1 } },
      { label: 'Wait until we are surer', style: 'guarded', effects: { friction: 1 } },
    ],
  },
  {
    id: 'first-real-fight',
    stage: 'together',
    category: 'time',
    text: 'The first proper row, and neither of you is good at stopping.',
    options: [
      { label: 'Stay until it is said', style: 'direct', effects: { energy: -2, closeness: 1, friction: -1 } },
      { label: 'Walk, sleep, come back to it', style: 'soft', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'shared-account',
    stage: 'together',
    category: 'money',
    text: 'One account or two, and everything that follows from it.',
    options: [
      { label: 'One pot, no secrets', style: 'generous', effects: { closeness: 1, money: 1, friction: 1 } },
      { label: 'Separate, split the bills', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'weekend-shift',
    stage: 'together',
    category: 'work',
    text: 'A weekend shift pays double, and it is every weekend.',
    options: [
      { label: 'Take the shifts', style: 'practical', effects: { money: 2, closeness: -2, energy: -1 } },
      { label: 'Keep the weekends', style: 'soft', effects: { closeness: 1, money: -1 } },
    ],
  },
  {
    id: 'one-bed-flat',
    stage: 'together',
    category: 'home',
    text: 'The cheap flat has one room, which means every mood is shared.',
    options: [
      { label: 'Take it, save the rent', style: 'practical', effects: { money: 2, friction: 1, energy: -1 } },
      { label: 'Pay more for a door', style: 'guarded', effects: { money: -2, energy: 1 } },
    ],
  },
  {
    id: 'holiday-split',
    stage: 'together',
    category: 'family',
    text: 'Both families want the same four days in December.',
    options: [
      { label: 'One day each, drive twice', style: 'generous', effects: { energy: -2, closeness: 1 } },
      { label: 'Stay home, see nobody', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'cheap-flight',
    stage: 'together',
    category: 'play',
    text: 'A cheap flight to somewhere neither of you has been.',
    options: [
      { label: 'Book it tonight', style: 'playful', effects: { money: -2, closeness: 2, energy: -1 } },
      { label: 'The sensible answer is no', style: 'practical', effects: { money: 1 } },
    ],
  },

  // ---------------------------------------------------------------- building (30s)
  {
    id: 'promotion-relocate',
    stage: 'building',
    category: 'work',
    text: 'The promotion comes with a city neither of you chose.',
    options: [
      { label: 'Go, together', style: 'direct', effects: { money: 2, closeness: -1, energy: -1 } },
      { label: 'Not that job, not that city', style: 'soft', effects: { money: -1, closeness: 1 } },
    ],
  },
  {
    id: 'deposit-stretch',
    stage: 'building',
    category: 'money',
    text: 'The deposit works, if nothing else goes wrong for a year.',
    options: [
      { label: 'Stretch for the place', style: 'practical', effects: { money: 2, friction: 1, energy: -1 } },
      { label: 'Keep renting, keep room', style: 'soft', effects: { money: -1, energy: 1 } },
    ],
  },
  {
    id: 'wedding-size',
    stage: 'building',
    category: 'family',
    text: 'One guest list, two families, and no natural size.',
    options: [
      { label: 'Invite everyone, spend deep', style: 'generous', effects: { money: -2, closeness: 1, energy: -1 } },
      { label: 'Small, fifteen people', style: 'guarded', effects: { money: 1, friction: 2 } },
    ],
  },
  {
    id: 'side-project',
    stage: 'building',
    category: 'time',
    text: 'One of you wants to spend a year building something on the side.',
    options: [
      { label: 'Do it, take the evenings', style: 'direct', effects: { money: -1, closeness: -1, energy: -1 } },
      { label: 'Not yet, keep the evenings', style: 'practical', effects: { friction: 1, closeness: 1 } },
    ],
  },
  {
    id: 'spare-room',
    stage: 'building',
    category: 'home',
    text: 'The second bedroom: office, guest room, or the room for a child.',
    options: [
      { label: 'Make it the office', style: 'practical', effects: { money: 1, friction: 1 } },
      { label: 'Leave it empty, decide later', style: 'soft', effects: { energy: 1 } },
    ],
  },
  {
    id: 'friend-crisis',
    stage: 'building',
    category: 'play',
    text: 'A friend needs a place to stay for a month, starting tonight.',
    options: [
      { label: 'Take them in', style: 'generous', effects: { energy: -2, closeness: 1 } },
      { label: 'Help another way', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'car-or-save',
    stage: 'building',
    category: 'money',
    text: 'The car is dying, and the savings were going somewhere else.',
    options: [
      { label: 'Buy boring and cheap', style: 'practical', effects: { money: -1, energy: -1 } },
      { label: 'Buy good, keep it years', style: 'direct', effects: { money: -2, energy: 1 } },
    ],
  },
  {
    id: 'in-laws-holiday',
    stage: 'building',
    category: 'family',
    text: 'Two weeks with your in-laws, or two weeks of peace, or two weeks of argument.',
    options: [
      { label: 'Go, all of it', style: 'generous', effects: { energy: -2, closeness: 1 } },
      { label: 'Say we need our own week', style: 'direct', effects: { friction: 2, energy: 1 } },
    ],
  },
  {
    id: 'night-shift',
    stage: 'building',
    category: 'work',
    text: 'The night shift is quiet, better paid, and puts you in different rooms.',
    options: [
      { label: 'Take it for the money', style: 'practical', effects: { money: 2, closeness: -2 } },
      { label: 'Stay on days, tighter', style: 'soft', effects: { money: -1, closeness: 1 } },
    ],
  },

  // ---------------------------------------------------------------- family (40s)
  {
    id: 'kids-question',
    stage: 'family',
    category: 'family',
    text: 'The question stops being theoretical and starts being a month.',
    options: [
      { label: 'Try now', style: 'generous', effects: { closeness: 2, energy: -3, money: -1 } },
      { label: 'Not for us, say it out loud', style: 'direct', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'childcare-cost',
    stage: 'family',
    category: 'money',
    text: 'Childcare costs more than one of the salaries.',
    options: [
      { label: 'One of you stays home', style: 'soft', effects: { money: -2, closeness: 2, energy: -1 } },
      { label: 'Both work, pay the gap', style: 'practical', effects: { money: -1, energy: -1, closeness: -1 } },
    ],
  },
  {
    id: 'school-catchment',
    stage: 'family',
    category: 'home',
    text: 'The good school needs an address you cannot afford without moving.',
    options: [
      { label: 'Move for the school', style: 'practical', effects: { money: 2, energy: -2, friction: 1 } },
      { label: 'Stay, take the local one', style: 'guarded', effects: { energy: 1, money: -1 } },
    ],
  },
  {
    id: 'career-pause',
    stage: 'family',
    category: 'work',
    text: 'One career pauses for three years. Whose, and does anyone say it.',
    options: [
      { label: 'Take the pause yourselves', style: 'generous', effects: { money: -2, closeness: 2 } },
      { label: 'Keep both plates spinning', style: 'direct', effects: { energy: -3, closeness: -1 } },
    ],
  },
  {
    id: 'birthday-hall',
    stage: 'family',
    category: 'play',
    text: 'The birthday has grown into a full house and a full weekend.',
    options: [
      { label: 'Hire the hall, do it properly', style: 'playful', effects: { money: -2, closeness: 1, energy: -1 } },
      { label: 'Small at home, no fuss', style: 'practical', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'laptop-dinner',
    stage: 'family',
    category: 'work',
    text: 'Remote work put a laptop beside every meal.',
    options: [
      { label: 'Set a rule, no screens', style: 'direct', effects: { closeness: 1, friction: 1 } },
      { label: 'Say nothing, keep the pace', style: 'guarded', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'sick-child',
    stage: 'family',
    category: 'health',
    text: 'A sick week, and two jobs that do not care.',
    options: [
      { label: 'One of you takes the week', style: 'soft', effects: { money: -1, closeness: 1, energy: -2 } },
      { label: 'Divide the days, soldier on', style: 'practical', effects: { energy: -1, friction: 1 } },
    ],
  },
  {
    id: 'sunday-obligation',
    stage: 'family',
    category: 'time',
    text: 'Every Sunday belongs to someone else, and it has been years.',
    options: [
      { label: 'Take one Sunday back', style: 'direct', effects: { energy: 2, friction: 2 } },
      { label: 'Keep the pattern', style: 'generous', effects: { closeness: 1, energy: -1 } },
    ],
  },
  {
    id: 'savings-vs-trip',
    stage: 'family',
    category: 'money',
    text: 'The savings would cover one good holiday or nothing at all.',
    options: [
      { label: 'Take the holiday now', style: 'playful', effects: { money: -2, closeness: 2, energy: -1 } },
      { label: 'Leave the savings alone', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },

  // ---------------------------------------------------------------- midlife (50s)
  {
    id: 'parent-stairlift',
    stage: 'midlife',
    category: 'family',
    text: 'A parent can stay home with a stairlift and weekly visits.',
    options: [
      { label: 'Pay for the stairlift', style: 'generous', effects: { money: -2, energy: -2, closeness: 1 } },
      { label: 'Move them closer to you', style: 'practical', effects: { money: -1, energy: -1, friction: 2 } },
    ],
  },
  {
    id: 'midlife-job',
    stage: 'midlife',
    category: 'work',
    text: 'The job is safe, well paid, and quietly unbearable.',
    options: [
      { label: 'Leave it, take the risk', style: 'direct', effects: { money: -2, energy: 2, friction: 1 } },
      { label: 'Stay, keep the life', style: 'practical', effects: { money: 1, energy: -2 } },
    ],
  },
  {
    id: 'renovation',
    stage: 'midlife',
    category: 'home',
    text: 'The house needs a year of work, or a decade of pretending.',
    options: [
      { label: 'Do it all now', style: 'direct', effects: { money: -2, energy: -2, closeness: -1 } },
      { label: 'One room at a time', style: 'practical', effects: { energy: -1, money: 1 } },
    ],
  },
  {
    id: 'old-friends',
    stage: 'midlife',
    category: 'play',
    text: 'The old friends still meet every month, and you stopped going.',
    options: [
      { label: 'Turn up again', style: 'playful', effects: { energy: -1, closeness: 1 } },
      { label: 'Let that season go', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'health-scare',
    stage: 'midlife',
    category: 'health',
    text: 'A scan comes back with something to watch.',
    options: [
      { label: 'Change the habits together', style: 'direct', effects: { energy: 2, money: -1, closeness: 1 } },
      { label: 'Wait and see', style: 'guarded', effects: { energy: -1, friction: 1 } },
    ],
  },
  {
    id: 'teen-trouble',
    stage: 'midlife',
    category: 'family',
    text: 'One of the kids is in real trouble and will not say what.',
    options: [
      { label: 'Push, gently, every day', style: 'direct', effects: { energy: -2, closeness: 1 } },
      { label: 'Leave the door open, wait', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'business-bet',
    stage: 'midlife',
    category: 'money',
    text: 'A friend has a business idea and wants your savings in it.',
    options: [
      { label: 'Put the money in', style: 'generous', effects: { money: -2, friction: 2 } },
      { label: 'Say no, keep the friendship', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'reconnect-trip',
    stage: 'midlife',
    category: 'time',
    text: 'A week away, just the two of you, for the first time in years.',
    options: [
      { label: 'Book it, sort the rest later', style: 'playful', effects: { money: -2, closeness: 2, energy: -1 } },
      { label: 'Not this year', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'caring-load',
    stage: 'midlife',
    category: 'family',
    text: 'Two parents, one of them failing, and no plan between you.',
    options: [
      { label: 'Share it evenly, formally', style: 'practical', effects: { energy: -2, friction: 1 } },
      { label: 'One of you carries it', style: 'generous', effects: { energy: -3, closeness: 1 } },
    ],
  },

  // ---------------------------------------------------------------- later (60+)
  {
    id: 'retire-early',
    stage: 'later',
    category: 'money',
    text: 'Retirement is close enough to touch, or far enough to keep working.',
    options: [
      { label: 'Stop early, live smaller', style: 'soft', effects: { money: -2, energy: 2, closeness: 1 } },
      { label: 'Two more years, then proper', style: 'practical', effects: { money: 2, energy: -2 } },
    ],
  },
  {
    id: 'move-near-kids',
    stage: 'later',
    category: 'home',
    text: 'The children are three hours away and the house is too big.',
    options: [
      { label: 'Move closer to them', style: 'generous', effects: { closeness: 1, energy: -1, money: -1 } },
      { label: 'Stay where your life is', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'health-plan',
    stage: 'later',
    category: 'health',
    text: 'One of you needs a plan for the years ahead, written down.',
    options: [
      { label: 'Write it together now', style: 'direct', effects: { closeness: 1, energy: -1, friction: -1 } },
      { label: 'Deal with it when it comes', style: 'guarded', effects: { friction: 2 } },
    ],
  },
  {
    id: 'legacy-work',
    stage: 'later',
    category: 'time',
    text: 'There is time now for the thing you always said you would make.',
    options: [
      { label: 'Make it, properly', style: 'playful', effects: { energy: -2, closeness: 1 } },
      { label: 'Spend the time on people', style: 'generous', effects: { closeness: 2 } },
    ],
  },
  {
    id: 'grandchild-care',
    stage: 'later',
    category: 'family',
    text: 'They need you three days a week, and you are not as strong as last year.',
    options: [
      { label: 'Say yes to all three', style: 'generous', effects: { energy: -3, closeness: 2 } },
      { label: 'Offer two, keep one', style: 'practical', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'downsizing',
    stage: 'later',
    category: 'home',
    text: 'The house holds forty years and neither of you wants to sort it.',
    options: [
      { label: 'Downsize, do it now', style: 'practical', effects: { money: 1, energy: -2, closeness: 1 } },
      { label: 'Stay, let it be', style: 'soft', effects: { energy: 1, money: -1 } },
    ],
  },
  {
    id: 'travel-window',
    stage: 'later',
    category: 'play',
    text: 'The window for the long trip is open, and closing.',
    options: [
      { label: 'Go while you can', style: 'playful', effects: { money: -2, closeness: 2, energy: -1 } },
      { label: 'Keep the money for later', style: 'practical', effects: { money: 1 } },
    ],
  },
  {
    id: 'will-conversation',
    stage: 'later',
    category: 'money',
    text: 'The will is out of date and the conversation is worse.',
    options: [
      { label: 'Sit down and do it', style: 'direct', effects: { money: 1, friction: -1 } },
      { label: 'Leave it another year', style: 'guarded', effects: { friction: 1 } },
    ],
  },
  {
    id: 'last-chapter',
    stage: 'later',
    category: 'time',
    text: 'One of you asks what the last years should be for.',
    options: [
      { label: 'Answer honestly', style: 'direct', effects: { closeness: 2, friction: -1 } },
      { label: 'Change the subject', style: 'guarded', effects: { closeness: -1, friction: 1 } },
    ],
  },
  // ---- the forty new ----

  // ---------------------------------------------------------------- together (under 30)
  {
    id: 'first-key', stage: 'together', category: 'home',
    text: 'A flat with both your names on the lease, for the first time.',
    options: [
      { label: 'Sign it together', style: 'direct', effects: { money: -2, closeness: 1, energy: -1 } },
      { label: 'Keep looking', style: 'practical', effects: { money: 1, closeness: -1 } },
    ],
  },
  {
    id: 'ordinary-tuesday', stage: 'together', category: 'time',
    text: 'A Tuesday with nothing on it, and the evening is yours.',
    options: [
      { label: 'Go somewhere small', style: 'playful', effects: { money: -1, closeness: 1, energy: -1 } },
      { label: 'Do nothing together', style: 'soft', effects: { closeness: 1, energy: 1 } },
    ],
  },
  {
    id: 'first-bill', stage: 'together', category: 'money',
    text: 'The first bill arrives in both your names at once.',
    options: [
      { label: 'Split it down the middle', style: 'practical', effects: { money: 1, closeness: -1 } },
      { label: 'One of you takes it', style: 'generous', effects: { closeness: 1, money: -1 } },
    ],
  },
  {
    id: 'walk-home', stage: 'together', category: 'play',
    text: 'You missed the last bus, so you walked home together.',
    options: [
      { label: 'Talk the whole way', style: 'direct', effects: { closeness: 1, energy: -1 } },
      { label: 'Walk in silence', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'cousin-wedding', stage: 'together', category: 'family',
    text: "A cousin's wedding, plus one, on your only free Saturday.",
    options: [
      { label: 'Take each other', style: 'generous', effects: { closeness: 1, energy: -1, money: -1 } },
      { label: 'Send your regrets', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'extra-shift', stage: 'together', category: 'work',
    text: 'Extra shifts for a month, and the rent is covered.',
    options: [
      { label: 'Take the shifts', style: 'practical', effects: { money: 2, closeness: -1, energy: -1 } },
      { label: 'Keep the weekends', style: 'soft', effects: { money: -1, closeness: 1 } },
    ],
  },
  {
    id: 'spare-key', stage: 'together', category: 'home',
    text: 'Someone should have a key to the other\'s flat.',
    options: [
      { label: 'Give them one', style: 'generous', effects: { closeness: 1, friction: -1 } },
      { label: 'Not quite yet', style: 'guarded', effects: { friction: 1 } },
    ],
  },
  {
    id: 'sick-week', stage: 'together', category: 'health',
    text: 'A bad cold, and one of you looks after the other.',
    options: [
      { label: 'Stay and nurse them', style: 'soft', effects: { closeness: 1, energy: -2 } },
      { label: 'Keep your distance', style: 'practical', effects: { energy: 1, friction: 1 } },
    ],
  },

  // ---------------------------------------------------------------- building (30s)
  {
    id: 'rent-cheaper', stage: 'building', category: 'money',
    text: 'The rent rises again, and a cheaper flat is two towns away.',
    options: [
      { label: 'Move, save the money', style: 'practical', effects: { money: 2, energy: -2, friction: 1 } },
      { label: 'Stay, pay the rise', style: 'soft', effects: { money: -1, energy: 1 } },
    ],
  },
  {
    id: 'evening-class', stage: 'building', category: 'time',
    text: 'One of you wants to study one evening a week for a year.',
    options: [
      { label: 'Take the evenings', style: 'direct', effects: { money: -1, closeness: -1, energy: -1 } },
      { label: 'Not this year', style: 'practical', effects: { friction: 1, closeness: 1 } },
    ],
  },
  {
    id: 'guest-bed', stage: 'building', category: 'home',
    text: 'Friends ask to stay the weekend, and the guest bed is made.',
    options: [
      { label: 'Say yes, share the space', style: 'generous', effects: { energy: -1, closeness: 1 } },
      { label: 'Say not this weekend', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'dog-or-not', stage: 'building', category: 'play',
    text: 'A dog needs a home, and one of you has already fallen for it.',
    options: [
      { label: 'Take the dog', style: 'playful', effects: { energy: -2, closeness: 1, money: -1 } },
      { label: 'Say no, keep the flat yours', style: 'practical', effects: { money: 1, friction: 1 } },
    ],
  },
  {
    id: 'silent-dinner', stage: 'building', category: 'time',
    text: 'A weeknight dinner where neither of you has anything left to say.',
    options: [
      { label: 'Ask anyway', style: 'direct', effects: { closeness: 1, friction: -1 } },
      { label: 'Clear the table', style: 'soft', effects: { energy: 1 } },
    ],
  },
  {
    id: 'car-share', stage: 'building', category: 'money',
    text: 'The car needs repairs that cost half its value.',
    options: [
      { label: 'Fix it, keep driving', style: 'practical', effects: { money: -2, energy: -1 } },
      { label: 'Let it go, take the bus', style: 'direct', effects: { money: 1, energy: -1, closeness: -1 } },
    ],
  },
  {
    id: 'birthday-plans', stage: 'building', category: 'play',
    text: 'A birthday with no plan, and the day is almost here.',
    options: [
      { label: 'Make it a proper party', style: 'playful', effects: { money: -1, closeness: 1, energy: -1 } },
      { label: 'Keep it small, just us', style: 'guarded', effects: { energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'raise-ask', stage: 'building', category: 'work',
    text: 'Review day is Friday, and neither of you has asked for more.',
    options: [
      { label: 'Ask for the raise', style: 'direct', effects: { money: 1, energy: -1, friction: 1 } },
      { label: 'Wait for it to be offered', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },

  // ---------------------------------------------------------------- family (40s)
  {
    id: 'school-play', stage: 'family', category: 'play',
    text: 'The school play falls on a workday, and someone has to go.',
    options: [
      { label: 'One of you goes', style: 'practical', effects: { energy: -1, closeness: 1 } },
      { label: 'Both of you go', style: 'generous', effects: { energy: -2, closeness: 2, money: -1 } },
    ],
  },
  {
    id: 'virus-week', stage: 'family', category: 'health',
    text: 'A virus moves through the house, one person at a time.',
    options: [
      { label: 'Take turns looking after them', style: 'soft', effects: { energy: -2, closeness: 1 } },
      { label: 'Keep working through it', style: 'direct', effects: { money: 1, closeness: -1, friction: 1 } },
    ],
  },
  {
    id: 'grandparents-visit', stage: 'family', category: 'family',
    text: 'The grandparents want to see the children, and the house is small.',
    options: [
      { label: 'Have them stay', style: 'generous', effects: { energy: -2, closeness: 1 } },
      { label: 'Meet for lunch instead', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'paint-the-house', stage: 'family', category: 'home',
    text: 'The hallway needs painting, and it has been two years.',
    options: [
      { label: 'Do it this weekend', style: 'practical', effects: { energy: -1, money: -1 } },
      { label: 'Leave it another year', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'pocket-money', stage: 'family', category: 'money',
    text: 'The children want more than you are comfortable giving.',
    options: [
      { label: 'Say yes, work it out', style: 'generous', effects: { money: -1, closeness: 1 } },
      { label: 'Say no, explain why', style: 'direct', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'date-night', stage: 'family', category: 'play',
    text: 'A babysitter is booked, and the restaurant is waiting.',
    options: [
      { label: 'Go out, leave the house', style: 'playful', effects: { money: -1, closeness: 2, energy: -1 } },
      { label: 'Order in, stay in', style: 'soft', effects: { energy: 1, closeness: 1 } },
    ],
  },
  {
    id: 'hand-me-down', stage: 'family', category: 'family',
    text: 'The old room is still full of things nobody wants to throw away.',
    options: [
      { label: 'Clear it this weekend', style: 'practical', effects: { energy: -1, money: 1 } },
      { label: 'Leave it, it is theirs', style: 'soft', effects: { closeness: 1, friction: 1 } },
    ],
  },
  {
    id: 'recipe-book', stage: 'family', category: 'play',
    text: 'The children want the cake you made when they were small.',
    options: [
      { label: 'Bake it together', style: 'playful', effects: { energy: -1, closeness: 1 } },
      { label: 'Buy one, save the time', style: 'practical', effects: { energy: 1, friction: 1 } },
    ],
  },

  // ---------------------------------------------------------------- midlife (50s)
  {
    id: 'career-ends', stage: 'midlife', category: 'work',
    text: 'The job ends on a Tuesday, and there is no one to tell but each other.',
    options: [
      { label: 'Take the money, find what is next', style: 'direct', effects: { money: -1, energy: 2, friction: 1 } },
      { label: 'Fight to keep it', style: 'practical', effects: { money: 1, energy: -2, closeness: -1 } },
    ],
  },
  {
    id: 'repair-after', stage: 'midlife', category: 'time',
    text: 'The row is over, and something between you still needs fixing.',
    options: [
      { label: 'Say it out loud', style: 'direct', effects: { closeness: 1, friction: -1 } },
      { label: 'Let it be for now', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'empty-nest-first', stage: 'midlife', category: 'family',
    text: 'The children have left, and the house is quiet in a new way.',
    options: [
      { label: 'Use the rooms, go somewhere', style: 'playful', effects: { money: -1, closeness: 1, energy: -1 } },
      { label: 'Keep everything as it was', style: 'guarded', effects: { friction: 1, energy: 1 } },
    ],
  },
  {
    id: 'kitchen-table', stage: 'midlife', category: 'money',
    text: 'The bills arrive together, and the conversation is harder than the total.',
    options: [
      { label: 'Add it up together', style: 'practical', effects: { money: 1, friction: 1 } },
      { label: 'Not tonight', style: 'guarded', effects: { friction: 2 } },
    ],
  },
  {
    id: 'reunion', stage: 'midlife', category: 'play',
    text: 'An old friend is in town for one night, and you both remember them differently.',
    options: [
      { label: 'Meet for a drink', style: 'playful', effects: { energy: -1, closeness: 1 } },
      { label: 'Send your regrets', style: 'guarded', effects: { energy: 1 } },
    ],
  },
  {
    id: 'garden-fence', stage: 'midlife', category: 'home',
    text: 'The fence is falling down, and the neighbours have not mentioned it.',
    options: [
      { label: 'Fix it this weekend', style: 'practical', effects: { money: -1, energy: -1 } },
      { label: 'Let it lean', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'parent-call', stage: 'midlife', category: 'family',
    text: 'A call in the evening: a parent is not well, and nobody said what happens next.',
    options: [
      { label: 'Go and stay with them', style: 'generous', effects: { energy: -2, closeness: 1, money: -1 } },
      { label: 'Arrange help from here', style: 'practical', effects: { money: -1, energy: 1, friction: 1 } },
    ],
  },
  {
    id: 'health-watch', stage: 'midlife', category: 'health',
    text: 'A routine scan, and the doctor wants to talk in person.',
    options: [
      { label: 'Change the habits together', style: 'direct', effects: { energy: 1, closeness: 1, money: -1 } },
      { label: 'Wait for the next scan', style: 'guarded', effects: { friction: 1, energy: -1 } },
    ],
  },

  // ---------------------------------------------------------------- later (60+)
  {
    id: 'parents-funeral', stage: 'later', category: 'family',
    text: 'A parent dies, and there is a funeral to arrange between you.',
    options: [
      { label: 'Do it together, properly', style: 'generous', effects: { energy: -2, closeness: 1, money: -1 } },
      { label: 'Divide the tasks, keep going', style: 'practical', effects: { energy: -1, friction: 1 } },
    ],
  },
  {
    id: 'health-turn', stage: 'later', category: 'health',
    text: 'A check-up, and the doctor uses a word you have not heard before.',
    options: [
      { label: 'Change it together', style: 'direct', effects: { energy: 1, closeness: 1, money: -1 } },
      { label: 'Watch and wait', style: 'guarded', effects: { energy: -1, friction: 1 } },
    ],
  },
  {
    id: 'grandchild-birth', stage: 'later', category: 'family',
    text: 'A grandchild is born, and they want you to be part of their weeks.',
    options: [
      { label: 'Say yes to every visit', style: 'generous', effects: { energy: -2, closeness: 2 } },
      { label: 'Offer what you can manage', style: 'practical', effects: { energy: 1, closeness: 1 } },
    ],
  },
  {
    id: 'quiet-tuesday-later', stage: 'later', category: 'time',
    text: 'A Tuesday with no one needing you, and the whole day stretches ahead.',
    options: [
      { label: 'Go somewhere you have not been', style: 'playful', effects: { money: -1, closeness: 1, energy: -1 } },
      { label: 'Sit in the garden, read', style: 'soft', effects: { energy: 1, closeness: 1 } },
    ],
  },
  {
    id: 'photo-albums', stage: 'later', category: 'home',
    text: 'Forty years of photographs, and no one has sorted them.',
    options: [
      { label: 'Sort them this year', style: 'practical', effects: { energy: -1, closeness: 1 } },
      { label: 'Leave them in the boxes', style: 'guarded', effects: { friction: 1 } },
    ],
  },
  {
    id: 'walk-together', stage: 'later', category: 'play',
    text: 'The doctor said walk every day, and you have not kept to it.',
    options: [
      { label: 'Walk together every morning', style: 'direct', effects: { energy: 1, closeness: 1 } },
      { label: 'Walk when you remember', style: 'practical', effects: { energy: 1 } },
    ],
  },
  {
    id: 'letters-to-kids', stage: 'later', category: 'time',
    text: 'Something you want to write down before you forget it.',
    options: [
      { label: 'Write it now', style: 'direct', effects: { energy: -1, closeness: 1 } },
      { label: 'Say it when it matters', style: 'soft', effects: { friction: 1 } },
    ],
  },
  {
    id: 'the-gift', stage: 'later', category: 'money',
    text: 'The grandchildren want something expensive, and the savings are finite.',
    options: [
      { label: 'Give them what they ask', style: 'generous', effects: { money: -1, closeness: 1 } },
      { label: 'Say what you can afford', style: 'practical', effects: { money: 1, friction: 1 } },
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
  { id: 'savings', text: 'Finish the life with money to spare.', kind: 'resource', resource: 'money', min: 7 },
  { id: 'rest', text: 'Finish the life with energy to spare.', kind: 'resource', resource: 'energy', min: 6 },
  { id: 'warmth', text: 'Finish the life close to each other.', kind: 'resource', resource: 'closeness', min: 8 },
  { id: 'calm', text: 'Finish the life with little friction between you.', kind: 'resource', resource: 'friction', min: 3 },
  { id: 'family', text: 'Agree about family more than once.', kind: 'align', category: 'family', min: 2 },
  { id: 'house', text: 'Agree about the home more than once.', kind: 'align', category: 'home', min: 2 },
  { id: 'play', text: 'Agree about play more than once.', kind: 'align', category: 'play', min: 2 },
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

export function dealObjectives(seed = 0, carry: Category[] = []): { a: Objective; b: Objective } {
  const pair = TENSE[Math.abs(Math.floor(seed)) % TENSE.length];
  const find = (id: string) => OBJECTIVES.find((o) => o.id === id)!;
  // FEASIBILITY: an align objective needs its category to actually be dealt
  // at least `min` times this life. The deterministic deal left family/home/
  // play short on 30/35/40% of seeds (0-6999) — a secret objective that was
  // impossible before the first chapter, through no choice of the pair. An
  // infeasible align objective is swapped for a resource objective not
  // already in the pair; the tense pairing and the feasible aligns stand.
  const dealt = new Map<Category, number>();
  for (let ch = 0; ch < AGES.length; ch++) {
    const cat = eventFor(ch, seed, carry).category;
    dealt.set(cat, (dealt.get(cat) ?? 0) + 1);
  }
  const feasible = (o: Objective) => o.kind !== 'align' || !o.category || (dealt.get(o.category) ?? 0) >= o.min;
  const used = new Set<string>();
  const resolve = (id: string): Objective => {
    const o = find(id);
    if (feasible(o) && !used.has(o.id)) {
      used.add(o.id);
      return o;
    }
    for (const fallbackId of ['warmth', 'savings', 'rest', 'calm']) {
      if (!used.has(fallbackId)) {
        used.add(fallbackId);
        return find(fallbackId);
      }
    }
    used.add(o.id);
    return o;
  };
  return { a: resolve(pair[0]), b: resolve(pair[1]) };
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
  /** the categories this life was dealt harder because earlier lives split on them */
  carriedIn: Category[];
  /** a chapter that arrives because a resource ran out, not because you picked it */
  forcedNext: 'burnout' | 'broke' | null;
  /** the CURRENT chapter arrived forced (overflow: nextChapter cleared
   *  forcedNext on entry, so the decide-phase forced banner could never
   *  show — the chapter arrived with no explanation on screen) */
  forcedCurrent?: 'burnout' | 'broke' | null;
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
    carriedIn: [],
    ending: null,
    epilogue: null,
  };
}

/** The chapter's event. Deterministic per stage + seed, so a life is repeatable. */
const CAT_LABEL: Record<Category, string> = {
  money: 'money',
  family: 'family',
  work: 'work',
  home: 'the home',
  time: 'time',
  play: 'play',
  health: 'health',
};

/**
 * BETWEEN LIVES: what one life leaves for the next (D1, answered by muse 2026-11-30).
 *
 * A COUNTS table, never the choice. The app may remember that this pair split on money four times; it may not
 * remember WHICH way either of them went, because that is a position they might have changed their mind about
 * and it would follow them into the next life. Counts are inspectable and clearable in one tap; positions are
 * not ours to keep.
 */
export type Carry = Partial<Record<Category, number>>;

export const CARRY_CATEGORIES: readonly Category[] = [
  'money', 'family', 'work', 'home', 'time', 'play', 'health',
];
/** A lifetime of splits per category is bounded; imports claiming more are junk. */
export const CARRY_COUNT_CAP = 10000;

/**
 * Overflow: the carry table was trusted as parsed. An imported/hand-edited
 * `{"money":"3"}` string-concatenated in mergeCarry ("3"+1 = "31"), a bogus
 * category rendered "split on undefined" in carryLine, and null/array
 * shapes rode through. Only known categories with finite, non-negative
 * integer counts survive; everything else is dropped, never coerced.
 */
export function sanitizeCarry(raw: unknown): Carry {
  const out: Carry = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const cat of CARRY_CATEGORIES) {
    const n = (raw as Record<string, unknown>)[cat];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
      out[cat] = Math.min(CARRY_COUNT_CAP, Math.floor(n));
    }
  }
  return out;
}

/** The categories a finished life split on, counted. This is the whole record. */
export function carryFrom(decisions: Decision[]): Carry {
  const out: Carry = {};
  for (const d of decisions) {
    if (d.outcome !== 'split') continue;
    out[d.category] = (out[d.category] ?? 0) + 1;
  }
  return out;
}

/** Add one life's counts to the table. Pure: returns a new table. */
export function mergeCarry(prev: Carry, next: Carry): Carry {
  const out: Carry = sanitizeCarry(prev);
  for (const [cat, n] of Object.entries(sanitizeCarry(next)) as Array<[Category, number]>) {
    out[cat] = Math.min(CARRY_COUNT_CAP, (out[cat] ?? 0) + n);
  }
  return out;
}

/** The categories that come back harder: split at least this many times across the lives recorded. */
export function carriedCategories(carry: Carry, min = 2): Category[] {
  return (Object.entries(sanitizeCarry(carry)) as Array<[Category, number]>)
    .filter(([, n]) => n >= min)
    .sort((a, b) => b[1] - a[1])
    .map(([cat]) => cat);
}

/** What the couple is shown before a new life: a sentence, and the option to wipe it. */
export function carryLine(carry: Carry, min = 2): string | null {
  const carried = carriedCategories(carry, min);
  if (!carried.length) return null;
  const names = carried.map((c) => CAT_LABEL[c]);
  return names.length === 1
    ? `You have split on ${names[0]} before. This life will bring it back.`
    : `You have split on ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} before. This life will bring them back.`;
}

/** The next chapter's event, including a forced one if a resource bottomed out. */
export function eventForState(state: LifeState, seed = 0): LifeEvent {
  if (state.forcedNext) return FORCED[state.forcedNext];
  return eventFor(state.chapter, seed, state.carriedIn);
}

export function eventFor(chapter: number, seed = 0, carry: Category[] = []): LifeEvent {
  const age = AGES[Math.min(chapter, AGES.length - 1)];
  const stage = stageOf(age);
  const stagePool = EVENTS.filter((e) => e.stage === stage);
  if (!stagePool.length) return EVENTS[EVENTS.length - 1];
  // A carried category is doubled in the pool, so it comes up about twice as often without ever being forced.
  // Nothing is guaranteed — the life still deals what it deals, which is what keeps the exposure honest.
  const pool = stagePool.flatMap((e) => (carry.includes(e.category) ? [e, e] : [e]));
  return pool[(chapter * 3 + seed) % pool.length];
}

export function beginLife(seed = 0, carry: Carry = {}): LifeState {
  const carriedIn = carriedCategories(carry);
  // objectives are dealt against the carry-weighted deal this life will
  // actually see, so the feasibility swap above prices the real deck
  const base = { ...initLife(seed), carriedIn, objectives: dealObjectives(seed, carriedIn) };
  return { ...base, phase: 'decide', current: eventForState(base, seed) };
}

export type LifePlayer = 'a' | 'b';

/**
 * Who chooses first this chapter. It alternates, so neither partner is permanently the
 * anchor the other reacts to — and, with the surface veiling between picks, neither
 * choice is visible until both are locked in. Aligned/split data is only honest if the
 * second chooser could not see (and copy, or deliberately oppose) the first pick.
 */
export function firstChooser(chapter: number): LifePlayer {
  return chapter % 2 === 0 ? 'a' : 'b';
}

/** Whose private pick is due now, or null once both are in. */
export function chooserFor(state: LifeState): LifePlayer | null {
  const first = firstChooser(state.chapter);
  const second: LifePlayer = first === 'a' ? 'b' : 'a';
  if (state.taps[first] === null) return first;
  if (state.taps[second] === null) return second;
  return null;
}

export function tapLife(state: LifeState, player: LifePlayer, option: 0 | 1): LifeState {
  if (state.phase !== 'decide' || !state.current) return state;
  // Sequential and private: only the due chooser may tap, once. The other partner's
  // hand is not merely hidden by the surface — the reducer refuses their tap outright.
  if (chooserFor(state) !== player) return state;
  return { ...state, taps: { ...state.taps, [player]: option } };
}

/**
 * Close the chapter. Aligned choices land whole and pull the pair together; a split lands both
 * consequences at half weight and adds friction; silence costs more than disagreeing, because a life
 * where nobody decides is a life that happens to you.
 */
/**
 * The mortality roll for one age: a strong hash of (seed, age), so each
 * age's hazard is INDEPENDENT. The old roll — (seed*C + age*40503) % 1000 —
 * moved by a near-constant step per age, so the four hazards were perfectly
 * nested: cumulative death was 24% (just the final risk) instead of the
 * independent 1-(0.94*0.88*0.82*0.76) = 48%, and surviving to 78 made death
 * at 84 a near-certainty for whole seed classes. Splitmix32 finaliser.
 */
/**
 * The hazard of the story ending on entering `age` (fix300 #27). The old
 * curve — (age-60)/100 at 66/72/78/84 — compounded to a 48.5% cumulative
 * death rate, capping the together ending at ~52% however well the life was
 * lived: a coin flip wearing a J-curve. The base hazard is halved and
 * scaled by care: a life that arrives old with energy and closeness to
 * spare is likelier to keep going than one that arrives spent. Perfect
 * care survives the four rolls ~90% of the time; arriving empty is back
 * near the old curve. Still a curve, still can end — no longer the ceiling.
 */
export function mortalityRisk(age: number, res: Record<Resource, number>): number {
  if (age < 66) return 0;
  const base = (age - 62) / 200; // 0.02 at 66 -> 0.11 at 84
  const care = Math.max(0.3, Math.min(1.6, 1.5 - res.energy * 0.07 - res.closeness * 0.05));
  return base * care;
}

export function mortalityRoll(seed: number, age: number): number {
  let h = (Math.floor(seed) * 2654435761 + Math.floor(age) * 40503) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

export function resolveChapter(state: LifeState, seed = 0): LifeState {
  if (state.phase !== 'decide' || !state.current) return state;
  const ev = state.current;
  const { a, b } = state.taps;
  // A chapter closes on both choices, or on neither (silence). One locked-in pick
  // must never be resolved around — that would reveal it while discarding it.
  if ((a === null) !== (b === null)) return state;
  const res = { ...state.resources };
  // ENTROPY: closeness drifts down by one every chapter. Relationships are maintenance, not a ratchet —
  // without this, agreeing twice pins closeness at 10 for the rest of the life and stops meaning anything.
  res.closeness -= 1;
  // RECOVERY (fix300 #27): years pass between chapters — sleep and income
  // refill energy and money by one. Without it both only ever drained, and
  // a forced burnout/broke chapter arrived in 1881/2000 content-reading
  // lives: not a consequence of neglect, just arithmetic. Forced chapters
  // now mean the pair really spent themselves.
  res.energy += 1;
  res.money += 1;
  let outcome: Decision['outcome'];
  let line: string;

  if (a !== null && b !== null && a === b) {
    outcome = 'aligned';
    const o = ev.options[a];
    for (const r of RESOURCES) res[r] += o.effects[r] ?? 0;
    // ANTI-CONVENTION: aligning as the next step of a repeated short cycle of
    // sides (always-first, alternating 0,1,0,1, 0,0,1,1, ...) is habit, not
    // closeness — no closeness bonus, and friction rises instead of falling.
    // Always-first and blind alternation both used to end together on
    // effectively every seed: a life nobody actually chose. The window is the
    // every aligned chapter this life, NOT just the current run: a split or
    // silence used to break the window, so alternating aligned sides with a
    // split inserted every second/third chapter reset the detector forever
    // and a blind metronome ended apart 0/300 seeds (together/story-end at
    // the same ceiling as reading the content). A cycle must confirm itself
    // (period 1 at once, periods 2-4 after three matching steps — a life is
    // long, so a cycle must really establish itself) before it is priced,
    // so varied reads keep paying.
    const alignedSides: Array<0 | 1> = [];
    for (const d of state.decisions) {
      if (d.outcome === 'aligned' && d.a !== null) alignedSides.push(d.a);
    }
    const seq = [...alignedSides, a];
    let habit = false;
    for (const [period, confirm] of [[1, 1], [2, 3], [3, 3], [4, 3]] as const) {
      if (seq.length - confirm - period < 0) continue;
      let confirmed = true;
      for (let i = 0; i < confirm; i++) {
        if (seq[seq.length - 1 - i] !== seq[seq.length - 1 - i - period]) confirmed = false;
      }
      if (confirmed) habit = true;
    }
    if (habit) {
      res.friction += 1;
    } else {
      res.closeness += 1;
      res.friction -= 1;
    }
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
  // J-curve: no risk before 66, then rising, scaled by care (mortalityRisk).
  // No roll after the FINAL chapter: completing the life at 84 is the
  // together ending, not one more coin flip against it.
  if (nextAge >= 66 && nextChapter < AGES.length) {
    const risk = mortalityRisk(nextAge, res);
    const roll = mortalityRoll(seed, nextAge);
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
  return {
    ...state,
    phase: 'decide',
    current: eventForState(state, seed),
    forcedCurrent: state.forcedNext,
    forcedNext: null,
  };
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
  // The ledger stays hidden: a resource state is said in words, never as a number.
  if (state.resources.friction >= 8) exposures.push('You ended with friction still between you.');
  else if (state.resources.closeness >= 8) exposures.push('You ended close — the kind that had to be kept up.');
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
