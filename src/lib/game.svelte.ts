import type { Card, Deck, DeckId } from './schema';
export type { DeckId } from './schema';
import { ADULT_GATE, clampLevel, NEGOTIATION_GATE, type HeatLevel } from './schema';
import { writable } from 'svelte/store';
import { loadThemes } from './themes.ts';
import { sanitizeSeeds, sanitizeBoundaryTags } from './seeds.ts';
import { paceCap } from './pacing.ts';

/**
 * D1 theme weighting (top50-v2 #35): cards whose category the couple has
 * mostly AGREED on in Cascade runs draw more often. Weight = 1 + up to 2×
 * agree-share (agreed/(split+agreed)), so a fully-agreed category deals at
 * 3× base rate, a split-heavy one at ~1×. NEVER below 1 — weighting nudges,
 * it never excludes (exclusion is strike-out's job). Pure function of the
 * counts-only theme record; categories are the six Cascade middle-six, so
 * decks whose cards carry no category are unweighted by construction.
 */
export function themeWeight(c: Card, record: ReturnType<typeof loadThemes>): number {
  const cat = (c as { category?: string }).category;
  if (!cat) return 1;
  const counts = record[cat as keyof typeof record];
  if (!counts) return 1;
  const total = counts.split + counts.agreed;
  // Non-finite counts (Infinity split/agreed) used to NaN the weight and
  // pin the draw pool to its last card (100-bug #93) — unweighted instead.
  if (!Number.isFinite(total) || !Number.isFinite(counts.agreed) || total <= 0) return 1;
  return 1 + 2 * (counts.agreed / total);
}

/** Default heat ceiling for a night (10-level scale). See draw()'s HEAT CEILING comment. */
export const DEFAULT_HEAT_CEILING: HeatLevel = 6;

export type Mode = 'chill' | 'heat' | 'mixup' | 'all' | 'inferno' | 'extreme' | 'mindfuck';
export type Love = 'words' | 'time' | 'touch' | 'service' | 'gifts';

export const MODES: { id: Mode; name: string; blurb: string; bomb?: boolean }[] = [
  { id: 'chill', name: 'Chill', blurb: 'levels 1-3 · easy, warm talk' },
  { id: 'mixup', name: 'Mixup', blurb: 'levels 1-6 · gentle to bold' },
  { id: 'heat', name: 'Heat', blurb: 'levels 3-6 · turn it up' },
  // Fred 2026-12-30: "We don't even have an all cards deck." Every deck on the
  // table; the heat slider + pacing climb decide how far the night goes.
  { id: 'all', name: 'All Cards', blurb: 'every deck · levels 1-10' },
  { id: 'inferno', name: 'Inferno', blurb: 'levels 4-9 · bomb-heavy', bomb: true },
  // OWNER RULING 2026-11-27 (board 1794520594375): the 600-card extreme deck gets its own vibe, not a
  // fold into Inferno or Mixup. The blurb states the real constraint, because every card is level 7-10:
  // it is the deck's honest description, and Setup lifts the ceiling to 8 when this is selected so the
  // tile never opens to zero cards at the default ceiling of 6. (Fred GO 2026-12-15 #8499 superseded the
  // original 7-lift: staged art exists only at levels 8-10, so ceiling 7 dealt zero-art Extreme nights.)
  { id: 'extreme', name: 'Extreme', blurb: 'levels 7-10 only', bomb: true },
  // MINDFUCK WIRING 2026-12-04 (kick 8 item 1, Fred's 5678 ruling "its own 260-char cap" + 5725's
  // correction: the 400 are their OWN deck, not an inferno expansion). Mirrors the extreme pattern:
  // own vibe, bomb flag, honest blurb (every card is heat 8-10, so Setup lifts the ceiling to 8).
  { id: 'mindfuck', name: 'Mindfuck', blurb: 'levels 8-10 only', bomb: true },
];

export const ALL_DECKS: DeckId[] = ['spark', 'closer', 'slowburn', 'afterdark', 'curious', 'inferno', 'extreme', 'mindfuck'];

/**
 * The decks that belong to a vibe. ONE place, because the setup screen's vibe pills
 * and the wheel's "Switch Decks" move must agree on what a vibe means.
 */
export function decksForMode(m: Mode): DeckId[] {
  // ONE AUTHORITY (measured 2026-11-28): this used to re-derive the mapping from ALL_DECKS.filter(...),
  // so any deck added to ALL_DECKS leaked into heat and mixup here while Setup's decksFor() — the map the
  // screen shows — said otherwise. Setup promised one set of cards and the night drew another, silently.
  // Delegating makes that divergence impossible; every existing vibe maps identically.
  return decksFor(m);
}

// Lazy deck registry (bundle slice B, 2026-12-11): deck JSON is ~1.08MB raw and
// dominated the first-paint chunk. Decks now load on demand (one Vite chunk per
// deck); draw() stays synchronous over LOADED decks — every night-opening entry
// preloads its mode's decks first (see loadDecksForMode call sites in App).
// DECK_META carries the two facts consumers need pre-load (name, adult gating);
// keep in sync with content/decks/*.json (lint-decks validates ids).
export const DECK_META: Record<Exclude<DeckId, 'custom'>, { name: string; adult: boolean; cards: number }> = {
  spark: { name: 'Spark', adult: false, cards: 100 },
  closer: { name: 'Closer', adult: false, cards: 100 },
  // fix200 #1: content/decks/slowburn.json is adult:true; DECK_META said false, so
  // Setup/Browse dealt/browsed it with no mutual-consent gate. Meta follows content
  // (consent-gated is the safe direction; lint-decks now pins adult sync too).
  slowburn: { name: 'Slow Burn', adult: true, cards: 100 },
  afterdark: { name: 'After Dark', adult: true, cards: 150 },
  curious: { name: 'Curious', adult: true, cards: 150 },
  inferno: { name: 'Inferno', adult: true, cards: 200 },
  extreme: { name: 'Extreme', adult: true, cards: 620 },
  mindfuck: { name: 'Mindfuck', adult: true, cards: 400 },
};

export const DECKS: Partial<Record<DeckId, Deck>> = {};

// Reactive registry (#24, 2026-12-15): DECKS above is the plain mirror draw()
// reads synchronously; decksStore is the reactive source components subscribe
// to ($decksStore). loadDeck publishes to BOTH, so deriveds key off the store
// natively — replacing the hand-bumped decksLoaded/version/decksReady proxy
// counters Setup/HeatMatrix/Browse used to maintain. A svelte/store (not
// $state) because game.test.mjs bundles this module with esbuild and $state
// has no runtime there (same lesson as storageHealth).
export const decksStore = writable<Partial<Record<DeckId, Deck>>>({});

const DECK_LOADERS: Record<Exclude<DeckId, 'custom'>, () => Promise<{ default: Deck }>> = {
  spark: () => import('../../content/decks/spark.json') as Promise<{ default: Deck }>,
  closer: () => import('../../content/decks/closer.json') as Promise<{ default: Deck }>,
  slowburn: () => import('../../content/decks/slowburn.json') as Promise<{ default: Deck }>,
  afterdark: () => import('../../content/decks/afterdark.json') as Promise<{ default: Deck }>,
  curious: () => import('../../content/decks/curious.json') as Promise<{ default: Deck }>,
  inferno: () => import('../../content/decks/inferno.json') as Promise<{ default: Deck }>,
  extreme: () => import('../../content/decks/extreme.json') as Promise<{ default: Deck }>,
  mindfuck: () => import('../../content/decks/mindfuck.json') as Promise<{ default: Deck }>,
};

const deckLoading = new Map<DeckId, Promise<void>>();
export function loadDeck(id: DeckId): Promise<void> {
  if (id === 'custom' || DECKS[id]) return Promise.resolve();
  let pending = deckLoading.get(id);
  if (!pending) {
    pending = DECK_LOADERS[id]().then((m) => { DECKS[id] = m.default as unknown as Deck; decksStore.update((cur) => ({ ...cur, [id]: DECKS[id] })); deckLoading.delete(id); });
    // A rejected chunk load must not poison the cache forever: without this, one
    // transient import failure made every later await loadDecks() reject (audit
    // 2026-12-22 #3 — END awaited loadDecks and silently did nothing).
    pending = pending.catch((err) => { deckLoading.delete(id); throw err; });
    deckLoading.set(id, pending);
  }
  return pending;
}
export async function loadDecks(ids: Iterable<DeckId>): Promise<void> {
  await Promise.all([...ids].map((id) => loadDeck(id)));
}
export async function loadAllDecks(): Promise<void> { await loadDecks(ALL_DECKS); }
export function loadDecksForMode(m: Mode): Promise<void> { return loadDecks(decksForMode(m)); }

