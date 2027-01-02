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
    claimForfeit,
    isSendableStroke,
    downsampleStroke,
    waitingLine,
    blindDrawGoalLine,
    ROUNDS,
    BANDS,
    type BlindDrawView,
    type Band,
  } from '../lib/net/games/blind-draw-room';
  import { isValidStroke, type Point, type Stroke } from '../lib/minigames/blind-draw';
  import { RoomClient } from '../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import { roomSeed, type Seat } from '../lib/net/room';
  import { syncRoomTurn, syncPartnerLastAt, isRoomGoneError } from '../lib/net/session';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  let view: BlindDrawView = $state(project([], seat, roomSeed(code, 'blind-draw')));
  let draft: Stroke = $state([]);
  let drawing = $state(false);
  let error = $state('');
  let busy = $state(false);
  let kpen = $state(false);
  let kcrosshair: Point = $state({ x: 0.5, y: 0.5 });
  let gone = $state(false);
  let resyncCue = $state('');
  let cueTimer: ReturnType<typeof setTimeout> | null = null;
  let partnerLastAt = $state(0);
  let seenResetSeq = -1;
  let draftKey = '';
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
    view = project(client.events, seat, roomSeed(code, 'blind-draw'), Date.now());
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    if (resetSeq !== seenResetSeq) { seenResetSeq = resetSeq; revealRetried = {}; draft = []; kpen = false; }
    // The draft belongs to one round+role (fix300 #94): an ack-lost send
    // that actually landed advances the round while the draft survives,
    // and Done would submit last round's line as this round's shape/copy.
    const key = `${resetSeq}:${view.roundIndex}:${view.phase}`;
    if ((view.phase === 'draw' || view.phase === 'copy') && draftKey && draftKey !== key) {
      draft = []; kpen = false;
    }
    if (view.phase === 'draw' || view.phase === 'copy') draftKey = key;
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

  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join' | 'reset'; payload: unknown }) => {
    const res = await client.send(send.type, send.payload);
    if (!res.ok) throw new Error(res.reason);
  };

  const act = async (fn: () => Promise<unknown>): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    error = '';
    try {
      await fn();
      await refresh();
      return true;
    } catch (e) {
      error = String((e as Error).message ?? e);
      return false;
    } finally {
      busy = false;
    }
  };

  // Clamped to the canvas: with pointer capture a drag outside produced
  // points outside [0,1] — Done enabled on extent alone, then the store
  // refused the stroke and the drawing was unsendable.
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const pointFrom = (ev: PointerEvent): Point => {
    const el = ev.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    return { x: clamp01((ev.clientX - r.left) / r.width), y: clamp01((ev.clientY - r.top) / r.height) };
  };

  // One pointer owns the stroke: a second finger landing used to reset the
  // draft mid-draw. Other pointers are ignored until the owner lifts.
  let activePointer = $state<number | null>(null);
  const onDown = (ev: PointerEvent) => {
    if (!canDraw || activePointer !== null) return;
    activePointer = ev.pointerId;
    drawing = true;
    draft = [pointFrom(ev)];
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: PointerEvent) => {
    if (!drawing || !canDraw || ev.pointerId !== activePointer) return;
    draft = [...draft, pointFrom(ev)];
  };
  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== activePointer) return;
    activePointer = null;
    drawing = false;
  };

  // Keyboard path: arrows move a VISIBLE crosshair; Space/Enter toggles the
  // pen down/up, and arrows draw while the pen is down — a real line, not
  // isolated stamps at an invisible point.
  const onKeyDown = (ev: KeyboardEvent) => {
    const step = ev.shiftKey ? 0.01 : 0.05;
    const move = (dx: number, dy: number) => {
      kcrosshair = { x: clamp01(kcrosshair.x + dx), y: clamp01(kcrosshair.y + dy) };
      if (kpen && canDraw) draft = [...draft, { ...kcrosshair }];
      ev.preventDefault();
    };
    if (ev.key === 'ArrowUp') move(0, -step);
    else if (ev.key === 'ArrowDown') move(0, step);
    else if (ev.key === 'ArrowLeft') move(-step, 0);
    else if (ev.key === 'ArrowRight') move(step, 0);
    else if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      if (!canDraw) return;
      kpen = !kpen;
      if (kpen) draft = [...draft, { ...kcrosshair }];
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
      if (!isValidStroke(draft)) return;
      // Cap the wire size: a detailed 4096-point stroke is 81-146KB of JSON,
      // past the store's 64KB body limit — it died on send. Downsample first.
      const wire = downsampleStroke(draft);
      if (!isSendableStroke(wire)) return;
      if (view.phase === 'draw') {
        const [marker, secret] = setShape(view.roundIndex, wire);
        // Attempt the secret even if the identical marker is refused
        // (retry budget spent), or the round bricks marker-only (#81).
        let markerError: unknown = null;
        try { await sendOrThrow(marker); } catch (e) { markerError = e; }
        await sendOrThrow(secret);
        void markerError;
      } else if (view.phase === 'copy') {
        await sendOrThrow(sendCopy(view.roundIndex, wire));
      }
      draft = [];
      kpen = false;
    });

  // The judgement has been withheld past the claim window: settle at the
  // top band instead of waiting forever on the seat who saw the copy.
  const claim = () =>
    act(async () => {
      await sendOrThrow(claimForfeit(view.roundIndex));
    });

  // Again is a fresh run on the SAME room code (reset marker), not an exit.
  const again = () =>
    act(async () => {
      await sendOrThrow({ type: 'reset', payload: {} });
      draft = [];
      kpen = false;
      revealRetried = {};
    });

  const judge = (band: Band) =>
    act(async () => {
      const shape = view.round.shape;
      if (!shape) return;
      for (const send of judgeCopy(view.roundIndex, band, shape)) await sendOrThrow(send);
    });

  /** the most recent judged round — shape against copy is the payoff */
  const lastJudged = $derived([...view.rounds].reverse().find((r) => r.band && r.copy) ?? null);

  // Judging is two sends (band, then reveal). If the reveal failed after the
  // band landed, the round advanced and the copier never sees the shape —
  // re-send the reveal for any judged-but-unrevealed round I drew. Identical
  // reveals are accepted idempotently, so a lost ack is harmless.
  let revealRetried = $state<Record<number, boolean>>({});
  $effect(() => {
    const owed = view.rounds.find((r) => r.band && !r.revealed && r.drawer === seat && r.shape);
    if (!owed?.shape || revealRetried[owed.index] || busy) return;
    revealRetried = { ...revealRetried, [owed.index]: true };
    const shape = owed.shape;
    const round = owed.index;
    void act(async () => {
      await sendOrThrow(judgeCopy(round, owed.band as Band, shape)[1]);
    }).then((ok) => {
      // One failed attempt must not strand the reveal forever (#85):
      // clear the mark after a pause so a later refresh retries.
      if (!ok) setTimeout(() => { revealRetried = { ...revealRetried, [round]: false }; }, 3000);
    });
  });
