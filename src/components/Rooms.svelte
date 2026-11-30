<script lang="ts">
/**
 * A room list, for two phones.
 *
 * This is the async home: what you two are in the middle of, whose move it is, and how long it has been sitting.
 * It reads identity.ts and never invents state — if the list says "your move", that came from a stored cursor and
 * a stored turn, not from a hopeful guess.
 *
 * Deliberately not a lobby: there is no presence indicator, no "online" dot, and no typing. A couple who plays
 * async should never be told their partner is ignoring them.
 */
  import {
    loadIdentity,
    saveIdentity,
    summarise,
    roomLine,
    forgetRoom,
    upsertRoom,
    roomFor,
    newIdentity,
    type Identity,
    type RoomSummary,
    type KeyValueStore,
  } from '../lib/net/identity';
  import { loopbackTransport, type Transport } from '../lib/net/transport';

  let {
    onopen,
    store,
    transport = loopbackTransport(),
  }: {
    /** open a room: the shell decides which game and which screen */
    onopen?: (code: string, game: string) => void;
    store?: KeyValueStore;
    transport?: Transport;
  } = $props();

  /** The web shell's store. A phone passes Capacitor Preferences in through `store`. */
  const webStore: KeyValueStore = {
    get: (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* private mode: the list is empty, the app still works */
      }
    },
  };

  const kv = store ?? webStore;

  let identity: Identity = $state(newIdentity());
  let ready = $state(false);
  let joining = $state('');
  let error = $state('');
  let working = $state(false);

  $effect(() => {
    let alive = true;
    loadIdentity(kv).then((id) => {
      if (!alive) return;
      identity = id;
      ready = true;
    });
    return () => {
      alive = false;
    };
  });

  const rooms = $derived(summarise(identity));
  const trimmed = $derived(joining.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));

  const persist = async (next: Identity) => {
    identity = next;
    await saveIdentity(kv, next);
  };

  /** Create a room and sit in seat a. The partner joins with the four letters. */
  const create = async (game: string) => {
    if (working) return;
    working = true;
    error = '';
    try {
      const code = await transport.create();
      await transport.join(code, 'a', identity.id);
      await persist(
        upsertRoom(identity, {
          code,
          seat: 'a',
          cursor: 0,
          turn: null,
          game,
          lastAt: Date.now(),
          joinedAt: Date.now(),
        }),
      );
      onopen?.(code, game);
    } catch (e) {
      error = `could not open a room: ${String((e as Error).message ?? e)}`;
    } finally {
      working = false;
    }
  };

  /** Join with four letters. The seat is the one that is free — a couple should not have to reason about 'a'/'b'. */
  const join = async () => {
    if (working || trimmed.length !== 4) return;
    working = true;
    error = '';
    try {
      let seat: 'a' | 'b' = 'b';
      try {
        await transport.join(trimmed, 'b', identity.id);
      } catch (e) {
        const message = String((e as Error).message ?? e);
        if (/taken/.test(message)) {
          seat = 'a';
          await transport.join(trimmed, 'a', identity.id);
        } else {
          throw e;
        }
      }
      const pull = await transport.pull(trimmed, seat, 0);
      await persist(
        upsertRoom(identity, {
          code: trimmed,
          seat,
          cursor: pull.head,
          turn: pull.turn,
          game: 'unknown',
          lastAt: Date.now(),
          joinedAt: Date.now(),
        }),
      );
      joining = '';
      onopen?.(trimmed, 'unknown');
    } catch (e) {
      error = String((e as Error).message ?? e);
    } finally {
      working = false;
    }
  };

  const forget = async (code: string) => {
    await persist(forgetRoom(identity, code));
  };

  const openRoom = (s: RoomSummary) => onopen?.(s.code, s.game);

  const label = (s: RoomSummary) => roomLine(s);
  const mine = (s: RoomSummary) => s.yourTurn === true;
</script>

