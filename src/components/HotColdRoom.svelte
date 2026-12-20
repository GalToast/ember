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
    bandLine,
    type HotColdView,
  } from '../lib/net/games/hot-cold-room';
  import { DIFFICULTIES, MAX_TAPS, ROUNDS, radiusFor, rewardFor, type Difficulty, type Point } from '../lib/minigames/hot-cold';
  import { RoomClient } from '../lib/net/transport';
  import { syncRoomTurn, syncPartnerLastAt } from '../lib/net/session';
  import type { Seat } from '../lib/net/room';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: HotColdView = $state(project([], seat)); // seat is fixed per room mount
  let rung = $state<Difficulty>('close'); // reactive: drives class:on (was plain let - stale render bug)
  let draft: Point | null = $state(null);
  let error = $state('');
  let busy = $state(false);

  const refresh = async () => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch (e) {
      error = String((e as Error).message ?? e);
      return;
    }
    // B4 slice 2: catchUp records transport failures instead of throwing; surface honestly.
    error = client.lastError ?? '';
    // Update partner's last event for presence
    await syncPartnerLastAt(code, seat, fresh);
    view = project(client.events, seat);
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

  const tapPoint = (ev: PointerEvent): Point => {
    const el = ev.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };

  const onField = (ev: PointerEvent) => {
    const p = tapPoint(ev);
    if (view.phase === 'hide' && view.mine) draft = p;
    else if (view.phase === 'seek' && view.mine) void act(async () => {
      const send = sendGuess(view.roundIndex, p);
      await sendOrThrow(send);
    });
  };

  // Keyboard path (audit 2026-12-17 #26): Enter/Space uses the CENTRE of the field.
  const onFieldKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    const p = { x: 0.5, y: 0.5 };
    if (view.phase === 'hide' && view.mine) draft = p;
    else if (view.phase === 'seek' && view.mine) void act(async () => {
      const send = sendGuess(view.roundIndex, p);
      await sendOrThrow(send);
    });
  };

  const hideIt = () =>
    act(async () => {
      if (!draft) return;
      for (const send of setSpot(view.roundIndex, rung, draft)) await sendOrThrow(send);
      draft = null;
    });

  const answer = () =>
    act(async () => {
      const last = view.round.guesses[view.round.guesses.length - 1];
      const spot = view.round.point;
      if (!last || !spot) return;
      const send = adjudicate(view.roundIndex, spot, last.point);
      await sendOrThrow(send);
    });

  const closeRound = () =>
    act(async () => {
      const spot = view.round.point;
      if (!spot) return;
      const send = endRound(view.roundIndex, spot);
      await sendOrThrow(send);
    });

  const iAmHider = $derived(view.round.hider === seat);
  const lastBand = $derived(view.round.guesses[view.round.guesses.length - 1]?.band);

  // Why the primary actions are disabled, said right there.
  const hideReason = $derived(view.phase === 'hide' && view.mine
    ? !draft
      ? 'Tap a spot to hide'
      : busy
        ? 'Working…'
        : ''
    : '');
  const answerReason = $derived(view.phase === 'adjudicate' && view.mine && busy ? 'Working…' : '');
  const closeReason = $derived((view.round.found || view.round.tapsLeft === 0) && iAmHider && busy ? 'Working…' : '');
</script>

