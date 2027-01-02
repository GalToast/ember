<script lang="ts">
  import Icon from './Icon.svelte';
  import { onMount, tick } from 'svelte';
  import { storageHealth, noteStorageWrite } from '../lib/game.svelte';
  import { noteFailure } from '../lib/diagnostics';
  import { bumpComprehension } from '../lib/instrument/session-counters';
  import { loadThemes, clearThemes, themeLines, type ThemeRecord } from '../lib/themes';
  import { scanEmberInventory, summarizeInventory, type InventoryItem } from '../lib/privacy-inventory';
  import { parseImportPayload, importSafetyWarnings, applyStagedImport, MAX_IMPORT_CHARS } from '../lib/privacy-import';
  import { unsubscribePush } from '../lib/push';
  import { bumpDataEpoch, exportableData, fetchWithTimeout, installLink } from '../lib/privacy-ops';
  import { isLoopback } from '../lib/net/session';
  import { storeUrl } from '../lib/net/transport';
  import { loadIdentity } from '../lib/net/identity';
  import { isMuted, setMuted, audioHealth } from '../lib/audio.svelte';
  import { netHealth } from '../lib/net-health';
  let buildInfo = $state<string | null>(null);
  // PRIV0: local inventory is keys-by-category only — never values (values stay on device).
  let privacyInventory = $state<InventoryItem[]>([]);
  const inventoryRows = $derived(summarizeInventory(privacyInventory));
  function refreshInventory() { privacyInventory = scanEmberInventory(); }
  onMount(() => {
    try {
      const k = 'ember.diag.probe';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      noteStorageWrite(true, k);
    } catch {
      // Storage-health warning below is the actionable surface; keep counting the failure.
      noteStorageWrite(false, 'ember.diag.probe');
    }
    refreshInventory();
    // Overflow: mute/secure had no cross-tab sync — toggling in one tab
    // left this screen (and the native screenshot flag) showing the old
    // value. Mute itself syncs in App (loadMuted) and this screen reads
    // the same $state; secure is local to this screen, so sync it here.
    const onStorage = (e: StorageEvent) => {
      refreshInventory();
      if (e.key === 'ember.secure') secure = e.newValue === '1';
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  });
  onMount(async () => { try { const r = await fetch('./.build-info.json'); if (r.ok) { const b = await r.json(); if (b?.head) buildInfo = `${b.head}${b.dirty ? ` +${b.dirty}` : ''} · ${String(b.builtAt ?? '').slice(0, 10)}`; } } catch { /* benign: no build provenance in dev — the line simply stays hidden */ } });

  let { onClose, onRestore }: { onClose: () => void; onRestore: (opts?: { rehome?: boolean }) => void } = $props();

  let themeRecord = $state<ThemeRecord | null>(null);
  onMount(() => { themeRecord = loadThemes(); });
  function clearThemeRecord() { if (busy) return; clearThemes(); themeRecord = {}; refreshInventory(); }
  let armed = $state(false);
  let message = $state('');
  // #12: export/import/delete are mutually exclusive. Controls used to stay
  // live during the async server loops, so a staged import could be
  // confirmed mid-delete (resurrecting everything) or a delete started
  // mid-import. One busy flag disables every data control and each handler
  // re-checks it on entry.
  let busy = $state<'export' | 'import' | 'delete' | null>(null);
  // fix300 #47: App's hardware-back handler routes privacy -> setup; it must
  // not do so mid-operation either. Publish a probe it can check.
  $effect(() => {
    const w = window as unknown as { __emberPrivacyBusy?: () => boolean };
    w.__emberPrivacyBusy = () => busy !== null;
    return () => { delete w.__emberPrivacyBusy; };
  });
  // Install path: the deferred prompt is captured in main.ts at boot (it fires
  // once, possibly before this screen mounts). The button is enabled ONLY by
  // that real event — never fake-enabled for a nicer-looking screen.
  let installReady = $state(!!window.__emberInstallPrompt);
  let installed = $state(!!window.__emberInstalled);
  let installMsg = $state('');
  const installReason = $derived(!installReady && !installed ? 'Install prompt not captured yet — use your browser menu' : '');
  onMount(() => {
    const onPromptEvent = () => { installReady = true; };
    const onInstalled = () => { bumpComprehension('installAccepted'); installed = true; installReady = false; window.__emberInstallPrompt = null; };
    window.addEventListener('beforeinstallprompt', onPromptEvent);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPromptEvent);
      window.removeEventListener('appinstalled', onInstalled);
    };
  });
  async function promptInstall() {
    const p = window.__emberInstallPrompt;
    if (!p || installed) return;
    await p.prompt();
    bumpComprehension('installPromptShown');
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    window.__emberInstallPrompt = null;
    installReady = false;
    installMsg = choice.outcome === 'accepted' ? 'Installing Ember…' : 'No problem — install any time from your browser menu.';
  }
  function copyInstallLink() {
    const url = installLink(location.href);
    // Overflow: `navigator.clipboard?.writeText(url).then(...)` short-circuits
    // the WHOLE chain when clipboard is missing (insecure context, older
    // WebView) — the button silently did nothing. Say the link instead.
    if (!navigator.clipboard?.writeText) { installMsg = `Copy this link: ${url}`; return; }
    navigator.clipboard.writeText(url).then(() => { installMsg = 'Link copied — send it to the other phone.'; }).catch(() => { installMsg = `Copy this link: ${url}`; });
  }
  // B4 follow-through: a failed secure-flag read is a storage failure like any other.
  let secure = $state((() => { try { return localStorage.getItem('ember.secure') === '1'; } catch { noteStorageWrite(false, 'ember.secure'); return false; } })());

  type NativePrivacy = { setSecure: (enabled: boolean) => void };
  const nativePrivacy = () => (window as unknown as { EmberPrivacy?: NativePrivacy }).EmberPrivacy;
  // Overflow: on the web this toggle persisted a flag nothing applied — a
  // control that looks protective and does nothing. It is only live where
  // the Android bridge exists; elsewhere it is disabled and says why.
  const secureAvailable = !!nativePrivacy();
  $effect(() => { nativePrivacy()?.setSecure(secure); });

  function toggleSecure() {
    if (busy || !secureAvailable) return;
    secure = !secure;
    // B4 follow-through: a failed secure-flag write is a storage failure like any
    // other — surface it via storageHealth instead of swallowing it here.
    try { localStorage.setItem('ember.secure', secure ? '1' : '0'); noteStorageWrite(true, 'ember.secure'); } catch { noteStorageWrite(false, 'ember.secure'); }
  }

  /* The privacy promise covers the room store too, not just this phone. When a store is
     configured, export/delete reach it with the seat tokens this device already holds. */
  const roomsBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
  // N-sweep privacy copy audit (2027-01-01): single source of truth for
  // "is a room server configured?" — roomsBase and isLoopback() read the same
  // build-time constant, so every copy branch on roomsConfigured instead of
  // re-deriving the same conjunction twice (and drifting).
  const roomsConfigured = !!roomsBase;
  // Human words first (audit #8): the technical room mode is printed in Diagnostics below.
  const roomsCopy = roomsConfigured
    ? 'Two-phone rooms live on the room server while you play. This phone keeps only the room codes that let you rejoin; Export everything includes the rooms you hold, and Delete everything removes them there too.'
    : 'No room server is set up, so rooms live only on this phone. Export/Delete everything covers this phone only.';

  async function storeIdentity() {
    const localStore = { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) };
    return loadIdentity(localStore);
  }

  async function storeRooms() {
    if (isLoopback() || !roomsBase) return [];
    return (await storeIdentity()).rooms;
  }

  async function exportAll() {
    if (busy) return;
    busy = 'export';
    try {
      // #14: only keys import accepts — exporting every ember.* key made
      // Ember's own export unimportable when a transient/test key existed.
      const data = exportableData(Object.fromEntries(
        Object.keys(localStorage)
          .filter((key) => (key.startsWith('ember.') || key.startsWith('ember:')))
          .map((key) => [key, localStorage.getItem(key)]),
      ));
      const serverRooms: unknown[] = [];
      let roomsExported = 0;
      let roomsFailed = 0;
      for (const r of await storeRooms()) {
        if (!r.token) {
          roomsFailed++;
          serverRooms.push({ code: r.code, seat: r.seat, error: 'no seat token on this phone — server copy not exported' });
          continue;
        }
        try {
          // #13: hard deadline — a hung server must not hang the export.
          const res = await fetchWithTimeout(storeUrl(roomsBase, `/room/${r.code}/export`, `seat=${r.seat}`), { headers: { 'x-room-token': r.token as string } });
          if (res.ok) { roomsExported++; serverRooms.push({ code: r.code, seat: r.seat, room: (await res.json()).room }); }
          else { roomsFailed++; serverRooms.push({ code: r.code, seat: r.seat, error: `http ${res.status}` }); }
        } catch {
          noteFailure('net');
          roomsFailed++;
          serverRooms.push({ code: r.code, seat: r.seat, error: 'unreachable or timed out' });
        }
      }
      const payload = serverRooms.length ? { version: 1, data, serverRooms } : { version: 1, data };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ember-private-data.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      message = roomsFailed
        ? `Export ready, but ${roomsFailed} room(s) could not be read from the server — this file does not hold their server copies. Keep the file somewhere private.`
        : roomsExported
          ? 'Export ready, including what the room server holds. Keep the file somewhere private.'
          : 'Export ready. Keep the file somewhere private.';
    } catch {
      // Overflow: a throw before the download (blocked storage, identity
      // read) died silently — busy cleared, no file, no word. Say it.
      noteFailure('privacy');
      message = 'Export could not be made on this phone — storage may be blocked or full. Nothing was sent anywhere; try again after freeing space.';
    } finally {
      busy = null;
    }
  }

  /* Import safety: nothing touches localStorage until the user confirms. Staging an import
     snapshots every existing ember.* key (the backup), so a write that fails — or verifies
     wrong — can be rolled back to the exact pre-import state. onRestore fires only after
     the writes are confirmed in storage. */
  type StagedImport = {
    fileName: string;
    incoming: Record<string, string>;
    backup: Record<string, string>;
    added: string[];
    updated: string[];
    unchanged: number;
    leftAlone: number;
    serverRooms: number;
    serverRoomsMissing: number;
    /** fix300 #48: weakening safety-flag changes, named in plain words. */
    warnings: string[];
  };
  let pendingImport = $state<StagedImport | null>(null);
  let importCancelBtn = $state<HTMLButtonElement | undefined>(undefined);

  function emberSnapshot(): Record<string, string> {
    return Object.fromEntries(
      Object.keys(localStorage).filter((k) => (k.startsWith('ember.') || k.startsWith('ember:'))).map((k) => [k, localStorage.getItem(k) ?? '']),
    );
  }

  function stageImport(fileName: string, raw: string): StagedImport | string {
    // Accepts both Ember-produced shapes: Privacy export {version:1,data}
    // and Recovery export {app:'ember',localStorage} (see privacy-import.ts).
    const parsed = parseImportPayload(raw);
    if (!parsed.ok) return parsed.reason;
    const incoming = parsed.incoming;
    const backup = emberSnapshot();
    const added: string[] = [];
    const updated: string[] = [];
    let unchanged = 0;
    for (const [key, value] of Object.entries(incoming)) {
      if (!(key in backup)) added.push(key);
      else if (backup[key] !== value) updated.push(key);
      else unchanged++;
    }
    const leftAlone = Object.keys(backup).filter((k) => !(k in incoming)).length;
    return { fileName, incoming, backup, added, updated, unchanged, leftAlone, serverRooms: parsed.serverRooms, serverRoomsMissing: parsed.serverRoomsMissing, warnings: importSafetyWarnings(backup, incoming) };
  }

  async function importAll(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;
    // Overflow audit: bound the file BEFORE reading it — the parser's caps
    // used to run only after the whole file was in memory and parsed.
    if (file.size > MAX_IMPORT_CHARS) {
      pendingImport = null;
      message = 'That file could not be imported (that file is too large to be an Ember export) — nothing was changed.';
      return;
    }
    busy = 'import';
    let staged: StagedImport | string;
    try {
      staged = stageImport(file.name, await file.text());
    } finally {
      busy = null;
    }
    if (typeof staged === 'string') {
      pendingImport = null;
      message = `That file could not be imported (${staged}) — nothing was changed.`;
      return;
    }
    pendingImport = staged;
    message = '';
    // sig20 #11 pattern (delete arming above): land focus on the safe choice (Cancel).
    await tick();
    importCancelBtn?.focus();
  }

  async function cancelImport() {
    if (busy) return;
    pendingImport = null;
    message = 'Import cancelled — nothing was changed.';
    await tick();
    document.querySelector<HTMLInputElement>('[data-testid="privacy-import"]')?.focus();
  }

  function confirmImport() {
    const p = pendingImport;
    if (!p || busy) return;
    // Overflow audit: applyStagedImport snapshots at confirm time and
    // rolls back only the keys this import touches. The staging-time
    // backup (p.backup) is for the diff/warnings only — rolling back to
    // it reverted anything written while the confirm sat open.
    const result = applyStagedImport(localStorage, p.incoming);
    if (!result.ok) {
      // Keyed per incoming key (overflow: unkeyed bucket).
      for (const key of Object.keys(p.incoming)) noteStorageWrite(false, key);
      noteFailure('privacy');
      refreshInventory();
      pendingImport = null;
      message = result.lost
        ? `The import failed and ${result.lost} key(s) could not be rolled back — check this phone's storage.`
        : 'The import failed and your previous data was restored — free up storage, or try a smaller export.';
      return;
    }
    // Verified writes clear only their own keys' failures (#98).
    for (const key of Object.keys(p.incoming)) noteStorageWrite(true, key);
    // #11: other tabs must reload this import, not overwrite it with the
    // stale night they still hold in memory.
    bumpDataEpoch(localStorage);
    secure = localStorage.getItem('ember.secure') === '1';
    themeRecord = loadThemes();
    refreshInventory();
    pendingImport = null;
    message = (result.added + result.updated
      ? `Imported — ${result.added} new key(s), ${result.updated} updated. Close this screen to use the restored data.`
      : 'Import checked — this phone already had all of it, nothing needed changing.')
      + (p.serverRooms || p.serverRoomsMissing
        ? ` The file's ${p.serverRooms + p.serverRoomsMissing} server-room record(s) cannot be recreated on the server; your seat tokens were restored, so rooms that still exist there can be rejoined.`
        : '');
    // Keep this screen open: the confirmation talks about THIS screen ("Close this screen to use the restored data") — re-homing would unmount it before it can be read.
    onRestore({ rehome: false });
  }

  // Focus management for the destructive arm (sig20 #11): arming re-renders the danger
  // block — the focused Delete button unmounts and focus falls to <body>, so a keyboard/
  // SR couple tabs from nowhere inside a delete confirmation. Arm -> land on Keep it
  // (the safe choice); cancel -> return to the Delete button that opened it.
  let keepBtn = $state<HTMLButtonElement | undefined>(undefined);
  let deleteBtn = $state<HTMLButtonElement | undefined>(undefined);
  async function armDelete() {
    if (busy) return;
    armed = true;
    await tick();
    keepBtn?.focus();
  }
  async function cancelDelete() {
    if (busy) return;
    armed = false;
    await tick();
    deleteBtn?.focus();
  }

  async function deleteAll() {
    if (busy) return;
    busy = 'delete';
    // 100-bug #8: a staged import (and its pre-delete backup snapshot) must
    // not survive Delete-all — confirming it afterwards wrote everything
    // back. Drop it before the first await so it cannot be confirmed mid-delete.
    pendingImport = null;
    try {
      // Capture seat tokens BEFORE the local delete wipes identity; the
      // server loop below still needs them. Overflow: a throw here (blocked
      // storage identity read) used to kill the whole delete silently
      // BEFORE anything local was wiped. Capture is best-effort; the local
      // delete below is not optional.
      const rooms = await storeRooms().catch(() => []);
      // fix300 #42: identity id too — delete-all must also unsubscribe Web
      // Push, or the server keeps pinging a phone that deleted everything
      // and Rooms remounts claiming alerts are on.
      const senderId = (await storeIdentity().catch(() => null))?.id ?? '';
      // Local delete FIRST (#13): a hung room server must never block
      // deleting the data on this phone.
      for (const key of Object.keys(localStorage)) {
        if ((key.startsWith('ember.') || key.startsWith('ember:'))) {
          localStorage.removeItem(key);
          noteStorageWrite(true, key); // deleted keys carry no failure forward
        }
      }
      // #11: tell other tabs the data is gone, so their in-memory night
      // timer cannot recreate ember.night after this delete.
      bumpDataEpoch(localStorage);
      refreshInventory();
      themeRecord = loadThemes();
      armed = false;
      secure = false;
      onRestore();
      // Unsubscribe BEFORE the server-room deletes below (the unsubscribe
      // endpoint needs the room + token), but AFTER the local delete, so a
      // hung push/server path can never block wiping this phone. Runs even
      // without a configured store: a subscription from an earlier
      // configuration still has to die locally.
      let pushOff = false;
      if ('serviceWorker' in navigator) {
        pushOff = await unsubscribePush(
          { ready: navigator.serviceWorker.getRegistration().then((r) => r ?? null), roomsBase, senderId },
          rooms,
        ).catch(() => false);
      }
      let storeDeleted = 0;
      let storeFailed = 0;
      for (const r of rooms) {
        if (!r.token) { storeFailed++; continue; }
        try {
          const res = await fetchWithTimeout(storeUrl(roomsBase, `/room/${r.code}`, `seat=${r.seat}`), { method: 'DELETE', headers: { 'x-room-token': r.token as string } });
          if (res.ok || res.status === 404) storeDeleted++;
          else storeFailed++;
        } catch {
          noteFailure('net');
          // counted, not swallowed: the delete-all report below names the failures
          storeFailed++;
        }
      }
      message = (storeFailed
        ? `All Ember data was deleted from this device; ${storeFailed} room(s) could not be deleted on the server and may still exist there.`
        : storeDeleted
          ? `All Ember data was deleted from this device and from ${storeDeleted} room(s) on the server.`
          : 'All Ember data was deleted from this device.')
        + (pushOff ? ' Move alerts are off.' : '');
    } catch {
      // Overflow: same silent-die on the local wipe itself (removeItem
      // throwing in a blocked-storage webview). Name it, don't vanish.
      noteFailure('privacy');
      message = 'Delete could not finish on this phone — storage may be blocked. Some Ember data may still be here; try again, or clear this site’s storage in your browser settings.';
    } finally {
      busy = null;
    }
    await tick();
    deleteBtn?.focus();
  }
