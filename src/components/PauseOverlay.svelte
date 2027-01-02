<script lang="ts">
  import type { ArcGeometry, KeptChip, RecapStats } from '../lib/recap';
  import { dialogFocus } from '../lib/app-focus';

  let {
    recapArc,
    recapLine,
    recapKept,
    keeper,
    pauseOutcomesSentences,
    onkeeperpick,
    onkeeperclear,
    onresume,
    onend,
  }: {
    recapArc: ArcGeometry | null;
    recapLine: RecapStats;
    recapKept: KeptChip[];
    keeper: string | null;
    pauseOutcomesSentences: string[];
    onkeeperpick: (cardId: string) => void;
    onkeeperclear: () => void;
    onresume: () => void;
    /** audit 2026-12-22 #3: one End control is always reachable — pause carries one too */
    onend: () => void;
  } = $props();
</script>

<div class="pause-overlay" data-testid="pause-overlay" role="dialog" aria-modal="true" aria-label="Night paused" use:dialogFocus={{ close: onresume, initial: '[data-testid="pause-resume"]' }}>
  <div class="pause-card glass">
    <h2 class="display">Take your time.</h2>
    <p class="dim">The cards and timers are paused. Nothing moves until you’re ready.</p>
    <!-- UI audit 2026-12-10 #9 asked for the night's economy to be explained on-device.
         The dock legend used to live here as prose; the dock sheet now labels every action
         (Request / Never again / End) and the top bar shows the tokens and the release, so
         the pause screen no longer repeats it. -->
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
      <!-- Issue 473: skips are always available (home copy says so), so the pause ledger does not
           print a "skips left" count that made the product look gamified. Requests stay, they
           are the one scarce thing. -->
      <p class="dim stats" data-testid="pause-stats">{recapLine.cards} card{recapLine.cards === 1 ? '' : 's'} played · {recapLine.tokens.a + recapLine.tokens.b} request{recapLine.tokens.a + recapLine.tokens.b === 1 ? '' : 's'} left</p>
      {#if recapKept.length}
        <div class="kept-row" data-testid="pause-kept" role="group" aria-label="cards tonight">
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
    <div class="pause-actions">
      <button class="btn btn-primary" onclick={onresume} data-testid="pause-resume">Resume the night</button>
      <button class="btn btn-ghost pause-end-btn" onclick={onend} data-testid="pause-end">End the night</button>
    </div>
  </div>
</div>

<style>
  /* Tall entry-card language (AgeGate/Splash): the card owns the screen
     instead of floating in a void; recap is a section card inside it. */
  .pause-overlay { position: fixed; inset: 0; z-index: 80; display: grid; place-items: safe center;
    overflow-y: auto; padding: 16px;
    background: color-mix(in srgb, var(--bg) 86%, transparent);
    backdrop-filter: blur(18px); }
  .pause-card { width: min(94vw, 520px); padding: clamp(24px, 5vmin, 40px);
    display: flex; flex-direction: column; justify-content: space-evenly; gap: 18px; text-align: center;
    border: 1px solid color-mix(in srgb, var(--ember) 28%, var(--edge));
    box-shadow: var(--shadow-float); }
  @media (min-height: 700px) { .pause-card { min-height: min(640px, calc(100dvh - 32px)); } }
  .pause-card h2 { font-size: 34px; }
  .pause-actions { display: flex; flex-direction: column; gap: 10px; }
  /* section card + diamond on its top hairline */
  .pause-recap { position: relative; display: flex; flex-direction: column; gap: 12px;
    padding: 20px 16px 16px; text-align: left;
    border: 1px solid var(--edge); border-radius: var(--r-md);
    background: var(--panel-tint); }
  .pause-recap::before { content: ''; position: absolute; top: -4px; left: 50%; width: 7px; height: 7px;
    transform: translateX(-50%) rotate(45deg);
    background: var(--ember-soft); }
  .heat-arc { width: 100%; height: 36px; overflow: visible; }
  .stats { font-size: 11px; font-weight: 800; letter-spacing: .14em;
    text-transform: uppercase; color: var(--ember-soft); }
  /* kept cards are rows that wrap — never an ellipsis chip */
  .kept-row { display: flex; flex-direction: column; gap: 8px; }
  .kept-chip { width: 100%; min-height: 44px; padding: 10px 14px; text-align: left;
    font-size: 13px; line-height: 1.4; color: var(--ink);
    border: 1px solid var(--edge); border-radius: var(--cta-radius);
    background: var(--panel-tint); }
  .kept-chip.picked { border-color: var(--ember-soft);
    background: color-mix(in srgb, var(--ember-soft) 24%, transparent); font-weight: 700; }
  .keeper-line { font-size: 12.5px; text-align: center; }
  .linklike { padding: 0 2px; color: var(--ember-soft); text-decoration: underline;
    text-underline-offset: 2px; min-height: 44px; }
  .outcomes { font-size: 13px; line-height: 1.5; }
  /* N6b (round-7 Q1 verdict + round-10 fix): End-the-night is the one irreversible
     row in the pause sheet — outline-danger, not a neutral ghost: 1px pink/red rim
     + danger-tinted label, no fill (fill would shout against the quiet sheet). */
  .pause-end-btn { border: 1px solid color-mix(in srgb, var(--pink, #ff5273) 55%, var(--edge));
    color: color-mix(in srgb, var(--pink, #ff5273) 78%, var(--ink)); }
  .pause-end-btn:active { transform: scale(0.98); }
</style>
