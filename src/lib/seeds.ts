/**
 * Seeds — the night's two-sided authorship.
 *
 * Before a night starts, each partner privately writes ONE wish and ONE boundary.
 * During the night the wish arrives as an ordinary-looking card that does not say
 * who wrote it. At the finale the app names the author.
 *
 * PRIVACY CONTRACT (the whole mechanic depends on it):
 * - A seed's text is never rendered outside its own card, and never to the partner
 *   while they are still typing theirs (the entry flow is one holder at a time).
 * - The dealt card carries no author badge. If it did, the reveal at the end would
 *   be a formality instead of the point.
 * - Seeds are device-local, like the rest of Ember (no backend, nothing leaves).
 */

import { noteStorageWrite } from './storage-health.ts';
import { ADULT_GATE, type Card, type HeatLevel } from './schema.ts';

export interface Seed {
  /** who wrote it */
  who: 'a' | 'b';
  /** what they want more of — arriving as the partner's card */
  wish: string;
  /** free-text note — NEVER a filter; only boundaryTags are enforced */
  boundary: string;
  /** structured strike-out tags (BOUNDARY_TAGS) — these ARE enforced via night strikeOut */
  boundaryTags?: string[];
  /** card number it was dealt at (1-based), set when it arrives */
  at?: number;
  /** the card id it became, so a resumed night can rebuild it */
  cardId?: string;
}

/** Pre-night storage: planted but not yet carried into a night. Separate from the
 *  night so planting and playing can be different sittings without leaking. */
const KEY = 'ember.seeds';

/** The 16-tag limits taxonomy (docs/content-tags.md), same set GoRow offers.
 *  Only these structured tags can be enforced; free text cannot filter cards. */
export const BOUNDARY_TAGS = [
  'toys', 'hands-mouth-only', 'penetration', 'oral', 'anal',
  'power-play', 'watched', 'watching', 'blindfold', 'restraint',
  'underwear-on', 'photos-video', 'outside-bedroom',
  'dirty-talk', 'role-play', 'teasing-denial',
] as const;
const BOUNDARY_TAG_SET = new Set<string>(BOUNDARY_TAGS);

export function sanitizeBoundaryTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((t): t is string => typeof t === 'string' && BOUNDARY_TAG_SET.has(t)))];
}

/** One untrusted seed -> clean Seed or null. Shared by loadSeeds + night sanitizer. */
export function sanitizeSeed(s: unknown): Seed | null {
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  if ((o.who !== 'a' && o.who !== 'b') || typeof o.wish !== 'string' || !o.wish.trim()) return null;
  const tags = sanitizeBoundaryTags(o.boundaryTags);
  const seed: Seed = {
    who: o.who,
    wish: o.wish.trim().slice(0, 180),
    boundary: typeof o.boundary === 'string' ? o.boundary.trim().slice(0, 180) : '',
    ...(tags.length ? { boundaryTags: tags } : {}),
  };
  if (typeof o.at === 'number' && Number.isFinite(o.at) && o.at > 0) seed.at = Math.floor(o.at);
  if (typeof o.cardId === 'string' && o.cardId) seed.cardId = o.cardId.slice(0, 80);
  return seed;
}

export function sanitizeSeeds(v: unknown): Seed[] {
  if (!Array.isArray(v)) return [];
  const out: Seed[] = [];
  for (const raw of v) {
    const seed = sanitizeSeed(raw);
    if (seed && !out.some((x) => x.who === seed.who)) out.push(seed);
    if (out.length === 2) break;
  }
  return out;
}

/** Union of enforced boundary tags across seeds — feeds night strikeOut. */
export function seedBoundaryTags(seeds: Seed[] | undefined): string[] {
  return [...new Set((seeds ?? []).flatMap((s) => sanitizeBoundaryTags(s.boundaryTags)))];
}

export function loadSeeds(): Seed[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return sanitizeSeeds(arr);
  } catch {
    return []; // loadSeeds JSON parse fallback: garbage yields empty seed list
  }
}

export function saveSeeds(seeds: Seed[]) {
  try {
    if (seeds.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(seeds));
    noteStorageWrite(true, KEY);
  } catch {
    // private mode — seeds are a nicety, never a blocker, but the failure
    // still belongs on the storage-health surface (top50-v2 #13 slice)
    noteStorageWrite(false, KEY);
  }
}

