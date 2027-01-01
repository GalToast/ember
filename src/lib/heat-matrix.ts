/**
 * Heat-matrix model.
 *
 * The matrix answers one question at a glance: of everything in the box, what is awake tonight?
 * Three states per cell, and the distinction matters because they are different promises:
 *
 *   awake   in a deck you chose, at or below your edge  -> can be drawn tonight
 *   asleep  in a deck you chose, above your edge        -> exists, withheld by your own limit
 *   off     in a deck you did not choose                -> exists, not on the table
 *
 * (A cell with no cards is simply absent and renders empty.)
 *
 * This lives in a plain module, not the component, because the only thing worth arguing about here is
 * arithmetic — a couple deciding at 11pm must be able to trust that "667 awake" means 667 cards can be
 * drawn. Tests in tests/heat-matrix.test.mjs assert it against the real deck files.
 */

export type CellState = 'awake' | 'asleep' | 'off' | 'absent';

export interface MatrixCell {
  level: number; // 1..10
  count: number; // cards in this deck at this level
  state: CellState;
}

export interface MatrixRow {
  id: string;
  name: string;
  adult: boolean;
  on: boolean; // deck is part of tonight
  cells: MatrixCell[];
  awake: number;
  asleep: number;
  off: number;
  total: number;
}

export interface MatrixModel {
  rows: MatrixRow[];
  awake: number;
  asleep: number;
  off: number;
  total: number;
  ceiling: number;
  decksOn: number;
  decksTotal: number;
  /** Cards per level across the decks in play — the histogram drawn behind the rail. */
  perLevel: number[];
  /** One sentence for a screen reader, because a grid of colour is silence to one. */
  summary: string;
}

const clampLevel = (n: number): number => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 1;
  return Math.min(10, Math.max(1, v));
};

interface DeckLike {
  id: string;
  name?: string;
  adult?: boolean;
  cards: { level?: number }[];
}

export function buildMatrix(
  decks: DeckLike[],
  selected: string[],
  ceilingRaw: number,
  levels = 10,
  totalOverride?: number,
): MatrixModel {
  const ceiling = clampLevel(ceilingRaw);
  const on = new Set(selected);
  const rows: MatrixRow[] = [];
  let awake = 0;
  let asleep = 0;
  let off = 0;
  let total = 0;

  for (const deck of decks) {
    const hist = new Array(levels + 1).fill(0);
    for (const card of deck.cards ?? []) hist[clampLevel(card.level ?? 1)] += 1;

    const isOn = on.has(deck.id);
    const cells: MatrixCell[] = [];
    const row: MatrixRow = {
      id: deck.id,
      name: deck.name ?? deck.id,
      adult: Boolean(deck.adult),
      on: isOn,
      cells,
      awake: 0,
      asleep: 0,
      off: 0,
      total: 0,
    };

    for (let level = 1; level <= levels; level++) {
      const count = hist[level];
      let state: CellState;
      if (count === 0) state = 'absent';
      else if (!isOn) state = 'off';
      else state = level <= ceiling ? 'awake' : 'asleep';

      cells.push({ level, count, state });
      row.total += count;
      if (state === 'awake') row.awake += count;
      if (state === 'asleep') row.asleep += count;
      if (state === 'off') row.off += count;
    }

    awake += row.awake;
    asleep += row.asleep;
    off += row.off;
    total += row.total;
    rows.push(row);
  }

  const perLevel = Array.from({ length: levels }, (_, i) => {
    const level = i + 1;
    return rows.filter((r) => r.on).reduce((sum, r) => sum + (r.cells[level - 1]?.count ?? 0), 0);
  });
  const decksOn = rows.filter((r) => r.on).length;
  const sleepers = rows.filter((r) => r.asleep > 0);
  // totalOverride: static whole-library count when some decks are not yet
  // loaded (placeholder rows carry no cards); the denominator stays true
  // while awake/asleep resolve as chunks land.
  if (totalOverride !== undefined) total = totalOverride;
  const summary =
    `${awake} of ${total} cards are awake tonight at edge ${ceiling}. ` +
    `${asleep} sleep above your edge and ${off} are in decks not on the table. ` +
    (sleepers.length
      ? `Sleeping: ${sleepers.map((r) => `${r.name} ${r.asleep}`).join(', ')}.`
      : 'Nothing is being withheld by the edge.');

  return { rows, awake, asleep, off, total, ceiling, decksOn, decksTotal: rows.length, perLevel, summary };
}

