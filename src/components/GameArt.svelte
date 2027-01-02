<script lang="ts">
  // Bespoke line-art motifs for the Games Hub "Game Boxes" direction.
  // Every motif is drawn on the same 64-grid with currentColor so the tile's
  // shared accent token (--accent / --ember / --p1 / --p2) drives the art band.
  // Decorative only — the tile's name/meta/intro carry the accessible copy.
  let { id, className = '' }: { id: string; className?: string } = $props();
</script>

<svg
  class={className}
  data-art={id}
  viewBox="0 0 64 64"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if id === 'shoot'}
    <path d="M8 20V8h12M44 8h12v12M56 44v12H44M20 56H8V44" />
    <circle cx="32" cy="32" r="11" />
    <circle cx="32" cy="32" r="4" />
    <path d="M32 32h.01" />
  {:else if id === 'wheel'}
    <circle cx="32" cy="32" r="22" />
    <path d="M32 10v44M10 32h44M17 17l30 30M47 17 17 47" />
    <path d="M32 32 44 18a20 20 0 0 1 9 15Z" fill="currentColor" opacity=".55" stroke="none" />
  {:else if id === 'tower'}
    <rect x="12" y="42" width="36" height="11" rx="3" />
    <rect x="15" y="29" width="30" height="11" rx="3" />
    <rect x="18" y="16" width="24" height="11" rx="3" />
    <path d="M33 16 49 7l5 10-16 9Z" />
  {:else if id === 'pulse'}
    <path d="M6 33h10l5-14 8 28 7-22 5 8h17" />
    <circle cx="16" cy="33" r="2" fill="currentColor" stroke="none" />
    <circle cx="48" cy="33" r="2" fill="currentColor" stroke="none" />
  {:else if id === 'life'}
    <circle cx="25" cy="30" r="14" />
    <circle cx="39" cy="34" r="14" />
    <path d="M13 46c5-8 9-8 13 0 4-7 9-7 14 0" />
  {:else if id === 'blind-draw'}
    <path d="M7 24c7-9 15-13 25-13s18 4 25 13c-7 9-15 13-25 13S14 33 7 24Z" />
    <circle cx="32" cy="24" r="6" />
    <path d="M19 43c5-4 9-4 13 2 4-6 8-6 13-2" />
  {:else if id === 'signal'}
    <circle cx="17" cy="22" r="7" />
    <circle cx="32" cy="16" r="7" />
    <circle cx="47" cy="22" r="7" />
    <path d="M17 32v16M32 26v22M47 32v16" />
    <path d="M8 44c3 4 7 4 10 0M43 44c3 4 7 4 10 0" />
  {:else if id === 'cascade'}
    <rect x="8" y="34" width="15" height="15" rx="3" />
    <rect x="25" y="25" width="15" height="15" rx="3" />
    <rect x="42" y="16" width="15" height="15" rx="3" />
    <path d="M23 40h2M40 31h2M16 34l4-5M33 25l4-5" />
  {:else if id === 'trade'}
    <rect x="8" y="18" width="20" height="28" rx="4" />
    <rect x="36" y="18" width="20" height="28" rx="4" />
    <path d="M28 26h8M33 22l3 4-3 4M36 42h-8M31 38l-3 4 3 4" />
  {:else if id === 'hot-cold'}
    <circle cx="32" cy="32" r="6" fill="currentColor" opacity=".55" stroke="none" />
    <path d="M32 10c0 8-9 11-9 21a9 9 0 0 0 18 0c0-5-3-7-4-11-2 3-3 5-5 5 1-5 0-9 0-15Z" />
    <path d="M10 22c-3 6-3 14 0 20M54 22c3 6 3 14 0 20" />
  {:else if id === 'stack'}
    <rect x="20" y="42" width="24" height="10" rx="2" />
    <rect x="22" y="31" width="20" height="10" rx="2" />
    <rect x="24" y="20" width="16" height="10" rx="2" />
    <path d="M32 12v-5M18 16l-3-4M46 16l3-4" />
  {:else if id === 'compliment-rally'}
    <path d="M8 14h34a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H26l-9 9v-9h-9a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6Z" />
    <path d="M25 19l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7Z" />
  {:else if id === 'the-read'}
    <path d="M14 38v6l6-6" />
    <rect x="6" y="8" width="34" height="21" rx="7" />
    <circle cx="17" cy="18.5" r="2" fill="currentColor" stroke="none" />
    <circle cx="24" cy="18.5" r="2" fill="currentColor" stroke="none" />
    <circle cx="31" cy="18.5" r="2" fill="currentColor" stroke="none" />
    <path d="M56 62l-6-6" />
    <rect x="24" y="31" width="34" height="22" rx="7" />
    <circle cx="41" cy="42" r="7" />
    <circle cx="41" cy="42" r="2.2" fill="currentColor" stroke="none" />
  {:else if id === 'hold-thought'}
    <path d="M6 32c8-10 17-15 26-15s18 5 26 15c-8 10-17 15-26 15S14 42 6 32Z" />
    <circle cx="32" cy="32" r="9" />
    <circle cx="32" cy="32" r="2.5" fill="currentColor" stroke="none" />
    <path d="M32 12v-6M18 15l-3-5M46 15l3-5" />
  {:else}
    <circle cx="32" cy="32" r="18" />
    <path d="M32 22v20M22 32h20" />
  {/if}
</svg>