</script>

<div class="bdroom mg-room-shell" data-testid="blind-draw-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="blind-draw-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="blind-draw-room-code">{code}</span>
    <span class="meta mg-meta-sm">{view.done ? 'the run' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="blind-draw-room" energy={view.phase === 'judge' ? 0.5 : 0.75} />

  {#if gone}
    <div class="gone-panel mg-gone" data-testid="blind-draw-room-gone" role="alert">
      <p class="gone-title">This room ended</p>
      <p class="gone-line">It may have been deleted, expired, or never existed on the store. Both phones are locked out of it now.</p>
      <button class="primary mg-primary-flush" type="button" data-testid="blind-draw-room-gone-back" onclick={exitRoom}>Back to my rooms</button>
    </div>
  {:else}
    {#if partnerLastAt > 0}<p class="presence" data-testid="blind-draw-room-presence">partner last active {relTime(partnerLastAt)}</p>{/if}
    {#if resyncCue}<p class="resync-cue" role="status" aria-live="polite" data-testid="blind-draw-room-resync">{resyncCue}</p>{/if}

  <p class="who mg-who" data-testid="blind-draw-room-who">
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
      onpointercancel={onUp}
      onkeydown={onKeyDown}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#if draft.length > 1}<polyline class="ink" points={toPath(draft)} />{/if}
        {#if draft.length === 1}<circle class="inkdot" cx={draft[0].x * 100} cy={draft[0].y * 100} r="1.6" />{/if}
      </svg>
      <span class="kcross" class:on={kpen} data-testid="blind-draw-room-kcrosshair"
        style="left:{kcrosshair.x * 100}%; top:{kcrosshair.y * 100}%"></span>
    </div>
    <div role="status" aria-live="polite" class="kpos-live" data-testid="blind-draw-room-kpos">
      crosshair {(kcrosshair.x * 100).toFixed(0)}%, {(kcrosshair.y * 100).toFixed(0)}% — pen {kpen ? 'down' : 'up'} (arrows move, Space toggles the pen)
    </div>
    {#if draft.length >= 2 && !isValidStroke(draft)}<p class="sub mg-hint-center" data-testid="blind-draw-room-too-small">That is too small to copy — draw it bigger.</p>{/if}
    <button class="primary mg-primary-flush" type="button" disabled={!isSendableStroke(downsampleStroke(draft)) || busy} data-testid="blind-draw-room-done" onclick={finish}>
      {view.phase === 'draw' ? 'That is my shape' : 'That is my copy'}
    </button>
  {:else if view.phase === 'judge'}
    <div class="canvas show" data-testid="blind-draw-room-compare">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#if view.round.shape}<polyline class="ink theirs" points={toPath(view.round.shape)} />{/if}
        {#if view.round.copy}<polyline class="ink yours" points={toPath(view.round.copy)} />{/if}
      </svg>
    </div>
    <p class="sub mg-hint-center">Only you can see both lines. Say how close they came.</p>
    <div class="bands" data-testid="blind-draw-room-bands">
      {#each BANDS as band}
        <button class="band" type="button" disabled={busy} data-testid="blind-draw-room-band-{band.replaceAll(' ', '-')}" onclick={() => judge(band)}>
          {band}
        </button>
      {/each}
    </div>
  {:else if view.done}
    <p class="sub mg-hint-center" data-testid="blind-draw-room-verdict" role="status">{blindDrawGoalLine(view)}</p>
    <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="blind-draw-room-again" onclick={again}>Again</button>
  {:else}
    <p class="sub mg-hint-center" data-testid="blind-draw-room-waiting">nothing to do on this phone yet</p>
    {#if view.canClaimForfeit}
      <p class="sub mg-hint-center">They have not judged your copy in over a day. Claim the round at the top band?</p>
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="blind-draw-room-claim" onclick={claim}>Claim the round</button>
    {/if}
    <button class="ghost mg-room-ghost" type="button" disabled={busy} data-testid="blind-draw-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if lastJudged?.shape && lastJudged.copy}
    <div class="payoff" data-testid="blind-draw-room-payoff">
      <p class="sub mg-hint-center">round {lastJudged.index + 1} — {lastJudged.word}: their line against the copy · {lastJudged.band}</p>
      <div class="canvas show payoff-canvas" role="img" aria-label="the revealed shape against the copy">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline class="ink theirs" points={toPath(lastJudged.shape)} />
          <polyline class="ink yours" points={toPath(lastJudged.copy)} />
        </svg>
      </div>
    </div>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="blind-draw-room-history">
      {#each view.rounds as r}
        <li class="hrow mg-hrow">
          <span>r{r.index + 1}</span>
          <span>{r.word}</span>
          <span>{r.band ?? '—'}</span>
        </li>
      {/each}
    </ol>
    <p class="score mg-score" data-testid="blind-draw-room-score">your band total {view.total}</p>
  {/if}


  {#if !view.done}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}<p class="err" role="alert" data-testid="blind-draw-room-error">{error}</p>{/if}
  {/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .word { color: var(--ink); text-transform: none; letter-spacing: 0.02em; font-size: 15px; }
  .line { margin: 0; text-align: center; font-size: 14px; }
  .canvas { position: relative; height: clamp(220px, 44vh, 360px); border-radius: 16px; border: 1px solid var(--edge-strong); background: var(--glass); touch-action: none; cursor: crosshair; }
  .canvas.show { cursor: default; }
  .canvas svg { width: 100%; height: 100%; display: block; }
  .ink { fill: none; stroke: var(--ember); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .inkdot { fill: var(--ember); }
  .kcross { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; border: 2px dashed rgba(255,255,255,0.55); pointer-events: none; }
  .kcross.on { border-style: solid; border-color: var(--ember); background: color-mix(in srgb, var(--ember) 25%, transparent); }
  .kpos-live { font-size: 11px; color: var(--ink-dim); text-align: center; }
  .ink.theirs { stroke: rgba(255,255,255,0.45); }
  .ink.yours { stroke: var(--ember); }
  .bands { display: flex; flex-direction: column; gap: 8px; }
  .band { min-height: 52px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
  .gone-title { margin: 0; font-size: 18px; font-weight: 800; }
  .gone-line { margin: 0; font-size: 13px; color: var(--ink-dim); max-width: 38ch; }
  .resync-cue { margin: 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .presence { margin: 2px 0 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .payoff { display: flex; flex-direction: column; gap: 6px; }
  .payoff-canvas { height: clamp(140px, 28vh, 220px); }
</style>
