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
  import { parse as parseCounters, summarize as summarizeCounters, bumpComprehension } from '../lib/instrument/session-counters';
  import { noteStorageWrite } from '../lib/game.svelte';
  import { parse as parseBook, summarize as summarizeBook, amend as amendBook, serialize as serializeBook, type Book } from '../lib/record/book';
  import { buildRecapLines, shareRecapPng } from '../lib/record/recap';
  import {
    loadShelfFromStorage,
    saveShelfToStorage,
    migrateNights,
    type Shelf,
    type ShelfEntry,
  } from '../lib/shelf';
  import { todayKey } from '../lib/shelf-events';

  let { onClose }: { onClose: () => void } = $props();

  const COUNTERS_KEY = 'ember.counters';
  const BOOK_KEY = 'ember.book';

  const read = <T,>(key: string, fn: (raw: string | null) => T, fallback: T): T => {
    try { return fn(localStorage.getItem(key)); } catch { /* benign read: private mode/corrupt — fallback, no state change */ return fallback; }
  };

  let counters = $state(read(COUNTERS_KEY, parseCounters, parseCounters(null)));
  let book = $state<Book>(read(BOOK_KEY, parseBook, parseBook(null)));

  // The shelf (P3): per-night tower records beside the book. Seeds once from
  // night entries already in the book (played:false — no tower ran then).
  function initialShelf(): Shelf {
    const loaded = loadShelfFromStorage();
    if (loaded.entries.length > 0) return loaded;
    const nightDates = book.filter((e) => e.kind === 'night').map((e) => todayKey(new Date(e.at)));
    if (!nightDates.length) return loaded;
    const migrated = migrateNights(nightDates.map((date) => ({ date })));
    saveShelfToStorage(migrated);
    return migrated;
  }
  let shelf = $state<Shelf>(initialShelf());
  const shelfHeatClass = (heat: number) => (heat <= 3 ? 'h-low' : heat <= 7 ? 'h-mid' : 'h-high');
  const isAnniversary = (entry: ShelfEntry) =>
    shelf.entries.some((o) => o.date < entry.date && o.date.slice(5) === entry.date.slice(5));
  const isFirstNight = (entry: ShelfEntry) => shelf.entries[0]?.date === entry.date;
  function shelfCountsLine(e: ShelfEntry): string {
    if (!e.played) return 'no tower was built that night';
    const parts = [`height ${e.heightReached}`];
    if (e.collapses) parts.push(`fell ${e.collapses}`);
    if (e.steady.a || e.steady.b) parts.push(`steady ${e.steady.a}·${e.steady.b}`);
    if (e.cool.a || e.cool.b) parts.push(`cooled ${e.cool.a}·${e.cool.b}`);
    if (e.rebuilds) parts.push(`rebuilt ${e.rebuilds}`);
    return parts.join(' · ');
  }
  let note = $state('');
  let saved = $state('');
  let shareMsg = $state('');

  async function shareRecord() {
    shareMsg = '';
    try {
      const outcome = await shareRecapPng(buildRecapLines(counters, book));
      if (outcome === 'shared' || outcome === 'downloaded') {
        // #48: recap-share observation (aggregate count only, localStorage)
        bumpComprehension('recapShares');
        counters = parseCounters(localStorage.getItem(COUNTERS_KEY));
      }
      shareMsg = outcome === 'shared' ? 'Shared.' : outcome === 'downloaded' ? 'Downloaded the card.' : '';
    } catch {
      shareMsg = 'Could not make the card here — your record is safe on this phone.';
    }
  }

  // amend() stores "ISO: note" so the record keeps when it was said. Show the words, keep the date
  // in the data — a wall of timestamps is noise on a screen about two people.
  const noteText = (raw: string) => raw.replace(/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z:\s*/gm, '');

  const stats = $derived(summarizeCounters(counters));
  const bookStats = $derived(summarizeBook(book));
  // Keeper lifetime (#14): counted picks from the persisted book (ember.v1 nights[].keeper).
  const keeperStats = $derived.by(() => {
    try {
      const persisted = JSON.parse(localStorage.getItem('ember.v1') || 'null') as { nights?: { keeper?: string | null }[] } | null;
      const counts = new Map<string, number>();
      let picks = 0;
      for (const n of persisted?.nights ?? []) {
        if (n.keeper) { picks++; counts.set(n.keeper, (counts.get(n.keeper) ?? 0) + 1); }
      }
      return { picks, top: counts.size ? Math.max(...counts.values()) : 0 };
    } catch { return { picks: 0, top: 0 }; }
  });

  function addNote() {
    const text = note.trim();
    // Every press acknowledges (sig20 #11): an empty note used to return silently,
    // before the status region ever rendered — a screen-reader couple got no signal.
    if (!text) { saved = 'Write a note first.'; return; }
    if (book.length === 0) { saved = 'Nothing kept yet to note.'; return; }
    const index = book.length - 1; // amend() takes a POSITION, not a timestamp
    const next = amendBook(book, index, text);
    // 100-bug #33: "Noted." used to print even when the write was swallowed
    // by quota and the note was gone on reload. Only a landed write earns
    // the acknowledgement; on failure the words stay in the input.
    try {
      localStorage.setItem(BOOK_KEY, serializeBook(next));
      noteStorageWrite(true, BOOK_KEY);
    } catch {
      noteStorageWrite(false, BOOK_KEY);
      saved = 'That note could not be saved on this phone (storage full?) — it is still in the box.';
      return;
    }
    book = next;
    note = '';
    saved = 'Noted.';
  }
