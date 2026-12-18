<script lang="ts">
  import { getCoachLine } from '../../lib/minigame-coach';

  let { gameId }: { gameId: string } = $props();
  // Derived on the reactive prop without capturing its initial value: shows on the
  // first visit and returns null afterwards (getCoachLine marks localStorage seen).
  const line = $derived(getCoachLine(gameId));
</script>

{#if line}
  <p class="coach-line" data-testid={`coach-line-${gameId}`}>{line}</p>
{/if}

<style>
  .coach-line {
    margin: 0 auto;
    max-width: 36ch;
    padding: 8px 12px;
    border-radius: var(--r-pill);
    border: 1px solid var(--edge);
    background: var(--glass);
    color: var(--ink-dim);
    font-size: 12.5px;
    line-height: 1.4;
    text-align: center;
  }
</style>
