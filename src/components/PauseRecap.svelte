<script lang="ts">
  /**
   * PauseRecap — the pause overlay's "tonight so far" (extracted from App.svelte,
   * App-extraction slice 1). Pure presentation: the heat arc, counted stats line,
   * kept-cards chips and keeper line. Keeper picks are reported up via callbacks;
   * the reducer dispatch stays in App so this component never touches night state.
   */
  import type { ArcGeometry, KeptChip, RecapStats } from '../lib/recap';

  let {
    arc,
    stats,
    kept,
    keeperId,
    onToggleKeeper,
    onClearKeeper,
  }: {
    arc: ArcGeometry | null;
    stats: RecapStats;
    kept: KeptChip[];
    keeperId: string | null | undefined;
    onToggleKeeper: (id: string) => void;
    onClearKeeper: () => void;
  } = $props();
</script>

<div class="pause-recap" data-testid="pause-recap">
  {#if arc}
    <svg class="heat-arc" viewBox="0 0 280 44" preserveAspectRatio="none" role="img" aria-label={`heat across ${arc.points.length} card${arc.points.length === 1 ? '' : 's'} tonight`} data-testid="pause-heat-arc" data-points={arc.points.length}>
      {#if arc.points.length > 1}
        <path d={arc.path} fill="none" stroke="var(--ember-soft)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {/if}
      <circle cx={arc.points[arc.points.length - 1].x} cy={arc.points[arc.points.length - 1].y} r="3" fill="var(--ember-soft)" />
    </svg>
  {:else}
    <p class="dim" data-testid="pause-empty">No cards yet.</p>
  {/if}
  <p class="dim" data-testid="pause-stats">{stats.cards} card{stats.cards === 1 ? '' : 's'} · {stats.tokens.a + stats.tokens.b} request{stats.tokens.a + stats.tokens.b === 1 ? '' : 's'} left · {stats.skips} skip{stats.skips === 1 ? '' : 's'} left</p>
  {#if kept.length}
    <div class="kept-row" data-testid="pause-kept" aria-label="cards tonight">
      {#each kept as k (k.id)}
        <button
          type="button"
          class="kept-chip"
          class:picked={keeperId === k.id}
          aria-pressed={keeperId === k.id}
          onclick={() => onToggleKeeper(k.id)}
        >{k.label}</button>
      {/each}
    </div>
    <p class="dim keeper-line" data-testid="pause-keeper-line">
      {#if keeperId}
        Tonight's keeper: {kept.find((k) => k.id === keeperId)?.label ?? 'one card'} · used for art staging only — tap it again or
        <button type="button" class="linklike" data-testid="pause-keeper-clear" onclick={onClearKeeper}>clear it</button>.
      {:else}
        Tap one card above to keep it tonight · used for art staging only.
      {/if}
    </p>
  {/if}
</div>

<style>
  .pause-recap { display: flex; flex-direction: column; gap: 10px; }
  .heat-arc { width: 100%; height: 44px; overflow: visible; }
  .kept-row { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
  .kept-chip { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; padding: 4px 8px; border-radius: 999px; background: color-mix(in srgb, var(--ember-soft) 14%, transparent); color: var(--ink); border: 1px solid transparent; min-height: 32px; }
  .kept-chip.picked { border-color: var(--ember-soft); background: color-mix(in srgb, var(--ember-soft) 28%, transparent); font-weight: 700; }
  .keeper-line { font-size: 11.5px; margin: 2px 0 0; }
  .linklike { background: none; border: 0; padding: 0 2px; color: var(--ember-soft); font: inherit; text-decoration: underline; text-underline-offset: 2px; min-height: 24px; }
</style>
