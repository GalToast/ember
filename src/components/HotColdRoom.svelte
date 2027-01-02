<script lang="ts">
  /**
   * Hot & Cold, on two phones.
   *
   * The hider taps a spot and picks a rung; the seeker taps and gets a WORD back, never a bearing. What makes this
   * honest is that the seeker's phone does not hold the spot — the hider's phone does, and the hider answers each
   * tap. The band is computed by them, not by an algorithm the seeker could reverse.
   */
  import {
    project,
    setSpot,
    sendGuess,
    adjudicate,
    endRound,
    claimForfeit,
    bandLine,
    hotColdOutcomeLine,
    type HotColdView,
  } from '../lib/net/games/hot-cold-room';
  import { DIFFICULTIES, MAX_TAPS, ROUNDS, radiusFor, rewardFor, type Difficulty, type Point } from '../lib/minigames/hot-cold';
  import { RoomClient } from '../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import { syncRoomTurn } from '../lib/net/session';
  import type { Seat } from '../lib/net/room';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  let view: HotColdView = $state(project([], seat));
  let rung = $state<Difficulty>('close');
  let draft: Point | null = $state(null);
  let kcrosshair: Point = $state({ x: 0.5, y: 0.5 });
  let seenResetSeq = -1;
  let error = $state('');
  let busy = $state(false);

  const refresh = async () => {
    try {
      await client.catchUp();
    } catch (e) {
      error = String((e as Error).message ?? e);
      return;
    }
    // B4 slice 2: catchUp records transport failures instead of throwing; surface honestly.
    error = client.lastError ?? '';
    view = project(client.events, seat, Date.now());
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    if (resetSeq !== seenResetSeq) { seenResetSeq = resetSeq; draft = null; }
    void syncRoomTurn(code, view.mine, seat);
  };

  $effect(() => {
    void refresh();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
    };
  });

  /**
   * A rejected send must be LOUD. RoomClient.send returns {ok:false} instead of throwing, so the first version of
   * this surface swallowed refusals entirely: a tap did nothing, with no error and no clue — the same silent-
   * rejection class that cost time in the adapters. Every send goes through here.
   */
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

  const tapPoint = (ev: PointerEvent): Point => {
    const el = ev.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };

  const onField = (ev: PointerEvent) => onFieldPoint(tapPoint(ev));
  const onFieldPoint = (p: Point) => {
    if (view.phase === 'hide' && view.mine) draft = p;
    else if (view.phase === 'seek' && view.mine) void act(async () => {
      const send = sendGuess(view.roundIndex, p);
      await sendOrThrow(send);
    });
  };

  // Keyboard path: arrows move a visible crosshair anywhere on the field;
  // Enter/Space places at the crosshair (not just the center).
  const onFieldKey = (ev: KeyboardEvent) => {
    const step = ev.shiftKey ? 0.01 : 0.05;
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    if (ev.key === 'ArrowUp') kcrosshair = { x: kcrosshair.x, y: clamp01(kcrosshair.y - step) };
    else if (ev.key === 'ArrowDown') kcrosshair = { x: kcrosshair.x, y: clamp01(kcrosshair.y + step) };
    else if (ev.key === 'ArrowLeft') kcrosshair = { x: clamp01(kcrosshair.x - step), y: kcrosshair.y };
    else if (ev.key === 'ArrowRight') kcrosshair = { x: clamp01(kcrosshair.x + step), y: kcrosshair.y };
    else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onFieldPoint({ ...kcrosshair });
      return;
    } else return;
    ev.preventDefault();
  };

  const hideIt = () =>
    act(async () => {
      if (!draft) return;
      // Marker-only retry: the difficulty already landed, so re-send THAT rung
      // (an identical marker is accepted idempotently) — a fresh rung choice
      // would bounce off the landed marker and the spot would never send.
      const landedRung = view.round.difficulty ?? rung;
      const [marker, secret] = setSpot(view.roundIndex, landedRung, draft);
      // Attempt the secret even if the identical marker is refused
      // (retry budget spent), or the round bricks marker-only (#81).
      let markerError: unknown = null;
      try { await sendOrThrow(marker); } catch (e) { markerError = e; }
      await sendOrThrow(secret);
      void markerError;
      draft = null;
    });

  // The band/reveal has been withheld past the claim window: settle the round
  // instead of waiting forever on the seat who knows where the spot is.
  // Again is a fresh run on the SAME room code (reset marker), not an exit.
  const again = () =>
    act(async () => {
      await sendOrThrow({ type: 'reset', payload: {} });
      draft = null;
    });

  const claim = () =>
    act(async () => {
      await sendOrThrow(claimForfeit(view.roundIndex));
    });

  const answer = () =>
    act(async () => {
      const last = view.round.guesses[view.round.guesses.length - 1];
      const spot = view.round.point;
      if (!last || !spot) return;
      const send = adjudicate(view.roundIndex, spot, last.point, view.round.difficulty);
      await sendOrThrow(send);
    });

  const closeRound = () =>
    act(async () => {
      const spot = view.round.point;
      if (!spot) return;
      const send = endRound(view.roundIndex, spot);
      await sendOrThrow(send);
    });

  // A forfeited round's spot can still be published late (#95).
  let lateRevealSent = $state<Record<number, boolean>>({});
  $effect(() => {
    const owed = view.rounds.find((r) => r.forfeited && !r.revealed && r.hider === seat && r.point);
    if (!owed?.point || lateRevealSent[owed.index] || busy) return;
    lateRevealSent = { ...lateRevealSent, [owed.index]: true };
    const point = owed.point;
    void act(async () => { await sendOrThrow(endRound(owed.index, point)); }).then((ok) => {
      if (!ok) setTimeout(() => { lateRevealSent = { ...lateRevealSent, [owed.index]: false }; }, 3000);
    });
  });

  const iAmHider = $derived(view.round.hider === seat);
  const lastBand = $derived(view.round.guesses[view.round.guesses.length - 1]?.band);
  /** the most recent revealed round — its spot vs the guesses is the payoff */
  const lastRevealed = $derived([...view.rounds].reverse().find((r) => r.revealed && r.point) ?? null);