/**
 * The ONE primitive for "how many cards are at or below the edge" — shared by the
 * matrix, Browse and the count recipe so no surface can invent its own arithmetic.
 */
export function cardsAtOrBelow(cards: { level?: number }[], ceilingRaw: number): number {
  const ceiling = clampLevel(ceilingRaw);
  let count = 0;
  for (const card of cards ?? []) {
    if (clampLevel(card.level ?? 1) <= ceiling) count++;
  }
  return count;
}

export interface PoolCounts {
  /** Cards in selected (loaded) decks at or below the edge. */
  count: number;
  /** False while any selected deck's lazy chunk is still unloaded. */
  complete: boolean;
  /** Human-readable derivation, e.g. "579 = Mixup − Inferno, heat ≤ 5". */
  recipe: string;
}

/**
 * Counts honesty (W1 / ruling #59 option A): vibes are named filters within the heat
 * ceiling, deck picks are the only other authority, and the count comes from one function
 * that shows its own recipe. Pure — the caller supplies the vibe's deck set and names.
 */
export function poolRecipe(opts: {
  selected: string[];
  vibeName: string | null;
  vibeDecks: string[] | null;
  ceiling: number;
  loaded: Record<string, { cards: { level?: number }[] } | undefined>;
  deckNames: Record<string, string>;
}): PoolCounts {
  const { selected, vibeName, vibeDecks, loaded, deckNames } = opts;
  const ceiling = clampLevel(opts.ceiling);
  const selectedSet = new Set(selected);
  let count = 0;
  let complete = true;
  for (const id of selected) {
    const deck = loaded[id];
    if (!deck) { complete = false; continue; }
    count += cardsAtOrBelow(deck.cards, ceiling);
  }
  const name = (id: string) => deckNames[id] ?? id;
  const excluded = vibeDecks ? vibeDecks.filter((id) => !selectedSet.has(id)) : [];
  const added = vibeDecks ? selected.filter((id) => !vibeDecks.includes(id)) : [];
  const base = vibeName && vibeDecks
    ? vibeName
    : selected.map(name).join(' · ') || 'No decks';
  // Plain words, not developer math (visual audit 2026-12-30): the headline
  // already carries the count; this line says where the pool came from.
  // Heat is said ONCE on setup (2026-12-30): the slider thumb directly under
  // this line carries the ceiling number, so the recipe no longer repeats
  // "heat up to N" — the count's derivation is decks here + thumb there.
  // Serial list (round-6 critique #13): "without Slow Burn, After Dark, or Curious"
  // — a bare 'or'-chain ("A or B or C") reads broken. One item: plain; two: 'A or B';
  // three+: Oxford comma. Single-exclusion pin in heat-matrix.test.mjs unaffected.
  const list = (ids: string[]) => {
    const ns = ids.map(name);
    if (ns.length <= 1) return ns.join('');
    if (ns.length === 2) return `${ns[0]} or ${ns[1]}`;
    return `${ns.slice(0, -1).join(', ')}, or ${ns[ns.length - 1]}`;
  };
  // Nothing excluded/added and fully loaded: the recipe would only repeat
  // the vibe name already on the tab + Tonight line — say nothing instead.
  if (vibeName && vibeDecks && !excluded.length && !added.length && complete) {
    return { count, complete, recipe: '' };
  }
  const recipe = `${base}`
    + (excluded.length ? ` without ${list(excluded)}` : '')
    + (added.length ? ` plus ${added.map(name).join(' and ')}` : '')
    + (complete ? '' : ' · some decks still loading');
  return { count, complete, recipe };
}

/** Arrow-key semantics for the slider, in one place so the component and its test agree. */
export function stepCeiling(current: number, key: string): number {
  const now = clampLevel(current);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return clampLevel(now + 1);
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampLevel(now - 1);
    case 'PageUp':
      return clampLevel(now + 2);
    case 'PageDown':
      return clampLevel(now - 2);
    case 'Home':
      return 1;
    case 'End':
      return 10;
    default:
      return now;
  }
}