</script>

<div class="record enter" data-testid="record">
  <header class="top">
    <button class="exit btn btn-ghost" type="button" onclick={onClose} data-testid="record-close">Back</button>
    <span class="meta">the record</span>
  </header>

  <h1 class="display">What you two did</h1>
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
      <span class="l">deepest night, cards</span>
    </div>
    <div class="stat" data-testid="record-entries">
      <span class="n">{bookStats.entries}</span>
      <span class="l">things kept</span>
    </div>
    {#if keeperStats.picks > 0}
      <div class="stat" data-testid="record-keepers">
        <span class="n">{keeperStats.picks}</span>
        <span class="l">cards kept</span>
      </div>
      <div class="stat" data-testid="record-most-kept">
        <span class="n">×{keeperStats.top}</span>
        <span class="l">most-kept card</span>
      </div>
    {/if}
  </div>

  <div class="share-row">
    <button class="btn btn-ghost" type="button" data-testid="record-share" onclick={shareRecord}>Share your record</button>
    {#if shareMsg}<span class="saved" role="status">{shareMsg}</span>{/if}
  </div>

  <div class="book glass" data-testid="record-book">
    <h2>Kept</h2>
    {#if book.length === 0}
      <p class="empty">Nothing kept yet. Play a night and it starts here.</p>
    {:else}
      <ul>
        {#each book as entry (entry.at + entry.title)}
          <li>
            <span class="kind">{({ night: 'a night', game: 'a game', life: 'a life' } as Record<string, string>)[entry.kind] ?? entry.kind}</span>
            <span class="title">{entry.title}</span>
            {#if entry.note}<span class="note"> — {noteText(entry.note)}</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="shelf glass" data-testid="record-shelf">
    <h2>The shelf</h2>
    {#if shelf.entries.length === 0}
      <p class="empty">No towers kept yet. Play the tower and tonight starts the shelf.</p>
    {:else}
      <ul>
        {#each [...shelf.entries].reverse() as entry (entry.date)}
          <li class="shelf-row" data-testid="shelf-entry">
            <div class="mini-tower" aria-hidden="true">
              {#each Array(Math.min(entry.heightReached, 12)) as _, i (i)}
                <span class="tile"></span>
              {/each}
              {#if entry.heightReached > 12}<span class="tile-more">+{entry.heightReached - 12}</span>{/if}
            </div>
            <div class="shelf-meta">
              <span class="shelf-date">{entry.date}</span>
              {#if isFirstNight(entry)}<span class="badge">first night</span>{/if}
              {#if isAnniversary(entry)}<span class="badge">anniversary</span>{/if}
              {#if entry.summit}<span class="badge">stood</span>{/if}
              <span class="counts">{shelfCountsLine(entry)}</span>
              {#if entry.collapses > 0 && entry.rebuilds > 0}
                <span class="reframe">The night it fell and you rebuilt</span>
              {/if}
              {#if entry.fallPile.length}
                <span class="scars" role="img" aria-label="{entry.fallPile.length} fallen block{entry.fallPile.length === 1 ? '' : 's'}">
                  {#each entry.fallPile as b, i (b.id + '-' + i)}
                    <span class="scar {shelfHeatClass(b.heat)}" title={b.id}></span>
                  {/each}
                </span>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if book.length > 0}
    <div class="note-row glass">
      <label for="record-note">Add a dated note to the last thing kept</label>
      <input type="text" autocomplete="off" maxlength="500" id="record-note" data-testid="record-note" bind:value={note} placeholder="we have changed on this" />
      <button class="btn btn-primary" type="button" onclick={addNote} data-testid="record-note-save">Save note</button>
      {#if saved}<span class="saved" role="status">{saved}</span>{/if}
    </div>
  {/if}

  <p class="foot">This lives on this phone. Export or delete it from Privacy.</p>
</div>

<style>
  /* Setup language on the record: ember crown over dark felt, display face,
     section cards with a diamond on the top hairline (Pause/Rooms), carved
     ghost tiles + the one CTA face. Faces (.display/.btn-ghost/.btn-primary,
     text input, .enter) are global — reused, not re-declared, funding the
     section cards inside the CSS ratchet. Reduced motion: app.css kills .enter + transitions. */
  .record { display: flex; flex-direction: column; gap: 14px; height: 100%; overflow-y: auto; overflow-x: clip;
    padding: calc(var(--safe-top) + 16px) 18px 28px;
    background: radial-gradient(90% 40% at 50% 0, color-mix(in srgb, var(--ember) 11%, transparent), transparent 65%); }
  .top { display: flex; align-items: center; justify-content: space-between; }
  /* .btn at record scale: 44px, squash/juice inherited */
  .exit, .share-row button, .note-row button { min-height: 44px; padding: 9px 16px; font-size: 15px; }
  /* r32 (calibrated jurors, tabletop-shell 9.0/9.0): Back and Share read as thin-border capsules.
     Same matte stock plate as the cardstock (gold 6% over --bg-2, gold rim, lit lip, dark foot). */
  .exit, .share-row button { border-radius: 12px; background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border-color: color-mix(in srgb, var(--gold) 28%, var(--edge));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gold) 24%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--bg) 85%, transparent); }
  /* r31: display-serif voice, same as Wishes / Closer / Browse (was uppercase sans labels). */
  .meta { font-family: var(--font-display); font-style: italic; font-size: 14px; letter-spacing: .03em; color: var(--ember-soft); }
  h1 { font-size: 34px; }
  .lede { font-family: var(--font-display); color: var(--ink-dim); font-size: 16px; line-height: 1.45; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  /* r32: juror gap — the counter tiles read as generic dark app cards with a thin border.
     Matte cardstock plate now (was .glass): stock, gold rim, lit lip + dark foot, 12px corner. */
  .stat { display: flex; flex-direction: column; gap: 3px; padding: 14px; border-radius: 12px;
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gold) 22%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--bg) 85%, transparent); }
  .stat .n { font-family: var(--font-display); font-size: 27px; font-weight: 650; line-height: 1; color: var(--ember-soft); }
  .stat .l { font-family: var(--font-display); font-style: italic; font-size: 13px; line-height: 1.3; color: var(--ink-dim); }
  .share-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  /* section cards: kept / shelf / note */
  .book, .shelf, .note-row { position: relative; display: flex; flex-direction: column; gap: 10px;
    padding: 16px; border-radius: var(--r-md); }
  .book::before, .shelf::before, .note-row::before { content: ''; position: absolute; top: -4px; left: 50%;
    width: 7px; height: 7px; transform: translateX(-50%) rotate(45deg); background: var(--gold); }
  .book h2, .shelf h2 { font-family: var(--font-display); font-style: italic; font-size: 15px;
    letter-spacing: .02em; color: var(--ember-soft); }
  .book ul, .shelf ul { list-style: none; display: flex; flex-direction: column; }
  .book li { padding: 8px 0; font-family: var(--font-display); font-size: 15px; line-height: 1.4; overflow-wrap: anywhere; }
  .book li + li, .shelf-row + .shelf-row { border-top: 1px solid var(--hairline); }
  .book .kind { font-family: var(--font-display); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--ember-soft); margin-right: 6px; }
  .book .note { color: var(--ink-dim); font-style: italic; }
  .empty { font-family: var(--font-display); font-style: italic; font-size: 15px; color: var(--ink-dim); }
  .shelf-row { display: flex; gap: 12px; align-items: flex-end; padding: 10px 0; }
  .mini-tower { display: flex; flex-direction: column-reverse; gap: 2px; min-width: 22px; align-items: center; }
  .mini-tower .tile { width: 22px; height: 5px; border-radius: 2px;
    background: color-mix(in srgb, var(--ember) 45%, transparent); border: 1px solid var(--edge); }
  .mini-tower .tile-more { font-size: 11px; color: var(--ink-dim); }
  .shelf-meta { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; min-width: 0; font-family: var(--font-display); font-size: 14px; }
  .shelf-date { font-weight: 700; }
  .badge { font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 2px 7px;
    border-radius: var(--r-pill); border: 1px solid var(--edge); color: var(--ember-soft); }
  .counts, .reframe, .scars { flex-basis: 100%; }
  .counts, .reframe { color: var(--ink-dim); }
  .reframe { font-style: italic; }
  .scars { display: inline-flex; flex-wrap: wrap; gap: 3px; }
  .scar { width: 10px; height: 10px; border-radius: 50%; border: 1px dashed color-mix(in srgb, var(--ink) 45%, transparent); background: #7a5a2e; }
  .scar.h-mid { background: #9a4d22; }
  .scar.h-high { background: #7c2d1e; box-shadow: inset 0 0 0 1px rgba(232, 135, 58, .7); }
  .note-row label { font-family: var(--font-display); font-style: italic; font-size: 13.5px; letter-spacing: .02em; color: var(--ink-dim); }
  /* global text-input face (focus ring included); only the height is local */
  .note-row input { min-height: 48px; padding: 10px 14px; font-size: 16px; }
  .note-row button { align-self: flex-start; }
  .saved { font-size: 12px; color: var(--good); }
  .foot { font-family: var(--font-display); font-style: italic; font-size: 13px; text-align: center; color: var(--ink-dim); }
</style>
