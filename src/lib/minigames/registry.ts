/**
 * The minigame registry — one place that maps a game id to the component that plays it.
 *
 * Why this exists: `Closer.svelte` used an `{#if game === 'cascade'} … {:else if game === 'life'} …` chain,
 * which means every new game edits a shared component. That is a merge conflict waiting to happen the moment
 * two lanes add two games, and the blueprint asks us to fan out. A registry costs one import line per game
 * and makes the dispatch data.
 *
 * A game is only registered here if it has (a) a pure reducer with its own test, and (b) a journey that plays
 * it to a result. The registry is the roster of games that actually work, not the list of games that exist.
 */
import type { Component } from 'svelte';
import type { GameId } from '../closer';
import Cascade from '../../components/minigames/Cascade.svelte';
import Life from '../../components/minigames/Life.svelte';
import BlindDraw from '../../components/minigames/BlindDraw.svelte';
import Signal from '../../components/minigames/Signal.svelte';
import HotCold from '../../components/minigames/HotCold.svelte';
import Trade from '../../components/minigames/Trade.svelte';
import Stack from '../../components/minigames/Stack.svelte';
import ComplimentRally from '../../components/minigames/ComplimentRally.svelte';
import TheRead from '../../components/minigames/TheRead.svelte';

export interface MinigameEntry {
  /** the component owns its own stages (intro / run / result) and reports its own exit;
   *  oncomplete (D2) fires once when a run reaches its natural end — never on exit
   *  onrecord (D5) fires once for A Life book entry — only used by Life */
  component: Component<{ onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } }>;
  /** the pure reducer module, for docs and for tests that want to name it */
  reducer: string;
  /** optional: whether oncomplete/onrecord are used by this minigame */
  oncomplete?: boolean;
  onrecord?: boolean;
}

export const MINIGAMES: Partial<Record<GameId, MinigameEntry>> = {
  cascade: { component: Cascade, reducer: 'src/lib/minigames/cascade.ts' },
  life: { component: Life, reducer: 'src/lib/minigames/life.ts', onrecord: true },
  'blind-draw': { component: BlindDraw, reducer: 'src/lib/minigames/blind-draw.ts' },
  signal: { component: Signal, reducer: 'src/lib/minigames/signal.ts' },
  'hot-cold': { component: HotCold, reducer: 'src/lib/minigames/hot-cold.ts' },
  trade: { component: Trade, reducer: 'src/lib/minigames/trade.ts' },
  stack: { component: Stack, reducer: 'src/lib/minigames/stack.ts' },
  'compliment-rally': { component: ComplimentRally, reducer: 'src/lib/minigames/compliment-rally.ts', oncomplete: true },
  'the-read': { component: TheRead, reducer: 'src/lib/minigames/the-read.ts', oncomplete: true },
};

export function minigameFor(id: GameId): MinigameEntry | null {
  return MINIGAMES[id] ?? null;
}