/** One authority for adult-content gating in setup, wheel, and reducer paths. */
export function hasAdultDeck(decks: DeckId[]): boolean {
  return decks.some((id) => id !== 'custom' && Boolean(DECK_META[id]?.adult));
}

/**
 * fix300 #5: an adult-level custom card within tonight's ceiling is adult
 * content the deck gate cannot see. Setup surfaces the consent chip for it
 * (draw() withholds the card until the opt-in is recorded).
 */
export function customNeedsConsent(custom: Card[] | undefined, ceiling: number): boolean {
  return (custom ?? []).some((c) => clampLevel(c.level) >= ADULT_GATE && clampLevel(c.level) <= ceiling);
}

export function decksFor(mode: Mode): DeckId[] {
  if (mode === 'all') return [...ALL_DECKS];
  if (mode === 'chill') return ['spark', 'closer'];
  if (mode === 'mixup') return ['spark', 'closer', 'slowburn', 'afterdark', 'curious'];
  if (mode === 'inferno') return ['inferno'];
  if (mode === 'extreme') return ['extreme'];
  if (mode === 'mindfuck') return ['mindfuck'];
  return ['slowburn', 'afterdark', 'curious'];
}

/**
 * Decks preselected on a fresh setup: the vibe's NON-ADULT decks only.
 *
 * Audit 2026-12-14 (Tier-1 #4): first load preselected Mixup's full set —
 * afterdark + curious are 18+ decks — so consent was one checkbox sitting on
 * top of already-selected adult content. Adult decks now enter the selection
 * only by explicit choice: tapping the vibe itself (setMode uses decksForMode)
 * or toggling a chip, both of which surface the consent checkbox. */
export function defaultDecksForMode(mode: Mode): DeckId[] {
  return decksForMode(mode).filter((id) => !hasAdultDeck([id]));
}

// ---- persistent state (localStorage) ----
const KEY = 'ember.v1';
const NIGHT_KEY = 'ember.night';

/**
 * Storage health (next-50 B5). A write that throws (private mode, quota, a hostile
 * webview) must not vanish into a bare catch: the couple gets told on Privacy, because
 * a night that "saves" silently and is gone on reload is the worst kind of lie.
 * Reactive store so the warning can clear the moment a write succeeds again.
 */
// A writable store, NOT $state: this module is bundled by esbuild for the
// strip-types unit tests (tests/game.test.mjs), where $state is undefined at
// runtime. svelte/store is plain ESM and auto-subscribes in .svelte consumers.
// storageHealth + noteStorageWrite live in ./storage-health (own module so
// strip-types tests can import consumers without this file's import graph).
// Re-exported here: existing importers (Privacy) keep their path.
export { storageHealth, noteStorageWrite } from './storage-health';
import { noteStorageWrite as noteWrite } from './storage-health';

export interface NightLog { date: string; cards: number; mode: Mode; loves?: Record<string, number>; tokensSpent?: { a: number; b: number }; outcomesTop?: { skipped: Array<{ id: string; count: number }>; softened: Array<{ id: string; count: number }> }; keeper?: string | null }
export interface Persisted { names: { a: string; b: string }; nights: NightLog[]; retired: string[]; custom?: Card[] }

const NIGHT_MODES: Mode[] = ['chill', 'heat', 'mixup', 'all', 'inferno', 'extreme', 'mindfuck'];
const CARD_ID_RE = /^(spark|closer|slowburn|afterdark|curious|inferno|extreme|mindfuck|custom|seed)-[\w-]+$/;
const saneCount = (v: unknown, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;

/** One untrusted night-log entry -> clean NightLog or null (overflow audit:
 *  load() trusted any object, so forged cards/mode/loves flowed into the
 *  finale, deckWeight and the record screens). */
function sanitizeNightLog(n: unknown): NightLog | null {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const o = n as Record<string, unknown>;
  if (typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(o.date)) return null;
  const log: NightLog = {
    date: o.date.slice(0, 10),
    cards: saneCount(o.cards, 10000),
    mode: NIGHT_MODES.includes(o.mode as Mode) ? (o.mode as Mode) : 'mixup',
  };
  if (o.loves && typeof o.loves === 'object' && !Array.isArray(o.loves)) {
    const loves: Record<string, number> = {};
    for (const [k, v] of Object.entries(o.loves as Record<string, unknown>)) {
      if (LOVE_KINDS.has(k)) loves[k] = saneCount(v, Math.max(log.cards, 1));
    }
    if (Object.keys(loves).length) log.loves = loves;
  }
  if (o.tokensSpent && typeof o.tokensSpent === 'object') {
    const t = o.tokensSpent as Record<string, unknown>;
    log.tokensSpent = { a: saneCount(t.a, 3), b: saneCount(t.b, 3) };
  }
  if (o.outcomesTop && typeof o.outcomesTop === 'object') {
    const ot = o.outcomesTop as Record<string, unknown>;
    const clean = (v: unknown) => (Array.isArray(v) ? v : [])
      .filter((e): e is { id: string; count: number } =>
        !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string'
        && CARD_ID_RE.test((e as { id: string }).id))
      .slice(0, 3)
      .map((e) => ({ id: e.id.slice(0, 80), count: saneCount(e.count, 10000) }));
    const skipped = clean(ot.skipped);
    const softened = clean(ot.softened);
    if (skipped.length || softened.length) log.outcomesTop = { skipped, softened };
  }
  log.keeper = typeof o.keeper === 'string' && CARD_ID_RE.test(o.keeper) ? o.keeper.slice(0, 80) : null;
  return log;
}

export function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Persisted>;
      // Overflow: ember.v1 used to carry a duplicate of the custom deck
      // (save() wrote persisted.custom into it) that went stale the moment
      // CustomDeck edited ember.custom — deleted card text lingered in
      // ember.v1 and exports. ember.custom is the one home now; a legacy
      // v1-only copy is migrated ONCE, only when ember.custom is absent
      // entirely (present-but-empty means the couple deleted them all —
      // the stale duplicate must never resurrect those).
      let custom = loadCustom();
      if (!custom.length && Array.isArray(p.custom) && p.custom.length
        && localStorage.getItem('ember.custom') === null) {
        custom = sanitizeCustomCards(p.custom);
        if (custom.length) saveCustom(custom);
      }
      return {
        names: {
          a: typeof p.names?.a === 'string' ? p.names.a.slice(0, 60) : '',
          b: typeof p.names?.b === 'string' ? p.names.b.slice(0, 60) : '',
        },
        // Bounded + rebuilt field-by-field; a forged 100k-entry log cannot
        // bloat every load()/draw() that reads the history.
        nights: (Array.isArray(p.nights) ? p.nights : [])
          .map(sanitizeNightLog)
          .filter((n): n is NightLog => n !== null)
          .slice(-1000),
        // Deduped + capped (overflow: retired 5000x the same id): every
        // drawable card retired once is ~2.3k ids; keep the newest.
        retired: [...new Set((Array.isArray(p.retired) ? p.retired : [])
          .filter((x): x is string => typeof x === 'string' && CARD_ID_RE.test(x)))].slice(-3000),
        custom,
      };
    }
  } catch { /* fresh start: private mode or corrupt JSON — defaults, no state change */ }
  return { names: { a: '', b: '' }, nights: [], retired: [], custom: loadCustom() };
}

/** Returns whether the write landed — finishNight must not clear the saved
 *  night when its log entry never persisted (overflow: save atomicity). */
export function save(p: Persisted): boolean {
  // Never write the custom deck into ember.v1: ember.custom owns it, and a
  // second copy here is exactly the stale duplicate load() migrates away.
  const rest = { ...p };
  delete rest.custom;
  try { localStorage.setItem(KEY, JSON.stringify(rest)); noteWrite(true, KEY); return true; }
  catch { noteWrite(false, KEY); return false; }
}

