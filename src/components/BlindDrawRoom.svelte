<script lang="ts">
  /**
   * Blind Draw, on two phones.
   *
   * The drawer draws a word; the copier draws it from the WORD ALONE — no warmth, no glimpse of the line — and the
   * drawer judges the result. The app never scores anything, which is both the critics' fix ("let the drawer judge")
   * and the only arrangement where the private stroke never has to leave the phone that drew it.
   */
  import {
    project,
    setShape,
    sendCopy,
    judgeCopy,
    waitingLine,
    ROUNDS,
    BANDS,
    type BlindDrawView,
    type Band,
  } from '../lib/net/games/blind-draw-room';
  import type { Point, Stroke } from '../lib/minigames/blind-draw';
  import { RoomClient } from '../lib/net/transport';
  import type { Seat } from '../lib/net/room';
  import { syncRoomTurn, syncPartnerLastAt, isRoomGoneError } from '../lib/net/session';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  let view: BlindDrawView = $state(project([], seat));
  let draft: Stroke = $state([]);
  let drawing = $state(false);
  let error = $state('');
  let busy = $state(false);
  let kdrawing = $state(false);
  let kcrosshair: Point = $state({ x: 0.5, y: 0.5 });
  let gone = $state(false);
  let resyncCue = $state('');
  let cueTimer: ReturnType<typeof setTimeout> | null = null;
  let partnerLastAt = $state(0);
  const clearCueTimer = () => { if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; } };
  const showCue = (text: string, fade: boolean) => { clearCueTimer(); resyncCue = text; if (fade) cueTimer = setTimeout(() => (resyncCue = ''), 2600); };
  const relTime = (at: number): string => { const sec = Math.floor((Date.now() - at) / 1000); if (sec < 45) return 'just now'; const m = Math.floor(sec / 60); if (m < 60) return `${m}m ago`; const h = Math.floor(m / 60); return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`; };
  const exitRoom = () => { window.dispatchEvent(new Event('ember:room-closed')); onclose(); };

  const refresh = async (opts: { cue?: boolean } = {}) => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try { fresh = await client.catchUp(); } catch { fresh = []; }
    if (client.lastError) {
      if (isRoomGoneError(client.lastError)) { gone = true; resyncCue = ''; error = ''; return; }
      gone = false; error = '';
      showCue('couldn’t reach the room store — showing last known', false);
      return;
    }
    gone = false; error = '';
    await syncPartnerLastAt(code, seat, fresh);
    partnerLastAt = Math.max(0, ...client.events.filter((e) => e.seat !== seat).map((e) => e.at));
    view = project(client.events, seat);
    void syncRoomTurn(code, view.mine, seat);
    if (opts.cue) showCue('up to date', true);
  };

  $effect(() => {
    void refresh();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh({ cue: true });
    const onOnline = () => void refresh({ cue: true });
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      clearCueTimer();
    };
  });

  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join'; payload: unknown }) => {
    const res = await client.send(send.type, send.payload);
    if (!res.ok) throw new Error(res.reason);
  };

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await fn();
      await refresh();
    } catch (e) {
      error = String((e as Error).message ?? e);
    } finally {
      busy = false;
    }
  };

  const pointFrom = (ev: PointerEvent): Point => {
    const el = ev.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };

  const onDown = (ev: PointerEvent) => {
    if (!canDraw) return;
    drawing = true;
    draft = [pointFrom(ev)];
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: PointerEvent) => {
    if (!drawing || !canDraw) return;
    draft = [...draft, pointFrom(ev)];
  };
  const onUp = () => (drawing = false);

  // Keyboard path: arrow keys move a crosshair, Space/Enter stamps a stroke at the crosshair position
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'ArrowUp') {
      kcrosshair = { x: kcrosshair.x, y: Math.max(0, kcrosshair.y - 0.05) };
      ev.preventDefault();
    } else if (ev.key === 'ArrowDown') {
      kcrosshair = { x: kcrosshair.x, y: Math.min(1, kcrosshair.y + 0.05) };
      ev.preventDefault();
    } else if (ev.key === 'ArrowLeft') {
      kcrosshair = { x: Math.max(0, kcrosshair.x - 0.05), y: kcrosshair.y };
      ev.preventDefault();
    } else if (ev.key === 'ArrowRight') {
      kcrosshair = { x: Math.min(1, kcrosshair.x + 0.05), y: kcrosshair.y };
      ev.preventDefault();
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      if (!canDraw || kdrawing) return;
      kdrawing = true;
      draft = [...draft, kcrosshair];
      // Announce position for screen readers
      const posEl = document.getElementById('bdrd-kpos') as HTMLElement;
      if (posEl) posEl.textContent = `stroke at (${(kcrosshair.x * 100).toFixed(1)}%, ${(kcrosshair.y * 100).toFixed(1)}%)`;
      setTimeout(() => { kdrawing = false; }, 100);
    }
  };

  /** the drawer draws the word; the copier draws blind */
  const canDraw = $derived((view.phase === 'draw' || view.phase === 'copy') && view.mine);

  /**
   * The role line. A real phone caught the first version saying "you are drawing" while it was judging — the copy had
   * been written from the two ROLES and forgotten the third phase, so the screen contradicted itself while asking for
   * a verdict.
   */
  const roleLine = (v: BlindDrawView): string => {
    if (v.phase === 'judge') return 'you are judging';
    if (v.done) return 'that is the run';
    return v.iAmDrawer ? 'you are drawing' : 'you are copying';
  };

  const toPath = (s: Stroke) => s.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  const finish = () =>
    act(async () => {
      if (draft.length < 2) return;
      if (view.phase === 'draw') {
        for (const send of setShape(view.roundIndex, draft)) await sendOrThrow(send);
      } else if (view.phase === 'copy') {
        await sendOrThrow(sendCopy(view.roundIndex, draft));
      }
      draft = [];
    });

  const judge = (band: Band) =>
    act(async () => {
      const shape = view.round.shape;
      if (!shape) return;
      for (const send of judgeCopy(view.roundIndex, band, shape)) await sendOrThrow(send);
    });
</script>

<div class="bdroom" data-testid="blind-draw-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top">
    <button class="exit" type="button" data-testid="blind-draw-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="blind-draw-room-code">{code}</span>
    <span class="meta">{view.done ? 'the run' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="blind-draw-room" energy={view.phase === 'judge' ? 0.5 : 0.75} />

  {#if gone}
    <div class="gone-panel" data-testid="blind-draw-room-gone" role="alert">
      <p class="gone-title">This room ended</p>
      <p class="gone-line">It may have been deleted, expired, or never existed on the store. Both phones are locked out of it now.</p>
      <button class="primary" type="button" data-testid="blind-draw-room-gone-back" onclick={exitRoom}>Back to my rooms</button>
    </div>
  {:else}
    {#if partnerLastAt > 0}<p class="presence" data-testid="blind-draw-room-presence">partner last active {relTime(partnerLastAt)}</p>{/if}
    {#if resyncCue}<p class="resync-cue" role="status" aria-live="polite" data-testid="blind-draw-room-resync">{resyncCue}</p>{/if}

  <p class="who" data-testid="blind-draw-room-who">
    {roleLine(view)}
    <span class="word" data-testid="blind-draw-room-word">· {view.round.word}</span>
  </p>
  <p class="line" data-testid="blind-draw-room-line">{waitingLine(view)}</p>

  {#if canDraw}
    <div
      class="canvas"
      data-testid="blind-draw-room-canvas"
      role="button"
      tabindex="0"
      aria-label={view.phase === 'draw' ? 'draw the word' : 'copy the shape from the word alone'}
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={onUp}
      onpointerleave={onUp}
      onkeydown={onKeyDown}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#if draft.length > 1}<polyline class="ink" points={toPath(draft)} />{/if}
      </svg>
    </div>
    <div id="bdrd-kpos" role="status" aria-live="polite" class="kpos-live" data-testid="blind-draw-room-kpos">—</div>
    <button class="primary" type="button" disabled={draft.length < 2 || busy} data-testid="blind-draw-room-done" onclick={finish}>
      {view.phase === 'draw' ? 'That is my shape' : 'That is my copy'}
    </button>
  {:else if view.phase === 'judge'}
    <div class="canvas show" data-testid="blind-draw-room-compare">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#if view.round.shape}<polyline class="ink theirs" points={toPath(view.round.shape)} />{/if}
        {#if view.round.copy}<polyline class="ink yours" points={toPath(view.round.copy)} />{/if}
      </svg>
    </div>
    <p class="sub">Only you can see both lines. Say how close they came.</p>
    <div class="bands" data-testid="blind-draw-room-bands">
      {#each BANDS as band}
        <button class="band" type="button" disabled={busy} data-testid="blind-draw-room-band-{band.replaceAll(' ', '-')}" onclick={() => judge(band)}>
          {band}
        </button>
      {/each}
    </div>
  {:else}
    <p class="sub" data-testid="blind-draw-room-waiting">nothing to do on this phone yet</p>
    <button class="ghost" type="button" disabled={busy} data-testid="blind-draw-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="blind-draw-room-history">
      {#each view.rounds as r}
        <li class="hrow">
          <span>r{r.index + 1}</span>
          <span>{r.word}</span>
          <span>{r.band ?? '—'}</span>
        </li>
      {/each}
    </ol>
    <p class="score" data-testid="blind-draw-room-score">your band total {view.total}</p>
  {/if}

  {#if error}<p class="err" role="alert" data-testid="blind-draw-room-error">{error}</p>{/if}
  {/if}
</div>

<style>
  .bdroom { display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .meta { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .who { margin: 2px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .word { color: var(--ink); text-transform: none; letter-spacing: 0.02em; font-size: 15px; }
  .line { margin: 0; text-align: center; font-size: 14px; }
  .sub { margin: 0; text-align: center; font-size: 13px; color: var(--ink-dim); }
  .canvas { position: relative; height: clamp(220px, 44vh, 360px); border-radius: 16px; border: 1px solid var(--edge-strong); background: rgba(255,255,255,0.03); touch-action: none; cursor: crosshair; }
  .canvas.show { cursor: default; }
  .canvas svg { width: 100%; height: 100%; display: block; }
  .ink { fill: none; stroke: var(--ember); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .ink.theirs { stroke: rgba(255,255,255,0.45); }
  .ink.yours { stroke: var(--ember); }
  .bands { display: flex; flex-direction: column; gap: 8px; }
  .band { min-height: 52px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .hrow { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; font-size: 12px; color: var(--ink-dim); padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,0.03); }
  .score { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .primary { min-height: 52px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost { min-height: 44px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
  .gone-panel { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px 12px; text-align: center; border: 1px dashed var(--edge-strong); border-radius: 16px; }
  .gone-title { margin: 0; font-size: 18px; font-weight: 800; }
  .gone-line { margin: 0; font-size: 13px; color: var(--ink-dim); max-width: 38ch; }
  .resync-cue { margin: 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .presence { margin: 2px 0 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
</style>
