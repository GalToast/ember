<script lang="ts">
  /**
   * Pulse, on two phones.
   *
   * Renders a pure projection of the shared room log. The store's start stamp fixes the click schedule, so both
   * phones count the same beats and resolve them at the same deadline.
   */
  import { projectPulse, startSend, tapSend, pushSend, type PulseRoomView } from '../lib/net/games/pulse-room';
  import { GOAL_STREAK, MAX_SLIPS, PUSH_INTERVAL_MULT, PUSH_SLIP_COST, PUSH_STREAK_GAIN } from '../lib/minigames/pulse';
  import { RoomClient } from '../lib/net/transport';
  import type { Seat } from '../lib/net/room';
  import { syncPartnerLastAt } from '../lib/net/session';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: PulseRoomView = $state(projectPulse([], seat, Date.now()));
  let error = $state('');
  let busy = $state(false);
  let nowMs = $state(Date.now());
  let lastSentBeat = $state(-1);
  let lastPushBeat = $state(-1);

  const recompute = () => {
    nowMs = client.storeNow();
    view = projectPulse(client.events, seat, nowMs);
  };

  const refresh = async () => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch (e) {
      error = String((e as Error).message ?? e);
      return;
    }
    error = client.lastError ?? '';
    await syncPartnerLastAt(code, seat, fresh);
    recompute();
  };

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

  const start = () =>
    act(async () => {
      const send = startSend();
      await sendOrThrow(send);
    });

  const tap = () =>
    act(async () => {
      if (view.myTap || lastSentBeat === view.beat) return;
      const beat = view.beat;
      const send = tapSend(beat, client.storeNow());
      await sendOrThrow(send);
      lastSentBeat = beat;
    });

  // A push is a double-or-nothing bet on the NEXT beat: it arrives ~30% sooner, a hit adds
  // PUSH_STREAK_GAIN to the streak, and a miss (slip or skip) costs PUSH_SLIP_COST slips.
  const doPush = () =>
    act(async () => {
      if (!view.pushWindow || view.pushUsed || lastPushBeat === view.beat + 1) return;
      const target = view.beat + 1; // the next beat is the one that gets faster and doubled
      const send = pushSend(target);
      await sendOrThrow(send);
      lastPushBeat = target;
    });

  $effect(() => {
    void (async () => {
      await client.syncClock();
      await refresh();
    })();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(recompute, 60);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  });

  const exitRoom = () => {
    window.dispatchEvent(new Event('ember:room-closed'));
    onclose();
  };

  const canTap = $derived(view.phase === 'run' && !view.myTap && !busy && lastSentBeat !== view.beat);
  const canPush = $derived(view.phase === 'run' && view.pushWindow && !view.pushUsed && !busy && lastPushBeat !== view.beat + 1);
  const pushLabel = $derived(
    `Push it — double or ${PUSH_SLIP_COST} slips (+${PUSH_STREAK_GAIN} on a hit, next beat ${Math.round((1 - PUSH_INTERVAL_MULT) * 100)}% sooner)`,
  );
  const abandonText = $derived(view.absent === seat ? 'you missed two beats — the round ended.' : 'they missed two beats — the round ended.');
</script>

<div class="proom" data-testid="pulse-room" data-phase={view.phase} data-beat={view.beat} data-abandoned={view.abandoned ? 'true' : 'false'}>
  <header class="top">
    <button class="exit" type="button" data-testid="pulse-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="pulse-room-code">{code}</span>
    <span class="meta">{view.act.label} · {view.act.bpm} bpm</span>
  </header>

  <div class="tally">
    <span class="stat" data-testid="pulse-room-streak">streak {view.streak}</span>
    <span class="stat" data-testid="pulse-room-slips">slips {view.slips}</span>
    {#if view.pushed}
      <span class="stat pushed" data-testid="pulse-room-pushed">pushed — doubled</span>
    {/if}
  </div>

  {#if view.phase === 'intro'}
    <p class="hint">Tap together on each click. {GOAL_STREAK} togethers in a row wins; {MAX_SLIPS} slips ends it.</p>
    <button class="primary" type="button" disabled={busy} data-testid="pulse-room-start" onclick={start}>Start the pulse</button>
  {:else if view.phase === 'run'}
    <p class="beatnum" data-testid="pulse-room-beat">beat {view.beat + 1}</p>
    <button class="tap" type="button" disabled={!canTap} data-testid="pulse-room-tap" onclick={tap}>Tap</button>
    <p class="partner" data-testid="pulse-room-partner">{view.partnerTapped ? 'they tapped' : 'waiting for them'}</p>
    {#if view.myTap}
      <p class="waiting" data-testid="pulse-room-waiting">you tapped — waiting for them</p>
    {/if}
    {#if canPush}
      <button class="push" type="button" disabled={busy} data-testid="pulse-room-push" aria-label={pushLabel} onclick={doPush}>
        {pushLabel}
      </button>
    {/if}
  {:else if view.phase === 'result'}
    {#if view.abandoned}
      <p class="abandoned" role="status" data-testid="pulse-room-abandoned">{abandonText}</p>
    {/if}
    <p class="result" data-testid="pulse-room-result">{view.line}</p>
    <button class="primary" type="button" data-testid="pulse-room-again" onclick={exitRoom}>Again</button>
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="pulse-room-error">{error}</p>
  {/if}
</div>

<style>
  .proom { display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .meta { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .tally { display: flex; justify-content: space-between; gap: 8px; }
  .stat { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .hint { margin: 0; text-align: center; font-size: 13px; color: var(--ink-dim); }
  .beatnum { margin: 0; text-align: center; font-size: clamp(18px, 4vmin, 24px); line-height: 1.3; }
  .tap { min-height: 76px; border-radius: 20px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: var(--ink); font: inherit; font-size: 20px; font-weight: 800; cursor: pointer; }
  .tap:disabled { opacity: 0.45; cursor: not-allowed; }
  .push { min-height: 44px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--gold); background: transparent; color: var(--gold); font: inherit; font-size: 14px; font-weight: 700; letter-spacing: 0.04em; cursor: pointer; }
  .push:disabled { opacity: 0.45; cursor: not-allowed; }
  .pushed { color: var(--gold); font-weight: 800; }
  .partner { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .waiting { margin: 8px 0; text-align: center; font-size: 15px; }
  .abandoned { margin: 8px 0; text-align: center; font-size: 16px; color: var(--gold); }
  .result { margin: 0; text-align: center; font-size: 16px; }
  .primary { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