// ---- live night state (persisted every mutation so interruptions never lose a night) ----
export interface NightState {
  mode: Mode;
  decks: DeckId[];
  cardId: string | null;
  count: number;
  skips: number;
  seen: string[];
  loveCounts: Record<string, number>;
  drawIndex: number;
  lastBombIndex: number;
  safeword: string;
  /**
   * A level>=7 card drawn while no safeword was set (P0 gate): held undealt —
   * not seen-counted, not the current cardId — until SET_SAFEWORD releases it.
   * Persisted so a reload mid-gate resumes at the prompt, never at the card.
   */
  gatedCard?: Card | null;
  /** where the hold came from - SET_SAFEWORD releases back to that screen */
  gatedFrom?: 'play' | 'ptp' | null;
  /**
   * Tonight's keeper (recap slice 2): the ONE seen card a couple picked in the recap.
   * It is the staging signal for the art pipeline (keeper art preload / stage-keeper wave)
   * and nothing else: used for art staging only, inspectable and clearable by the couple.
   * Optional so existing persisted nights keep working.
   */
  keeper?: string | null;
  landing: boolean;
  /**
   * Top heat level this couple has opted into (10-level scale). Cards above it are never dealt.
   * Optional so existing persisted nights keep working; draw() falls back to DEFAULT_HEAT_CEILING.
   */
  heatCeiling?: HeatLevel;
  /**
   * Tonight's strike-out set (content tags, top50-v2 #6 consumer): cards carrying
   * any of these tags are never dealt. HARD boundary like heatCeiling — the
   * exhaustion retries shed seen/recent but never struck cards; an all-struck
   * pool returns null and the warm landing (untagged base decks) takes over.
   * Optional so existing persisted nights keep working (absent = strike nothing).
   */
  strikeOut?: string[];
  /** D2 awards dealt this night (minigame completions): capped at AWARDS_CAP
   *  in the reducer so a 30-second minigame cannot farm the deck. Optional so
   *  persisted nights default to 0. */
  awardsDealt?: number;
  /** fix300 #29: wheel declines (skip/exit after landing) since the last card
   *  was dealt, and the count they were spent at. At WHEEL_MAX_DECLINES the
   *  wheel locks until count moves — rerolls are no longer free/unlimited. */
  wheelDeclines?: number;
  wheelDeclinesAtCount?: number;
  /** fix300 #37: a GAME_AWARD deal held at the safeword gate. The cap is
   *  burned and the framing stamped only when the card actually deals
   *  (SET_SAFEWORD / GATE_STAY_UNDER), never on the previous card. */
  pendingAward?: boolean;
  /** fix300 #35: cross-tab revision. saveNight stamps rev+1 on every write
   *  and refuses a write whose rev no longer matches storage — a stale
   *  tab's timer persist cannot clobber the live tab's night. */
  rev?: number;
  /** cardId of the most recent award deal — Card shows the quiet framing line
   *  on exactly this card (D2 copy, team-ruled 2026-12-16). */
  lastAwardCardId?: string;
  /** explicit mutual opt-in for adult decks; required whenever adult content is selected */
  adultConsent?: boolean;
  /** remaining seconds on the current timed card; restored on resume */
  timeRemaining?: number;
  /** H07: soften exactly the next dealt card, then clear */
  softenNext?: boolean;
  /** fix200 #62: the CURRENT card is showing its softened variant. Persisted
   *  with the night so a reload cannot un-soften a card the couple softened
   *  (softenNext alone only ever described the NEXT card). */
  soft?: boolean;
  /**
   * Per-card outcomes (adaptive dealing step 1, design: C:/tmp/adaptive-dealing-design.md):
   * how often this couple skipped / softened each card. Instrumentation ONLY —
   * draw() does not consume this yet. Optional + capped (OUTCOMES_CAP) so old
   * persisted nights keep working unchanged.
   */
  outcomes?: Record<string, { skipped: number; softened: number }>;
  /** request tokens: 3 per player per night, spent on a playful invitation */
  tokens: { a: number; b: number };
  /** whose turn the night is on (alternates each draw) — token display + fair spending */
  turn: 'a' | 'b';
  /** pass-the-phone night: private cards + handoff flow; resume must respect privacy */
  ptp?: boolean;
  /** overflow: a private card was dealt but not yet read (PTP_DONE not
   *  pressed). A reload in that window resumes at the handoff and re-shows
   *  THIS card to the same turn holder instead of burning it (count+seen)
   *  and dealing a replacement. Absent on legacy nights = already read. */
  ptpPending?: boolean;
  /** release token: ONE per night, held by the current turn player; 'held'|'spent'|'gifted' */
  release?: { holder: 'a' | 'b'; state: 'held' | 'spent' | 'gifted'; gifted?: boolean };
  /** last draw's card type (truth/topic/dare/challenge) — pacing cap: never 3 same-type in a row */
  lastType?: string;
  /** Level of the last card dealt — pacing caps the next jump (pacing.ts). */
  lastLevel?: number;
  /** consecutive same-type draws so far */
  typeRun?: number;
  /**
   * Seeds: the two privately-written wishes this night is carrying (see lib/seeds.ts).
   * Stored on the night so a resumed night still delivers them, and so the finale can
   * attribute each one to its author. Never rendered until its card is dealt.
   */
  seeds?: import('./seeds').Seed[];
}

/** Default night values — used by loadNight() as the base before spreading the persisted night.
 *  Order matters: defaults first, then persisted night overrides — this is semantically correct
 *  (the stored night wins), but TypeScript warns about duplicate keys. A named constant
 *  avoids the warning while preserving the exact same runtime behavior. */
const DEFAULT_NIGHT_BASE: Omit<NightState, 'mode' | 'decks' | 'cardId' | 'count' | 'skips' | 'seen' | 'drawIndex' | 'lastBombIndex' | 'heatCeiling' | 'lastType' | 'lastLevel' | 'typeRun' | 'seeds' | 'ptp'> = {
  loveCounts: {},
  safeword: '',
  landing: false,
  tokens: { a: 3, b: 3 },
  turn: 'a',
  release: { holder: 'a', state: 'held' },
};


// ---- untrusted-storage sanitizers (import / hand-edited / corrupt) ----
// Persisted JSON is untrusted: privacy import and hand edits can put any shape
// under ember.night / ember.custom. Everything loadNight/loadCustom return is
// rebuilt field-by-field here — unknown fields drop, wrong types coerce to
// safe defaults, consent-relevant fields (strikeOut, seeds, adultConsent,
// heatCeiling) can never be silently widened by a malformed value.
const CARD_TYPES = new Set(['truth', 'dare', 'challenge', 'ice', 'topic']);
const LOVE_KINDS = new Set(['words', 'time', 'touch', 'service', 'gifts']);
const strArr = (v: unknown, cap = 2000): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x))].slice(0, cap) : [];
const num = (v: unknown, fallback: number, min = 0, max = 100000): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;

/** One untrusted card -> clean Card or null. Custom cards cap at level 6:
 *  the authoring UI deals level 3, and an imported level-10 custom card must
 *  not bypass the adult-deck consent gate. tags must be a string array —
 *  a bare string used to crash draw()'s notStruck. */
export function sanitizeCard(c: unknown, opts: { custom?: boolean } = {}): Card | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.text !== 'string' || !o.text.trim()) return null;
  if (typeof o.type !== 'string' || !CARD_TYPES.has(o.type)) return null;
  const deck = opts.custom ? 'custom' : (typeof o.deck === 'string' && (ALL_DECKS as string[]).concat('custom').includes(o.deck) ? o.deck : 'custom');
  // fix200 #72: an id must not impersonate another deck/seed. A custom card
  // named 'spark-001'/'seed-a-3' collided with the real card in seen/retired/
  // recap/art lookups (retiring the custom retired the deck card forever).
  // Custom ids are rewritten into the custom- namespace (card preserved);
  // a non-custom card whose id does not belong to its deck is rejected —
  // the only non-custom caller is the held gated card, where dropping an
  // incoherent hold is the safe failure.
  let id = o.id.slice(0, 80);
  if (deck === 'custom') {
    if (!id.startsWith('custom-') && !id.startsWith('seed-')) id = `custom-${id}`.slice(0, 80);
    if (opts.custom && id.startsWith('seed-')) id = `custom-${id}`.slice(0, 80);
  } else if (!id.startsWith(`${deck}-`)) {
    return null;
  }
  const card: Card = {
    id, deck: deck as DeckId, type: o.type as Card['type'],
    level: Math.min(clampLevel(typeof o.level === 'number' ? o.level : undefined), opts.custom ? 6 : 10) as HeatLevel,
    text: o.text.slice(0, 600),
  };
  if (typeof o.speak === 'string' && o.speak) card.speak = o.speak.slice(0, 300);
  if (typeof o.soften === 'string' && o.soften) card.soften = o.soften.slice(0, 600);
  // 1500s is the longest shipped timebox; a forged 3599 must not survive.
  if (typeof o.timebox === 'number' && Number.isFinite(o.timebox) && o.timebox > 0) card.timebox = Math.min(1500, Math.floor(o.timebox));
  if (o.together === true) card.together = true;
  if (o.bomb === true) card.bomb = true;
  if (typeof o.love === 'string' && LOVE_KINDS.has(o.love)) card.love = o.love as Card['love'];
  if (o.author === 'a' || o.author === 'b') card.author = o.author;
  const tags = sanitizeBoundaryTags(o.tags);
  if (tags.length) card.tags = tags;
  return card;
}

