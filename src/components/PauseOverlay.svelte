<script lang="ts">
  import type { ArcGeometry, KeptChip, RecapStats } from '../lib/recap';

  let {
    recapArc,
    recapLine,
    recapKept,
    keeper,
    pauseOutcomesSentences,
    onkeeperpick,
    onkeeperclear,
    onresume,
  }: {
    recapArc: ArcGeometry | null;
    recapLine: RecapStats;
    recapKept: KeptChip[];
    keeper: string | null;
    pauseOutcomesSentences: string[];
    onkeeperpick: (cardId: string) => void;
    onkeeperclear: () => void;
    onresume: () => void;
  } = $props();
</script>

<div class="pause-overlay" data-testid="pause-overlay" role="dialog" aria-modal="true" aria-label="Night paused">
  <div class="pause-card glass">
    <h2 class="display">Take your time.</h2>
    <p class="dim">The cards and timers are paused. Nothing moves until you’re ready.</p>
    <!-- UI audit 2026-12-10 #9: the night's economy (request tokens, the release) had no
         on-device explanation — only title tooltips, which do not exist on touch. The pause
         screen is the night's manual: the dock legend lives here, at zero play-screen cost. -->
    <p class="pause-legend dim">your dock — soften · skip · games · next · more (request, never again, end)</p>
    <div class="pause-recap" data-testid="pause-recap">
      {#if recapArc}
        <svg class="heat-arc" viewBox="0 0 280 44" preserveAspectRatio="none" role="img" aria-label={`heat across ${recapArc.points.length} card${recapArc.points.length === 1 ? '' : 's'} played tonight`} data-testid="pause-heat-arc" data-points={recapArc.points.length}>
          {#if recapArc.points.length > 1}
            <path d={recapArc.path} fill="none" stroke="var(--ember-soft)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          {/if}
          <circle cx={recapArc.points[recapArc.points.length - 1].x} cy={recapArc.points[recapArc.points.length - 1].y} r="3" fill="var(--ember-soft)" />
        </svg>
      {:else}
        <p class="dim" data-testid="pause-empty">No cards yet.</p>
      {/if}
      <p class="dim" data-testid="pause-stats">{recapLine.cards} card{recapLine.cards === 1 ? '' : 's'} played · {recapLine.tokens.a + recapLine.tokens.b} request{recapLine.tokens.a + recapLine.tokens.b === 1 ? '' : 's'} left · {recapLine.skips} skip{recapLine.skips === 1 ? '' : 's'} left</p>
      {#if recapKept.length}
        <div class="kept-row" data-testid="pause-kept" aria-label="cards tonight">
          {#each recapKept as k (k.id)}
            <button
              type="button"
              class="kept-chip"
              class:picked={keeper === k.id}
              aria-pressed={keeper === k.id}
              onclick={() => (keeper === k.id ? onkeeperclear() : onkeeperpick(k.id))}
            >{k.label}</button>
          {/each}
        </div>
        <p class="dim keeper-line" data-testid="pause-keeper-line">
          {#if keeper}
            Tonight's keeper: {recapKept.find((k) => k.id === keeper)?.label ?? 'one card'} · tap it again or
            <button type="button" class="linklike" data-testid="pause-keeper-clear" onclick={onkeeperclear}>clear it</button>.
          {:else}
            Tap one card above to keep it tonight.
          {/if}
        </p>
      {/if}
      {#if pauseOutcomesSentences.length > 0}
        <div class="outcomes" data-testid="pause-outcomes">
          {#each pauseOutcomesSentences as sentence (sentence)}
            <p class="dim">{sentence}</p>
          {/each}
        </div>
      {/if}
    </div>
    <button class="btn primary" onclick={onresume} data-testid="pause-resume">Resume the night</button>
  </div>
</div>

<style>
  .pause-overlay { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(18px); }
  .pause-card { width: min(92vw, 520px); padding: clamp(24px, 5vmin, 44px); display: flex; flex-direction: column; gap: 16px; text-align: center; }
  .pause-card h2, .pause-card p { margin: 0; }
  .pause-legend { font-size: 11.5px; letter-spacing: 0.04em; }
  .pause-recap { display: flex; flex-direction: column; gap: 10px; }
  .heat-arc { width: 100%; height: 44px; overflow: visible; }
  .kept-row { display: flex; flex-wrap: wrap; gap: 6px; padding-bottom: 2px; }
  .kept-chip { flex: 0 1 auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; padding: 4px 8px; border-radius: 999px; background: color-mix(in srgb, var(--ember-soft) 14%, transparent); color: var(--ink); border: 1px solid transparent; min-height: 32px; }
  .kept-chip.picked { border-color: var(--ember-soft); background: color-mix(in srgb, var(--ember-soft) 28%, transparent); font-weight: 700; }
  .keeper-line { font-size: 11.5px; margin: 2px 0 0; }
  .linklike { background: none; border: 0; padding: 0 2px; color: var(--ember-soft); font: inherit; text-decoration: underline; text-underline-offset: 2px; min-height: 24px; }
  /* App's scoped .btn.primary rule cannot cross this component boundary. */
  .btn.primary {
    background: linear-gradient(135deg, var(--ember) -10%, var(--p2) 70%, var(--p2-deep) 140%); border-color: transparent;
    box-shadow: 0 10px 30px var(--glow-warm); color: var(--ink);
  }
</style>
