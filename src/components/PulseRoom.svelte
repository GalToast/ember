<script lang="ts">
  /**
   * Pulse, on two phones.
   *
   * Renders a pure projection of the shared room log. The store's start stamp fixes the click schedule, so both
   * phones count the same beats and resolve them at the same deadline.
   */
  import { projectPulse, startSend, readySend, tapSend, pushSend, type PulseRoomView } from '../lib/net/games/pulse-room';
  import { GOAL_STREAK, MAX_SLIPS, PUSH_INTERVAL_MULT, PUSH_SLIP_COST, PUSH_STREAK_GAIN } from '../lib/minigames/pulse';
  import { RoomClient } from '../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import type { Seat } from '../lib/net/room';
  import { syncPartnerLastAt } from '../lib/net/session';
  import { tick as tickSound } from '../lib/audio.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: PulseRoomView = $state(projectPulse([], seat, Date.now()));
  let error = $state('');
  let busy = $state(false);
  let nowMs = $state(Date.now());
  // Keyed by run origin: a partner-initiated Again starts a new origin, so a
  // stale beat number from the last run can never block this run's tap/push.
  let lastSent = $state<{ origin: number | null; beat: number }>({ origin: null, beat: -1 });
  let lastPush = $state<{ origin: number | null; beat: number }>({ origin: null, beat: -1 });
  // The click schedule starts at the start event, so starting solo burns the
  // whole run before the code can even be shared (Cascade gates the same way).
  let partnerHere = $state(false);
  let hydrated = $state(false); // first pull done: intro view is real, not initial

  const recompute = () => {
    nowMs = client.storeNow();
    partnerHere = client.bothSeated;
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
    hydrated = true;
    recompute();
  };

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

  const start = () =>
    act(async () => {
      if (!client.bothSeated || !view.bothReady) return; // never burn the run against an absent partner (#91)
      const send = startSend();
      await sendOrThrow(send);
    });

  // Presence handshake: announce I'm in the room screen once per run
  // segment; the start stays locked until both phones have (#91).
  let readySentFor = $state(-2);
  $effect(() => {
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    if (!hydrated || view.phase !== 'intro' || view.ready[seat] || readySentFor === resetSeq || busy) return;
    readySentFor = resetSeq;
    void act(async () => { await sendOrThrow(readySend()); }).then((ok) => { if (!ok) readySentFor = -2; });
  });

  // Again is a fresh run on the SAME room code (reset marker), not an exit:
  // exiting left a dead room neither phone could restart.
  const again = () =>
    act(async () => {
      await sendOrThrow({ type: 'reset', payload: {} });
      lastSent = { origin: null, beat: -1 };
      lastPush = { origin: null, beat: -1 };
    });

  // Tap and push are NOT busy-locked: at act 3 the beat interval (469ms, 328
  // pushed) is shorter than a send+refresh round trip, so locking input on
  // the network starved the very beats the game is about. The sent-marker
  // is set synchronously (duplicate guard), the send flies in the
  // background, and a failure clears the marker so the beat can be retried.
  const tap = () => {
    if (view.phase !== 'run' || view.myTap) return;
    if (lastSent.origin === view.origin && lastSent.beat === view.beat) return;
    const beat = view.beat;
    const origin = view.origin;
    const send = tapSend(beat, client.storeNow());
    lastSent = { origin, beat };
    void (async () => {
      try {
        await sendOrThrow(send);
        void refresh();
      } catch (e) {
        if (lastSent.origin === origin && lastSent.beat === beat) lastSent = { origin: null, beat: -1 };
        error = String((e as Error).message ?? e);
        void refresh();
      }
    })();
  };

  // A push is a double-or-nothing bet on the NEXT beat: it arrives ~30% sooner, a hit adds
  // PUSH_STREAK_GAIN to the streak, and a miss (slip or skip) costs PUSH_SLIP_COST slips.
  const doPush = () => {
    if (!view.pushWindow || view.pushUsed) return;
    if (lastPush.origin === view.origin && lastPush.beat === view.beat + 1) return;
    const target = view.beat + 1; // the next beat is the one that gets faster and doubled
    const origin = view.origin;
    const send = pushSend(target);
    lastPush = { origin, beat: target };
    void (async () => {
      try {
        await sendOrThrow(send);
        void refresh();
      } catch (e) {
        if (lastPush.origin === origin && lastPush.beat === target) lastPush = { origin: null, beat: -1 };
        error = String((e as Error).message ?? e);
        void refresh();
      }
    })();
  };

  $effect(() => {
    void (async () => {
      await client.syncClock();
      await refresh();
    })();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(recompute, 30);
    // Join broadcasts over SSE, but if realtime is down the creator would wait
    // forever for a partner who already joined — poll while waiting (Cascade).
    let polling = false;
    const waitPoll = setInterval(() => {
      if (partnerHere || polling) return;
      polling = true;
      void refresh().finally(() => {
        polling = false;
      });
    }, 2000);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
      clearInterval(waitPoll);
    };
  });

  // The beat cue: a tick scheduled for the click itself (store clock), so
  // the sound lands ON the beat the tap is judged against. The ring in the
  // template contracts with view.phaseOf to the same moment.
  let scheduledClickAt = -1;
  $effect(() => {
    if (view.phase !== 'run' || view.clickAt === null) return;
    // Flicker/churn fix: 30ms reprojection replaces view, rerunning this
    // effect ~33x/s and re-scheduling duplicate ticks after each beat.
    if (view.clickAt === scheduledClickAt) return;
    const delay = view.clickAt - client.storeNow();
    if (delay < 0 || delay > 2000) return;
    scheduledClickAt = view.clickAt;
    const t = setTimeout(() => tickSound(), Math.max(0, delay));
    return () => clearTimeout(t);
  });

  const exitRoom = () => {
    window.dispatchEvent(new Event('ember:room-closed'));
    onclose();
  };

  const canTap = $derived(view.phase === 'run' && !view.myTap && !(lastSent.origin === view.origin && lastSent.beat === view.beat));
  const canPush = $derived(view.phase === 'run' && view.pushWindow && !view.pushUsed && !(lastPush.origin === view.origin && lastPush.beat === view.beat + 1));
  const pushLabel = $derived(
    `Push it — double or ${PUSH_SLIP_COST} slips (+${PUSH_STREAK_GAIN} on a hit, next beat ${Math.round((1 - PUSH_INTERVAL_MULT) * 100)}% sooner)`,
  );
  const abandonText = $derived(view.absent === seat ? 'you missed two beats — the round ended.' : 'they missed two beats — the round ended.');