</script>

<div class="hroom mg-room-shell" data-testid="hot-cold-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="hot-cold-room-exit" onclick={onclose}>Back</button>
    <span class="code" data-testid="hot-cold-room-code">{code}</span>
    <span class="meta mg-meta-sm">{view.done ? 'the hunt' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="hot-cold-room" energy={view.phase === 'seek' ? 0.8 : 0.45} />

  <p class="who mg-who" data-testid="hot-cold-room-who">
    {iAmHider ? 'you are hiding' : 'you are hunting'}
    {#if view.round.difficulty}<span class="rung">· {view.round.difficulty}</span>{/if}
  </p>

  {#if view.phase === 'hide' && view.mine}
    <p class="line">Pick how tight a spot you are giving them, then tap where it is.</p>
    <div class="rungs" data-testid="hot-cold-room-rungs">
      {#each DIFFICULTIES as d}
        <button class="rungbtn" class:on={(view.round.difficulty ?? rung) === d.id} type="button" disabled={Boolean(view.round.difficulty)} data-testid="hot-cold-room-rung-{d.id}" onclick={() => (rung = d.id as Difficulty)}>
          <b>{d.id}</b><span>{Math.round(radiusFor(d.id) * 100)}% · worth {rewardFor(d.id)}</span>
        </button>
      {/each}
    </div>
    <div class="field" data-testid="hot-cold-room-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to hide a spot">
      {#if draft}<span class="mark draft" style="left:{draft.x * 100}%; top:{draft.y * 100}%"></span>{/if}
      <span class="kcross" data-testid="hot-cold-room-kcrosshair" style="left:{kcrosshair.x * 100}%; top:{kcrosshair.y * 100}%"></span>
    </div>
    <p class="kpos" role="status" aria-live="polite">crosshair {(kcrosshair.x * 100).toFixed(0)}%, {(kcrosshair.y * 100).toFixed(0)}% (arrows move, Enter places)</p>
    <button class="primary mg-primary-flush" type="button" disabled={!draft || busy} data-testid="hot-cold-room-hide" onclick={hideIt}>Hidden</button>
  {:else if view.phase === 'seek'}
    <p class="line" data-testid="hot-cold-room-band">{lastBand ? bandLine(lastBand) : 'tap the board to start'}</p>
    <p class="taps">{view.round.tapsLeft} of {MAX_TAPS} taps left</p>
    <div class="field" data-testid="hot-cold-room-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to search" class:wait={!view.mine}>
      {#each view.round.guesses as g, i (i)}
        <span class="mark guess" data-testid="hot-cold-room-guess-{i}" data-band={g.band ?? 'pending'} style="left:{g.point.x * 100}%; top:{g.point.y * 100}%"></span>
      {/each}
      <span class="kcross" data-testid="hot-cold-room-kcrosshair" style="left:{kcrosshair.x * 100}%; top:{kcrosshair.y * 100}%"></span>
    </div>
    <p class="kpos" role="status" aria-live="polite">crosshair {(kcrosshair.x * 100).toFixed(0)}%, {(kcrosshair.y * 100).toFixed(0)}% (arrows move, Enter places)</p>
    {#if view.canClaimForfeit}
      <p class="line">They have not answered in over a day. Claim the round as found?</p>
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="hot-cold-room-claim" onclick={claim}>Claim the round</button>
    {/if}
    <button class="ghost mg-room-ghost" type="button" disabled={busy} data-testid="hot-cold-room-refresh" onclick={() => void refresh()}>Check for their answer</button>
  {:else if view.phase === 'adjudicate' && view.mine}
    <p class="line">They tapped. Tell them how close it was — the band is computed from your spot, and their phone never sees it.</p>
    <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="hot-cold-room-answer" onclick={answer}>Answer the tap</button>
  {:else}
    {#if view.done}
      <p class="line" data-testid="hot-cold-room-outcome">{hotColdOutcomeLine(view, seat)}</p>
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="hot-cold-room-again" onclick={again}>Again</button>
    {:else}
      <p class="line" data-testid="hot-cold-room-waiting">
        {view.round.found ? 'found it' : view.round.tapsLeft === 0 ? 'they ran out of taps' : 'waiting on them'}
      </p>
    {/if}
    {#if (view.round.found || view.round.tapsLeft === 0) && iAmHider && !view.done}
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="hot-cold-room-close" onclick={closeRound}>End the round</button>
    {/if}
    {#if view.canClaimForfeit}
      <p class="line">They have not opened the spot in over a day. Claim the round as it stands?</p>
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="hot-cold-room-claim" onclick={claim}>Claim the round</button>
    {/if}
    <button class="ghost mg-room-ghost" type="button" disabled={busy} data-testid="hot-cold-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if lastRevealed?.point}
    <div class="payoff" data-testid="hot-cold-room-payoff">
      <p class="line">round {lastRevealed.index + 1}: the spot, against every tap</p>
      <div class="field payoff-field" role="img" aria-label="the revealed spot and the guesses">
        {#each lastRevealed.guesses as g, i (i)}
          <span class="mark guess" data-band={g.band ?? 'pending'} style="left:{g.point.x * 100}%; top:{g.point.y * 100}%"></span>
        {/each}
        <span class="mark spot" data-testid="hot-cold-room-spot" style="left:{lastRevealed.point.x * 100}%; top:{lastRevealed.point.y * 100}%"></span>
      </div>
    </div>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="hot-cold-room-history">
      {#each view.rounds as r}
        <li class="hrow mg-hrow">
          <span>r{r.index + 1}</span>
          <span>{r.difficulty ?? '—'}</span>
          <span>{r.found ? 'found' : r.tapsLeft === 0 ? 'survived' : `${r.guesses.length} taps`}</span>
        </li>
      {/each}
    </ol>
    <p class="score mg-score" data-testid="hot-cold-room-score">you {view.score[seat]} · them {view.score[seat === 'a' ? 'b' : 'a']}</p>
  {/if}


  {#if !view.done}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}<p class="err" role="alert" data-testid="hot-cold-room-error">{error}</p>{/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .rung { color: var(--ink); }
  .line { margin: 0; text-align: center; font-size: 15px; }
  .taps { margin: 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .rungs { display: flex; gap: 8px; }
  .rungbtn { flex: 1; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; padding: 6px; }
  .rungbtn b { font-size: 14px; text-transform: capitalize; }
  .rungbtn span { font-size: 11px; color: var(--ink-dim); }
  .rungbtn.on { border-color: var(--ember); background: color-mix(in srgb, var(--ember) 12%, transparent); }
  .field { position: relative; height: clamp(200px, 42vh, 340px); border-radius: 16px; border: 1px solid var(--edge-strong); background: radial-gradient(circle at 50% 40%, rgba(255,255,255,0.05), transparent 70%); touch-action: none; cursor: crosshair; }
  .field.wait { cursor: default; opacity: 0.8; }
  .mark { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; }
  .mark.draft { background: var(--ember); }
  .kcross { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 2px dashed rgba(255,255,255,0.55); pointer-events: none; }
  .kpos { margin: 0; font-size: 11px; color: var(--ink-dim); text-align: center; }
  .mark.guess { border: 2px solid rgba(255,255,255,0.6); }
  .mark.guess[data-band='found'] { background: #7ee2a8; border-color: #7ee2a8; }
  .mark.guess[data-band='hot'] { background: #ffb37a; border-color: #ffb37a; }
  .mark.guess[data-band='warm'] { background: #ffd79a; border-color: #ffd79a; }
  .mark.spot { background: var(--ember); box-shadow: 0 0 0 3px rgba(255, 140, 80, 0.35); }
  .payoff { display: flex; flex-direction: column; gap: 6px; }
  .payoff-field { height: clamp(140px, 28vh, 220px); cursor: default; }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
