<script lang="ts">
  // TowerPullAsync — play-by-notification surface over the tower-async protocol.
  // The move log is saved on this device as one blob per room code when no room
  // store is connected; with a room store, both phones share the log and the
  // partner gets a ping. Both seats replay the same log through the same engine.
  import { onDestroy } from 'svelte';
  import {
    acceptedRoomLog, appendMove, shouldAcceptServerLog,
    replayAsync,
    pendingTurn,
    parseLog,
    serializeLog,
    asyncLogKey,
    type AsyncLog,
    type Seat,
  } from '../../lib/minigames/tower-async';
  import { legalPulls, blockValue, chargeFor, MIN_HOLD_MS, type TowerBlock } from '../../lib/minigames/tower-pull';
  import { bumpTowerEvent } from '../../lib/instrument/session-counters';
  import type { TowerRoomEvent } from '../../lib/minigames/tower-room';
  import type { RoomClient } from '../../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../../lib/net/games/payoff-claim';
  import sparkDeck from '../../../content/decks/spark.json';

  let {
    code = 'local',
    client,
    onclose,
    names,
  }: {
    code?: string;
    /** when present: two-phone rooms mode (store-assigned seq, catchUp pull);
     *  absent: one-device localStorage demo mode */
    client?: RoomClient;
    onclose: () => void;
    names?: { a: string; b: string };
  } = $props();

  const nameOf = (who: Seat) => (who === 'a' ? (names?.a ?? 'Player A') : (names?.b ?? 'Player B'));

  interface SparkCard { id: string; text: string }
  const SPARK_CARDS = (sparkDeck as unknown as { cards: SparkCard[] }).cards;
  // Async decks are seeded synthetically (buildDeckFromSeed ids never equal
  // spark card ids), so faces map deterministically by id hash — same block
  // id shows the same face on both phones.
  function faceForId(id: string): string {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return SPARK_CARDS[Math.abs(h) % SPARK_CARDS.length].text;
  }

  const storageKey = $derived(asyncLogKey(code));
  let log = $state<AsyncLog>(loadInitial());
  let demoSeat = $state<Seat>('a'); // demo seat switch (one device stands in for both phones)
  const seat = $derived(client ? client.seat : demoSeat);
  let selectedId = $state<string | null>(null);
  let holding = $state(false);
  let tremble = $state(0);
  let notice = $state('');
  let hydrated = false; // first client refresh trusts server over local blob (#84)
  let holdInt: ReturnType<typeof setInterval> | null = null;
  let holdStart = 0;
  let peakTremble = 0;

  function loadInitial(): AsyncLog {
    try {
      return parseLog(localStorage.getItem(storageKey));
    } catch {
      return [];
    }
  }

  const tower = $derived(replayAsync(log));
  const pending = $derived(pendingTurn(log));
  const myTurn = $derived(
    (pending as { either?: true }).either === true ||
      ((pending as { seat?: Seat }).seat !== undefined && (pending as { seat?: Seat }).seat === seat),
  );
  const isDone = $derived((pending as { done?: true }).done === true);
  const pendingSeat = $derived((pending as { seat?: Seat }).seat);
  const legal = $derived(new Set(legalPulls(tower).map((l) => l.blockId)));
  const selected = $derived(tower.layers.flat().find((b) => b.id === selectedId) ?? null);
  const selectedFace = $derived(selected ? faceForId(selected.id) : null);
  const canAct = $derived(tower.phase !== 'summit' && tower.phase !== 'exhausted' && myTurn && !holding);
  // Steady/cool/pause are either-seat verbs in the protocol (the partner
  // steadies — that asymmetry is the game); gating them on myTurn made
  // them UI-dead for the non-turn seat while a crafted client could send
  // them (fix300 #90). Pulls stay turn-gated via canAct.
  const canVerb = $derived(tower.phase === 'build' && !holding && log.length > 0);
  const lastMove = $derived(log[log.length - 1]);
  const canAdmit = $derived(lastMove?.by === seat && lastMove.ev.type === 'pull');

  function persist(next: AsyncLog) {
    log = next;
    try {
      localStorage.setItem(storageKey, serializeLog(next));
    } catch {
      notice = 'Could not save on this device — the log lives in memory only.';
    }
  }

  async function act(ev: Parameters<typeof appendMove>[2]) {
    const before = tower.phase;
    const r = appendMove(log, seat, ev);
    if (!r.ok) {
      notice = `That move isn't legal right now (${r.reason}).`;
      return;
    }
    // Aggregate-only counters, same surface as solo (TowerPull.svelte L206/208/363).
    // Async has no rebuild PLACEMENT event: the shared 'back to the tower' from the
    // fallen phase IS the repair beat, so it earns the rebuild credit.
    if (ev.type === 'pull') bumpTowerEvent('pull');
    if (replayAsync(r.log).phase === 'fallen' && before !== 'fallen') bumpTowerEvent('collapse');
    if (ev.type === 'resume' && before === 'fallen') bumpTowerEvent('rebuild');
    if (client) {
      // Optimistic local append BEFORE send: refresh() rebuilds from
      // client.events, and a cursor/dedupe race can drop our own just-sent
      // event from the rebuilt log (turn appears not to advance). The local
      // append advances the UI now; refresh reconciles with server truth.
      log = r.log;
      const res = await client.send('move', { tower: { by: seat, ev } });
      if (!res.ok) {
        notice = `Send refused (${res.reason ?? 'room unreachable'}) — refreshing.`;
        await refresh(true);
        return;
      }
      notice = '';
      await refresh();
      return;
    }
    notice = '';
    persist(r.log);
  }

  async function refresh(force = false) {
    if (client) {
      try {
        await client.catchUp();
      } catch {
        notice = 'Room unreachable — showing the last log we have.';
        return;
      }
      notice = client.lastError ?? '';
      const moves: AsyncLog = acceptedRoomLog(client.events);
      // A stale in-flight refresh (its pull was served before send() landed
      // the event) returns a strict prefix and must not shrink the log.
      // Any other shorter server log is a different history — reset, a
      // reused room code, a stale localStorage tower — and wins, or the
      // stale tower never reconciles (fix300 #84). First refresh in
      // client mode always trusts the server over the local blob.
      if (!force && hydrated && !shouldAcceptServerLog(log, moves)) return;
      hydrated = true;
      log = moves;
      return;
    }
    log = loadInitial();
    notice = 'Log re-read from this device.';
  }

  $effect(() => {
    if (!client) return;
    void refresh();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
    };
  });

  function startTower() {
    void act({ type: 'init', seed: Date.now() % 2147483647 });
  }

  function startHold() {
    if (!selected || holding || !legal.has(selected.id)) return; // top layer is not pullable
    holding = true;
    tremble = 0;
    peakTremble = 0;
    holdStart = performance.now();
    const heat = selected.heat;
    holdInt = setInterval(() => {
      const rate = 0.1 + heat * 0.055;
      tremble = Math.min(1, Math.max(0, tremble + rate * 0.05 + (Math.random() - 0.42) * 0.05));
      peakTremble = Math.max(peakTremble, tremble);
    }, 50);
  }

  function stopTimer() {
    if (holdInt) {
      clearInterval(holdInt);
      holdInt = null;
    }
  }

  function endHold() {
    if (!holding) return;
    holding = false;
    stopTimer();
    const heldMs = performance.now() - holdStart;
    const peak = peakTremble;
    const id = selectedId;
    tremble = 0;
    if (heldMs < MIN_HOLD_MS || !id) return; // abort free, like hot-seat
    // the hold is a wager: charge = chargeFor(heldMs) is recorded on the event
    void act({ type: 'pull', blockId: id, roll: Math.random(), tremble: peak, charge: chargeFor(heldMs) });
    selectedId = null;
  }

  function cancelHold() {
    if (!holding) return;
    holding = false;
    stopTimer();
    tremble = 0;
  }

  onDestroy(stopTimer);

  const heatClass = (heat: number) => (heat <= 3 ? 'h-low' : heat <= 7 ? 'h-mid' : 'h-high');
  const lean = $derived((tower.wobble * 6).toFixed(2));