</script>

<div class="proom mg-room-shell" data-testid="pulse-room" data-phase={view.phase} data-beat={view.beat} data-abandoned={view.abandoned ? 'true' : 'false'}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="pulse-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="pulse-room-code">{code}</span>
    <span class="meta mg-meta">{view.act.label} · {view.act.bpm} bpm</span>
  </header>

  <div class="tally">
    <span class="stat" data-testid="pulse-room-streak">streak {view.streak}</span>
    <span class="stat" data-testid="pulse-room-slips">slips {view.slips}</span>
    {#if view.pushed}
      <span class="stat pushed" data-testid="pulse-room-pushed">pushed — doubled</span>
    {/if}
  </div>

  {#if view.phase === 'intro'}
    <p class="hint mg-hint-center">Tap together on each click. {GOAL_STREAK} togethers in a row wins; {MAX_SLIPS} slips ends it.</p>
    {#if partnerHere && view.bothReady}
      <button class="primary mg-primary-ink" type="button" disabled={busy} data-testid="pulse-room-start" onclick={start}>Start the pulse</button>
    {:else}
      <p class="waiting" data-testid="pulse-room-waiting-partner">{partnerHere ? 'waiting for them to open the room — the pulse starts once you are both here.' : `waiting for them to join — share the code ${code}. The pulse starts once you are both here.`}</p>
      <button class="primary mg-primary-ink" type="button" disabled data-testid="pulse-room-start">Start the pulse</button>
    {/if}
  {:else if view.phase === 'run'}
    <p class="beatnum mg-prompt" data-testid="pulse-room-beat">beat {view.beat + 1}</p>
    <div class="ringwrap" aria-hidden="true">
      <div class="ring" data-testid="pulse-room-ring" data-phase-of={view.phaseOf.toFixed(3)}
        style="transform: scale({(1.7 - 0.7 * view.phaseOf).toFixed(3)}); opacity: {(0.25 + 0.75 * view.phaseOf).toFixed(3)}"></div>
      <div class="ringtarget"></div>
    </div>
    <button class="tap" type="button" disabled={!canTap} data-testid="pulse-room-tap" onclick={tap}>Tap</button>
    <p class="partner" data-testid="pulse-room-partner">{view.partnerTapped ? 'they tapped' : 'waiting for them'}</p>
    {#if view.myTap}
      <p class="waiting" data-testid="pulse-room-waiting">you tapped — waiting for them</p>
    {/if}
    {#if canPush}
      <button class="push" type="button" data-testid="pulse-room-push" aria-label={pushLabel} onclick={doPush}>
        {pushLabel}
      </button>
    {/if}
  {:else if view.phase === 'result'}
    {#if view.abandoned}
      <p class="abandoned" role="status" data-testid="pulse-room-abandoned">{abandonText}</p>
    {/if}
    <p class="result" data-testid="pulse-room-result">{view.line}</p>
    <button class="primary mg-primary-ink" type="button" disabled={busy} data-testid="pulse-room-again" onclick={again}>Again</button>
  {/if}


  {#if view.phase === 'run'}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="pulse-room-error">{error}</p>
  {/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .tally { display: flex; justify-content: space-between; gap: 8px; }
  .stat { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .tap { min-height: 76px; border-radius: 20px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: var(--ink); font: inherit; font-size: 20px; font-weight: 800; cursor: pointer; }
  .tap:disabled { opacity: 0.45; cursor: not-allowed; }
  .ringwrap { position: relative; height: 72px; display: grid; place-items: center; }
  .ring { position: absolute; width: 56px; height: 56px; border-radius: 50%; border: 3px solid var(--ember); }
  .ringtarget { position: absolute; width: 56px; height: 56px; border-radius: 50%; border: 1px dashed var(--edge-strong); }
  .push { min-height: 44px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--gold); background: transparent; color: var(--gold); font: inherit; font-size: 14px; font-weight: 700; letter-spacing: 0.04em; cursor: pointer; }
  .push:disabled { opacity: 0.45; cursor: not-allowed; }
  .pushed { color: var(--gold); font-weight: 800; }
  .partner { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .waiting { margin: 8px 0; text-align: center; font-size: 15px; }
  .abandoned { margin: 8px 0; text-align: center; font-size: 16px; color: var(--gold); }
  .result { margin: 0; text-align: center; font-size: 16px; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