export function sanitizeCustomCards(v: unknown): Card[] {
  if (!Array.isArray(v)) return [];
  const out: Card[] = [];
  for (const raw of v) {
    const card = sanitizeCard(raw, { custom: true });
    if (card) {
      // Overflow: the custom- id rewrite can collide two DISTINCT cards
      // ('x' -> 'custom-x' vs an existing 'custom-x'); dedupe-by-id used
      // to silently drop the second. A true duplicate (same id + text)
      // still dedupes; a collision keeps both under a suffixed id.
      const clash = out.find((x) => x.id === card.id);
      if (!clash) out.push(card);
      else if (!out.some((x) => x.text === card.text)) {
        let n = 2;
        while (out.some((x) => x.id === `${card.id}-${n}`)) n++;
        out.push({ ...card, id: `${card.id}-${n}`.slice(0, 80) });
      }
    }
    if (out.length >= 500) break;
  }
  return out;
}

/** Untrusted night -> clean NightState or null (absent/corrupt = start fresh). */
export function sanitizeNight(n: unknown): NightState | null {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const o = n as Record<string, unknown>;
  const cardId = typeof o.cardId === 'string' && CARD_ID_RE.test(o.cardId) ? o.cardId.slice(0, 80) : null;
  const rawGated = sanitizeCard(o.gatedCard);
  // Overflow: count 100000 passed the generic num() cap. A night cannot
  // deal more cards than exist (~2.3k with custom) plus exhaustion repeats;
  // 10000 is already far past any real night and keeps finale math sane.
  const count = num(o.count, 0, 0, 10000);
  // A fresh pass-the-phone night held at the safeword gate has count 0 and no
  // cardId yet, but it is a real night (seeds, strike-outs, the held card):
  // dropping it here lost the whole night on reload. Count 0 without a held
  // card is still a ghost (e.g. a silent reset that never dealt) and drops.
  if ((!cardId && !rawGated) || (count <= 0 && !rawGated)) return null;
  const modes: Mode[] = ['chill', 'heat', 'mixup', 'all', 'inferno', 'extreme', 'mindfuck'];
  const mode: Mode = modes.includes(o.mode as Mode) ? (o.mode as Mode) : 'mixup';
  // fix200 #72 cross-field coherence: fields were each plausible alone but
  // impossible together (chill + extreme + ceiling 10 + drawIndex 100000 on
  // a 1-card night passed). True invariants only — decks are NOT forced to
  // the vibe's set, because Setup deck chips and the wheel's Double Down
  // legitimately deal a custom deck list under another mode label.
  let decks = strArr(o.decks, 16).filter((d): d is DeckId => (ALL_DECKS as string[]).includes(d));
  // An empty deck list cannot deal; resume used to fall back to whatever
  // decks the setup screen happened to hold (a consent widening). Repair to
  // the mode's own decks, which the resume-consent renewal then gates.
  if (decks.length === 0) decks = decksForMode(mode);
  const heatCeiling = typeof o.heatCeiling === 'number' ? clampLevel(o.heatCeiling) : DEFAULT_HEAT_CEILING;
  const strikeOut = sanitizeBoundaryTags(o.strikeOut);
  const adultConsent = o.adultConsent === true;
  // A held card is by construction a level>=7 card from tonight's decks
  // (custom caps at 6, seeds rate at most 6): anything else is forged.
  // fix300 #3: it must also fit tonight's own boundaries — a forged
  // spark-999 level-10 anal card at ceiling 1 survived sanitizing and
  // released past every rail. Ceiling, strike-outs, and the consent rule
  // for non-adult-deck adult content all bind the hold. (Retired/seen are
  // re-checked at release in the reducer, which owns that state.)
  const gatedCard = rawGated && rawGated.level >= NEGOTIATION_GATE && decks.includes(rawGated.deck)
    && (typeof o.heatCeiling !== 'number' || rawGated.level <= heatCeiling)
    && rawGated.id !== cardId
    && !rawGated.tags?.some((tg) => strikeOut.includes(tg))
    && (hasAdultDeck([rawGated.deck]) || adultConsent)
    ? rawGated : null;
  if (count <= 0 && !gatedCard) return null;
  const loveCounts: Record<string, number> = {};
  if (o.loveCounts && typeof o.loveCounts === 'object' && !Array.isArray(o.loveCounts)) {
    for (const [k, v] of Object.entries(o.loveCounts as Record<string, unknown>)) {
      if (LOVE_KINDS.has(k)) loveCounts[k] = num(v, 0, 0, Math.max(count, 1));
    }
  }
  const tokens = (o.tokens && typeof o.tokens === 'object' ? o.tokens : {}) as Record<string, unknown>;
  // Seen ids must at least name a real card namespace — a forged seen list
  // was the vehicle for a forged keeper (keeper only had to be "in seen").
  const seenIds = strArr(o.seen).filter((id) => CARD_ID_RE.test(id));
  // The current card was dealt, so it is in tonight's seen list on every
  // real deal path; repair a missing entry instead of resuming a card the
  // night claims it never dealt (keeper/recap coherence).
  if (cardId && !seenIds.includes(cardId)) seenIds.push(cardId);
  // Every draw is counted before/at deal time, so drawIndex can never pass
  // count (a held gate card is the one count-without-draw state).
  const drawIndex = Math.min(num(o.drawIndex, count), count);
  const release = (o.release && typeof o.release === 'object' ? o.release : {}) as Record<string, unknown>;
  const outcomes: NightState['outcomes'] = {};
  if (o.outcomes && typeof o.outcomes === 'object' && !Array.isArray(o.outcomes)) {
    for (const [k, v] of Object.entries(o.outcomes as Record<string, unknown>).slice(0, OUTCOMES_CAP)) {
      if (v && typeof v === 'object') {
        const e = v as Record<string, unknown>;
        outcomes[k.slice(0, 80)] = { skipped: num(e.skipped, 0, 0, 10000), softened: num(e.softened, 0, 0, 10000) };
      }
    }
  }
  return {
    ...DEFAULT_NIGHT_BASE,
    mode,
    decks,
    cardId, count,
    // Economy caps (#79): skips refill to 6 and tokens to 3 per player every
    // night — nothing in the game grants more, so an imported 99999/99 is a
    // hole, not a state. (tokensSpent in the finale went negative off 99.)
    skips: num(o.skips, 0, 0, 6),
    seen: seenIds,
    loveCounts,
    drawIndex,
    // A bomb cannot have landed after the last draw (#79).
    lastBombIndex: num(o.lastBombIndex, -99, -99, drawIndex),
    // Whitespace-only is no safeword (the gate trims; a stored '   ' read
    // as "set" on setup while the gate still held every level>=7 card).
    safeword: typeof o.safeword === 'string' ? o.safeword.trim().slice(0, 60) : '',
    gatedCard,
    gatedFrom: gatedCard && (o.gatedFrom === 'play' || o.gatedFrom === 'ptp') ? o.gatedFrom : null,
    // The keeper is picked from cards seen tonight; an unseen keeper is
    // forged (#79), and so is one outside every card namespace.
    keeper: typeof o.keeper === 'string' && o.keeper.length <= 80 && CARD_ID_RE.test(o.keeper) && seenIds.includes(o.keeper) ? o.keeper : null,
    // The warm landing only ever deals spark/closer; a landing flag on any
    // other card would skip the real landing at END.
    landing: o.landing === true && !!cardId && (cardId.startsWith('spark-') || cardId.startsWith('closer-')),
    heatCeiling,
    // strikeOut: taxonomy tags only — a bare string ('anal') used to spread
    // into single letters and silently un-strike everything.
    strikeOut,
    awardsDealt: num(o.awardsDealt, 0, 0, 2),
    wheelDeclines: num(o.wheelDeclines, 0, 0, 3),
    wheelDeclinesAtCount: num(o.wheelDeclinesAtCount, 0, 0, count),
    pendingAward: o.pendingAward === true && !!gatedCard,
    rev: num(o.rev, 0, 0, 1000000000),
    ...(typeof o.lastAwardCardId === 'string' && seenIds.includes(o.lastAwardCardId) ? { lastAwardCardId: o.lastAwardCardId.slice(0, 80) } : {}),
    adultConsent,
    // Whole seconds, capped at the longest shipped timebox (1500): a
    // fractional or 3599s resumed timer is forged, not a countdown.
    ...(typeof o.timeRemaining === 'number' && Number.isFinite(o.timeRemaining) ? { timeRemaining: Math.min(1500, Math.max(0, Math.floor(o.timeRemaining))) } : {}),
    softenNext: o.softenNext === true,
    soft: o.soft === true && !!cardId,
    outcomes,
    tokens: { a: num(tokens.a, 3, 0, 3), b: num(tokens.b, 3, 0, 3) },
    turn: o.turn === 'b' ? 'b' : 'a',
    ptp: o.ptp === true,
    ptpPending: o.ptp === true && o.ptpPending === true && !!cardId && !gatedCard,
    release: {
      holder: release.holder === 'b' ? 'b' : 'a',
      state: release.state === 'spent' || release.state === 'gifted' ? release.state : 'held',
      // fix300 #38: a gifted release stays usable by its new holder; the
      // flag (not the state alone) carries "changed hands" to the finale.
      gifted: release.gifted === true || release.state === 'gifted',
    },
    ...(typeof o.lastType === 'string' && CARD_TYPES.has(o.lastType) ? { lastType: o.lastType } : {}),
    ...(typeof o.lastLevel === 'number' && Number.isFinite(o.lastLevel) ? { lastLevel: clampLevel(o.lastLevel) } : {}),
    // A same-type run cannot exceed the draws that produced it.
    typeRun: num(o.typeRun, 0, 0, Math.max(drawIndex, 0)),
    // A seed marked dealt in the future (at > drawIndex) would never deal
    // and would skew dueSeeds' slot accounting; un-mark it so it stays due.
    seeds: sanitizeSeeds(o.seeds).map((seed) =>
      seed.at !== undefined && seed.at > drawIndex
        ? { ...seed, at: undefined, cardId: undefined }
        : seed),
  };
}