export function clearSeeds() {
  try { localStorage.removeItem(KEY); noteStorageWrite(true, KEY); } catch { noteStorageWrite(false, KEY); }
}

/** Card numbers where a seed arrives: early enough to shape the night, late enough
 *  that the couple has warmed up first. Two seeds, two moments, never adjacent. */
export const SEED_AT = [3, 7];

/**
 * Seeds due (or overdue) for the card about to be dealt, in planting order.
 * A seed whose slot was skipped — because dealing it then would have broken
 * a draw constraint or landed it on its own author (reducer's dealability
 * check, #7) — stays due on later cards instead of being lost: the slot is
 * the earliest it may arrive, not the only card it may arrive on. The second
 * seed's slot is SEED_AT[1] even if the first arrived late.
 */
export function dueSeeds(seeds: Seed[] | undefined, nextCardNumber: number): Seed[] {
  if (!seeds) return [];
  const planted = seeds.filter((s) => s.at).length;
  const out: Seed[] = [];
  let unplanted = 0;
  for (const s of seeds) {
    if (s.at) continue;
    const due = SEED_AT[Math.min(planted + unplanted, SEED_AT.length - 1)];
    unplanted++;
    if (nextCardNumber >= due) out.push(s);
  }
  return out;
}

/** The first seed due for the card about to be dealt, if any. */
export function dueSeed(seeds: Seed[] | undefined, nextCardNumber: number): Seed | undefined {
  return dueSeeds(seeds, nextCardNumber)[0];
}

/**
 * Conservative keyword read of a wish against tonight's strike-out tags (#7):
 * a seed card carries no tags of its own, so without this a wish naming a
 * struck act dealt straight past the boundary the couple set. Only clear
 * mentions match — this defers the seed, it never edits the wish.
 */