</script>

<div class="wrap enter" data-testid="privacy-screen">
  <header class="head">
    <div>
      <div class="brand"><Icon name="heart" size={18} /> Ember</div>
      <h1 class="display">Privacy & data.</h1>
    </div>
    <!-- fix300 #47: Back stayed live during busy export/delete — leaving
         mid-operation let a second screen start a concurrent delete/import,
         and a pre-delete export could finish downloading deleted data.
         Disabled (and handler-guarded) until the operation settles. -->
    <button class="back" onclick={() => { if (!busy) onClose(); }} disabled={!!busy} data-testid="privacy-close"><Icon name="skip" /> Back</button>
  </header>

  <div class="panel glass">
    {#if $storageHealth.critical}
      <!-- next-50 B5: say it where it can be acted on. A silent quota/private-mode
           failure used to leave a resume chip promising a night that was never saved. -->
      <p class="storage-warning" role="alert" data-testid="privacy-storage-warning">
        This phone isn't saving Ember data right now (private mode or storage full) — tonight won't be here after a reload. Export everything below and keep the file somewhere private.
      </p>
    {:else if $storageHealth.failed}
      <!-- Overflow: a trivia key (mute flag, counters…) failing raised the
           full "tonight won't be here" alarm and stuck until that key was
           rewritten. Name the small thing that actually failed instead. -->
      <p class="dim" role="status" data-testid="privacy-storage-trivia">
        A small setting could not be saved on this phone ({$storageHealth.triviaKeys.join(', ')}) — your nights and cards are saving fine.
      </p>
    {/if}
    <section class="sec"><h2 class="sec-h">On this phone</h2>
    <!-- Two-phone rooms sync through the room server when one is configured (see roomsCopy below),
         so the lead must not promise that nothing is ever uploaded. -->
    <p class="privacy-lead" data-testid="privacy-lead">{roomsConfigured
      ? 'Everything stays on this phone except two-phone rooms. Nothing else is uploaded, and there is no account.'
      : 'Everything stays on this phone. Nothing is uploaded, and there is no account.'}</p></section>
    <section class="sec"><h2 class="sec-h">What's stored</h2>
    <!-- ROUND-6 FIX (critique #3, r6-10 frame): the run-on sentence enumerating ~12 storage
         categories became an unreadable wall exactly where scanning matters most. Chunked into
         a 6-item scannable list; same testid, same facts, no new claims. -->
    <ul class="stored-list install-guide dim" data-testid="privacy-stored-words">
      <li><strong>Names and settings</strong> — including sound/vibration and screenshot blocking.</li>
      <li><strong>Nights</strong> — the night in progress and the ones you finished.</li>
      <li><strong>Boundaries</strong> — your safeword, the tags you struck out, and the things you said yes and no to.</li>
      <li><strong>What you made</strong> — cards you wrote, wishes, kept notes, and the record of finished nights.</li>
      <li><strong>Game counts</strong> — themes and counters counted from your games, and what A Life carries between lives.</li>
      <li><strong>Age confirmation</strong>{roomsConfigured
        ? ' \u2014 and, for two-phone rooms, the room codes and seat tokens that let this phone rejoin.'
        : ' \u2014 nothing else; no room codes or seat tokens exist.'}</li>
    </ul>
    <p class="dim">It all stays in this app's private storage on this phone.</p>
    <p class="dim" data-testid="privacy-rooms-copy">{roomsCopy}</p>

    {#if themeRecord && themeLines(themeRecord).length}
      <!-- D1 themes: counted sentences only — counts, never answers, never a verdict. -->
      <div data-testid="privacy-themes">
        <p class="dim">Tonight's themes, counted from your games — just numbers, never what you picked:</p>
        {#each themeLines(themeRecord) as line}<p class="dim">{line}</p>{/each}
        <button class="btn btn-ghost" data-testid="privacy-themes-clear" disabled={!!busy} onclick={clearThemeRecord}>Clear themes</button>
      </div>
    {/if}
    </section><section class="sec"><h2 class="sec-h">What leaves this phone</h2>
    {#if roomsConfigured}
    <p class="dim">Everything Ember knows about the two of you — names, nights, cards you wrote, wishes, boundaries, and the night in progress — stays in this phone's private app storage, nowhere else. No account, no cloud, nothing sent to anyone, except a two-phone room: the move you make goes through the room server to your partner's phone, and if you turn on move alerts, that server also holds this phone's push address so it can ping you when it's your turn. Delete everything below removes both. That storage is private to Ember, but it is not encrypted against the phone itself: hand an unlocked phone to someone and they can open it.</p>
    {:else}
    <p class="dim">Everything Ember knows about the two of you — names, nights, cards you wrote, wishes, boundaries, and the night in progress — stays in this phone's private app storage, nowhere else. No account, no cloud, nothing sent to anyone. Delete everything below removes this phone's copy. That storage is private to Ember, but it is not encrypted against the phone itself: hand an unlocked phone to someone and they can open it.</p>
    {/if}
    </section><section class="sec"><h2 class="sec-h">Controls</h2>
    <!-- Overflow: mute was only reachable from the play topbar, and it also
         silences vibration without saying so. It lives here too (setup ->
         Privacy & data), labelled for both surfaces it controls. -->
    <label class="secure-toggle">
      <input type="checkbox" checked={isMuted()} disabled={!!busy} onchange={() => setMuted(!isMuted())} data-testid="privacy-mute" />
      <span><strong>Mute sound and vibration</strong><small>One switch for both: card sounds, chimes, and every buzz. The same switch sits in the top bar while you play.</small></span>
    </label>
    <label class="secure-toggle">
      <input type="checkbox" checked={secure} disabled={!!busy || !secureAvailable} onchange={toggleSecure} data-testid="privacy-secure" />
      <span><strong>Block screenshots and recents previews</strong><small>{secureAvailable ? 'While Ember is open, screenshots and the recent-apps preview are blocked.' : 'Android app only — this web version cannot block screenshots, so the switch is off here.'}</small></span>
    </label>
    </section><div class="actions sec">
      <h2 class="sec-h">Take it with you</h2>
      <button class="btn btn-primary" onclick={exportAll} disabled={!!busy} data-testid="privacy-export">{busy === 'export' ? 'Exporting…' : 'Export everything'}</button>
      <label class="btn btn-ghost import">
        Import everything
        <input type="file" accept="application/json" aria-label="Import everything from a JSON file" data-testid="privacy-import" disabled={!!busy} onchange={importAll} />
      </label>
    </div>
    {#if pendingImport}
      <!-- Import safety: diff summary + explicit confirm. Nothing above has written anything. -->
      <div class="import-confirm" role="group" aria-labelledby="import-confirm-q" data-testid="privacy-import-diff">
        <p id="import-confirm-q">
          Import {pendingImport.added.length + pendingImport.updated.length} key(s) from <strong>{pendingImport.fileName}</strong>?
          {#if pendingImport.added.length}{pendingImport.added.length} new · {/if}{#if pendingImport.updated.length}{pendingImport.updated.length} updated · {/if}{pendingImport.unchanged} unchanged{#if pendingImport.leftAlone} · {pendingImport.leftAlone} other key(s) stay as they are{/if}.
          A backup is kept, so a failed import rolls back.
          {#if pendingImport.serverRooms || pendingImport.serverRoomsMissing}This file also holds {pendingImport.serverRooms + pendingImport.serverRoomsMissing} server-room record(s) that cannot be recreated on the server — importing restores this phone's data and seat tokens, so rooms still on the server can be rejoined, but the records themselves are not restored.{/if}
        </p>
        {#each pendingImport.warnings as warning}
          <p class="storage-warning" role="alert" data-testid="privacy-import-warning">{warning}</p>
        {/each}
        {#if pendingImport.added.length || pendingImport.updated.length}
          <p class="dim keys" data-testid="privacy-import-keys">
            {#if pendingImport.added.length}Adds: {pendingImport.added.join(', ')} · {/if}{#if pendingImport.updated.length}Updates: {pendingImport.updated.join(', ')}{/if}
          </p>
        {/if}
        <div class="row">
          <button class="btn btn-ghost" bind:this={importCancelBtn} disabled={!!busy} onclick={cancelImport} data-testid="privacy-import-cancel">Cancel</button>
          <button class="btn btn-primary" onclick={confirmImport} disabled={!!busy} data-testid="privacy-import-confirm">Import</button>
        </div>
      </div>
    {/if}
    {#if message}<p class="message" role="status" data-testid="privacy-message">{message}</p>{/if}
    <div class="install sec" data-testid="install-section">
      <p class="install-h"><strong>Install Ember on this phone</strong></p>
      {#if installed}
        <p class="dim install-hint" data-testid="install-pwa-hint" role="status">Ember is installed on this phone. It opens like an app and plays offline.</p>
      {:else}
        <div class="actions">
          <button class="btn btn-primary" data-testid="install-pwa" disabled={!installReady} onclick={promptInstall}>Add to home screen</button>
          {#if location.protocol.startsWith('http')}
            <button class="btn btn-ghost" data-testid="install-copy-link" onclick={copyInstallLink}>Copy link</button>
          {/if}
        </div>
        {#if installReason}<p class="install-reason" role="status" data-testid="install-pwa-reason">{installReason}</p>{/if}
        <p class="dim install-hint" data-testid="install-pwa-hint" role="status">{installMsg || (installReady ? 'Your browser is ready to install Ember.' : 'If the button stays greyed out, install from your browser menu instead — see below.')}</p>
      {/if}
      <ul class="install-guide dim" data-testid="install-guide">
        <li><strong>Android (Chrome):</strong> menu ⋮ → “Install app”.</li>
        <li><strong>iPhone / iPad (Safari):</strong> Share → “Add to Home Screen”.</li>
        <li><strong>Computer:</strong> the install icon in the address bar.</li>
        <li><strong>Android APK:</strong> sideloaded — installed directly by the makers, not from a store — it carries the full explicit art set. The web install above plays the same nights with the artwork published on the web, and draws a deck poster for cards without a picture or when you're offline.</li>
      </ul>
    </div>
    <!-- Audit #8 / design #9: the technical detail stays available, but behind a disclosure so the
         trust screen reads in human words first. Counts only here too: never messages, never card text. -->
    <details class="diagnostics" data-testid="privacy-diagnostics">
      <summary>Diagnostics for the curious</summary>
      <div class="diag" data-testid="privacy-inventory">
        <p class="dim">Stored on this phone (ember.* keys only — values stay here): {privacyInventory.length} {privacyInventory.length === 1 ? 'key' : 'keys'}</p>
        {#if inventoryRows.length === 0}
          <p class="dim" data-testid="privacy-inventory-empty">Nothing saved on this phone yet.</p>
        {:else}
          <p class="dim">{inventoryRows.map((row) => `${row.label}: ${row.count} (${row.keys.join(', ')})`).join(' · ')}</p>
        {/if}
        <p class="dim" data-testid="privacy-room-mode">Room server: {roomsConfigured ? 'configured — two-phone rooms sync through it' : 'none — rooms stay on this phone'}.</p>
        <p class="dim">Screenshots and recents previews are blocked on Android with the FLAG_SECURE flag.</p>
        <p class="dim" data-testid="privacy-health">Sound: {$audioHealth.failed ? 'the audio engine reported a problem this session' : 'ok'} · Rooms/record: {$netHealth.failed ? `last failure in ${$netHealth.sources.join(', ')}` : 'ok'}.</p>
      </div>
    </details>
    <div class="danger sec">
      {#if armed}
        <div role="group" aria-labelledby="privacy-delete-q">
          <p id="privacy-delete-q">Delete every Ember night, custom card, kept note, wish, name, and setting on this device? This cannot be undone — export first if you might want any of it back.</p>
          <div class="row">
            <button class="btn btn-ghost" bind:this={keepBtn} disabled={!!busy} onclick={cancelDelete} data-testid="privacy-delete-cancel">Keep it</button>
            <button class="btn danger-btn" onclick={deleteAll} disabled={!!busy} data-testid="privacy-delete-confirm">{busy === 'delete' ? 'Deleting…' : 'Delete everything'}</button>
          </div>
        </div>
      {:else}
        <button class="btn btn-ghost" bind:this={deleteBtn} disabled={!!busy} onclick={armDelete} data-testid="privacy-delete">Delete all data</button>
      {/if}
    </div>
  </div>
  {#if buildInfo}<p class="buildline dim" data-testid="build-info">Build {buildInfo}</p>{/if}
</div>

<style>
  /* Hierarchy (UI audit 2026-12-22): the screen opened with eleven dim technical lines.
     The lead states the privacy fact; the diagnostics below are supporting detail. */
  .privacy-lead { font-family: var(--font-display, Georgia, serif); font-size: 19px; line-height: 1.45; color: var(--ink); margin: 0; }

  /* Grade 2026-12-31: Privacy sat directly on the global Mesh aurora, whose
     blue orb read navy/off-palette here (setup/games/play cover it with the
     felt tabletop). Local warm opaque backdrop — same ember-glow language,
     Mesh itself untouched (Browse shares that source). */
  .wrap { flex: 1; display: flex; flex-direction: column; gap: 18px; padding: clamp(18px, 4vmin, 42px); padding-top: calc(var(--safe-top) + clamp(18px, 4vmin, 42px)); overflow-y: auto; z-index: 1;
    background:
      radial-gradient(90% 38% at 50% -4%, color-mix(in srgb, var(--ember) 15%, transparent), transparent 66%),
      radial-gradient(85% 34% at 50% 106%, color-mix(in srgb, var(--p2) 9%, transparent), transparent 70%),
      linear-gradient(180deg, #1a110b, var(--bg) 58%); }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; width: min(100%, 720px); margin-inline: auto; }
  .brand { display: flex; align-items: center; gap: 8px; color: var(--ember-soft); font-size: 12px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; }
  h1 { margin: 8px 0 0; font-size: clamp(30px, 5vmin, 52px); }
  .back:disabled { opacity: 0.45; cursor: not-allowed; }
  .back { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 8px 14px; border-radius: var(--r-pill); background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim); }
  .panel { width: min(100%, 720px); margin-inline: auto; padding: 0; display: flex; flex-direction: column; gap: 14px; background: none; border: 0; box-shadow: none; }
  .sec, .diagnostics { padding:20px; border: 1px solid var(--edge); border-radius: var(--r-surface);
    background: var(--shell-stock);
    display: flex; flex-direction: column; gap: 12px; }
  .actions.sec { flex-direction: row; } .actions .sec-h { flex-basis: 100%; }
  .panel p { margin: 0; line-height: 1.5; }
  .buildline { text-align: center; font-size: 12px; margin: 0; }
  .diagnostics summary { cursor: pointer; font-size: 13px; color: var(--ink-dim); min-height: 44px; display: flex; align-items: center; }
  .diagnostics .diag { display: flex; flex-direction: column; gap: 6px; }
  .actions, .row { display: flex; flex-wrap: wrap; gap: 10px; }
  .import { position: relative; cursor: pointer; }
  .import:focus-within { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .import input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .message { color: var(--good); font-size: 14px; }
  .import-confirm { border: 1px solid var(--edge); border-radius: var(--r-pill); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
  .import-confirm p { margin: 0; font-size: 14px; line-height: 1.45; }
  .import-confirm .keys { font-size: 12px; word-break: break-word; }
  .storage-warning { color: var(--p2); font-size: 14px; font-weight: 700; margin: 0; line-height: 1.45; }
  .sec-h { margin: 0; display: flex; align-items: center; gap: 10px; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--ember-soft); }
  .sec-h::before { content: ''; width: 6px; height: 6px; flex: none; transform: rotate(45deg); background: var(--ember); }
  .sec-h::after { content: ''; flex: 1; height: 1px; background:var(--edge); }
  .secure-toggle { display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border: 1px solid var(--edge); border-radius: var(--r-md); cursor: pointer; background: color-mix(in srgb, var(--ink) 3%, transparent); }
  .secure-toggle input { margin-top: 4px; accent-color: var(--ember); }
  .secure-toggle span { display: flex; flex-direction: column; gap: 4px; }
  .secure-toggle small { color: var(--ink-dim); }
  .install-h { margin: 0; }
  .install-hint { font-size: 13px; margin: 0; }
  .install-reason { font-size:12px; color:var(--ink-dim); }
  .install-guide { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 1.45; }
  .stored-list strong { color: var(--ink); }
  .danger-btn { background: var(--p2); color: #fff; }
</style>