<div class="hroom" data-testid="hot-cold-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top">
    <button class="exit" type="button" data-testid="hot-cold-room-exit" onclick={onclose}>Back</button>
    <span class="code" data-testid="hot-cold-room-code">{code}</span>
    <span class="meta">{view.done ? 'the hunt' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="hot-cold-room" energy={view.phase === 'seek' ? 0.8 : 0.45} />

  <p class="who" data-testid="hot-cold-room-who" aria-live="polite">
    {iAmHider ? 'you are hiding' : 'you are hunting'}
    {#if view.round.difficulty}<span class="rung">· {view.round.difficulty}</span>{/if}
  </p>

  {#if view.phase === 'hide' && view.mine}
    <p class="line">Pick how tight a spot you are giving them, then tap where it is.</p>
    <div class="rungs" data-testid="hot-cold-room-rungs">
      {#each DIFFICULTIES as d}
        <button class="rungbtn" class:on={rung === d.id} type="button" data-testid="hot-cold-room-rung-{d.id}" onclick={() => (rung = d.id as Difficulty)}>
          <b>{d.id}</b><span>{Math.round(radiusFor(d.id) * 100)}% · worth {rewardFor(d.id)}</span>
        </button>
      {/each}
    </div>
    <div class="field" data-testid="hot-cold-room-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to hide a spot, or press enter to use the middle">
      {#if draft}<span class="mark draft" style="left:{draft.x * 100}%; top:{draft.y * 100}%"></span>{/if}
    </div>
    <button class="primary" type="button" disabled={!draft || busy} data-testid="hot-cold-room-hide" onclick={hideIt}>Hidden</button>
    {#if hideReason}<p class="hroom-reason" role="status" data-testid="hot-cold-room-hide-reason">{hideReason}</p>{/if}
  {:else if view.phase === 'seek'}
    <p class="line" data-testid="hot-cold-room-band">{lastBand ? bandLine(lastBand) : 'tap the board to start'}</p>
    <p class="taps">{view.round.tapsLeft} of {MAX_TAPS} taps left</p>
    <div class="field" data-testid="hot-cold-room-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to search, or press enter to search the middle" class:wait={!view.mine}>
      {#each view.round.guesses as g, i (i)}
        <span class="mark guess" data-testid="hot-cold-room-guess-{i}" data-band={g.band ?? 'pending'} style="left:{g.point.x * 100}%; top:{g.point.y * 100}%"></span>
      {/each}
    </div>
    <button class="ghost" type="button" disabled={busy} data-testid="hot-cold-room-refresh" onclick={() => void refresh()}>Check for their answer</button>
  {:else if view.phase === 'adjudicate' && view.mine}
    <p class="line">They tapped. Tell them how close it was — the band is computed from your spot, and their phone never sees it.</p>
    <button class="primary" type="button" disabled={busy} data-testid="hot-cold-room-answer" onclick={answer}>Answer the tap</button>
    {#if answerReason}<p class="hroom-reason" role="status" data-testid="hot-cold-room-answer-reason">{answerReason}</p>{/if}
  {:else}
    <p class="line" data-testid="hot-cold-room-waiting">
      {view.round.found ? 'found it' : view.round.tapsLeft === 0 ? 'they ran out of taps' : 'waiting on them'}
    </p>
    {#if (view.round.found || view.round.tapsLeft === 0) && iAmHider}
      <button class="primary" type="button" disabled={busy} data-testid="hot-cold-room-close" onclick={closeRound}>End the round</button>
      {#if closeReason}<p class="hroom-reason" role="status" data-testid="hot-cold-room-close-reason">{closeReason}</p>{/if}
    {/if}
    <button class="ghost" type="button" disabled={busy} data-testid="hot-cold-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="hot-cold-room-history">
      {#each view.rounds as r}
        <li class="hrow">
          <span>r{r.index + 1}</span>
          <span>{r.difficulty ?? '—'}</span>
          <span>{r.found ? 'found' : r.tapsLeft === 0 ? 'survived' : `${r.guesses.length} taps`}</span>
        </li>
      {/each}
    </ol>
    <p class="score" data-testid="hot-cold-room-score">hider {view.score.hider} · seeker {view.score.seeker}</p>
  {/if}

  {#if error}<p class="err" role="alert" data-testid="hot-cold-room-error">{error}</p>{/if}
</div>

<style>
  .hroom { display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .meta { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .who { margin: 2px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .rung { color: var(--ink); }
  .line { margin: 0; text-align: center; font-size: 15px; }
  .taps { margin: 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
  .rungs { display: flex; gap: 8px; }
  .rungbtn { flex: 1; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; padding: 6px; }
  .rungbtn b { font-size: 14px; text-transform: capitalize; }
  .rungbtn span { font-size: 10.5px; color: var(--ink-dim); }
  .rungbtn.on { border-color: var(--ember); background: rgba(255, 140, 80, 0.12); }
  .field { position: relative; height: clamp(200px, 42vh, 340px); border-radius: 16px; border: 1px solid var(--edge-strong); background: radial-gradient(circle at 50% 40%, rgba(255,255,255,0.05), transparent 70%); touch-action: none; cursor: crosshair; }
  .field.wait { cursor: default; opacity: 0.8; }
  .mark { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; }
  .mark.draft { background: var(--ember); }
  .mark.guess { border: 2px solid rgba(255,255,255,0.6); }
  .mark.guess[data-band='found'] { background: #7ee2a8; border-color: #7ee2a8; }
  .mark.guess[data-band='hot'] { background: #ffb37a; border-color: #ffb37a; }
  .mark.guess[data-band='warm'] { background: #ffd79a; border-color: #ffd79a; }
  .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .hrow { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; font-size: 12px; color: var(--ink-dim); padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,0.03); }
  .score { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .primary { min-height: 52px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost { min-height: 44px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }
  .hroom-reason { margin: 4px 0 0; font-size: 12px; color: var(--ink-dim); text-align: center; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
