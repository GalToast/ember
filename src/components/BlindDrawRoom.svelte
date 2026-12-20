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
    blindDrawOutcome,
    blindDrawGoalLine,
    blindDrawTally,
    BLIND_DRAW_GOAL,
  } from '../lib/net/games/blind-draw-room';
  import type { Point, Stroke } from '../lib/minigames/blind-draw';
  import { RoomClient } from '../lib/net/transport';
  import type { Seat } from '../lib/net/room';
  import { syncRoomTurn, syncPartnerLastAt, isRoomGoneError } from '../lib/net/session';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: BlindDrawView = $state(project([], seat)); // seat is fixed per room mount
  let draft: Stroke = $state([]);
  let drawing = $state(false);
  let error = $state('');
  let busy = $state(false);
  /** the store says this room is gone — the honest ended-room panel instead of a stale board */
  let gone = $state(false);
  /** subtle, accessible resync cue — no endless spinner; only an honest "couldn't reach" persists */
  let resyncCue = $state('');
  let cueTimer: ReturnType<typeof setTimeout> | null = null;
  /** ms of the partner's most recent event this client has seen — the presence line is never invented */
  let partnerLastAt = $state(0);

  const clearCueTimer = () => {
    if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; }
  };
  const showCue = (text: string, fade: boolean) => {
    clearCueTimer();
    resyncCue = text;
    if (fade) cueTimer = setTimeout(() => (resyncCue = ''), 2600);
  };
  const relTime = (at: number): string => {
    const ms = Date.now() - at;
    const s = Math.floor(ms / 1000);
    if (s < 45) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  };

  const refresh = async (opts: { cue?: boolean } = {}) => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch {
      fresh = []; // catchUp records transport failures in lastError; belt and braces
    }
    if (client.lastError) {
      if (isRoomGoneError(client.lastError)) {
        // The store says the room is gone: stop showing a dead game board, say so plainly.
        gone = true;
        resyncCue = '';
        error = '';
        return;
      }
      // An unreachable store is a different fact from an ended room; say so instead of echoing a network error.
      gone = false;
      error = '';
      showCue('couldn’t reach the room store — showing last known', false);
      return;
    }
    gone = false;
    error = '';
    // Update partner's last event for presence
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

  /** Leave the room and tell the list to refresh — the hub is still mounted, so it needs the nudge. */
  const exitRoom = () => {
    window.dispatchEvent(new Event('ember:room-closed'));
    onclose();
  };

  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join' | 'reset'; payload: unknown }) => {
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

  // Keyboard pen (audit 2026-12-17 #26): this div is role=button and was pointer-only.
  // Arrows move a visible pen, Space starts/lifts the stroke, Shift = fine step.
  let kx = $state(0.5), ky = $state(0.5), penDown = $state(false), keyboardActive = $state(false);
  const onCanvasKey = (ev: KeyboardEvent) => {
    if (!canDraw) return;
    const step = ev.shiftKey ? 0.02 : 0.06;
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      keyboardActive = true;
      if (!penDown) { penDown = true; drawing = true; draft = [{ x: kx, y: ky }]; }
      else { penDown = false; drawing = false; }
      return;
    }
    if (ev.key === 'Escape') { penDown = false; drawing = false; return; }
    let moved = false;
    if (ev.key === 'ArrowLeft') { kx = Math.max(0, kx - step); moved = true; }
    else if (ev.key === 'ArrowRight') { kx = Math.min(1, kx + step); moved = true; }
    else if (ev.key === 'ArrowUp') { ky = Math.max(0, ky - step); moved = true; }
    else if (ev.key === 'ArrowDown') { ky = Math.min(1, ky + step); moved = true; }
    if (!moved) return;
    ev.preventDefault();
    keyboardActive = true;
    if (penDown) draft = [...draft, { x: kx, y: ky }];
  };

  /** the drawer draws the word; the copier draws blind */
  const canDraw = $derived((view.phase === 'draw' || view.phase === 'copy') && view.mine);

  // Why the primary action is disabled, said right there.
  const doneReason = $derived(canDraw
    ? draft.length < 2
      ? 'Draw at least two points'
      : busy
        ? 'Working…'
        : ''
    : '');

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

  /**
   * Start a fresh run on the SAME room code — the room is not closed, it is reset.
   *
   * The reset is a room-level event: appended like any other event so both phones see it and a phone that has
   * been away still catches up. The room clears its own state (nothing revealed, either seat may move) and every
   * projection drops everything before the marker, so stale shapes, copies and bands cannot leak into the new
   * round. A double-tap is a no-op in practice: the button is disabled while the send is in flight, and even if
   * two resets land, the marker is the same boundary — the new round is fresh either way.
   */
  const reset = () => act(async () => {
    await sendOrThrow({ type: 'reset', payload: {} });
  });
