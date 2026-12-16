<script lang="ts">
  // The kept record — the one place a night, a game and a life are meant to meet (BLUEPRINT §9.1).
  //
  // Named Kept, not Record: importing a component called `Record` into a .svelte file shadows
  // TypeScript's built-in Record<K,V> utility type for that whole module. That is not theoretical —
  // it broke App.svelte on 2026-11-30 and another lane had to add an index signature to get the build
  // green. A component name must not collide with a global type.
  //
  // This is deliberately NOT a dashboard and NOT a score. It shows what happened: how many nights,
  // how far the couple got, whether they came back, and the dated notes they chose to add. There is
  // no percentage, no compatibility index, and no comparison to anybody else. If a future change adds
  // one, the journey that guards this screen fails.
  //
  // Sources: localStorage['ember.counters'] (session counters) and localStorage['ember.book'] (the
  // shared record). Both are read defensively — a corrupt value shows an empty record, never an error.
  import { parse as parseCounters, serialize as serializeCounters, summarize as summarizeCounters, recordRecapShare } from '../lib/instrument/session-counters';
  import { noteStorageWrite } from '../lib/game.svelte';
  import { parse as parseBook, summarize as summarizeBook, amend as amendBook, serialize as serializeBook, type Book } from '../lib/record/book';
  import { buildRecapLines, shareRecapPng } from '../lib/record/recap';

  let { onClose }: { onClose: () => void } = $props();

  const COUNTERS_KEY = 'ember.counters';
  const BOOK_KEY = 'ember.book';

  const read = <T,>(key: string, fn: (raw: string | null) => T, fallback: T): T => {
    try { return fn(localStorage.getItem(key)); } catch { return fallback; }
  };

  let counters = $state(read(COUNTERS_KEY, parseCounters, parseCounters(null)));
  let book = $state<Book>(read(BOOK_KEY, parseBook, parseBook(null)));
  let note = $state('');
  let saved = $state('');
  let shareMsg = $state('');

  async function shareRecord() {
    shareMsg = '';
    try {
      const outcome = await shareRecapPng(buildRecapLines(counters, book));
      if (outcome === 'shared' || outcome === 'downloaded') {
        // #48: recap-share observation (aggregate count only, localStorage)
        try {
          const next = recordRecapShare(parseCounters(localStorage.getItem(COUNTERS_KEY)));
          localStorage.setItem(COUNTERS_KEY, serializeCounters(next));
          counters = next;
          noteStorageWrite(true);
        } catch { noteStorageWrite(false); }
      }
      shareMsg = outcome === 'shared' ? 'Shared.' : outcome === 'downloaded' ? 'Downloaded the card.' : '';
    } catch {
      shareMsg = 'Could not make the card here — your record is safe on this phone.';
    }
  }

  // amend() stores "ISO: note" so the record keeps when it was said. Show the words, keep the date
  // in the data — a wall of timestamps is noise on a screen about two people.
  const noteText = (raw: string) => raw.replace(/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z:\s*/, '');

  const stats = $derived(summarizeCounters(counters));
  const bookStats = $derived(summarizeBook(book));

  function addNote() {
    const text = note.trim();
    // Every press acknowledges (sig20 #11): an empty note used to return silently,
    // before the status region ever rendered — a screen-reader couple got no signal.
    if (!text) { saved = 'Write a note first.'; return; }
    if (book.length === 0) { saved = 'Nothing kept yet to note.'; return; }
    const index = book.length - 1; // amend() takes a POSITION, not a timestamp
    const next = amendBook(book, index, text);
    book = next;
    try { localStorage.setItem(BOOK_KEY, serializeBook(next)); noteStorageWrite(true); } catch { noteStorageWrite(false); }
    note = '';
    saved = 'Noted.';
  }
</script>

