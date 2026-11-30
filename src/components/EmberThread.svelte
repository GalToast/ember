<script lang="ts">
  // The ember thread — the product's one signature element, used as the connector a round hangs from.
  //
  // It lived as copy-pasted markup with a per-surface gradient id in Closer, Wheel, Shoot and GamesHub.
  // Adding four more copies for the minigames would have made eight, so the games share this component
  // instead. The older four keep their own copies for now: refactoring them mid-session would put working
  // suites at risk for no user-visible gain, and that is a cleanup with its own commit.
  let {
    id,
    turn = '',
    energy = 0.35,
  }: {
    /** unique per surface: linearGradient ids must not collide when two threads are on screen */
    id: string;
    turn?: string;
    /** 0..1 — how awake the thread is. The games use it for whose turn it is. */
    energy?: number;
  } = $props();

  const path = 'M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15';
</script>

<div class="ethread" data-testid="ember-thread" data-turn={turn} style="--thread-energy:{energy}">
  <svg class="ethread-svg" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="ethread-grad-{id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="var(--thread-a)" />
        <stop offset="0.44" stop-color="var(--thread-mid-a)" />
        <stop offset="0.56" stop-color="var(--thread-mid-b)" />
        <stop offset="1" stop-color="var(--thread-b)" />
      </linearGradient>
    </defs>
    <path class="ethread-line" d={path} stroke="url(#ethread-grad-{id})" />
    <path class="ethread-spark" d={path} pathLength="100" />
  </svg>
  <span class="ethread-cap from" aria-hidden="true"></span>
  <span class="ethread-cap to" aria-hidden="true"></span>
</div>
