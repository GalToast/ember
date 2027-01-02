<script lang="ts">
  import '../lib/ink-press';
  // Ember icon set — hand-drawn quality, currentColor, no emoji ever.
  // Each icon has a slightly organic, "ink on paper" feel — not geometric-perfect.
  export type IconName =
    | 'truth' | 'dare' | 'challenge' | 'ice' | 'topic'
    | 'bomb' | 'flame' | 'timer' | 'pass' | 'skip' | 'soften' | 'end' | 'expand' | 'heart' | 'warning' | 'ban'
    | 'pause' | 'play' | 'volume' | 'volume-x' | 'back' | 'request' | 'target';
  let { name, size = 20 }: { name: IconName; size?: number } = $props();

  // One consistent set (2026-11-25). The previous paths were deliberately "organic" — hand-wobbled
  // circles, off-centre bolts, a chevron standing in for "soften" — which reads as sloppy rather
  // than expressive at the 18-20px sizes the UI actually uses, and several metaphors were unclear
  // (two arrows + a link for "challenge"). These are drawn on a strict 24 grid: circles centred on
  // 12, one stroke weight, round caps, and every shape recognisable at 16px.
  const paths: Record<IconName, string> = {
    // TRUTH — speech bubble with two lines (a statement being made)
    truth: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9.2L5 19.4V16a2.5 2.5 0 0 1-1-2V6.5A2.5 2.5 0 0 1 6.5 4Z M9 9h6 M9 12h4',

    // TARGET — concentric rings + centre dot (Shoot fallback target)
    target: 'M12 21a9 9 0 1 1 9-9M12 18a6 6 0 1 1 6-6M12 15a3 3 0 1 1 3-3M12 12h.01',

    // DARE — lightning bolt, symmetric about the vertical axis
    dare: 'M13.2 2.5 5.5 13.2h5.1L10.8 21.5l7.7-10.7h-5.1l-.2-8.3Z',

    // CHALLENGE — two arrows driving inward (opposition), one line each
    challenge: 'M3.5 8h6.5M20.5 8h-6.5M10 5.2 6.8 8l3.2 2.8M14 5.2 17.2 8 14 10.8 M3.5 17h17',

    // ICE — snowflake, six even spokes
    ice: 'M12 3.2v17.6M4.4 7.6l15.2 8.8M19.6 7.6 4.4 16.4',

    // TOPIC — thought bubble with three dots
    topic: 'M12 4a7.5 7.5 0 0 1 0 15 7.6 7.6 0 0 1-3-.6L4.5 20l1.1-3.6A7.5 7.5 0 0 1 12 4Z M9 11.5h.01M12 11.5h.01M15 11.5h.01',

    // BOMB — round body, fuse, spark
    bomb: 'M10.5 8.6a6.1 6.1 0 1 1 0 12.2 6.1 6.1 0 0 1 0-12.2Z M10.6 8.4c-.2-1.4.6-2.6 2-3 M12.4 4.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z M8 12.4a3.4 3.4 0 0 1 2.5-1.9',
    // REQUEST / invitation / sealed wish — an envelope, stroke-native and unmistakable at 17px.
    // (The bomb glyph read as a male symbol at dock size; the spice badge keeps 'bomb' because its
    // text label disambiguates it, and the token surfaces now carry this instead.)
    request: 'M4.5 6.5h15v11h-15Z M4.8 7.6l7.2 5.3 7.2-5.3',

    // FLAME — flame with an inner curl
    flame: 'M12 2.6c.8 3.1-2.6 4.7-2.6 7.9a2.6 2.6 0 0 0 5.2 0c0-.9.6-1.3 1.1-.7 1.4 1.4 1.8 2.9 1.8 4.4A5.5 5.5 0 0 1 6.5 14c0-4.6 4-6.7 5.5-11.4Z',

    // TIMER — clock face centred on 12, tick on top
    timer: 'M12 20.5a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z M12 8.5V12.5l2.8 1.7 M9.5 2.5h5',

    // PASS — arrow right
    pass: 'M4 12h15M14 7l5 5-5 5',

    // SKIP — plain cross
    skip: 'M6 6l12 12M18 6L6 18',

    // SOFTEN — chevron down onto a baseline: reduce, bring it back down
    soften: 'M4.5 7.5 12 15l7.5-7.5 M4.5 19.5h15',

    // END — power symbol, centred
    end: 'M12 3v8.5 M7.4 5.9a7.6 7.6 0 1 0 9.2 0',

    // EXPAND — four corners
    expand: 'M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5',

    // HEART — the app's mark
    heart: 'M12 20.3c-4.6-3.2-8.2-6.4-8.2-10A4.6 4.6 0 0 1 12 7.3a4.6 4.6 0 0 1 8.2 3c0 3.6-3.6 6.8-8.2 10Z',

    // WARNING — equilateral triangle + exclamation
    warning: 'M12 3.6 2.9 19.6a1.4 1.4 0 0 0 1.2 2.1h15.8a1.4 1.4 0 0 0 1.2-2.1L12 3.6Z M12 9.2v4.4 M12 17.6h.01',

    // PAUSE — two bars
    pause: 'M9 5v14M15 5v14',

    // PLAY — triangle
    play: 'M8 5.5v13l11-6.5Z',

    // VOLUME — speaker with waves
    volume: 'M4 10v4h3.5L12 18V6l-4.5 4H4Z M15.5 9.5a3.8 3.8 0 0 1 0 5',

    // VOLUME-X — speaker with cross
    'volume-x': 'M4 10v4h3.5L12 18V6l-4.5 4H4Z M16 9.5l5 5M21 9.5l-5 5',

    // BACK — arrow left
    back: 'M20 12H5.5M10 7l-5 5 5 5',

    // BAN — circle with a true diagonal
    ban: 'M12 20.6a8.6 8.6 0 1 0 0-17.2 8.6 8.6 0 0 0 0 17.2Z M5.9 5.9l12.2 12.2',
  };
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="filter: url(#ink-press-icon)">
  <path d={paths[name]} />
</svg>

<style>
  svg { display: inline-block; vertical-align: -0.2em; flex: none; }
</style>