<section class="rooms" data-testid="rooms" data-ready={ready}>
  <header class="rhead">
    <h2>Two phones</h2>
    <p class="sub">Play together when you are both on, or leave it open and take your move when you can.</p>
  </header>

  {#if rooms.length}
    <ul class="rlist" data-testid="rooms-list">
      {#each rooms as s (s.code)}
        <li class="room" class:mine={mine(s)} data-testid="room-{s.code}">
          <button class="room-main" type="button" data-testid="room-open-{s.code}" onclick={() => openRoom(s)}>
            <span class="code">{s.code}</span>
            <span class="game">{s.game === 'unknown' ? 'a game' : s.game}</span>
            <span class="line" data-testid="room-line-{s.code}">{label(s)}</span>
          </button>
          <button class="room-x" type="button" aria-label={`Leave room ${s.code}`} data-testid="room-leave-{s.code}" onclick={() => forget(s.code)}>✕</button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty" data-testid="rooms-empty">
      Nothing on the go. Open a room and read the four letters to them, or type theirs.
    </p>
  {/if}

  <div class="joinrow">
    <label class="codebox">
      <span class="sr">Room code</span>
      <input
        type="text"
        inputmode="text"
        autocapitalize="characters"
        maxlength="4"
        placeholder="CODE"
        value={joining}
        data-testid="rooms-code"
        oninput={(e) => (joining = (e.currentTarget as HTMLInputElement).value)}
      />
    </label>
    <button class="primary" type="button" disabled={trimmed.length !== 4 || working} data-testid="rooms-join" onclick={join}>
      Join
    </button>
  </div>

  <div class="newrow">
    <button class="ghost" type="button" disabled={working} data-testid="rooms-new-signal" onclick={() => create('signal')}>
      New room
    </button>
  </div>

  {#if error}
    <p class="err" role="alert" data-testid="rooms-error">{error}</p>
  {/if}
</section>

<style>
  .rooms { display: flex; flex-direction: column; gap: 10px; }
  .rhead h2 { margin: 0; font-size: 15px; letter-spacing: 0.02em; }
  .sub { margin: 2px 0 0; font-size: 12.5px; color: var(--ink-dim); max-width: 44ch; }

  .rlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .room { display: flex; align-items: stretch; gap: 6px; }
  .room-main {
    flex: 1;
    min-height: 56px;
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-areas: 'code game' 'code line';
    gap: 0 10px;
    align-items: center;
    text-align: left;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid var(--edge-strong);
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .room.mine .room-main { border-color: var(--ember); background: rgba(255, 140, 80, 0.1); }
  .code { grid-area: code; font-size: 18px; font-weight: 800; letter-spacing: 0.12em; }
  .game { grid-area: game; font-size: 12px; text-transform: capitalize; color: var(--ink-dim); }
  .line { grid-area: line; font-size: 13px; }
  .room.mine .line { color: var(--ember); font-weight: 600; }
  .room-x {
    min-width: 44px;
    border-radius: 12px;
    border: 1px solid var(--edge-strong);
    background: transparent;
    color: var(--ink-dim);
    font: inherit;
    cursor: pointer;
  }

  .joinrow { display: flex; gap: 8px; }
  .codebox { flex: 1; }
  .codebox input {
    width: 100%;
    min-height: 52px;
    box-sizing: border-box;
    padding: 0 14px;
    border-radius: 12px;
    border: 1px solid var(--edge-strong);
    background: rgba(255, 255, 255, 0.04);
    color: var(--ink);
    font: inherit;
    font-size: 20px;
    letter-spacing: 0.3em;
    text-transform: uppercase;
    text-align: center;
  }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

  .empty { margin: 0; font-size: 13px; color: var(--ink-dim); max-width: 46ch; }
  .err { margin: 0; font-size: 13px; color: #ff8a7a; }

  .primary { min-height: 52px; padding: 0 18px; border-radius: 12px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost { min-height: 44px; padding: 0 16px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
</style>