</script>

<div class="bdroom" data-testid="blind-draw-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top">
    <button class="exit" type="button" data-testid="blind-draw-room-exit" onclick={exitRoom}>Back</button>
    <h1>Blind Draw</h1>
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
    {#if partnerLastAt > 0}
      <p class="presence" data-testid="blind-draw-room-presence">partner last active {relTime(partnerLastAt)}</p>
    {/if}
    {#if resyncCue}
      <p class="resync-cue" role="status" aria-live="polite" data-testid="blind-draw-room-resync">{resyncCue}</p>
    {/if}

  <p class="who" data-testid="blind-draw-room-who">
    {roleLine(view)}
    <span class="word" data-testid="blind-draw-room-word">· {view.round.word}</span>
  </p>
  {#if view.phase !== 'end'}
    <p class="line" data-testid="blind-draw-room-line" aria-live="polite">{waitingLine(view)}</p>
  {/if}

  {#if canDraw}
    <div
      class="canvas"
      data-testid="blind-draw-room-canvas"
      role="button"
      tabindex="0"
      aria-label={view.phase === 'draw' ? 'draw the word - arrow keys move the pen, space starts and lifts a stroke' : 'copy the shape from the word alone - arrow keys move the pen, space starts and lifts a stroke'}
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={onUp}
      onpointerleave={onUp}
      onkeydown={onCanvasKey}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#if keyboardActive}<circle class="kpen" cx={kx * 100} cy={ky * 100} r="2.4" />{/if}
        {#if draft.length > 1}<polyline class="ink" points={toPath(draft)} />{/if}
      </svg>
    </div>
    <button class="primary" type="button" disabled={draft.length < 2 || busy} data-testid="blind-draw-room-done" onclick={finish}>
      {view.phase === 'draw' ? 'That is my shape' : 'That is my copy'}
    </button>
    {#if doneReason}<p class="bdroom-reason" role="status" data-testid="blind-draw-room-done-reason">{doneReason}</p>{/if}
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
  {:else if view.phase === 'end'}
    <div class="panel" data-testid="blind-draw-room-end">
      <p class="outcome" data-testid="blind-draw-room-end-outcome">{blindDrawOutcome(view) === 'won' ? 'You read each other' : 'Not this time'}</p>
      <p class="line" data-testid="blind-draw-room-end-goal-line">{blindDrawGoalLine(view)}</p>
      <p class="tally" data-testid="blind-draw-room-end-tally">{BANDS.map((b) => `${b}: ${blindDrawTally(view)[b]}`).join(' · ')}</p>
      <p class="score" data-testid="blind-draw-room-end-score">your total {view.total} of {BLIND_DRAW_GOAL}</p>
      <div class="actions">
        <button class="primary" type="button" disabled={busy} data-testid="blind-draw-room-again" onclick={reset}>Again</button>
      </div>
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
  .kpen { fill: none; stroke: var(--ember-soft); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .canvas { position: relative; height: clamp(220px, 44vh, 360px); border-radius: 16px; border: 1px solid var(--edge-strong); background: rgba(255,255,255,0.03); touch-action: none; cursor: crosshair; }
  .canvas.show { cursor: default; }
  .canvas svg { width: 100%; height: 100%; display: block; }
  .ink { fill: none; stroke: var(--ember); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .ink.theirs { stroke: var(--ink-theirs); }
  .ink.yours { stroke: var(--ember); }
  .bands { display: flex; flex-direction: column; gap: 8px; }
  .band { min-height: 52px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .gone-panel { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px 12px; text-align: center; border: 1px dashed var(--edge-strong); border-radius: 16px; }
  .gone-title { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: 0.02em; }
  .gone-line { margin: 0; font-size: 13px; color: var(--ink-dim); max-width: 38ch; }
  .resync-cue { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.04em; color: var(--ink-dim); }
  .presence { margin: 2px 0 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .hrow { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; font-size: 12px; color: var(--ink-dim); padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,0.03); }
  .score { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .primary { min-height: 52px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost { min-height: 44px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }
  .actions { display: flex; gap: 10px; justify-content: center; margin-top: 8px; }
  .bdroom-reason { margin: 4px 0 0; font-size: 12px; color: var(--ink-dim); text-align: center; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