</script>

<section class="tower-async" aria-label="Tower Pull async">
  <header>
    <h2>Tower Pull — async</h2>
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  </header>

  <p class="turn-line" aria-live="polite">
    {#if isDone}
      The tower stands.
    {:else if tower.phase === 'fallen'}
      It fell — that's information, not failure.
    {:else if tower.phase === 'repair'}
      Paused. Breathe. The tower waits.
    {:else if !log.length}
      No tower yet.
    {:else if myTurn}
      Your move, {nameOf(seat)}.
    {:else}
      Waiting for {pendingSeat ? nameOf(pendingSeat) : 'your partner'}…
    {/if}
  </p>

  {#if selectedFace}
    <div class="face-panel" aria-live="polite">
      <p class="face-text">{selectedFace}</p>
    </div>
  {/if}

  <div class="tower-wrap" class:struggling={holding} style="--lean:{lean}deg; --shake:{holding ? (2 + tremble * 10).toFixed(1) : (2 + tower.wobble * 8).toFixed(1)}px">
    <div class="tower" role="group" aria-label="Shared tower (async log)">
      {#each tower.layers as layer, li (li)}
        <div class="layer">
          {#each layer as block (block.id)}
            <button
              type="button"
              class="block {heatClass(block.heat)}"
              class:legal={legal.has(block.id) && (canAct || canVerb)}
              class:selected={selectedId === block.id}
              class:held={holding && selectedId === block.id}
              disabled={!canAct && !canVerb}
              aria-pressed={selectedId === block.id}
              aria-label={`Block heat ${block.heat}${legal.has(block.id) ? ', pullable' : ''}`}
              onclick={() => (selectedId = selectedId === block.id ? null : block.id)}
            >
              <span class="pips" aria-hidden="true">{'●'.repeat(Math.ceil(block.heat / 3))}</span>
              {#if legal.has(block.id) && tower.phase === 'build'}
                <span class="worth">worth {blockValue(block, li, tower.layers.length)}</span>
              {/if}
            </button>
          {/each}
        </div>
      {/each}
      {#if !tower.layers.length}
        <p class="empty">No tower yet — seat A starts one.</p>
      {/if}
    </div>
  </div>

  {#if tower.fallen.length && tower.phase === 'fallen'}
    <div class="fall-pile" role="img" aria-label="Fallen blocks">
      <span>Fall pile:</span>
      {#each tower.fallen as b, i (b.id + '-' + i)}
        <span class="chip {heatClass(b.heat)}" title={faceForId(b.id)}>
          {faceForId(b.id).split(' ').slice(0, 4).join(' ')}…
        </span>
      {/each}
    </div>
  {/if}

  <div
    class="tremble"
    role="meter"
    aria-label="Tremble"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(tremble * 100)}
  >
    <span>Tremble</span>
    <div class="tremble-bar"><div class="tremble-marker" style="left:{Math.round(tremble * 100)}%"></div></div>
  </div>

  <div class="actions">
    {#if !log.length}
      <button type="button" onclick={startTower}>Start the tower (seat A)</button>
    {:else}
      <button
        type="button"
        class="pull-btn"
        disabled={!selected || !legal.has(selected.id) || tower.phase !== 'build' || !myTurn}
        onpointerdown={(e) => {
          // Capture the pointer: the button label changes length while holding, which can reflow the
          // button out from under the pointer on a slow runner and fire pointerleave -> endHold.
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
          startHold();
        }}
        onpointerup={endHold}
        onpointercancel={cancelHold}
        onkeydown={(e) => {
          if (e.key === ' ' && !e.repeat) { e.preventDefault(); startHold(); }
          if (e.key === 'Escape') cancelHold();
        }}
        onkeyup={(e) => { if (e.key === ' ') endHold(); }}
      >
        {holding ? 'Let go to pull…' : selected ? 'Hold to pull' : 'Choose a block first'}
      </button>
      <button
        type="button"
        disabled={!selected || !canVerb || tower.tokens[seat] <= 0}
        onclick={() => selectedId && void act({ type: 'cool', blockId: selectedId, by: seat })}
      >
        Cool it down ({tower.tokens[seat]} left)
      </button>
      <button type="button" disabled={!canVerb || tower.tokens[seat] <= 0} onclick={() => void act({ type: 'steady', by: seat })}>
        Steady ({tower.tokens[seat]} left)
      </button>
      {#if tower.phase === 'build'}
        <button type="button" class="ghost" disabled={!canVerb} onclick={() => void act({ type: 'pause' })}>Pause &amp; check in</button>
      {/if}
      {#if tower.phase === 'repair' || tower.phase === 'fallen'}
        <button type="button" onclick={() => void act({ type: 'resume' })}>Back to the tower</button>
      {/if}
      {#if canAdmit}
        <button type="button" class="ghost" onclick={() => void act({ type: 'admit', by: seat })}>That was shaky</button>
      {/if}
      <button type="button" class="ghost" onclick={() => void act({ type: 'redeal', seed: Date.now() % 2147483647 })} disabled={!isDone}>
        Redeal
      </button>
    {/if}
    <button type="button" class="ghost" onclick={() => void refresh()}>Refresh log</button>
  </div>

  {#if !client}
    <div class="demo-row">
      <span>Demo seat:</span>
      <button type="button" class:ghost={seat !== 'a'} aria-pressed={seat === 'a'} onclick={() => (demoSeat = 'a')}>A</button>
      <button type="button" class:ghost={seat !== 'b'} aria-pressed={seat === 'b'} onclick={() => (demoSeat = 'b')}>B</button>
    </div>
  {/if}

  {#if client && log.length && !isDone}
    {#if partnerResetProposed(client.events, seat)}
      <p class="notice" data-testid="reset-proposed">They want to restart this tower.</p>
      <button type="button" class="ghost" data-testid="reset-consent" onclick={async () => { const r = await client.send('reset', {}); if (!r.ok) notice = r.reason ?? 'reset refused'; await refresh(true); }}>Restart together</button>
    {:else}
      <button type="button" class="ghost" data-testid="reset-propose" onclick={async () => { const snd = resetProposeSend(); const r = await client.send(snd.type, snd.payload); if (!r.ok) notice = r.reason ?? 'proposal refused'; await refresh(); }}>Propose restart</button>
    {/if}
  {/if}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  <p class="hint">
    {client
      ? 'Two phones, whenever. Moves save to your room; your partner gets a ping.'
      : `Saved on this device only (room code “${code}”).`}
  </p>
</section>

<style>
  .tower-async { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; max-width: 26rem; margin: 0 auto; }
  header { display: flex; justify-content: space-between; align-items: center; }
  h2 { font-size: 1.35em; margin: 0; }
  .turn-line { min-height: 1.4em; margin: 0; }
  .face-panel { border: 1px solid rgb(255 255 255 / 0.22); border-radius: 0.8em; padding: 0.7em 0.9em; background: rgb(255 255 255 / 0.05); }
  .face-text { margin: 0; font-size: 1.05em; line-height: 1.35; }
  .tower-wrap { transform: rotate(calc(var(--lean, 0deg) * var(--lean-scale, 1))); transform-origin: 50% 100%; transition: transform 300ms ease-out; padding: 0.5rem 0; }
  .tower-wrap.struggling .tower { animation: struggle 90ms linear infinite alternate; }
  @keyframes struggle { from { transform: translateX(calc(var(--shake, 3px) * -1)); } to { transform: translateX(var(--shake, 3px)); } }
  .tower { display: flex; flex-direction: column-reverse; gap: 0.3rem; align-items: center; }
  .layer { display: flex; gap: 0.3rem; }
  .block { width: 3.4em; height: 1.5em; border-radius: 0.35em; border: 1px solid rgb(255 255 255 / 0.25); background: #3a2c22; color: inherit; cursor: pointer; font-size: 1em; display: grid; place-items: center; transition: transform 200ms ease-out, box-shadow 200ms ease-out; }
  .block.h-low { background: #7a5a2e; }
  .block.h-mid { background: #9a4d22; }
  .block.h-high { background: #7c2d1e; box-shadow: inset 0 0 0 2px rgb(232 135 58 / 0.65); }
  .block.legal:hover, .block.legal:focus-visible { transform: translateY(2px); box-shadow: 0 0 0 2px rgb(255 255 255 / 0.5); }
  .block.selected { box-shadow: 0 0 0 2px rgb(255 255 255 / 0.75); }
  .block.held { transform: translateY(6px) scale(1.04); box-shadow: 0 0 0 2px #e8873a; }
  .block:disabled { cursor: default; opacity: 0.92; }
  .block .pips { font-size: 0.55em; letter-spacing: 0.1em; pointer-events: none; }
  .block .worth { font-size: 0.55em; opacity: 0.85; margin-left: 0.3em; }
  .empty { opacity: 0.75; }
  .fall-pile { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; font-size: 0.85em; }
  .chip { padding: 0.1em 0.5em; border-radius: 999px; background: #7c2d1e; }
  .chip.h-low { background: #7a5a2e; }
  .chip.h-mid { background: #9a4d22; }
  .tremble { display: flex; gap: 0.5rem; align-items: center; font-size: 0.85em; }
  .tremble-bar { position: relative; flex: 1; height: 0.7em; border-radius: 999px; background: rgb(255 255 255 / 0.14); overflow: hidden; }
  .tremble-marker { position: absolute; top: -2px; bottom: -2px; width: 3px; background: #fff; transform: translateX(-50%); }
  .actions, .demo-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .actions button, .demo-row button, .ghost { padding: 0.55em 1em; border-radius: 999px; border: 1px solid rgb(255 255 255 / 0.3); background: rgb(255 255 255 / 0.08); color: inherit; cursor: pointer; font-size: 1em; }
  .actions button:disabled { opacity: 0.45; cursor: default; }
  .ghost { background: transparent; }
  .pull-btn { touch-action: none; user-select: none; -webkit-user-select: none; }
  .notice { font-size: 0.85em; margin: 0; }
  .hint { font-size: 0.85em; opacity: 0.8; margin: 0; }
  @media (prefers-reduced-motion: reduce) {
    .tower-wrap { --lean-scale: 0.25; transition: none; }
    .tower-wrap.struggling .tower { animation: none; opacity: 0.75; }
    .block { transition: none; }
  }
</style>