export function loadNight(): NightState | null {
  try {
    const raw = localStorage.getItem(NIGHT_KEY);
    if (raw) return sanitizeNight(JSON.parse(raw));
  } catch { /* ignore: corrupt/private night treated as absent (see validation above) */ }
  return null;
}

export function saveNight(n: NightState): boolean {
  try {
    // fix300 #35 cross-tab guard: storage carries a revision; a tab whose
    // night rev no longer matches it is stale (another tab dealt/retired/
    // finished since) and its whole-night persist — e.g. the timed-card
    // per-second write — must not overwrite the live night. A night with
    // no rev yet (fresh/legacy caller) adopts the stored revision.
    const raw = localStorage.getItem(NIGHT_KEY);
    let storedRev = 0;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { rev?: unknown };
        if (typeof parsed?.rev === 'number' && Number.isFinite(parsed.rev)) storedRev = parsed.rev;
      } catch { /* corrupt stored night: overwriting it is the repair */ }
    }
    if (storedRev > 0 && typeof n.rev === 'number' && n.rev > 0 && n.rev !== storedRev) {
      noteWrite(false, NIGHT_KEY);
      return false;
    }
    const rev = Math.max(storedRev, n.rev ?? 0) + 1;
    localStorage.setItem(NIGHT_KEY, JSON.stringify({ ...n, rev }));
    n.rev = rev;
    noteWrite(true, NIGHT_KEY);
    return true;
  } catch { noteWrite(false, NIGHT_KEY); return false; }
}

export function clearNight(expectedRev?: number) {
  // State-changing remove: a failed removal leaves the finished night in
  // storage and it resurrects as a resumable night next session — surface
  // it like every other write (B5), never swallow it bare.
  // fix300 #35: when the caller names the revision it finished, a stale
  // tab finishing its copy must not delete the live tab's newer night.
  try {
    if (typeof expectedRev === 'number' && expectedRev > 0) {
      const raw = localStorage.getItem(NIGHT_KEY);
      if (raw) {
        try {
          const storedRev = (JSON.parse(raw) as { rev?: unknown })?.rev;
          if (typeof storedRev === 'number' && storedRev > 0 && storedRev !== expectedRev) return;
        } catch { /* corrupt stored night: clearing it is the repair */ }
      }
    }
    localStorage.removeItem(NIGHT_KEY); noteWrite(true, NIGHT_KEY);
  } catch { noteWrite(false, NIGHT_KEY); }
}

// ---- custom cards ("Our Deck") — written by the couple, stored in localStorage ----
const CUSTOM_KEY = 'ember.custom';

export function loadCustom(): Card[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (raw) return sanitizeCustomCards(JSON.parse(raw));
  } catch { /* fresh: private mode or corrupt — empty custom deck, no state change */ }
  return [];
}

/** Persist custom cards; returns whether the write landed so callers never
 *  report success (or discard a draft) for a save that failed (100-bug #33). */
export function saveCustom(cards: Card[]): boolean {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(cards)); noteWrite(true, CUSTOM_KEY); return true; }
  catch { noteWrite(false, CUSTOM_KEY); return false; }
}

export interface CustomValidation { ok: boolean; errors: string[] }