const STRIKE_KEYWORDS: Record<string, RegExp> = {
  toys: /\b(toys?|vibrators?|dildos?|wands?|plugs?|bullets?|massagers?)\b/i,
  // hands-mouth-only is a restriction, not an act: a wish struck by it is one
  // naming anything BEYOND hands/mouth (penetration, anal, toys, restraint).
  'hands-mouth-only': /\b(fuck\w*|penetrat\w*|inside (you|me)|pegging|anal|toys?|vibrators?|dildos?|plugs?|pin (me|you) down|tied? (up|down)|cuffs?|rope)\b/i,
  penetration: /\b(penetrat\w*|inside (you|me)|fuck\w*|pegging|ride (me|you)|thrust\w*|fill (me|you))\b/i,
  oral: /\b(oral|blow ?job|lick\w*|suck\w*|go down on (me|you)|eat (me|you) out|give (me|you) head|mouth on|taste (me|you))\b/i,
  anal: /\b(anal|butt|ass|pegging|back door)\b/i,
  'power-play': /\b(power[- ]play|dominant|submissive|obey|commands?|boss (me|you) around|pin (me|you) down|hold (me|you) down|control (me|you)|brat|beg\w*)\b/i,
  watched: /\b(watched|watch (me|us)|watching us|audience|someone watching|in front of|strangers?)\b/i,
  watching: /\b(watching|watch you|let me watch|strip for me)\b/i,
  blindfold: /\b(blindfold\w*|eyes covered|can'?t see)\b/i,
  restraint: /\b(restrain\w*|tied? (up|down)|tie (me|you)|cuffs?|rope|pin (me|you) down|hold (me|you) down|bound)\b/i,
  // underwear-on is a restriction: struck wishes are ones naming nudity or
  // undressing past it.
  'underwear-on': /\b(naked|nude|strip\w*|undress\w*|take (it|them|my clothes|your clothes) off|clothes off|underwear off|topless|bare)\b/i,
  'photos-video': /\b(photos?|videos?|camera|film\w*|record (us|me|you)|tape (us|me|you))\b/i,
  'outside-bedroom': /\b(outside|public|kitchen|shower|couch|sofa|living room|bathroom|dining|balcony|in the car|at a bar|on the table)\b/i,
  'dirty-talk': /\b(dirty talk|talk dirty|talk filthy|filthy talk|whisper filthy)\b/i,
  'role-play': /\b(role[- ]?play\w*|pretend|strangers? at a bar)\b/i,
  'teasing-denial': /\b(teas\w*|denial|edg\w*|don'?t let me finish|make me (beg|wait)|orgasm control|ruin\w*)\b/i,
};
export function seedStruck(seed: Seed, strikeOut: string[] | undefined): boolean {
  if (!strikeOut?.length) return false;
  return strikeOut.some((tag) => STRIKE_KEYWORDS[tag]?.test(seed.wish));
}

/**
 * fix300 #4: a wish is unrated free text, but the card it becomes is dealt
 * under tonight's ceiling and consent like any other card. Rating it a
 * fixed level 2 dealt an explicit wish into a ceiling-2, no-consent night.
 * Conservative keyword rating: explicit acts rate 6, adult-implied wishes
 * (recording, strangers, nudity, filthy talk) rate ADULT_GATE, everything
 * else stays the gentle level 2. Location alone ("dancing in the kitchen")
 * is not explicit — outside-bedroom strike-outs still catch it above.
 */
const EXPLICIT_WISH = /\b(fuck\w*|cock|pussy|dick|clit|cum\w*|orgasm\w*|penetrat\w*|inside (you|me)|pegging|anal|oral|blow ?job|go down on (me|you)|eat (me|you) out|suck\w*|lick\w*|vibrators?|dildos?|toys?|plugs?|pin (me|you) down|tie (me|you)|tied? (up|down)|don'?t let me finish|ride (me|you))\b/i;
const ADULT_WISH = /\b(record (us|me|you)|film (us|me|you)|photos?|videos?|camera|strangers?|boss (me|you) around|talk filthy|dirty talk|talk dirty|naked|nude|strip\w*|undress\w*|watch (me|us)|blindfold\w*|cuffs?|rope|restrain\w*|teas\w*|edg\w*|role[- ]?play\w*|pretend|dominant|submissive|obey)\b/i;
export function wishLevel(seed: Seed): HeatLevel {
  if (EXPLICIT_WISH.test(seed.wish)) return 6;
  if (ADULT_WISH.test(seed.wish)) return ADULT_GATE;
  return 2;
}

/** A planted wish that needs the adult opt-in before it may deal tonight. */
export function seedNeedsConsent(seed: Seed): boolean {
  return wishLevel(seed) >= ADULT_GATE;
}

/**
 * The card a seed becomes.
 *
 * The text deliberately does NOT name the author — that is the reveal. It does say
 * "somebody wrote this before you sat down", because pretending it is an ordinary
 * card would be a lie the couple could feel, and mystery is the better game.
 */
export function seedToCard(seed: Seed, cardNumber: number): Card {
  const who = seed.who;
  // fix200 #69: the id carries a hash of the wish. The old deterministic
  // seed-<who>-<slot> id meant retiring one seed card retired every future
  // wish that landed in the same slot, forever.
  let hash = 0;
  for (let i = 0; i < seed.wish.length; i++) hash = ((hash * 31) + seed.wish.charCodeAt(i)) >>> 0;
  return {
    id: `seed-${who}-${cardNumber}-${hash.toString(36)}`,
    deck: 'custom',
    type: 'truth',
    // fix300 #4: rated from the wish text, so ceiling + consent bind it.
    level: wishLevel(seed),
    text: `Somebody wrote this before you sat down. Say it out loud, word for word: “${seed.wish}” Then tell them what it stirs.`,
    soften: 'Say it smaller — one sentence, no detail, no explaining.',
  } as Card;
}

/** Rebuild a dealt seed card on resume (the card is not in any deck). */
export function seedCardById(id: string | null, seeds: Seed[] | undefined): Card | null {
  if (!id || !seeds) return null;
  const seed = seeds.find((s) => s.cardId === id
    || (s.at !== undefined && (seedToCard(s, s.at).id === id || `seed-${s.who}-${s.at}` === id)));
  if (!seed) return null;
  return seedToCard(seed, seed.at ?? 0);
}

/** Attribution line for the finale. */
export function plantedLine(seed: Seed, names: { a: string; b: string }): string {
  return seed.who === 'a' ? (names.a || 'They') : (names.b || 'They');
}
