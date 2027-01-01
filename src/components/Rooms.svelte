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
    summarise,
    roomLine,
    newIdentity,
    type Identity,
    type RoomSummary,
    type KeyValueStore,
  } from '../lib/net/identity';
  import type { Transport } from '../lib/net/transport';
  import { storeUrl } from '../lib/net/transport';
  import { getIdentity, getTransport, rememberRoom, forgetRoomEverywhere, setStore, isLoopback, getShowAllRooms, setShowAllRooms, resyncRooms, isRoomGoneError, ROOM_GONE_LINE } from '../lib/net/session';
  import { noteFailure } from '../lib/diagnostics';
  import { noteStorageWrite } from '../lib/storage-health';
  import { roomUrl } from '../lib/net/deeplink';
  import { reconcilePush, registerPushForRooms, withPushTimeout } from '../lib/push';
  import { tick } from 'svelte';

  let {
    onopen,
    store,
    transport = getTransport(),
    gameFocus = '',
    gameFocusNonce = 0,
  }: {
    /** open a room: the shell decides which game and which screen */
    onopen?: (code: string, game: string) => void;
    store?: KeyValueStore;
    /** defaults to the session's transport, so the list and the router can never disagree about where rooms live */
    transport?: Transport;
    /** a hub game tile asking for the room picker; highlights this game id once per nonce */
    gameFocus?: string;
    gameFocusNonce?: number;
  } = $props();

  /** The web shell's store. A phone passes Capacitor Preferences in through `store`. */
  const webStore: KeyValueStore = {
    get: (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        noteStorageWrite(false, k);
        // benign read: private mode — treated as absent, app still works
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
        noteStorageWrite(true, k);
      } catch {
        /* private mode: the list is empty, the app still works — but say so */
        noteStorageWrite(false, k);
      }
    },
  };

  // mount-time only: the shell passes its store once (web vs Capacitor); it never changes after mount
  // svelte-ignore state_referenced_locally -- shell passes its store once at mount; never changes
  if (store) setStore(store);

  let identity: Identity = $state(newIdentity());
  let ready = $state(false);
  let joining = $state('');
  let error = $state('');
  let working = $state(false);

  $effect(() => {
    let alive = true;
    getIdentity().then((id) => {
      if (!alive) return;
      identity = id;
      ready = true;
    });
    return () => {
      alive = false;
    };
  });

  // ---- resync on return: the two surfaces that say "what happened" ----
  /** codes the store says are gone (404) — these get the ended-room copy, not a stale line */
  let goneBy = $state<Record<string, boolean>>({});
  /** subtle, accessible resync cue — no endless spinner; only an honest "couldn't reach" persists */
  let resyncCue = $state('');
  let cueTimer: ReturnType<typeof setTimeout> | null = null;
  const clearCueTimer = () => {
    if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; }
  };
  const resync = async (showCue: boolean) => {
    clearCueTimer();
    if (showCue) resyncCue = 'refreshing rooms…';
    try {
      const outcomes = await resyncRooms();
      const gone: Record<string, boolean> = {};
      let failures = 0;
      let ended = 0;
      for (const o of outcomes) {
        if (o.gone) { gone[o.code] = true; ended++; }
        else if (!o.ok) failures++;
      }
      goneBy = gone;
      identity = { ...(await getIdentity()) }; // re-read: list reflects fresh turns/presence
      if (!showCue) return;
      if (failures > 0) {
        resyncCue = 'couldn’t reach the room store — showing last known'; // honest, stays
      } else {
        resyncCue = ended > 0
          ? `rooms up to date — ${ended} room${ended === 1 ? '' : 's'} ended`
          : 'rooms up to date';
        cueTimer = setTimeout(() => (resyncCue = ''), 2600);
      }
    } catch {
      if (showCue) resyncCue = 'couldn’t reach the room store — showing last known';
    }
  };

  $effect(() => {
    void resync(false); // mount, quiet
    const onFocus = () => void resync(true);
    const onOnline = () => void resync(true);
    // the room just closed: the hub is still mounted, so it needs the nudge too
    const onRoomClosed = () => void resync(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('ember:room-closed', onRoomClosed);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('ember:room-closed', onRoomClosed);
      clearCueTimer();
    };
  });

  const rooms = $derived(summarise(identity));
  /** rooms that are still alive: waiting-count, badge and list order ignore rooms the store says are gone */
  const liveRooms = $derived(rooms.filter((r) => !goneBy[r.code]));
  const waitingCount = $derived(liveRooms.filter((r) => r.yourTurn === true).length);
  let showAllRooms = $state(getShowAllRooms());
  $effect(() => { setShowAllRooms(showAllRooms); });

  /** The honest cleanup path for a room the store says is gone: remove the RECORD, never fake it alive. */
  const removeGone = async (code: string) => {
    identity = await forgetRoomEverywhere(identity, code);
    opsNotice = `Room ${code} ended — removed from this phone.`;
    const next = { ...goneBy };
    delete next[code];
    goneBy = next;
  };
  const trimmed = $derived(joining.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));

  // Why the primary actions are disabled, said right there.
  const joinReason = $derived(trimmed.length !== 4 ? 'Type the four letters your partner reads out' : working ? 'Working…' : '');
  const createReason = $derived(working ? 'Working…' : '');

  /**
   * Every write goes through the session, which owns the one identity cache.
   *
   * The first version saved to the store directly and the session kept its own copy — so the hub could not see a
   * room the list had just created, and joining a room answered "that room is not on this phone any more". One
   * cache, one writer.
   */
  const persist = async (patch: Parameters<typeof rememberRoom>[1]) => {
    identity = await rememberRoom(identity, patch);
  };

  /** Create a room and sit in seat a. The partner joins with the four letters. */
  /**
   * The icon badge, for the between-sessions case.
   *
   * Async play's whole promise is "take your move when you can" — which means you are not looking at the app when it
   * becomes your move. A count of rooms waiting on you is the cheapest honest signal: the app icon on the home screen.
   * Supported in Chrome/Android; absent elsewhere, and its absence is not an error (hence the guard and the catch).
   */
  $effect(() => {
    const waiting = waitingCount;
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (waiting > 0 && typeof nav.setAppBadge === 'function') void nav.setAppBadge(waiting).catch(() => {});
      else if (waiting === 0 && typeof nav.clearAppBadge === 'function') void nav.clearAppBadge().catch(() => {});
    } catch {
      // benign: badge unsupported/denied — never a failure path
    }
  });

  // Web Push (top50-v2 #49): notify on my turn. Needs a hosted store
  // (VITE_ROOMS_URL), a VAPID public key (VITE_VAPID_PUBLIC), and the
  // couple's permission. Absent any of those the toggle simply doesn't render.
  const vapidPublic = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_VAPID_PUBLIC;
  const pushSupported = Boolean(vapidPublic) && !isLoopback() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let pushOn = $state(false);
  let pushBusy = $state(false);
  let pushMsg = $state('');
  // fix300 #46: a rotated subscription (pushsubscriptionchange) used to kill
  // alerts silently — the browser minted a new endpoint, the store kept the
  // dead one, and this toggle claimed "on" from the mere existence of a
  // subscription. Now mount (and every SW rotation notice) re-registers the
  // current subscription for every room, and "on" means a registration the
  // store actually accepted.
  let pushReconciled = false;
  const reconcileAlerts = async () => {
    if (!pushSupported) return;
    try {
      const base = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
      const { subscription, registered } = await reconcilePush(
        { ready: navigator.serviceWorker.ready, roomsBase: base, senderId: identity.id },
        identity.rooms,
      );
      pushOn = registered > 0;
      if (subscription && registered === 0) {
        pushMsg = identity.rooms.some((r) => r.token)
          ? 'Alerts could not be re-registered for your room — toggle them off and on when the room store is reachable.'
          : 'Create or join a room first — alerts register for a room.';
      }
    } catch {
      pushOn = false;
      noteFailure('net');
    }
  };
  $effect(() => {
    if (!pushSupported || !ready || pushReconciled) return;
    pushReconciled = true;
    void reconcileAlerts();
  });
  $effect(() => {
    if (!pushSupported) return;
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'ember:pushsubscriptionchange') void reconcileAlerts();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  });
  function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  async function togglePush() {
    if (pushBusy || !pushSupported) return;
    pushBusy = true;
    try {
      // Timeout guard (#2): serviceWorker.ready can hang indefinitely in some
      // WebView/preview contexts, wedging the toggle busy forever. Race it.
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(() => {
          const e = new Error('service worker ready timed out');
          e.name = 'TimeoutError';
          reject(e);
        }, 3000)),
      ]);
      const base = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
      if (!pushOn) {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          pushMsg = 'Notifications are blocked for this site — allow them in your browser settings.';
          return;
        }
        // Subscribe can hang indefinitely on FCM registration stalls (device-
        // proven 2026-12-16: permission granted, subscribe never resolves).
        // Same 3s race so the failure surfaces by name instead of wedging.
        const sub = await Promise.race([
          reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublic as string) }),
          new Promise<never>((_, reject) => setTimeout(() => {
            const e = new Error('push subscribe timed out');
            e.name = 'TimeoutError';
            reject(e);
          }, 3000)),
        ]);
        // fix200 #74: alerts register PER ROOM. The toggle used to claim
        // "on" unconditionally — with no rooms, or every registration
        // failing (fetch resolves on HTTP errors too), nothing could ever
        // alert. Only a registration the store accepted turns it on.
        const registrable = identity.rooms.filter((r): r is typeof r & { token: string } => !!r.token);
        if (registrable.length === 0) {
          await sub.unsubscribe().catch(() => {});
          pushOn = false;
          pushMsg = 'Create or join a room first — alerts register for a room.';
          return;
        }
        let registered = 0;
        for (const r of registrable) {
          const ok = await fetch(storeUrl(base, `/room/${r.code}/subscribe`), {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-room-token': r.token },
            body: JSON.stringify({ seat: r.seat, senderId: identity.id, subscription: sub.toJSON() }),
            // Wedge guard (S21 device-proof 2026-12-16): a stalled funnel fetch
            // left pushBusy=true forever with no error surface. 5s abort per room.
            signal: AbortSignal.timeout(5000),
          }).then((res) => res.ok).catch(() => { noteFailure('net'); return false; });
          if (ok) registered++;
          else noteFailure('net');
        }
        if (registered === 0) {
          await sub.unsubscribe().catch(() => {});
          pushOn = false;
          pushMsg = 'Could not register alerts for your room — try again when the room store is reachable.';
          return;
        }
        pushMsg = registered < registrable.length
          ? `Alerts on for ${registered} of ${registrable.length} rooms.`
          : '';
        pushOn = true;
      } else {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          for (const r of identity.rooms) {
            if (!r.token) continue;
            await fetch(storeUrl(base, `/room/${r.code}/unsubscribe`), {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-room-token': r.token },
              body: JSON.stringify({ seat: r.seat, senderId: identity.id, endpoint: sub.endpoint }),
              signal: AbortSignal.timeout(5000),
            }).catch(() => { noteFailure('net'); });
          }
          await sub.unsubscribe();
        }
        pushOn = false;
      }
    } catch (e) {
      // benign: permission denied / no SW / no VAPID — surfaced below via pushMsg + noteFailure
      noteFailure('net');
      // Surface the failure name instead of a silent stay-off (device-diagnosable,
      // prooffind 2026-12-16: subscribe threw with no visible trace).
      pushMsg = `Could not turn on alerts (${e instanceof Error ? e.name : 'unknown'}).`;
    } finally {
      pushBusy = false;
    }
  }

  /** Register the existing push subscription for a room created/joined AFTER the toggle
   *  was turned on (device-proven 2026-12-16: toggle-first flow never registered later
   *  rooms, so the store had no endpoint to ping). No-op without a subscription. */
  async function registerPushForRoom(code: string) {
    if (!pushSupported) return;
    const room = identity.rooms.find((r) => r.code === code);
    if (!room?.token) return;
    try {
      // fix300 #46: serviceWorker.ready awaited bare could hang forever.
      const reg = await withPushTimeout(navigator.serviceWorker.ready, 5000, 'service worker ready');
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return;
      const base = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
      const registered = await registerPushForRooms(
        { ready: navigator.serviceWorker.ready, roomsBase: base, senderId: identity.id },
        [room],
        sub,
      );
      if (registered === 0) noteFailure('net');
    } catch { noteFailure('net'); }
  }

  const create = async (game: string) => {
    if (working) return;
    working = true;
    error = '';
    try {
      const code = await transport.create(game, identity.id); // seat 'a' reserved atomically at creation
      await transport.join(code, 'a', identity.id);
      await persist({
        code,
        seat: 'a',
        cursor: 0,
        turn: null,
        game,
        lastAt: Date.now(),
        joinedAt: Date.now(),
      });
      choosing = false;
      void registerPushForRoom(code);
      onopen?.(code, game);
    } catch (e) {
      error = `could not open a room: ${String((e as Error).message ?? e)}`;
    } finally {
      working = false;
    }
  };

  /** Join with four letters. The seat is the one that is free — a couple should not have to reason about 'a'/'b'. */
  const join = async () => {
    // CAPTURE the code first: `trimmed` is $derived from the input, and clearing the input below would recompute
    // it to '' — the first version passed an empty code to the router and the room looked lost.
    const code = trimmed;
    if (working || code.length !== 4) return;
    const own = identity.rooms.find((r) => r.code === code);
    if (own) { joining = ''; onopen?.(code, own.game || 'unknown'); return; } // own room: reopen, never take partner seat
    working = true;
    error = '';
    try {
      let seat: 'a' | 'b' = 'b';
      try {
        await transport.join(code, 'b', identity.id);
      } catch (e) {
        const message = String((e as Error).message ?? e);
        if (/taken/.test(message)) {
          seat = 'a';
          await transport.join(code, 'a', identity.id);
        } else {
          throw e;
        }
      }
      const pull = await transport.pull(code, seat, 0);
      await persist({
        code,
        seat,
        // Start at cursor 0: a phone joining with the code must replay the room's
        // existing history. Storing pull.head made the joiner skip every earlier
        // event, so async surfaces opened with an empty log (device smoke 2026-12-23).
        cursor: 0,
        turn: pull.turn,
        // the game comes from the ROOM: a joiner cannot know what they are joining otherwise
        game: pull.game || 'unknown',
        lastAt: Date.now(),
        joinedAt: Date.now(),
      });
      joining = '';
      void registerPushForRoom(code);
      onopen?.(code, pull.game || 'unknown');
    } catch (e) {
      const message = String((e as Error).message ?? e);
      if (isRoomGoneError(e)) error = ROOM_GONE_LINE;
      // An unreachable store is a different fact from an ended room; say so instead of echoing a network error.
      else if (/taken/.test(message)) error = 'This room is already on two other phones — it cannot be joined from here. The link your partner sent is the way in.';
      else error = 'Couldn’t reach the room store — check that it is running and try again.';
    } finally {
      working = false;
    }
  };

  /**
   * Send the room as a link. A four-letter code is only useful if it can leave the app, and `?room=CODE` already
   * opens straight into it — so the share is one tap, and the copy path degrades to a selectable field when the
   * clipboard API is unavailable (older WebViews, or a page without a secure context).
   */
  let shared = $state('');
  /** the game picker is open — a room's game is chosen once, when it is created */
  let choosing = $state(false);
  let pickerEl: HTMLDivElement | undefined = $state();
  let lastFocusNonce = 0;
  /** Hub tile shortcut: open the room picker and focus/highlight the requested game. */
  $effect(() => {
    if (!gameFocusNonce || gameFocusNonce === lastFocusNonce) return;
    lastFocusNonce = gameFocusNonce;
    choosing = true;
    void tick().then(() => {
      pickerEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const btn = pickerEl?.querySelector<HTMLButtonElement>(`[data-testid="rooms-new-${gameFocus}"]`);
      btn?.focus({ preventScroll: true });
    });
  });
  /** Open the game picker and bring it fully into view: it renders at the bottom of the
      hub list, and a tap at its centre used to land on whatever covered the fold (sticky
      TOWER launcher / scrollport clip) until the page was scrolled by hand (S21 capture
      2026-12-22). `block: 'nearest'` only scrolls when the picker is actually cut off. */
  async function openPicker() {
    choosing = true;
    await tick();
    pickerEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  /** only games with a two-phone surface; the hub's chips already say which those are */
  const TWO_PHONE_GAMES = [
    { id: 'signal', name: 'Signal' },
    { id: 'hot-cold', name: 'Hot & Cold' },
    { id: 'trade', name: 'Trade' },
    { id: 'blind-draw', name: 'Blind Draw' },
    { id: 'cascade', name: 'Cascade' },
    { id: 'pulse', name: 'Pulse' },
    { id: 'tower-async', name: 'Tower Pull (async)' },
  ];
  const share = async (code: string) => {
    const link = roomUrl(code, `${location.origin}${location.pathname}`);
    // Native share sheet first (mobile couples live in Messages): a deliberate
    // cancel (AbortError) is final — never overwrite their clipboard after it.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Ember room', text: `Join our Ember room ${code}:`, url: link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        // any other failure falls through to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      shared = code;
      setTimeout(() => (shared = ''), 2500);
    } catch {
      // benign: no clipboard permission — show the link so it can be copied by hand rather than pretending it worked
      shared = link;
    }
  };

  // Overflow UI: leaving was one tap on a bare ✕ beside Share — a mis-tap
  // silently dropped the seat. Arm first (same pattern as Delete), with
  // the safe choice focused.
  let confirmingLeave = $state('');
  async function armLeave(code: string) {
    confirmingLeave = code;
    await tick();
    document.querySelector<HTMLButtonElement>(`[data-testid="room-leave-cancel-${code}"]`)?.focus();
  }
  async function cancelLeave(code: string) {
    confirmingLeave = '';
    await tick();
    document.querySelector<HTMLButtonElement>(`[data-testid="room-leave-${code}"]`)?.focus();
  }
  const forget = async (code: string) => {
    confirmingLeave = '';
    identity = await forgetRoomEverywhere(identity, code);
    opsNotice = `Room ${code} left on this phone. The room itself still exists for your partner.`;
  };

  // ---- per-room management (#37): export + delete against the real server ----
  // The seat token lives on the phone (identity.rooms[].token), never in room state.
  // The REST calls mirror Privacy.svelte so the two surfaces cannot drift.
  const roomsBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
  let confirmingDelete = $state('');
  let opBusy = $state('');
  let opStatus = $state<Record<string, string>>({});
  // a notice that survives the row disappearing (delete success removes the room)
  let opsNotice = $state('');

  const storedRoom = (code: string) => identity.rooms.find((r) => r.code === code);
  const setRoomStatus = (code: string, msg: string) => { opStatus = { ...opStatus, [code]: msg }; };

  async function exportRoom(code: string) {
    const room = storedRoom(code);
    if (!room) return;
    if (!roomsBase) { setRoomStatus(code, 'Local loopback room — nothing to export from a server.'); return; }
    if (!room.token) { setRoomStatus(code, 'No seat token for this room on this phone — cannot export server-side.'); return; }
    opBusy = code;
    setRoomStatus(code, 'Exporting…');
    try {
      const r = await fetch(storeUrl(roomsBase, `/room/${code}/export`, `seat=${room.seat}`), {
        headers: { 'x-room-token': room.token },
        signal: AbortSignal.timeout(8000),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok) { setRoomStatus(code, `Export failed (HTTP ${r.status}): ${data?.error ?? 'could not reach the room store'} — room still exists.`); return; }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ember-room-${code}-export.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setRoomStatus(code, 'Exported — saved to this phone as JSON. Keep the file private.');
    } catch (e) {
      setRoomStatus(code, `Export failed (${e instanceof Error ? e.name : 'error'}): unreachable — is the room store running?`);
    } finally {
      opBusy = '';
    }
  }

  const byTestId = (testid: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`);
  async function armDelete(code: string) {
    confirmingDelete = code;
    await tick();
    byTestId(`room-delete-cancel-${code}`)?.focus(); // safe choice lands first (privacy arm pattern)
  }
  async function cancelDelete(code: string) {
    confirmingDelete = '';
    setRoomStatus(code, '');
    await tick();
    byTestId(`room-delete-${code}`)?.focus();
  }
  async function confirmDelete(code: string) {
    const room = storedRoom(code);
    if (!room) { confirmingDelete = ''; return; }
    if (!roomsBase) { confirmingDelete = ''; setRoomStatus(code, 'Local loopback room — use “Forget local room” below.'); return; }
    if (!room.token) { confirmingDelete = ''; setRoomStatus(code, 'No seat token for this room on this phone — cannot delete server-side.'); return; }
    opBusy = code;
    setRoomStatus(code, 'Deleting…');
    try {
      const r = await fetch(storeUrl(roomsBase, `/room/${code}`, `seat=${room.seat}`), {
        method: 'DELETE',
        headers: { 'x-room-token': room.token },
        signal: AbortSignal.timeout(8000),
      });
      // 404 means the store already lost the room — the delete means what it says, so clear this phone too.
      const data = await r.json().catch(() => null);
      confirmingDelete = '';
      if (!r.ok && r.status !== 404) {
        setRoomStatus(code, `Delete failed (HTTP ${r.status}): ${data?.error ?? 'could not reach the room store'} — room still exists.`);
        return;
      }
      identity = await forgetRoomEverywhere(identity, code);
      opsNotice = r.status === 404
        ? `Room ${code} was already gone from the store — removed from this phone too.`
        : `Room ${code} deleted on the store — both phones will no longer be able to re-enter it. Removed from this phone too.`;
    } catch (e) {
      confirmingDelete = '';
      setRoomStatus(code, `Delete failed (${e instanceof Error ? e.name : 'error'}): unreachable — the room still exists.`);
    } finally {
      opBusy = '';
    }
  }

  async function forgetLocal(code: string) {
    identity = await forgetRoomEverywhere(identity, code);
    opsNotice = `Room ${code} forgotten on this phone — loopback mode, nothing was stored on a server.`;
  }

  const openRoom = (s: RoomSummary) => onopen?.(s.code, s.game);

  const label = (s: RoomSummary) => roomLine(s);
  const mine = (s: RoomSummary) => s.yourTurn === true;
  const presenceLine = (s: RoomSummary) => s.presence === 'here' ? 'here now' : 'away — they’ll see this when back';
</script>

<section class="rooms" data-testid="rooms" data-ready={ready}>
  <header class="rhead">
    <h2>Two phones</h2>
    <p class="sub">Play together when you are both on, or leave it open and take your move when you can.</p>
    {#if waitingCount > 0}
      <p class="sub waiting-line" data-testid="rooms-waiting-count" aria-live="polite">{waitingCount} room{waitingCount === 1 ? '' : 's'} waiting on you</p>
    {/if}
  </header>

  {#if rooms.length}
    <ul class="rlist" data-testid="rooms-list">
      {#each (showAllRooms ? rooms : rooms.slice(0, 2)) as s (s.code)}
        <li class="room" class:mine={mine(s)} data-testid="room-{s.code}">
          {#if goneBy[s.code]}
            <div class="room-gone" data-testid="room-gone-{s.code}" role="status" aria-live="polite">
              <p class="line">this room ended</p>
              <p class="presence">it may have been deleted, expired, or never existed on the store.</p>
              <button class="ops-btn" type="button" data-testid="room-remove-{s.code}" onclick={() => removeGone(s.code)}>Remove from this phone</button>
            </div>
          {:else}
          <div class="room-row">
            <button class="room-main" type="button" data-testid="room-open-{s.code}" onclick={() => openRoom(s)}>
              <span class="code">{s.code}</span>
              <span class="game">{s.game === 'unknown' ? 'a game' : (TWO_PHONE_GAMES.find((g) => g.id === s.game)?.name ?? s.game)}</span>
              <span class="line" data-testid="room-line-{s.code}">{label(s)}{#if s.yourTurn === true}<span class="unread-pill" data-testid="rooms-unread-{s.code}" aria-hidden="true"></span>{/if}{#if isLoopback()}<em class="loopback-tag"> · this phone only</em>{/if}</span>
              <span class="presence" data-testid="room-presence-{s.code}">{presenceLine(s)}</span>
            </button>
            <button class="room-share" type="button" aria-label={`Share room ${s.code}`} data-testid="room-share-{s.code}" onclick={() => share(s.code)}>↗</button>
            {#if confirmingLeave === s.code}
              <span class="leave-confirm" role="group" aria-label={`Leave room ${s.code}?`}>
                <button class="ops-btn" type="button" data-testid="room-leave-cancel-{s.code}" onclick={() => cancelLeave(s.code)}>Stay</button>
                <button class="ops-btn danger" type="button" data-testid="room-leave-confirm-{s.code}" onclick={() => forget(s.code)}>Leave</button>
              </span>
            {:else}
              <button class="room-x" type="button" aria-label={`Leave room ${s.code}`} data-testid="room-leave-{s.code}" onclick={() => armLeave(s.code)}>✕</button>
            {/if}
          </div>
          <div class="room-ops" data-testid="room-ops-{s.code}">
            {#if isLoopback()}
              <button class="ops-btn" type="button" data-testid="room-forget-{s.code}" onclick={() => forgetLocal(s.code)}>Forget local room</button>
              <span class="ops-status" data-testid="room-ops-status-{s.code}" role="status" aria-live="polite">{opStatus[s.code] || 'loopback — stored on this phone only'}</span>
            {:else}
              <button class="ops-btn" type="button" data-testid="room-export-{s.code}" onclick={() => exportRoom(s.code)} disabled={opBusy === s.code}>Export</button>
              {#if confirmingDelete === s.code}
                <button class="ops-btn" type="button" data-testid="room-delete-cancel-{s.code}" onclick={() => cancelDelete(s.code)}>Keep it</button>
                <button class="ops-btn danger" type="button" data-testid="room-delete-confirm-{s.code}" onclick={() => confirmDelete(s.code)} disabled={opBusy === s.code}>Confirm delete</button>
              {:else}
                <button class="ops-btn" type="button" data-testid="room-delete-{s.code}" onclick={() => armDelete(s.code)} disabled={opBusy === s.code}>Delete</button>
              {/if}
              <span class="ops-status" data-testid="room-ops-status-{s.code}" role="status" aria-live="polite">{opStatus[s.code]}</span>
            {/if}
          </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if rooms.length > 2}<button class="ghost small" type="button" data-testid="rooms-show-all" onclick={() => (showAllRooms = !showAllRooms)}>{showAllRooms ? 'Show fewer rooms' : `Show all ${rooms.length} rooms`}</button>{/if}
  {:else}
    <p class="empty" data-testid="rooms-empty">
      Nothing on the go. Open a room and read the four letters to them, or type theirs.
    </p>
    <p class="empty" role="status" aria-live="polite" data-testid="rooms-seat-recovery-note">
      If a seat can’t be recovered (storage cleared, token expired), start a new room — the honest fallback. No false promise that a seat can always be reclaimed.
    </p>
  {/if}

  {#if opsNotice}
    <p class="ops-notice" role="status" data-testid="rooms-ops-notice">{opsNotice}</p>
  {/if}

  {#if resyncCue}
    <p class="resync-cue" role="status" aria-live="polite" data-testid="rooms-resync">{resyncCue}</p>
  {/if}

  <div class="joinrow">
    <label class="codebox">
      <span class="sr">Room code</span>
      <input
        type="text"
        inputmode="text"
        autocapitalize="characters"
        maxlength="4"
        placeholder="room code"
        value={joining}
        data-testid="rooms-code"
        oninput={(e) => (joining = (e.currentTarget as HTMLInputElement).value)}
        onkeydown={(e) => { if (e.key === 'Enter' && trimmed.length === 4 && !working) { e.preventDefault(); void join(); } }}
      />
    </label>
    <button class="primary" type="button" disabled={trimmed.length !== 4 || working} data-testid="rooms-join" onclick={join}>
      Join
    </button>
  </div>
  {#if joinReason}
    <p class="join-reason" role="status" data-testid="rooms-join-reason">{joinReason}</p>
  {/if}

  {#if pushSupported && !pushOn && Notification.permission !== 'granted'}
    <p class="push-primer" data-testid="rooms-push-primer">We'll ping you only when it's your move — nothing else, ever. You can turn this off any time.</p>
  {/if}
  {#if !choosing}
    <div class="newrow">
      <button class="ghost" type="button" disabled={working} data-testid="rooms-new" onclick={openPicker}>
        New room
      </button>
      {#if pushSupported}
        <button class="ghost" type="button" disabled={pushBusy} data-testid="rooms-push-toggle" aria-pressed={pushOn} onclick={togglePush}>
          {pushOn ? 'Move alerts on' : 'Notify me on my turn'}
        </button>
        {#if pushMsg}<span class="push-msg" role="status">{pushMsg}</span>{/if}
      {/if}
    </div>
  {:else}
    <!-- WHICH GAME, before the room exists. The room carries its game to both phones, so this is the only moment the
         choice can be made — and the previous single button silently made every room a Signal room. -->
    <div class="gamepick" data-testid="rooms-gamepick" bind:this={pickerEl}>
      <p class="dim" style="margin: 0 0 10px">Which game?</p>
      {#each TWO_PHONE_GAMES as g (g.id)}
        <button
          class="gamebtn"
          class:picked={g.id === gameFocus}
          type="button"
          disabled={working}
          data-testid="rooms-new-{g.id}"
          onclick={() => create(g.id)}
        >{g.name}</button>
      {/each}
      {#if createReason}
        <p class="join-reason" role="status" data-testid="rooms-create-reason">{createReason}</p>
      {/if}
      <button class="ghost small" style="grid-column: 1 / -1;" type="button" data-testid="rooms-new-cancel" onclick={() => (choosing = false)}>Cancel</button>
    </div>
  {/if}

  {#if shared}
    <p class="shared" role="status" data-testid="rooms-shared">
      {shared.length > 8 ? `link: ${shared}` : `link copied — send it to them`}
    </p>
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="rooms-error">{error}</p>
    <button class="ghost small" type="button" data-testid="rooms-error-new-room" onclick={() => { error = ''; void openPicker(); }}>Start a new room</button>
  {/if}
</section>

<style>
  /* Section card in the setup/hub language: shell stock, --r-surface,
     diamond hairline header. The empty state was a bare text wall on felt. */
  .rooms { display: flex; flex-direction: column; gap: 12px; padding: 18px;
    border: 1px solid color-mix(in srgb, var(--ember) 22%, var(--edge));
    border-radius: var(--r-surface);
    background: radial-gradient(90% 55% at 50% 0, color-mix(in srgb, var(--ember) 9%, transparent), transparent 62%), var(--shell-stock);
    box-shadow: 0 14px 30px -20px var(--bg); }
  .rhead h2 { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 12px;
    font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--ember-soft); }
  .rhead h2::before { content: ''; width: 6px; height: 6px; flex: none; transform: rotate(45deg);
    background: linear-gradient(135deg, var(--ink), var(--ember)); }
  .rhead h2::after { content: ''; flex: 1; height: 1px;
    background: var(--edge); }
  .sub { margin: 10px 0 0; font-family: var(--font-display); font-size: 16.5px; line-height: 1.4; color: var(--ink); }
  .waiting-line { font-size: 13px; color: var(--ember-soft); font-weight: 700; }

  .rlist { list-style: none; display: flex; flex-direction: column; gap: 8px; }
  .room { display: flex; flex-direction: column; gap: 6px; }
  .room-row { display: flex; align-items: stretch; gap: 6px; }
  .room-ops { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 44px; }
  /* one quiet control face for every secondary button in the block */
  .ops-btn, .room-main, .room-share, .room-x, .ghost, .gamebtn {
    border: 1px solid var(--edge-strong); border-radius: var(--cta-radius);
    background: var(--panel-tint); color: var(--ink); }
  .ops-btn { min-height: 44px; min-width: 44px; padding: 0 14px; border-radius: var(--r-pill); font-size: 13px; }
  .ops-btn:disabled, .ghost:disabled, .gamebtn:disabled { opacity: .45; cursor: not-allowed; }
  .primary:disabled { background: var(--panel-tint); color: var(--ink-dim); box-shadow: none; cursor: not-allowed; }
  .ops-btn.danger { border-color: var(--bad); color: var(--bad); }
  .ops-status { font-size: 12px; color: var(--ink-dim); flex: 1 1 100%; line-height: 1.4; }
  .ops-notice { font-size: 12.5px; color: var(--ember); }
  .room-main { flex: 1; min-height: 68px; display: grid; grid-template-columns: auto 1fr;
    grid-template-areas: 'code game' 'code line' 'code presence'; gap: 0 12px;
    align-items: start; text-align: left; padding: 10px 14px; }
  .room.mine .room-main { border-color: var(--ember); background: rgba(255, 140, 80, .1); }
  .code { grid-area: code; font-size: 18px; font-weight: 800; letter-spacing: .12em; }
  .unread-pill { display: inline-block; width: 9px; height: 9px; margin-left: 8px;
    border-radius: var(--r-pill); background: var(--ember); }
  .game { grid-area: game; font-size: 12px; text-transform: capitalize; color: var(--ink-dim); }
  .line { grid-area: line; font-size: 13px; }
  .presence { grid-area: presence; font-size: 12px; color: var(--ink-dim); margin-top: 2px; }
  /* Row 21 (round 2): loopback rooms can never meet a second phone — the tag is the honest footer. */
  .loopback-tag { font-style: normal; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--ember-soft); }
  .room.mine .line { color: var(--ember); font-weight: 600; }
  .room-share, .room-x { min-width: 44px; }
  .room-x { color: var(--ink-dim); }

  .joinrow, .newrow { display: flex; gap: 8px; }
  .codebox { flex: 1; min-width: 0; }
  .codebox input { width: 100%; min-height: 54px; padding: 0 14px; border-radius: var(--cta-radius);
    border: 1px solid var(--edge-strong); background: var(--panel-tint);
    color: var(--ink); font-size: 20px; letter-spacing: .3em; text-transform: uppercase; text-align: center; }
  /* Row 8 (round 2): the placeholder is a prompt, not a code — normal case/tracking. */
  .codebox input::placeholder { text-transform: none; letter-spacing: .02em; font-size: 15px; color: var(--ink-dim); }
  .push-primer, .push-msg { font-size: 12px; color: var(--ink-dim); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .join-reason { font-size: 11.5px; color: var(--ink-dim); }
  .empty { font-size: 13.5px; line-height: 1.55; color: var(--ink-dim); }
  .empty + .empty { padding-top: 11px; border-top: 1px solid var(--edge); font-size: 12.5px; }
  .err { font-size: 13px; color: var(--bad); }
  .resync-cue { font-size: 12px; color: var(--ink-dim); }
  .room-gone { display: flex; flex-direction: column; gap: 5px; padding: 14px;
    border-radius: var(--cta-radius); border: 1px dashed var(--edge-strong); }
  .room-gone .line { font-size: 14px; font-weight: 600; color: var(--ember); }
  .room-gone .ops-btn { align-self: flex-start; margin-top: 4px; }
  .shared { font-size: 12.5px; color: var(--ember); word-break: break-all; }

  .primary { min-height: 54px; padding: 0 20px; border-radius: var(--cta-radius);
    border: 1px solid var(--cta-border); background: var(--cta-bg); color: var(--cta-ink);
    box-shadow: var(--cta-shadow); font-weight: 700; }
  .ghost { flex: 1; min-height: 48px; padding: 0 16px; }
  .gamepick { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .gamepick .dim { grid-column: 1 / -1; }
  .gamebtn { width: 100%; min-height: 52px; font-size: 13.5px; }
  .gamebtn.picked { border-color: var(--ember); background: var(--panel-tint); }
  .ghost.small { min-height: 44px; flex: 1 1 100%; }
</style>