/** House rules for user-written cards — the same gates the shipped decks pass. */
export function validateCustom(c: Partial<Card>, allCustom: Card[]): CustomValidation {
  const errors: string[] = [];
  const text = (c.text ?? '').trim();
  const speak = (c.speak ?? '').trim();
  const soften = (c.soften ?? '').trim();
  if (!text) errors.push('write the card');
  else {
    if (text.length > 160) errors.push(`too long (${text.length}/160)`);
    const unquoted = text.replace(/"[^"]*"|'[^']*'/g, ' ');
    if (/\bmy\b/i.test(unquoted) || /^I /i.test(unquoted)) errors.push('speak to "you/they", not "my/I" (outside quotes)');
    if (/\s\/\s|\/\s|\s\//.test(unquoted)) errors.push('no slash-choices — pick one act');
    if (/\bcock\b|\bpussy\b|\bdick\b|\btits?\b|\bclit\b/i.test(text)) errors.push('anatomy stays neutral — verbs carry the filth');
    if (/reconnect|\brepair\b|healing|therapy/i.test(text)) errors.push('no therapy words');
  }
  if ((c.type === 'dare' || c.type === 'challenge') && !soften) errors.push('dares need a softer variant');
  if (soften.length > 160) errors.push(`soften too long (${soften.length}/160)`);
  if (speak.length > 120) errors.push(`speak line too long (${speak.length}/120)`);
  const norm = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (allCustom.some((x) => x.text.toLowerCase().replace(/\s+/g, ' ').trim() === norm)) errors.push('duplicate of an existing custom card');
  return { ok: errors.length === 0, errors };
}

export function newCustomCard(type: Card['type'], author: 'a' | 'b'): Card {
  const all = loadCustom();
  const id = `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
  return { id, deck: 'custom' as DeckId, type, level: 3, text: '', love: 'touch', author } as unknown as Card;
}

const seen = new Set<string>();

// Cross-night seen memory (top50-v2 #4): the per-night `seen` above resets every
// night, so couples re-met the same warm cards constantly. `recent` is a bounded
// rolling window of the last RECENT_CAP card ids drawn, persisted across nights.
// Draw excludes it like `seen`; on pool exhaustion the retries shed recent
// before repeating tonight (fix300 #34) so a small pool can never starve to null.
const RECENT_KEY = 'ember.seen.v1';
const RECENT_CAP = 800;
const recent = new Set<string>();
const recentOrder: string[] = [];
let recentLoaded = false;

function loadRecent(): void {
  if (recentLoaded) return;
  recentLoaded = true;
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return;
    const ids = JSON.parse(raw);
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (typeof id !== 'string' || !id || recent.has(id)) continue;
      recent.add(id);
      recentOrder.push(id);
    }
    while (recentOrder.length > RECENT_CAP) {
      const old = recentOrder.shift();
      if (old) recent.delete(old);
    }
  } catch { /* private mode / corrupt: memory simply starts empty this session */ }
}

function persistRecent(): void {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recentOrder)); noteWrite(true, RECENT_KEY); } catch { noteWrite(false, RECENT_KEY); }
}

/** Cap for per-card outcomes (adaptive step 1): oldest-inserted evicted first. */
export const OUTCOMES_CAP = 400;
export type CardOutcome = { skipped: number; softened: number };

/**
 * Pure outcome recorder: returns a NEW outcomes record with `kind` incremented
 * for `cardId`, evicting oldest-inserted entries past OUTCOMES_CAP. No input
 * mutation. draw() does not consume outcomes yet (design memo above).
 */
export function noteOutcome(
  outcomes: Record<string, CardOutcome> | undefined,
  cardId: string,
  kind: keyof CardOutcome,
): Record<string, CardOutcome> {
  const next: Record<string, CardOutcome> = { ...(outcomes ?? {}) };
  const prev = next[cardId] ?? { skipped: 0, softened: 0 };
  next[cardId] = { ...prev, [kind]: prev[kind] + 1 };
  const keys = Object.keys(next);
  if (keys.length > OUTCOMES_CAP) {
    for (const k of keys.slice(0, keys.length - OUTCOMES_CAP)) delete next[k];
  }
  return next;
}

/**
 * Compute top-3 most skipped and top-3 most softened cards from outcomes.
 * Deterministic tie-breaking: count desc, then id asc. Excludes count 0.
 * Returns undefined if no outcomes with count > 0 exist.
 */
export function computeOutcomesTop(outcomes?: Record<string, CardOutcome>): NightLog['outcomesTop'] {
  if (!outcomes) return undefined;
  const skipped = Object.entries(outcomes)
    .filter(([, v]) => v.skipped > 0)
    .map(([id, v]) => ({ id, count: v.skipped }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, 3);
  const softened = Object.entries(outcomes)
    .filter(([, v]) => v.softened > 0)
    .map(([id, v]) => ({ id, count: v.softened }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, 3);
  if (skipped.length === 0 && softened.length === 0) return undefined;
  return { skipped, softened };
}

/** The one path into `seen`: every dealt card joins tonight AND the rolling window. */
function noteSeen(id: string): void {
  loadRecent();
  seen.add(id);
  // fix200 #67: re-dealing a card already in the rolling window must REFRESH
  // its recency. Before, it kept its old slot, so it stayed "oldest" forever
  // and the warm-landing fallback kept re-picking the same card.
  const at = recentOrder.indexOf(id);
  if (at >= 0) recentOrder.splice(at, 1);
  recent.add(id);
  recentOrder.push(id);
  while (recentOrder.length > RECENT_CAP) {
    const old = recentOrder.shift();
    if (old) recent.delete(old);
  }
  persistRecent();
}

/** Snapshot of the cross-night rolling window, oldest first (fix200 #66/#68). */
export function recentIds(): string[] {
  loadRecent();
  return [...recentOrder];
}

/** Restore a recentIds() snapshot exactly (swipe-undo rollback, fix200 #68). */
export function restoreRecent(ids: string[]): void {
  recent.clear();
  recentOrder.length = 0;
  recentLoaded = true;
  for (const id of ids) {
    if (typeof id !== 'string' || !id || recent.has(id)) continue;
    recent.add(id);
    recentOrder.push(id);
  }
  while (recentOrder.length > RECENT_CAP) {
    const old = recentOrder.shift();
    if (old) recent.delete(old);
  }
  persistRecent();
}

/** Test/shutdown hook and Privacy's forget-me: drop the rolling window entirely. */
// (Privacy delete clears all ember.* keys via localStorage scan; this export keeps
// the in-memory half honest if a caller clears storage underneath us.)
// It REMOVES the key instead of persisting [] — writing after a delete-all
// resurrects an ember.seen.v1 the user just erased.
export function forgetRecent(): void {
  recent.clear();
  recentOrder.length = 0;
  recentLoaded = true;
  try { localStorage.removeItem(RECENT_KEY); } catch { /* storage gone is the goal anyway */ }
}

/**
 * Re-read the rolling window from storage as it stands NOW (Privacy import /
 * delete-all just rewrote or erased it). Imported ember.seen.v1 survives;
 * after a delete the window is empty and nothing is written back.
 */
export function reloadRecent(): void {
  recent.clear();
  recentOrder.length = 0;
  recentLoaded = false;
  loadRecent();
}

/**
 * Adaptive weight for one card (step 2): repeat-skipped cards deal less
 * often, softened cards slightly less. Pure + never zero (a weighted-out
 * card can never starve a small pool). Inert until outcomes accumulate.
 */
export function cardWeight(cardId: string, outcomes?: Record<string, CardOutcome>): number {
  const o = outcomes?.[cardId];
  if (!o) return 1;
  let w = 1;
  if (o.skipped >= 2) w *= 0.25;
  if (o.softened >= 1) w *= 0.6;
  return w;
}

/**
 * Deck-level adaptive weight (step 3): reads past nights[].outcomesTop to
 * damp decks whose cards have been repeatedly skipped or softened.
 * Never zero — a floor ensures a weighted-out deck can never starve a small pool.
 * Deterministic: same inputs always produce the same output.
 *
 * @param deckId - the deck ID to compute weight for
 * @param nightsLog - array of NightLog entries (persisted nights history)
 * @returns weight in (0, 1] range; 1 = baseline, < 1 = deck dampened by repeated skips/softens
 */
export function deckWeight(deckId: string, nightsLog: NightLog[]): number {
  // Unknown deck (or custom cards, which have no DECK_META entry) → baseline.
  if (!Object.prototype.hasOwnProperty.call(DECK_META, deckId)) return 1;
  // No data / malformed log → baseline weight
  if (!Array.isArray(nightsLog) || nightsLog.length === 0) return 1;
  let totalSkipScore = 0;
  let totalSoftScore = 0;
  let skipCardCount = 0;
  let softCardCount = 0;
  const collect = (entries: unknown, add: (count: number) => void) => {
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const id = (entry as { id?: unknown }).id;
      const count = (entry as { count?: unknown }).count;
      // Card IDs follow the pattern "deckId-###" (e.g. "spark-001").
      // Accept only positive finite numeric counts from well-formed entries.
      if (typeof id !== 'string' || id.split('-')[0] !== deckId) continue;
      if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) continue;
      add(count);
    }
  };
  for (const night of nightsLog) {
    const ot = night?.outcomesTop;
    if (!ot || typeof ot !== 'object') continue;
    collect(ot.skipped, (count) => { totalSkipScore += count; skipCardCount++; });
    collect(ot.softened, (count) => { totalSoftScore += count; softCardCount++; });
  }
  // Compute average skip/soften per card in the deck across all nights
  const avgSkip = skipCardCount > 0 ? totalSkipScore / skipCardCount : 0;
  const avgSoft = softCardCount > 0 ? totalSoftScore / softCardCount : 0;
  let w = 1;
  // Same damping as cardWeight: averaged skip >= 2 → ×0.25
  if (avgSkip >= 2) w *= 0.25;
  // Averaged soften >= 1 → ×0.6
  if (avgSoft >= 1) w *= 0.6;
  // Never zero: ensure at least a tiny positive floor
  return Math.max(w, 0.01);
}


export function draw(mode: Mode, decks: DeckId[], retired: string[], ns: NightState, except?: Card, customCards?: Card[], opts?: { types?: string[]; minLevel?: number; boost?: string[]; probe?: boolean; excludeCustom?: boolean }): Card | null {
  const retiredSet = new Set(retired);
  // HEAT CEILING (10-level scale, 2026-11-10). Without this, the first level-8 card anyone writes
  // into a deck would be dealt to couples who never opted into that band. `night.heatCeiling` is the
  // top level this couple has agreed to; anything above it is simply not in the pool.
  // Default 6 preserves the pre-migration feel (everything used to be level 4) while leaving the
  // negotiable tiers opt-in only.
  // Load persisted nights log for deck-level weighting (step 3)
  const persisted = load();
  const nightsLog = Array.isArray(persisted?.nights) ? persisted.nights : [];
  const ceiling = ns.heatCeiling ?? DEFAULT_HEAT_CEILING;
  const struck = new Set(ns.strikeOut ?? []);
  const notStruck = (c: Card) => !c.tags?.some((tg) => struck.has(tg));
  // fix300 #5: custom cards ride along every night, so the deck-level
  // consent gate never saw them — an imported level-6 custom dealt into a
  // chill, no-consent night. Adult-level custom content needs tonight's
  // recorded opt-in, in every pool tier including the exhaustion retries
  // and the keep-playing probe. (Adult DECKS are gated at night entry /
  // resume renewal / games entry; their cards are not re-gated here.)
  const consentOk = (c: Card) =>
    c.deck !== 'custom' || ns.adultConsent === true || clampLevel(c.level) < ADULT_GATE;
  // The wheel asks for a KIND of card (a truth or a dare, the hottest one left).
  // The filter lives INSIDE the draw so the pool rules - ceiling, seen, retired,
  // bomb pacing - stay in one place and a wheel draw can never slip past them.
  const typeFilter = opts?.types;
  // Cascade carry (10/10 ledger NEXT RUNG): a one-shot soft bias toward the tags a
  // couple's splitting Cascade runs promoted. Absent/empty must be bit-identical, and it
  // only reweights - it can never remove a card from the pool (strike-out owns exclusion).
  const boost = opts?.boost && opts.boost.length > 0 ? new Set(opts.boost) : null;
  const minLevel = opts?.minLevel;
  const fits = (c: Card) =>
    (!typeFilter || typeFilter.includes(c.type)) &&
    (minLevel === undefined || clampLevel(c.level) >= minLevel);
  loadRecent();
  // fix200 #65: a deck-filtered draw (the wheel's After Dark segment asks for
  // adult decks only) must not leak custom cards in through the concat.
  const customPool = opts?.excludeCustom ? [] : (customCards ?? []);
  // Tonight's seen list is the NIGHT's, not only this module's set (#25): a
  // caller that rebuilt the night without seedSeen() (resume/import paths)
  // used to re-deal cards already shown tonight. ns.seen is authoritative;
  // the module set covers deals this session made before the night caught up.
  const nightSeen = new Set(ns.seen ?? []);
  let pool = decks
    .flatMap((id) => (DECKS[id] ? DECKS[id].cards : []))
    .concat(customPool)
    .filter((c) => c.id !== except?.id && !retiredSet.has(c.id) && !seen.has(c.id) && !nightSeen.has(c.id) && !recent.has(c.id) && notStruck(c) && consentOk(c) && clampLevel(c.level) <= ceiling && fits(c));
  // bomb pacing: no bomb within 3 draws of the last one
  const bombGap = ns.drawIndex - ns.lastBombIndex;
  if (bombGap < 3) {
    const calm = pool.filter((c) => !c.bomb);
    if (calm.length > 0) pool = calm;
  }
  // Pacing climb (pacing.ts, Fred 2026-12-30): the ceiling is where the
  // night ends up, not where it starts — cap this draw at the climb's
  // current rung so the first card can't be the finale. Preference, never
  // a wall: applied only when it leaves cards (single-deck Extreme still
  // deals), and skipped for explicit minLevel asks (the wheel's hottest).
  if (minLevel === undefined && pool.length > 0) {
    const cap = paceCap(ns.drawIndex, ceiling, ns.lastLevel);
    if (cap < ceiling) {
      const paced = pool.filter((c) => clampLevel(c.level) <= cap);
      if (paced.length > 0) pool = paced;
    }
  }
  if (pool.length === 0 && opts?.probe) {
    // Exhaustion would reset seen/recent on a real draw, so the probe asks
    // whether that reset pool exists — without performing the reset.
    const reset = decks.flatMap((id) => (DECKS[id] ? DECKS[id].cards : [])).concat(customPool)
      .filter((c) => c.id !== except?.id && !retiredSet.has(c.id) && notStruck(c) && consentOk(c) && clampLevel(c.level) <= ceiling && fits(c));
    return reset[0] ?? null;
  }
  if (pool.length === 0) {
    // Exhaustion tiers (fix300 #34): shed the cross-night window BEFORE
    // repeating a card from tonight. The old order cleared tonight's seen
    // first, so a card dealt an hour ago could repeat while cards unseen
    // tonight (only recent-blocked) sat undealt.
    // Tier 2: unseen tonight, recent shed.
    const all = decks.flatMap((id) => (DECKS[id] ? DECKS[id].cards : [])).concat(customPool);
    // Tonight's seen list is the authority here (not the module set, which
    // also holds deals a caller has not folded into the night yet).
    pool = all.filter((c) => c.id !== except?.id && !retiredSet.has(c.id) && !nightSeen.has(c.id) && notStruck(c) && consentOk(c) && clampLevel(c.level) <= ceiling && fits(c));
    if (pool.length === 0) {
      // Tier 3: every drawable card was dealt tonight — repeat, oldest
      // tonight first (never echo the card just played when a choice exists).
      const tonightOrder = ns.seen ?? [];
      pool = all
        .filter((c) => c.id !== except?.id && !retiredSet.has(c.id) && notStruck(c) && consentOk(c) && clampLevel(c.level) <= ceiling && fits(c))
        .sort((a, b) => tonightOrder.indexOf(a.id) - tonightOrder.indexOf(b.id));
      if (pool.length === 0) return null;
      // Keep the repeat choice to the oldest slice; the weighted pick below
      // would otherwise re-deal the freshest cards as often as the oldest.
      pool = pool.slice(0, Math.max(3, Math.ceil(pool.length / 3)));
      seen.clear();
    }
  }
  // love-language balancing: half the time, prefer the least-served love language
  let card: Card | undefined;
  const loves = Object.entries(ns.loveCounts || {});
  if (loves.length > 0 && Math.random() < 0.5) {
    // Absent languages count as the true zero they are (#77): min over only
    // the PRESENT keys reinforced the one language already served.
    const counts = (['words', 'time', 'touch', 'service', 'gifts'] as const)
      .map((l) => [l, ns.loveCounts?.[l] ?? 0] as const);
    const min = Math.min(...counts.map(([, n]) => n));
    const starved = counts.filter(([, n]) => n === min).map(([l]) => l as string);
    const balanced = pool.filter((c) => c.love && starved.includes(c.love));
    if (balanced.length > 0) pool = balanced;
  }
  // pacing cap: never deal 3+ same-type cards in a row (ICE-ICE-ICE runs read flat)
  if (ns.lastType && (ns.typeRun ?? 0) >= 2) {
    const varied = pool.filter((c) => c.type !== ns.lastType);
    if (varied.length > 0) pool = varied;
  }
  const bombs = pool.filter((c) => c.bomb);
  if (bombs.length > 0 && Math.random() < 0.2) {
    // Deck-balanced like the main draw: Inferno is 100% bombs, Spark 10% —
    // uniform-per-bomb would make the bomb slot an Inferno/Extreme slot.
    const bombCounts = new Map<string, number>();
    for (const c of bombs) bombCounts.set(c.deck, (bombCounts.get(c.deck) ?? 0) + 1);
    let r = Math.random() * bombCounts.size;
    card = bombs[bombs.length - 1];
    for (const c of bombs) { r -= 1 / (bombCounts.get(c.deck) ?? 1); if (r <= 0) { card = c; break; } }
  }
  else {
    // D1 theme weighting (top50-v2 #35) combined with adaptive dealing
    // (steps 2–3): themeWeight is ≥1 (1×..3×, see themeWeight); adaptive
    // weight is cardWeight × deckWeight when outcomes or past nights exist
    // (never zero — a weighted-out card/deck can never starve a small pool).
    // Empty/absent record and no adaptive data => all weights 1 => uniform
    // draw, bit-identical to the pre-weighting behavior. Bomb branch above is
    // deliberately unweighted — pacing owns bombs, themes own the rest.
    const record = loadThemes();
    const adaptive = !!(ns.outcomes || nightsLog.length > 0);
    // Deck balance (Fred 2026-12-30, "decks don't make sense"): decks are
    // flavors, not shares — weight inversely to each deck's pool size so
    // every selected deck deals equally often. Uniform-per-card made
    // Extreme+Mindfuck 56% of an All-Cards night and Spark a rounding error.
    const deckCounts = new Map<string, number>();
    for (const c of pool) deckCounts.set(c.deck, (deckCounts.get(c.deck) ?? 0) + 1);
    const balanced = deckCounts.size > 1;
    let total = 0;
    // Overflow: deckWeight scans the whole nights log, and it ran once per
    // pool card — O(pool x nights) per draw. It depends only on the deck,
    // so memoize per draw (<= 9 decks).
    const deckWeights = new Map<string, number>();
    const weights = pool.map((c) => {
      let w = themeWeight(c, record);
      if (balanced) w *= pool.length / (deckCounts.size * (deckCounts.get(c.deck) ?? 1));
      if (boost && (c.tags?.some((t) => boost.has(t)) || (c.love && boost.has(c.love)))) w *= 1.5;
      if (adaptive) {
        const cardDeckId = c.id.split('-')[0];
        let dw = deckWeights.get(cardDeckId);
        if (dw === undefined) { dw = deckWeight(cardDeckId, nightsLog) || 1; deckWeights.set(cardDeckId, dw); }
        w *= cardWeight(c.id, ns.outcomes) * dw;
      }
      total += w;
      return w;
    });
    if (weights.every((w) => w === 1)) {
      card = pool[Math.floor(Math.random() * pool.length)];
    } else {
      let r = Math.random() * total;
      card = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) { card = pool[i]; break; }
      }
    }
  }
  if (!card) return null;
  // A level>=7 card drawn with no safeword is HELD at the gate, not dealt
  // (#70): burning it into seen/recent here excluded a card the couple never
  // saw from tonight and the whole rolling window when they stayed under or
  // ended. SET_SAFEWORD's release marks it seen at deal time instead.
  const heldAtGate = clampLevel(card.level) >= NEGOTIATION_GATE && !ns.safeword?.trim();
  if (!opts?.probe && !heldAtGate) noteSeen(card.id); // probe must not burn the card it peeked at
  return card;
}

/** D1 mapping (team discussion #9228): Cascade scenario categories are not love
 *  languages; map semantically. One authority for drawWarmLanding and the
 *  Cascade carry below. Card tags carry no Cascade categories (they are kink
 *  tags), so the love language is the only axis a boost can lean on. */
export const CASCADE_LOVE_FOR_CATEGORY: Record<string, string> = { money: 'gifts', family: 'words', time: 'time', mess: 'service', play: 'touch', work: 'words' };

/** Love languages to lean the next deal toward, from the Cascade record.
 *  The record (ember:cascade:record, written by Cascade.svelte via
 *  mergeRecord) keys fragments as "category:choice" -> split count, so counts
 *  sum across choices before the promotion bar: a category split 2+ times in
 *  total is an anchor (promoteAnchors' rule in minigames/cascade.ts). Pure:
 *  the caller reads storage once at night start and passes the parsed record.
 *  Anything unusable returns [] so the deal is untouched. */
export function cascadeBoostLoves(record: unknown): string[] {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return [];
  const splits = new Map<string, number>();
  for (const [key, n] of Object.entries(record as Record<string, unknown>)) {
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) continue;
    const cat = key.split(':')[0];
    if (!(cat in CASCADE_LOVE_FOR_CATEGORY)) continue;
    splits.set(cat, (splits.get(cat) ?? 0) + n);
  }
  const loves: string[] = [];
  for (const [cat, n] of splits) {
    const love = CASCADE_LOVE_FOR_CATEGORY[cat];
    if (n >= 2 && !loves.includes(love)) loves.push(love);
  }
  return loves;
}

export function drawWarmLanding(decks: DeckId[], retired: string[], night?: NightState): Card | null {
  const retiredSet = new Set(retired);
  const base = (['spark', 'closer'] as DeckId[]).flatMap((id) => (DECKS[id] ? DECKS[id].cards : []));
  loadRecent();
  // The landing is a dealt card, so tonight's boundaries bind it too (#71):
  // a ceiling-1 night must not land on level 2, and a struck card is struck
  // at the end of the night exactly as during it.
  const ceiling = Math.min(2, night?.heatCeiling ?? DEFAULT_HEAT_CEILING);
  const struck = new Set(night?.strikeOut ?? []);
  const nightSeen = new Set(night?.seen ?? []);
  const gentleOk = (c: Card) => !retiredSet.has(c.id)
    && !c.tags?.some((tg) => struck.has(tg))
    && (c.type === 'truth' || c.type === 'topic' || c.type === 'challenge')
    && clampLevel(c.level) <= ceiling && c.love !== 'touch';
  const pool = base
    .filter((c) => gentleOk(c) && !seen.has(c.id) && !nightSeen.has(c.id) && !recent.has(c.id));
  if (pool.length > 0) {
    // #17: prefer the couple's most-agreed theme category (counted record only);
    // any failure or empty intersection falls back to the gentle pool untouched.
    let themed = pool;
    try {
      const rec = JSON.parse(localStorage.getItem('ember.themes') || 'null') as Record<string, { agreed?: number }> | null;
      if (rec) {
        let best = ''; let bestN = 0;
        for (const [cat, v] of Object.entries(rec)) {
          const a = v?.agreed ?? 0;
          if (a > bestN) { bestN = a; best = cat; }
        }
        if (best) {
          // D1 mapping: direct match wins when names align, else the shared
          // category -> love-language map (CASCADE_LOVE_FOR_CATEGORY).
          const_theming: {
            const direct = pool.filter((c) => c.love === best);
            if (direct.length > 0) themed = direct;
            else if (CASCADE_LOVE_FOR_CATEGORY[best]) {
              const mapped = pool.filter((c) => c.love === CASCADE_LOVE_FOR_CATEGORY[best]);
              if (mapped.length > 0) themed = mapped;
            }
          }
        }
      }
    } catch { /* themes are a preference, never a gate */ }
    const card = themed[Math.floor(Math.random() * themed.length)];
    noteSeen(card.id);
    return card;
  }
  // Fallback tiers (fix200 #67): the pool above is empty when every gentle
  // card is seen tonight OR in the cross-night window. Repeating a card from
  // TONIGHT while unseen-tonight gentle cards exist (only recent-blocked) is
  // the repeat couples noticed, so tier 2 deals an unseen-tonight card,
  // oldest-in-recent first. Only when every gentle card was dealt tonight
  // does tier 3 repeat, preferring the OLDEST-seen tonight so the landing
  // never echoes the card just played.
  const gentle = base.filter(gentleOk);
  if (gentle.length === 0) return null;
  const tonight = night?.seen ?? [];
  const unseenTonight = gentle
    .filter((c) => !tonight.includes(c.id))
    .map((c) => ({ c, at: recentOrder.indexOf(c.id) }))
    .sort((a, b) => a.at - b.at);
  const oldestTonight = gentle
    .map((c) => ({ c, at: tonight.indexOf(c.id) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at);
  const ranked = unseenTonight.length > 0 ? unseenTonight : oldestTonight;
  const candidates = ranked.length > 0
    ? ranked.slice(0, Math.max(3, Math.ceil(ranked.length / 3))).map((x) => x.c)
    : gentle;
  const card = candidates[Math.floor(Math.random() * candidates.length)];
  noteSeen(card.id);
  return card;
}

export function markSeen(id: string) {
  noteSeen(id);
}

/** Persisted truth for the seen set. The engine's `seen` is module-scoped, so
 *  resume must re-seed it or cards served before the interruption come back. */
export function seenIds(): string[] {
  return [...seen];
}

export function seedSeen(ids: string[]): void {
  // Tonight's set only (#25): noteSeen() also fed the cross-night rolling
  // window, so seeding a rebuilt night (or the focusCustom hook's whole base
  // deck) flooded/evicted the 800-card recent memory with cards that were
  // not dealt. Cards actually dealt already entered recent at deal time.
  seen.clear();
  for (const id of ids) if (typeof id === 'string' && id) seen.add(id);
}

export function trackLove(ns: NightState, card: Card) {
  if (card.love) {
    ns.loveCounts = ns.loveCounts || {};
    ns.loveCounts[card.love] = (ns.loveCounts[card.love] || 0) + 1;
  }
  if (card.bomb) ns.lastBombIndex = ns.drawIndex;
  ns.lastLevel = clampLevel(card.level);
  // pacing: track same-type runs so draw() can cap them at 2
  if (ns.lastType === card.type) ns.typeRun = (ns.typeRun ?? 0) + 1;
  else {
    ns.lastType = card.type;
    ns.typeRun = 1;
  }
}

// Audio lives solely in ./audio.svelte (single-owner ctx, #17):
// unlockAudio/chime/mute imported from there; the duplicate ctx that used
// to live here was dead (its chime had no importers; App unlocked the wrong ctx).

/** #4 (round-2 reviewer finding, 2026-12-10): is there still a card to deal for a night that
 *  is in its warm landing? One source of truth for "keep playing is true" — the reducer's
 *  endNight probe AND App's resume path both ask this, so a resumed landing keeps the escape
 *  button the fresh landing has. Except = the landing card itself. */
export function probeKeepPlaying(
  mode: Mode,
  decks: DeckId[],
  retired: string[],
  night: NightState,
  except: Card,
  custom: Card[],
): boolean {
  return Boolean(draw(mode, decks, retired, night, except, custom, { probe: true }));
}