<div class="record" data-testid="record">
  <header class="top">
    <button class="exit" type="button" onclick={onClose} data-testid="record-close">Back</button>
    <span class="meta">the record</span>
  </header>

  <h1>What you two did</h1>
  <p class="lede">Counted, never graded. Nothing here compares you to anyone else.</p>

  <div class="grid">
    <div class="stat" data-testid="record-nights">
      <span class="n">{stats.nightsStarted}</span>
      <span class="l">nights started</span>
    </div>
    <div class="stat" data-testid="record-returning">
      <span class="n">{stats.returningSessions}</span>
      <span class="l">times you came back</span>
    </div>
    <div class="stat" data-testid="record-last-card">
      <span class="n">{stats.lastCardReached}</span>
      <span class="l">cards deep, furthest</span>
    </div>
    <div class="stat" data-testid="record-entries">
      <span class="n">{bookStats.entries}</span>
      <span class="l">things kept</span>
    </div>
  </div>

  <div class="share-row">
    <button type="button" data-testid="record-share" onclick={shareRecord}>Share your record</button>
    {#if shareMsg}<span class="saved" role="status">{shareMsg}</span>{/if}
  </div>

  <div class="book" data-testid="record-book">
    <h2>Kept</h2>
    {#if book.length === 0}
      <p class="empty">Nothing kept yet. Play a night and it starts here.</p>
    {:else}
      <ul>
        {#each book as entry (entry.at + entry.title)}
          <li>
            <span class="kind">{entry.kind}</span>
            <span class="title">{entry.title}</span>
            {#if entry.note}<span class="note"> — {noteText(entry.note)}</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="note-row">
    <label for="record-note">Add a dated note to the last thing kept</label>
    <input id="record-note" data-testid="record-note" bind:value={note} placeholder="we have changed on this" />
    <button type="button" onclick={addNote} data-testid="record-note-save">Save note</button>
    {#if saved}<span class="saved" role="status">{saved}</span>{/if}
  </div>

  <p class="foot">This lives on this phone. Export or delete it from Privacy.</p>
</div>

<style>
  .record { display: flex; flex-direction: column; gap: 16px; padding: 20px 18px 32px; height: 100%; overflow-y: auto; }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .exit { background: none; border: 1px solid var(--edge, rgba(255,255,255,0.16)); border-radius: 12px; color: inherit; padding: 8px 14px; font: inherit; cursor: pointer; min-height: 44px; }
  .meta { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim, rgba(255,255,255,0.6)); }
  h1 { margin: 4px 0 0; font-size: 30px; line-height: 1.1; }
  .lede { margin: 0; color: var(--ink-dim, rgba(255,255,255,0.65)); font-size: 13.5px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .stat { display: flex; flex-direction: column; gap: 2px; padding: 14px; border-radius: 14px; background: var(--glass, rgba(255,255,255,0.05)); border: 1px solid var(--edge, rgba(255,255,255,0.1)); }
  .stat .n { font-size: 26px; font-weight: 800; line-height: 1; }
  .stat .l { font-size: 11.5px; color: var(--ink-dim, rgba(255,255,255,0.6)); }
  .book h2 { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim, rgba(255,255,255,0.6)); margin: 0 0 8px; }
  .book ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .book li { font-size: 13.5px; }
  .book .kind { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--ink-dim, rgba(255,255,255,0.5)); margin-right: 6px; }
  .book .note { color: var(--ink-dim, rgba(255,255,255,0.75)); font-style: italic; }
  .empty { font-size: 13px; color: var(--ink-dim, rgba(255,255,255,0.55)); margin: 0; }
  .note-row { display: flex; flex-direction: column; gap: 6px; }
  .note-row label { font-size: 12px; color: var(--ink-dim, rgba(255,255,255,0.6)); }
  .note-row input { padding: 10px 12px; border-radius: 12px; border: 1px solid var(--edge, rgba(255,255,255,0.14)); background: var(--glass, rgba(255,255,255,0.05)); color: inherit; font: inherit; }
  .note-row button { align-self: flex-start; padding: 9px 16px; min-height: 44px; border-radius: 12px; border: 0; background: var(--ember, #ff6b3d); color: #111; font: inherit; font-weight: 700; cursor: pointer; }
  .saved { font-size: 12px; color: var(--good, #7ec98a); }
  .share-row { display: flex; align-items: center; gap: 12px; }
  .share-row button { padding: 9px 16px; min-height: 44px; border-radius: 12px; border: 1px solid var(--edge, rgba(255,255,255,0.16)); background: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
  .foot { font-size: 11.5px; color: var(--ink-dim, rgba(255,255,255,0.5)); margin: 4px 0 0; }
</style>
