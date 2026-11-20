<script lang="ts">
  // The games hub — the door into everything that isn't a card.
  //
  // House style (CONTENT-GUIDE.md): the work is smuggled inside joy, never labeled,
  // never explained. So this screen does not say "closeness exercises" or "teamwork
  // activities" — it says what the thing IS ("Slow Dance", "Whisper It") and how long
  // it takes. The group names are the one concession to legibility, and they are the
  // couple's own words, not a therapy framework.
  //
  // The rows come from GAME_LIST, which src/lib/closer.ts DERIVES from
  // content/games.json. The hub therefore never re-reads the content file: one roster,
  // one list, one set of names.

  import Icon from './Icon.svelte';
  import { GAME_LIST } from '../lib/closer';
  import type { GameDef } from '../lib/closer';

  let {
    onplay,
    onshoot,
    onwheel,
    onclose,
  }: {
    onplay: (g: GameDef) => void;
    onshoot: () => void;
    onwheel: () => void;
    onclose: () => void;
  } = $props();

  const rows: GameDef[] = GAME_LIST;

  const groups = [
    { id: 'closeness', label: 'Closeness' },
    { id: 'teamwork', label: 'Teamwork' },
    { id: 'togetherness', label: 'Togetherness' },
  ];

  const byGroup = (id: string) => rows.filter((g) => g.group === id);
  const span = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s}s`);
</script>

<div class="hub" data-testid="games-hub">
  <header class="hub-head">
    <div class="hub-title">
      <h2>Play a game.</h2>
      <p class="dim">Same night. Different moves.</p>
    </div>
    <button class="x" onclick={onclose} data-testid="games-close" aria-label="Back">✕</button>
  </header>

  <div class="hub-scroll">
    <section>
      <h3>Camera</h3>
      <button class="tile" onclick={onshoot} data-testid="games-shoot">
        <span class="tile-row">
          <span class="tile-name">Shoot</span>
          <Icon name="challenge" size={18} />
        </span>
        <span class="tile-sub">Tap what you see. The camera is optional.</span>
      </button>
    </section>

    <section>
      <h3>Let chance choose</h3>
      <button class="tile" onclick={onwheel} data-testid="games-wheel">
        <span class="tile-row">
          <span class="tile-name">Spin the wheel</span>
          <Icon name="challenge" size={18} />
        </span>
        <span class="tile-sub">It picks. It tells you what it picked. You decide.</span>
      </button>
    </section>

    {#each groups as group (group.id)}
      <section>
        <h3>{group.label}</h3>
        <div class="chips">
          {#each byGroup(group.id) as g (g.id)}
            <button class="chip" onclick={() => onplay(g)} data-testid={`games-game-${g.id}`} title={g.intro}>
              <span class="chip-name">{g.name}</span>
              <span class="chip-meta">{span(g.seconds)}{g.players === 2 ? ' · two phones' : ''}</span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  .hub {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: clamp(16px, 3vmin, 32px);
    z-index: 1;
  }
  .hub-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .hub-head h2 {
    margin: 0;
    font-size: clamp(24px, 4.4vmin, 40px);
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .hub-head p {
    margin: 4px 0 0;
    font-size: clamp(13px, 1.8vmin, 15px);
    color: var(--ink-dim);
  }
  .x {
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: 50%;
    background: var(--glass);
    border: 1px solid var(--edge);
    color: var(--ink-dim);
    font-size: 15px;
    cursor: pointer;
  }
  .hub-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding-bottom: calc(env(safe-area-inset-bottom) + 12px);
  }
  h3 {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .tile {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 16px 18px;
    border-radius: var(--r-lg);
    background: var(--glass);
    border: 1px solid var(--edge);
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .tile:active { transform: scale(0.98); }
  .tile-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .tile-name { font-size: clamp(16px, 2.4vmin, 20px); font-weight: 700; }
  .tile-sub { font-size: 13px; color: var(--ink-dim); }
  .chips { display: flex; flex-wrap: wrap; gap: 10px; }
  .chip {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 52px;
    padding: 10px 16px;
    border-radius: var(--r-pill);
    background: var(--glass);
    border: 1px solid var(--edge);
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .chip:active { transform: scale(0.97); }
  .chip-name { font-weight: 650; font-size: clamp(14px, 1.9vmin, 16px); }
  .chip-meta { font-size: 11px; color: var(--ink-dim); letter-spacing: 0.04em; }
</style>
