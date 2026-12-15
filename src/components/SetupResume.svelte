<script lang="ts">
  import Icon from './Icon.svelte';

  interface Props {
    resumeLabel: string;
    onResume: () => void;
    onRestart: () => void;
    showFreshForm: boolean;
  }

  let { resumeLabel, onResume, onRestart, showFreshForm = $bindable() }: Props = $props();

  // 'start fresh instead' sits one thumb-width under 'Resume your night' and throws away a night
  // in progress. It now asks first (2026-11-25); the confirm is inline so it never leaves setup.
  let freshArmed = $state(false);
</script>

{#if resumeLabel}
  <!-- ONE ROW (2026-11-28): the resume pill stacked above a separate 'start fresh' link measured ~110px
       on the S23 — with a saved night that alone pushed Start off the first screen. Same controls, same
       testids, one line. -->
  <div class="resume-row" data-testid="resume-row">
    <button class="resume" onclick={onResume}>
      <Icon name="pass" size={15} /> {resumeLabel}
    </button>
    <!-- UX-12 (audit 2026-11-10): the resume counter grows unbounded across test sessions
         and there was no way to discard an old night. A quiet 'start fresh' link, not a
         destructive-looking control — most nights you just resume. -->
    {#if freshArmed}
      <div class="fresh-confirm" role="alertdialog" aria-label="Discard this night?">
        <span class="fc-q">Discard the night in progress?</span>
        <button class="fresh fc-yes" data-testid="fresh-confirm" onclick={() => { freshArmed = false; onRestart(); }}>Yes, start over</button>
        <button class="fresh fc-no" data-testid="fresh-cancel" onclick={() => (freshArmed = false)}>Keep it</button>
      </div>
    {:else}
      <button class="fresh" data-testid="fresh" onclick={() => (freshArmed = true)}>start fresh</button>
    {/if}
  </div>
  <p class="resume-or dim">{showFreshForm ? 'Resuming keeps tonight as-is — starting below begins a new night.' : 'Resuming keeps tonight as-is.'}</p>
  <button class="fresh-form-toggle" data-testid="fresh-form-toggle" aria-expanded={showFreshForm} onclick={() => (showFreshForm = !showFreshForm)}>{showFreshForm ? 'Hide new-night setup' : 'Start a new night instead'}</button>
{/if}

<style>
  .resume-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex-wrap: nowrap;
  }
  .resume-row .resume {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding: 11px 12px;
    font-size: clamp(12px, 1.7vmin, 14px);
  }
  .resume-row .fresh {
    flex: none;
    min-height: 44px;
    border: 0;
    background: none;
    color: var(--ink-dim);
    font-size: 11.5px;
    text-decoration: underline;
    text-underline-offset: 3px;
    padding: 0 6px;
  }

  .resume {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    /* 44px floor */
    padding: 11px 22px;
    border-radius: var(--r-pill);
    background: rgba(126, 201, 138, 0.1);
    border: 1px solid rgba(126, 201, 138, 0.4);
    color: var(--good);
    font-weight: 600;
    font-size: clamp(13px, 1.8vmin, 15px);
  }

  .fresh-confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px 14px;
    padding: 8px 12px;
    border-radius: var(--r-sm);
    border: 1px solid rgba(255, 122, 61, 0.45);
    background: rgba(179, 69, 31, 0.12);
  }
  .fc-q {
    font-size: 13px;
    color: var(--ink);
  }
  .fresh-confirm .fresh {
    margin: 0;
    min-height: 44px;
  }
  .fc-yes {
    color: var(--ember-soft);
    font-weight: 700;
  }

  .fresh-form-toggle {
    display: block;
    margin: 4px auto 0;
    min-height: 44px;
    padding: 6px 14px;
    background: none;
    border: 0;
    color: var(--ink-dim);
    font-size: 12.5px;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  /* UX-12: quiet link-style discard for a stale night */
  .fresh {
    display: block;
    margin: 8px auto 0;
    padding: 6px 14px;
    background: none;
    border: none;
    color: var(--ink-dim);
    font-size: 12.5px;
    text-decoration: underline;
    text-underline-offset: 3px;
    min-height: 44px;
    /* was 36: a destructive action needs a reliable target */
  }

  /* NOTE: `.resume-or` had NO rule in Setup.svelte (only the global .dim
     color from app.css) — deliberately no block here; a pure move must not
     invent styling. */

  /* Landscape phones (<=460px tall). Measured 2026-11-25 at 780x360: the column needed 709px
     against a 360px fold, so the CTA sat at y=446 — completely off screen — and the four vibe
     tiles stacked two-by-two. Landscape is a real surface here: the Android manifest sets no
     screenOrientation, so the app rotates. One row of vibes, no blurbs, no brand, and the CTA
     lands inside the fold; the secondary entries stay below it. */
  @media (max-height: 460px) {
    .resume, .fresh {
      min-height: 40px;
    }
  }
</style>