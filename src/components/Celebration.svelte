<script lang="ts">
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import type { Seed } from '../lib/seeds';
  import { buildFinaleLines, shareRecapPng } from '../lib/record/recap';
  import { bumpComprehension } from '../lib/instrument/session-counters';
  import { MODES } from '../lib/game.svelte';
  const modeName = (id: string) => MODES.find((m) => m.id === id)?.name ?? id;

  let { cards, nights, history = [], names = { a: '', b: '' }, tokens = { a: 0, b: 0 }, release = null, seeds = [] as Seed[], recap = null, onAgain, onHome }: {
    cards: number; nights: number; history?: { date: string; cards: number; mode: string; loves?: Record<string, number> }[];
    names?: { a: string; b: string }; tokens?: { a: number; b: number };
    release?: { holder: 'a' | 'b'; state: 'held' | 'spent' | 'gifted'; gifted?: boolean } | null;
    /** the night's planted seeds — the reveal is the point of the mechanic */
    seeds?: Seed[];
    /** recap slice 2: counted sentences from the night record + the couple's keeper pick */
    recap?: { cards: number; skips: number; tokens: { a: number; b: number }; keeperLabel: string | null } | null;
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

  // Finale share (plan 05 §5, task #419): tonight's counted slice through the
  // same recap template as the record screen. Counts/dates only — the slice
  // builder never sees names or card text. Disabled while a share is in
  // flight so a double tap cannot double-count or stack sheets.
  let sharing = $state(false);
  let shareMsg = $state('');
  async function shareFinale() {
    if (sharing) return;
    sharing = true;
    shareMsg = '';
    try {
      const outcome = await shareRecapPng(buildFinaleLines({
        cards: recap?.cards ?? cards,
        skips: recap?.skips ?? 0,
        tokens: recap ? recap.tokens.a + recap.tokens.b : tokens.a + tokens.b,
        nights,
        nightDate: history[history.length - 1]?.date,
      }), { filename: 'ember-tonight.png', shareTitle: 'Ember — tonight' });
      if (outcome === 'shared' || outcome === 'downloaded') bumpComprehension('recapShares');
      shareMsg = outcome === 'shared' ? 'Shared.' : outcome === 'downloaded' ? 'Downloaded the card.' : '';
    } catch {
      shareMsg = 'Could not make the card here — tonight is safe on this phone.';
    } finally {
      sharing = false;
    }
  }

  function exportHistory() {
    // plain-text keepsake — the story, not a database dump
    const who = `${names.a || 'You'} & ${names.b || 'them'}`;
    const lines = [`Ember — ${who}`, ''.padEnd(30, '~'), ''];
    for (const n of history) {
      lines.push(`${n.date} — ${n.cards} cards — ${n.mode}`);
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
</script>

<div class="wrap enter">
  <canvas class="ember-canvas" bind:this={canvas} aria-hidden="true"></canvas>
  <div class="glass panel" data-testid="celebration">
    <div class="crown"><Icon name="heart" size={30} /></div>
    <h1 class="display">What a night{names.a && names.b ? `, ${names.a} & ${names.b}` : ''}.</h1>
    <!-- jeweller's hairline, setup language: p1 light through ember to p2, cut diamond where they meet -->
    <div class="thread" aria-hidden="true"><span></span></div>
    {#if recap}
      <!-- recap slice 2: the same counted sentences as pause, reconciled with the reducer.
           Per-seat split fallback (review condition 1): the night record carries no turn
           HISTORY, only the current turn, so a per-seat split cannot be attributed honestly
           here — combined request counts are shown instead of fabricating a split; the
           token-finale banner below carries the per-player remainder.
           ROUND-6 #8: the standalone stat line and this line both printed the card count —
           merged into ONE line (count said once, 'together' kills the 3+3-vs-6 ambiguity;
           the no-recap fallback keeps the original standalone line). Pins: reporting.journey
           wants "N cards tonight" + "night #N of yours" on the screen; recap.journey wants
           /N cards/ on this testid and no NaN. -->
      <p class="stat dim" data-testid="finale-recap-stats">{recap.cards} card{recap.cards === 1 ? '' : 's'} tonight · night #{nights} of yours · {recap.tokens.a + recap.tokens.b} request{recap.tokens.a + recap.tokens.b === 1 ? '' : 's'} left together · {recap.skips} skip{recap.skips === 1 ? '' : 's'} left</p>
      {#if recap.keeperLabel}
        <p class="keeper dim" data-testid="finale-keeper"><Icon name="heart" size={13} /> tonight's keeper: {recap.keeperLabel}</p>
      {/if}
    {/if}
    {#if !recap}
      <p class="stat dim">{cards} card{cards === 1 ? '' : 's'} tonight · night #{nights} of yours</p>
    {/if}
    {#if tokens.a + tokens.b > 0}
      <div class="finale" data-testid="token-finale">
        <Icon name="request" size={16} />
        <span>
          <!-- Request tokens are invitations, not orders. The finale keeps that same
               consent-first register at the peak-end moment. ROUND-6 #8: the combined
               count moved to the recap line ('left together'); this banner names the
               per-player remainder ('unspent' kept for the tokens.journey pin). -->
          {tokens.a + tokens.b} request token{tokens.a + tokens.b === 1 ? '' : 's'} unspent.
          {#if tokens.a > 0 && tokens.b > 0}
            {names.a ? `${names.a} holds` : 'You hold'} {tokens.a} · {names.b ? `${names.b} holds` : 'they hold'} {tokens.b} — name one unspent request together, or simply let it go.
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
    {#if release && (release.state !== 'held' || release.gifted)}
      <p class="rel-line dim" data-testid="release-line">
        {#if release.state === 'spent' && release.gifted}The release changed hands tonight, and you chose your last move together.{:else if release.state === 'spent'}You chose your last move together tonight.{:else}The release changed hands tonight — that's the good stuff.{/if}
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
            <!-- Overflow: the free-text boundary was collected as "a note
                 for the end of the night" and then never rendered anywhere.
                 The reveal names the author, so their note belongs here. -->
            {#if s.boundary}
              <span class="s-when dim" data-testid="seed-boundary-note">off the table, in their words: “{s.boundary}”</span>
            {/if}
          </div>
        {/each}
        {#if seeds.some((s) => s.boundaryTags?.length)}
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
      {#each lines as line, i (i + line)}
        <li>{line}</li>
      {/each}
    </ol>
    {#if recent.length > 0}
      <div class="history">
        <div class="h-label dim">your nights</div>
        {#each recent as n, i (n.date + n.mode + i)}
          <span class="h-chip">{fmtNight(n.date)} · {n.cards} · {modeName(n.mode)}</span>
        {/each}
      </div>
    {/if}
    <p class="dim close">Say them out loud. The phone can wait — it always could.</p>
    <div class="row">
      <button class="btn btn-ghost" onclick={onHome}>Change the mode</button>
      <button class="btn btn-primary" onclick={onAgain}>Keep going</button>
    </div>
    <div class="quiet">
      <button type="button" class="btn btn-ghost export" data-testid="finale-share" disabled={sharing} onclick={shareFinale}>
        Share tonight's card
      </button>
      {#if nights >= 1}
        <button class="btn btn-ghost export" data-testid="export-history" onclick={exportHistory} title="write your night history to a text file — stays on your device until you share it">
          Write our story down
        </button>
      {/if}
    </div>
    {#if shareMsg}<p class="dim" role="status" data-testid="finale-share-msg">{shareMsg}</p>{/if}
  </div>
</div>

<style>
  /* Finale in setup's language: shell-stock panel, jeweller's hairline,
     section cards with a diamond on the top rule, living ember glow.
     Compact at phone height so a first night fits 390x844; richer nights
     scroll inside .wrap with the top always reachable (safe center). */
  .wrap { flex: 1; display: grid; place-items: safe center; padding: 12px; z-index: 1; overflow-y: auto; }
  .ember-canvas { position: fixed; inset: 0; pointer-events: none; z-index: 0; }
  .panel { position: relative; z-index: 1; width: min(92vw,620px);
    padding: 20px 22px; display: flex; flex-direction: column; align-items: center;
    gap: 11px; text-align: center;
    border-color: rgba(255,122,61,.32);
    box-shadow: var(--shadow-card),0 0 44px var(--glow-warm-mid); }
  .crown { color: var(--ember-soft); filter: drop-shadow(0 0 16px var(--glow-warm)); }
  h1 { font-size: min(9vw,46px); }
  /* hairline + cut diamond + travelling light (SetupHeader's thread) */
  .thread { position: relative; width: 72%; height: 1px;
    background: linear-gradient(90deg,transparent,var(--p1),var(--ember-soft),var(--p2),transparent);
}
  .thread span, .seeds::before { content: ''; position: absolute; top: -3px; left: 50%; width: 7px; height: 7px;
    translate: -50%; rotate: 45deg; background: var(--ember-soft); box-shadow: 0 0 12px var(--glow-warm); }
  .stat { font-size: 11.5px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--ember-soft); }
  .stat + .stat { color: var(--ink-dim); }
  .streak { font-size: 13px; color: var(--ember-soft); font-weight: 700; }
  .rel-line, .keeper { font-size: 14px; color: var(--ember-soft); font-style: italic; }
  /* section cards: one shared stock, diamond centred on the top rule */
  .insights, .seeds, .finale, li { position: relative; width: 100%; padding: 13px 16px;
    border-radius: var(--r-md); background: var(--panel-tint); border: 1px solid var(--edge); text-align: left; }
  .insights, .seeds { display: flex; flex-direction: column; gap: 8px; }
  .i-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .i-label { color: var(--ink-dim); font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
  .i-val { font-weight: 700; font-size: 16px; }
  .finale { display: flex; align-items: flex-start; gap: 10px;
    background: rgba(255,107,53,.15);
    border-color: rgba(255,122,61,.55); color: #ffd9a0; font-size: 15px; line-height: 1.45; }
  ol { list-style: none; display: flex; flex-direction: column; gap: 8px; counter-reset: n; width: 100%; }
  li { counter-increment: n; padding: 10px 16px 10px 46px; font-size: 17px; line-height: 1.35; }
  /* editorial serif numeral, not a plastic badge */
  li::before { content: counter(n); position: absolute; left: 16px; top: 50%; transform: translateY(-54%);
    font-family: var(--font-display); font-style: italic; font-size: 22px; color: var(--ember-soft); }
  .history { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
  .h-label, .s-label { font-size: 11px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; }
  .h-label { width: 100%; }
  .h-chip { padding: 6px 14px; border-radius: var(--r-pill); background: var(--panel-tint);
    border: 1px solid var(--edge); font-size: 12px; }
  .close, .s-text { font-family: var(--font-display); font-style: italic; }
  .close { font-size: 17px; }
  /* ---- seed reveal ---- */
  .seeds { background: rgba(255,122,61,.1); border-color: rgba(255,122,61,.42); }
  .s-row { display: flex; flex-direction: column; gap: 2px; }
  .s-who { color: var(--ember-soft); font-weight: 700; font-size: 14px; }
  .s-text { font-size: 17px; line-height: 1.4; }
  .s-when { font-size: 11.5px; }
  .s-boundary { font-style: italic; }
  /* actions: one decisive row, then the keepsakes as a quiet divided pair */
  .row { display: flex; gap: 10px; width: 100%; }
  .row .btn { flex: 1; padding-inline: 12px; }
  .quiet { display: flex; width: 100%; border-top: 1px solid var(--hairline); }
  .quiet .export { flex: 1; min-height: 48px; padding: 8px; border: 0; background: none; box-shadow: none; font-size: 13px; color: var(--ink-dim); }
  .quiet .export + .export { border-left: 1px solid var(--hairline); border-radius: 0; }
</style>


