<script lang="ts">
  import Icon from './Icon.svelte';
  import { MODES } from '../lib/game.svelte';
  import { buildFinaleLines, shareRecapPng } from '../lib/record/recap';
  import { bumpComprehension } from '../lib/instrument/session-counters';
  /** Internal mode ids leaked into copy ('mixup'); always show the display name. */
  const modeName = (m: string) => MODES.find((x) => x.id === m)?.name ?? m;
  import { onMount } from 'svelte';
  import type { Seed } from '../lib/seeds';

  let { cards, nights, history = [], names = { a: '', b: '' }, tokens = { a: 0, b: 0 }, release = null, seeds = [] as Seed[], recap = null, onAgain, onHome }: {
    cards: number; nights: number; history?: { date: string; cards: number; mode: string; loves?: Record<string, number>; outcomesTop?: { skipped: Array<{ id: string; count: number }>; softened: Array<{ id: string; count: number }> } }[];
    names?: { a: string; b: string }; tokens?: { a: number; b: number };
    release?: { holder: 'a' | 'b'; state: 'held' | 'spent' | 'gifted' } | null;
    /** the night's planted seeds — the reveal is the point of the mechanic */
    seeds?: Seed[];
    /** recap slice 2: counted sentences from the night record + the couple's keeper pick */
    recap?: { cards: number; skips: number; tokens: { a: number; b: number }; keeperLabel: string | null; outcomesSentences?: string[] } | null;
    onAgain: () => void; onHome: () => void;
  } = $props();

  // ---- ember particle canvas (peak-end moment) ----
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let particles: { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number; hue: number }[] = [];

  function resize() {
    if (!canvas) return;
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
  }

  function spawnEmber() {
    if (!ctx || !canvas) return;
    const x = Math.random() * canvas.width;
    const y = canvas.height + 10;
    particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 0.4,
      vy: -0.3 - Math.random() * 0.6,
      life: 0,
      maxLife: 200 + Math.random() * 200,
      size: 1 + Math.random() * 2.5,
      hue: 20 + Math.random() * 30, // ember to gold
    });
  }

  function tick() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // spawn
    if (particles.length < 60 && Math.random() < 0.3) spawnEmber();

    // update + draw
    particles = particles.filter(p => p.life < p.maxLife);
    for (const p of particles) {
      p.life++;
      p.x += p.vx + Math.sin(p.life * 0.02) * 0.3;
      p.y += p.vy;
      // clamp: a float maxLife can leave life past it, and arc() throws on a negative radius
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      const radius = Math.max(0, p.size * alpha);
      if (radius === 0) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 80%, 60%, ${alpha * 0.6})`;
      ctx.fill();
    }

    raf = requestAnimationFrame(tick);
  }

  onMount(() => {
    // respect reduced motion — skip entirely
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  });

  const lines = [
    'One thing you\'re celebrating about them tonight.',
    'One thing you\'re doing again — soon, on purpose.',
    'One thing you said tonight that was brave.',
  ];
  const totalCards = $derived(history.reduce((s, n) => s + n.cards, 0));
  const recent = $derived(history.slice(-3).reverse());
  // Row 16 (round 2): the night log printed "12-10" — US-style, no year, ambiguous after twelve
  // months. Month name, day, two-digit year: readable aloud, fits the chip.
  const fmtNight = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso.slice(5);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
  };
  const firstNight = $derived(history.length ? fmtNight(history[0].date) : fmtNight(new Date().toISOString().slice(0, 10)));
  const longestNight = $derived(history.length ? Math.max(...history.map((n) => n.cards)) : cards);
  const avgCards = $derived(history.length ? Math.round(history.reduce((s, n) => s + n.cards, 0) / nights) : cards);
  const LOVE_NAMES: Record<string, string> = { words: 'words', time: 'time together', touch: 'touch', service: 'care', gifts: 'surprises' };
  const topLove = $derived.by(() => {
    const totals: Record<string, number> = {};
    for (const n of history) for (const [k, v] of Object.entries(n.loves ?? {})) totals[k] = (totals[k] ?? 0) + v;
    const top = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
    return top ? LOVE_NAMES[top[0]] : '';
  });
  const perWeek = $derived.by(() => {
    if (history.length < 2) return '';
    const t0 = new Date(history[0].date).getTime();
    const weeks = Math.max(1, (Date.now() - t0) / (7 * 864e5));
    return ((nights) / weeks).toFixed(1);
  });

  function exportHistory() {
    // plain-text keepsake — the story, not a database dump
    const who = `${names.a || 'You'} & ${names.b || 'them'}`;
    const lines = [`Ember — ${who}`, ''.padEnd(30, '~'), ''];
    for (const n of history) {
      lines.push(`${n.date} — ${n.cards} cards — ${modeName(n.mode)}`);
    }
    lines.push('', `${nights} night${nights === 1 ? '' : 's'}, ${totalCards} cards.`, 'Say them out loud.');
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ember-${who.replace(/[^a-z]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---- finale share (plan 05 §5, task 419) ----
  // The record screen's recap template, rebuilt from tonight's counted slice
  // only: counts and dates leave the phone — never names, card text, keeper
  // label, or outcome sentences (those carry card content). One card at a time:
  // `sharing` gates the button so a double tap can never double-share.
  let sharing = $state(false);
  let shareMsg = $state('');

  async function shareTonight() {
    if (sharing || !recap) return;
    sharing = true;
    shareMsg = '';
    try {
      const outcome = await shareRecapPng(
        buildFinaleLines({
          cards: recap.cards,
          skips: recap.skips,
          tokens: recap.tokens.a + recap.tokens.b, // combined: the night record keeps no turn history
          nights,
        }),
        { filename: 'ember-tonight.png', shareTitle: 'Ember — tonight' },
      );
      if (outcome === 'shared' || outcome === 'downloaded') {
        // #48 observation — the same aggregate recapShares counter Kept bumps
        bumpComprehension('recapShares');
      }
      shareMsg = outcome === 'shared' ? 'Shared.' : outcome === 'downloaded' ? 'Downloaded the card.' : '';
    } catch {
      shareMsg = 'Could not make the card here — the night is safe on this phone.';
    } finally {
      sharing = false;
    }
  }
</script>

<div class="wrap enter">
  <canvas class="ember-canvas" bind:this={canvas} aria-hidden="true"></canvas>
  <div class="glass panel" data-testid="celebration">
    <div class="crown"><Icon name="heart" size={30} /></div>
    <!-- ember thread: the peak-end connector, a slim drawn line under the crown (p1 -> ember -> p2).
         It used to be an absolutely positioned full-panel svg with preserveAspectRatio="none" and no
         non-scaling stroke, so the 2px stroke scaled by the panel height into a ~70px orange ribbon
         that covered recap cards 1-3 (S23/S21 captures 2026-12-22). Now it is a flow ornament at its
         own ratio, with a non-scaling hairline stroke. -->
    <svg class="ember-thread" data-ember-thread aria-hidden="true" focusable="false" viewBox="0 0 100 20" preserveAspectRatio="none">
      <defs>
        <linearGradient id="emberConn" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="var(--p1)" />
          <stop offset="50%" stop-color="var(--ember)" />
          <stop offset="100%" stop-color="var(--p2)" />
        </linearGradient>
      </defs>
      <path class="ember-path" d="M5 12 Q50 2 95 12" fill="none" stroke="url(#emberConn)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round" />
    </svg>
    <h1 class="display">What a night{names.a && names.b ? `, ${names.a} & ${names.b}` : ''}.</h1>
    <p class="stat dim">{cards} card{cards === 1 ? '' : 's'} tonight · night #{nights} of yours</p>
    {#if recap}
      <!-- recap slice 2: the same counted sentences as pause, reconciled with the reducer.
           Per-seat split fallback (review condition 1): the night record carries no turn
           HISTORY, only the current turn, so a per-seat split cannot be attributed honestly
           here — combined request counts are shown instead of fabricating a split. -->
      <p class="stat dim" data-testid="finale-recap-stats">{recap.cards} card{recap.cards === 1 ? '' : 's'} · {recap.tokens.a + recap.tokens.b} request{recap.tokens.a + recap.tokens.b === 1 ? '' : 's'} left · {recap.skips} skip{recap.skips === 1 ? '' : 's'} left</p>
      {#if recap.keeperLabel}
        <p class="keeper dim" data-testid="finale-keeper"><Icon name="heart" size={13} /> tonight's keeper: {recap.keeperLabel}</p>
      {/if}
      {#if recap.outcomesSentences && recap.outcomesSentences.length > 0}
        <div class="outcomes" data-testid="finale-outcomes">
          {#each recap.outcomesSentences as sentence, i (sentence + i)}
            <p class="dim">{sentence}</p>
          {/each}
        </div>
      {/if}
    {/if}
    {#if tokens.a + tokens.b > 0}
      <div class="finale" data-testid="token-finale">
        <Icon name="request" size={16} />
        <span>
          <!-- Request tokens are invitations, not orders. The finale keeps that same
               consent-first register at the peak-end moment. -->
          {tokens.a + tokens.b} request token{tokens.a + tokens.b === 1 ? '' : 's'} unspent.
          {#if tokens.a > 0 && tokens.b > 0}
            Neither spent everything — each of you can name one unspent request together, or simply let it go.
          {:else if tokens.a > 0}
            {names.a || 'You'} still hold {tokens.a} — an invitation for next time, never a debt.
          {:else}
            {names.b || 'They'} still hold {tokens.b} — an invitation for next time, never a debt.
          {/if}
        </span>
      </div>
    {/if}
    {#if nights >= 2}
      <p class="streak dim">{nights} nights · <span data-testid="total-cards">{totalCards}</span> cards all time</p>
    {/if}
    {#if release && release.state !== 'held'}
      <p class="rel-line dim" data-testid="release-line">
        {#if release.state === 'spent'}You chose your last move together tonight.{:else}The release changed hands tonight — that's the good stuff.{/if}
      </p>
    {/if}
    {#if seeds.length > 0}
      <!-- SEED REVEAL: the payoff of two-sided authorship. Until this moment the
           card carried no author, so naming them here is the point of the mechanic
           rather than a formality. Boundaries are honoured but never quoted. -->
      <div class="seeds" data-testid="seed-reveal">
        <div class="s-label dim">planted before the night</div>
        {#each seeds as s (s.who)}
          <div class="s-row" data-testid="seed-reveal-row" data-who={s.who}>
            <span class="s-who">{s.who === 'a' ? (names.a || 'One of you') : (names.b || 'One of you')}</span>
            <span class="s-text">“{s.wish}”</span>
            {#if s.at}
              <span class="s-when dim">came up as card {s.at}</span>
            {:else}
              <span class="s-when dim">never came up</span>
            {/if}
          </div>
        {/each}
        {#if seeds.some((s) => s.boundary)}
          <p class="s-boundary dim" data-testid="seed-boundary-honoured">One line stayed off the table, exactly as asked.</p>
        {/if}
      </div>
    {/if}
    {#if nights >= 3}
      <div class="insights" data-testid="insights">
        <div class="i-row"><span class="i-label">first night</span><span class="i-val">{firstNight}</span></div>
        <div class="i-row"><span class="i-label">longest night</span><span class="i-val">{longestNight} cards</span></div>
        <div class="i-row"><span class="i-label">avg night</span><span class="i-val"><span data-testid="average-cards">{avgCards}</span> cards</span></div>
        {#if topLove}
          <div class="i-row"><span class="i-label">you run on</span><span class="i-val">{topLove}</span></div>
        {/if}
        {#if nights >= 5}
          <div class="i-row"><span class="i-label">weekly rhythm</span><span class="i-val">{perWeek}/week</span></div>
        {/if}
      </div>
    {/if}
    <ol>
      {#each lines as line, i (line + i)}
        <li>{line}</li>
      {/each}
    </ol>
    {#if recent.length > 0}
      <div class="history">
        <div class="h-label dim">your nights</div>
        <!-- Key by date+mode+slot: two nights finished the same day in the same mode (Keep
             going -> play -> end again) used to collide with each_key_duplicate and crashed
             Celebration into the recovery screen (reproduced 2026-12-22, audit #3). -->
        {#each recent as n, i (n.date + n.mode + i)}
          <span class="h-chip">{fmtNight(n.date)} · {n.cards} · {modeName(n.mode)}</span>
          {#if n.outcomesTop?.skipped?.length}
            <span class="h-chip" data-testid="night-outcomes-skipped">skipped most ×{n.outcomesTop.skipped[0].count}</span>
          {/if}
          {#if n.outcomesTop?.softened?.length}
            <span class="h-chip" data-testid="night-outcomes-softened">softened most ×{n.outcomesTop.softened[0].count}</span>
          {/if}
        {/each}
      </div>
    {/if}
    <p class="dim close">Say them out loud. The phone can wait — it always could.</p>
    <div class="row">
      <button class="btn btn-ghost" onclick={onHome}>Change the mode</button>
      <button class="btn btn-primary" onclick={onAgain}>Keep going</button>
    </div>
    {#if recap}
      <button
        class="btn btn-ghost share"
        type="button"
        data-testid="finale-share"
        onclick={shareTonight}
        disabled={sharing}
        aria-busy={sharing}
        title="share tonight as a card image — counts and dates only: no names, no card text, nothing private leaves the phone"
      >
        {sharing ? 'Making the card…' : 'Share tonight'}
      </button>
      {#if shareMsg}
        <!-- Plain visible status: Celebration is deliberately NOT in the
             live-region allowlist (tests/live-region-policy.test.mjs) — one
             polite region per screen, and this screen has none yet. -->
        <p class="share-msg dim" data-testid="finale-share-msg">{shareMsg}</p>
      {/if}
    {/if}
    {#if nights >= 1}
      <button class="btn btn-ghost export" data-testid="export-history" onclick={exportHistory} title="write your night history to a text file — stays on your device until you share it">
        Write our story down
      </button>
    {/if}
  </div>
</div>

<style>
  .wrap { flex: 1; display: grid; place-items: center; padding: clamp(20px, 4vmin, 48px); z-index: 1; overflow-y: auto; position: relative; }
  .ember-canvas {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 0;
  }
  .panel { position: relative; z-index: 1; }
  .panel {
    width: min(92vw, 640px);
    padding: clamp(26px, 4.6vmin, 52px);
    display: flex; flex-direction: column; align-items: center;
    gap: clamp(12px, 2.2vmin, 22px); text-align: center;
    /* The ambient Mesh orb sits BEHIND the panel, but .glass is only 4.5% white, so the
       orange blob bled through and the dim recap text became unreadable (probe 2026-12-22:
       div.orb 722x722 under .wrap z=1 - a contrast problem, not a stacking one). A real
       dark base keeps the warmth while the text stays legible over any background. */
    background: color-mix(in srgb, #140d12 80%, transparent);
    box-shadow: var(--shadow-card), 0 0 40px var(--deep);
  }
  .crown { color: var(--ember); filter: drop-shadow(0 0 18px rgba(255, 122, 61, 0.5)); }
  h1 { font-size: clamp(28px, 5.6vmin, 52px); }
  .stat {
    font-size: clamp(13px, 1.7vmin, 16px);
    letter-spacing: 0.08em;
    animation: countup 0.8s var(--spring) both;
  }
  @keyframes countup { from { transform: scale(0.9); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .streak { font-size: clamp(12px, 1.6vmin, 15px); color: var(--ember-soft); font-weight: 700; letter-spacing: 0.06em; }
  .rel-line { font-size: clamp(13px, 1.8vmin, 16px); color: var(--ember-soft); font-style: italic; }
  .insights {
    width: 100%; display: flex; flex-direction: column; gap: 8px;
    padding: 14px 18px; border-radius: 16px;
    background: var(--glass); border: 1px solid var(--edge);
  }
  .i-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .i-label { color: var(--ink-dim); font-size: clamp(12px, 1.6vmin, 14px); letter-spacing: 0.08em; text-transform: uppercase; }
  .i-val { color: var(--ink); font-weight: 700; font-size: clamp(14px, 2vmin, 18px); font-variant-numeric: tabular-nums; }
  .finale {
    display: flex; align-items: flex-start; gap: 10px;
    width: 100%;
    padding: 13px 16px; border-radius: 16px;
    background: linear-gradient(135deg, rgba(179, 69, 31, 0.35), rgba(143, 29, 58, 0.3));
    border: 1px solid var(--ember);
    color: #ffd9a0; font-size: clamp(13px, 1.9vmin, 17px); font-weight: 600;
    text-align: left;
    line-height: 1.45;
  }
  ol { list-style: none; display: flex; flex-direction: column; gap: 10px; counter-reset: n; width: 100%; }
  li {
    counter-increment: n; padding: 14px 18px; border-radius: 16px;
    background: var(--glass); border: 1px solid var(--edge);
    font-size: clamp(15px, 2.2vmin, 20px);
  }
  li::before {
    content: counter(n);
    display: inline-grid; place-items: center; width: 24px; height: 24px; margin-right: 10px;
    border-radius: 50%; background: linear-gradient(135deg, var(--ember), var(--p2));
    font-size: 13px; font-weight: 800;
  }
  .history { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; align-items: center; }  .h-label { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; width: 100%; }
  .h-chip {
    padding: 6px 14px; border-radius: 999px; background: var(--glass);
    border: 1px solid var(--edge); font-size: clamp(11px, 1.5vmin, 13px);
    transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s var(--spring);
  }
  .h-chip:hover { border-color: var(--ember); color: var(--ink); box-shadow: 0 0 12px rgba(255, 122, 61, 0.25); transform: scale(1.05); }
  .close { font-size: clamp(13px, 1.8vmin, 16px); font-style: italic; }
  /* ---- seed reveal ---- */
  .seeds {
    width: 100%; display: flex; flex-direction: column; gap: 8px;
    padding: 14px 18px; border-radius: 16px;
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.14), rgba(143, 29, 58, 0.12));
    border: 1px solid rgba(255, 122, 61, 0.45);
    text-align: left;
  }
  .s-label { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; }
  .s-row { display: flex; flex-direction: column; gap: 2px; }
  .s-who { color: var(--ember-soft); font-weight: 700; font-size: clamp(12px, 1.7vmin, 15px); letter-spacing: 0.04em; }
  .s-text { color: var(--ink); font-size: clamp(14px, 2vmin, 18px); line-height: 1.4; font-style: italic; }
  .s-when { font-size: 11.5px; letter-spacing: 0.06em; }
  .s-boundary { font-size: clamp(12px, 1.6vmin, 14px); font-style: italic; margin-top: 2px; }
  .row { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; margin-top: 6px; }
  /* ember thread: slim ornament under the crown; non-scaling stroke keeps it a hairline at
     any width, and it draws in from the left once (the old stretched ribbon covered text). */
  .ember-thread {
    width: min(100%, 260px);
    height: 26px;
    flex: none;
    margin-top: -6px;
    overflow: visible;
    filter: drop-shadow(0 0 6px rgba(255, 122, 61, 0.45));
    /* Settle-in only. Do NOT dash this path: with non-scaling-stroke Chrome measures
       dashes in screen px (not pathLength units), so a dasharray=100 draw-in left a
       ~90px hole at the apex of the 260px-wide hairline (probe 2026-12-22). */
    animation: thread-in 0.9s var(--spring) 0.15s both;
  }
  @keyframes thread-in {
    from { opacity: 0; transform: translateY(4px) scaleX(0.86); }
    to { opacity: 1; transform: none; }
  }
  /* ember thread: static reduced-motion fallback in celebration */
  @media (prefers-reduced-motion: reduce) {
    .ember-thread { animation: none; }
  }

  .export { margin-top: 10px; font-size: clamp(13px, 1.7vmin, 15px); opacity: 0.85; }
  .share { margin-top: 10px; font-size: clamp(13px, 1.7vmin, 15px); opacity: 0.85; }
  .share-msg { font-size: clamp(12px, 1.6vmin, 14px); margin-top: -4px; }
</style>
