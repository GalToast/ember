<script lang="ts">
  import type { Card, CardType, DeckId } from '../lib/schema';
  import Icon from './Icon.svelte';
  import { loadCustom, saveCustom, sanitizeCard, validateCustom, newCustomCard, type CustomValidation } from '../lib/game.svelte';

  let {
    names = { a: '', b: '' },
    onClose,
  }: {
    names?: { a: string; b: string };
    onClose?: () => void;
  } = $props();

  let cards = $state<Card[]>(loadCustom());
  let draft = $state<Card | null>(null);
  let author = $state<'a' | 'b'>('a');
  let validation = $state<CustomValidation>({ ok: false, errors: [] });
  let importMsg = $state('');
  let saveMsg = $state('');
  let fileInput = $state<HTMLInputElement | undefined>(undefined);

  // Why the primary actions are disabled, said right there.
  const exportReason = $derived(cards.length === 0 ? 'Write a card first — then it can travel.' : '');
  const saveReason = $derived(!validation.ok ? (validation.errors[0] ?? 'Fix the errors above') : '');

  const TYPES: { id: CardType; label: string }[] = [
    { id: 'truth', label: 'Truth' },
    { id: 'dare', label: 'Dare' },
    { id: 'challenge', label: 'Both' },
    { id: 'topic', label: 'Topic' },
  ];

  // Snapshot of the draft as opened, so Back can tell a dirty draft from a
  // merely-open one and arm instead of silently discarding (audit #89).
  let draftSnapshot = $state('');
  let backArmed = $state(false);
  function start(type: CardType) {
    exampleUndo = null;
    draft = newCustomCard(type, author);
    draftSnapshot = JSON.stringify(draft);
    backArmed = false;
    validation = { ok: false, errors: ['write the card'] };
  }
  function edit(c: Card) {
    exampleUndo = null;
    draft = { ...c };
    // The selector must tell the truth about whose card is open: editing B's
    // card while the selector still showed A headed it "A's card" and saved as B.
    author = c.author === 'b' ? 'b' : 'a';
    draftSnapshot = JSON.stringify(draft);
    backArmed = false;
    revalidate();
  }
  function pickAuthor(who: 'a' | 'b') {
    author = who;
    // Reassigning mid-draft reassigns the draft too — selector, heading and
    // the saved author can never disagree.
    if (draft) draft.author = who;
  }
  const draftDirty = $derived(!!draft && JSON.stringify(draft) !== draftSnapshot);
  function back() {
    if (draftDirty && !backArmed) {
      backArmed = true;
      setTimeout(() => (backArmed = false), 4000);
      return;
    }
    onClose?.();
  }

  function revalidate() {
    if (!draft) return;
    validation = validateCustom(draft, cards.filter((c) => c.id !== draft!.id));
  }

  // fix200 #80: "Try an example" overwrote the draft with no way back.
  let exampleUndo = $state<{ text: string; soften?: string; speak?: string } | null>(null);
  function useExample() {
    if (!draft) return;
    if (!exampleUndo) {
      exampleUndo = { text: draft.text, soften: draft.soften, speak: draft.speak };
    }
    draft.text = 'Hold their hand and look them in the eye while you say one thing you have never said out loud.';
    draft.soften = 'Say it with no rush — just eye contact.';
    draft.speak = 'I am glad this is us.';
    revalidate();
  }
  function undoExample() {
    if (!draft || !exampleUndo) return;
    draft.text = exampleUndo.text;
    draft.soften = exampleUndo.soften;
    draft.speak = exampleUndo.speak;
    exampleUndo = null;
    revalidate();
  }

  function save() {
    if (!draft || !validation.ok) return;
    const prev = cards;
    const i = cards.findIndex((c) => c.id === draft!.id);
    const next = i >= 0 ? cards.map((c, j) => (j === i ? { ...draft! } : c)) : [...cards, { ...draft }];
    // 100-bug #33: a quota-swallowed save used to discard the draft as if it
    // had landed. Only a landed write clears the editor.
    if (!saveCustom(next)) {
      cards = prev;
      saveMsg = 'That card could not be saved on this phone (storage full?) — your draft is still here.';
      return;
    }
    cards = next;
    saveMsg = '';
    exampleUndo = null;
    draft = null;
    backArmed = false;
  }
  // Two-tap delete arm (sig20 #11 a11y pass): the delete control was a 40px icon-only
  // button whose only name was a title-tooltip — invisible to touch and to screen
  // readers — and ONE tap permanently removed the card. First tap arms it and names
  // the card; the button then asks Sure? like Privacy's delete and the end-night arm.
  let armedDelete = $state<string | null>(null);
  // Discard is arm-to-confirm like Delete: a half-written card must not vanish on one tap (audit #38).
  let discardArmed = $state(false);
  function remove(id: string) {
    if (armedDelete === id) armedDelete = null;
    const prev = cards;
    const next = cards.filter((c) => c.id !== id);
    if (!saveCustom(next)) {
      cards = prev;
      saveMsg = 'That delete could not be saved on this phone (storage full?) — the card is still here.';
      return;
    }
    cards = next;
    saveMsg = '';
  }
  function exportDeck() {
    const blob = new Blob([JSON.stringify({ id: 'custom', name: 'Our Deck', adult: true, cards }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ember-custom-deck.json';
    a.click();
    // Overflow: revoking synchronously after click() can cancel the
    // download before the browser has read the blob (every other export
    // surface already delays). Give it the same 2s.
    const url = a.href;
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function importDeck(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      // Overflow audit: bound the file BEFORE reading/parsing it. A real
      // deck export is at most 500 capped cards (~1MB pretty-printed);
      // 4MB is generous headroom, and anything bigger was previously
      // read and parsed in full before the 500-card cap ever ran.
      if (f.size > 4_000_000) throw new Error('that file is too large to be a deck export');
      const data = JSON.parse(await f.text());
      const incoming: unknown[] = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : [];
      if (!incoming.length) throw new Error('no cards in that file');
      if (incoming.length > 10_000) throw new Error('too many cards in that file');
      // 100-bug #95: filter per entry — one malformed entry used to kill the
      // whole file with a raw JS error, and duplicates WITHIN the file were
      // all kept. Accepted texts join the seen set as we go; each entry is
      // rebuilt through sanitizeCard so junk fields/levels never land.
      const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
      const seen = new Set(cards.map((c) => norm(c.text)));
      const fresh: Card[] = [];
      let dupes = 0;
      let malformed = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object' || typeof (raw as { text?: unknown }).text !== 'string'
          || !(raw as { text: string }).text.trim()) { malformed++; continue; }
        const text = (raw as { text: string }).text;
        if (seen.has(norm(text))) { dupes++; continue; }
        // Same 500 cap loadCustom's sanitizer enforces — importing past it
        // would silently vanish on reload.
        if (cards.length + fresh.length >= 500) { malformed++; continue; }
        const card = sanitizeCard(
          { ...(raw as object), id: `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}-${fresh.length}`, deck: 'custom', type: (raw as { type?: unknown }).type ?? 'truth' },
          { custom: true },
        );
        if (!card) { malformed++; continue; }
        seen.add(norm(card.text));
        fresh.push(card);
      }
      const prev = cards;
      const next = [...cards, ...fresh];
      // #33: never claim "imported N" for a write that did not land.
      if (fresh.length && !saveCustom(next)) {
        cards = prev;
        importMsg = 'those cards could not be saved on this phone (storage full?) — nothing was imported';
      } else {
        cards = next;
        const skipped = [
          dupes ? `${dupes} skipped as duplicates` : '',
          malformed ? `${malformed} skipped as unreadable` : '',
        ].filter(Boolean).join(', ');
        importMsg = `imported ${fresh.length}${skipped ? ` (${skipped})` : ''}`;
      }
    } catch (e) {
      // UX50 #30: name the first failure instead of a flat 'did not parse' —
      // a couple importing their own export needs to know whether the file
      // was not JSON, had no cards array, or cards without text.
      const detail = e instanceof SyntaxError ? 'not valid JSON' : (e as Error)?.message || 'unexpected shape';
      importMsg = `that file did not import — ${detail}`;
    }
    if (fileInput) fileInput.value = '';
  }

  const authorName = $derived(author === 'a' ? (names.a || 'Player 1') : (names.b || 'Player 2'));
</script>

<div class="wrap enter" data-testid="custom-deck">
  <header class="head">
    <button class="back" class:armed={backArmed} onclick={back} data-testid="custom-close"><Icon name="skip" /> {backArmed ? 'Tap again — lose the draft' : 'Back'}</button>
    <h1 class="brand"><Icon name="heart" size={18} /> Our deck <span class="dim">({cards.length})</span></h1>
    <div class="who">
      <button class="who-btn" class:on={author === 'a'} aria-pressed={author === 'a'} onclick={() => pickAuthor('a')} data-testid="who-a">{names.a || 'P1'}</button>
      <button class="who-btn" class:on={author === 'b'} aria-pressed={author === 'b'} onclick={() => pickAuthor('b')} data-testid="who-b">{names.b || 'P2'}</button>
    </div>
  </header>
  <p class="dim hint">Cards you write get dealt into nights like any other deck — and each card remembers who wrote it. Write wants you haven't said out loud yet; the draw does the saying for you.</p>

  {#if !draft}
    <nav class="typewrap">
      <span class="dim">{authorName} writes:</span>
      {#each TYPES as t (t.id)}
        <button class="type-btn" onclick={() => start(t.id)} data-testid={`write-${t.id}`}>{t.label}</button>
      {/each}
    </nav>

    {#if cards.length === 0}
      <div class="empty">
        <span class="empty-seal" aria-hidden="true"><Icon name="heart" size={22} /></span>
        <p>No cards yet. Pick what the card is above — the editor opens with that kind. The first one is the hardest; write something you want and haven't said.</p>
        <p class="empty-eg" aria-hidden="true">“Kiss me like you mean it.” · “Tell me the want you keep swallowing.”</p>
      </div>
    {:else}
      <div class="list" data-testid="custom-list">
        {#each cards as c (c.id)}
          <div class="row">
            <button class="cardlink" onclick={() => edit(c)}>
              <span class="type dim">{c.type}</span>
              <span class="txt">{c.text}</span>
              <span class="by dim">— {c.author === 'a' ? (names.a || 'P1') : (names.b || 'P2')}</span>
            </button>
            <button class="del" class:armed={armedDelete === c.id} aria-label={armedDelete === c.id ? `Tap again to delete this card: ${c.text}` : `Delete card: ${c.text}`} onclick={() => { if (armedDelete === c.id) { remove(c.id); } else { armedDelete = c.id; } }}>{#if armedDelete === c.id}Sure?{:else}<Icon name="skip" size={13} />{/if}</button>
          </div>
        {/each}
      </div>
    {/if}

    <div class="io">
      <button class="mini" onclick={exportDeck} disabled={cards.length === 0} data-testid="custom-export">Export my cards</button>
      {#if exportReason}<p class="mini-reason" role="status" data-testid="custom-export-reason">{exportReason}</p>{/if}
      <button class="mini" onclick={() => fileInput?.click()}>Import deck</button>
      <input type="file" accept="application/json" bind:this={fileInput} onchange={importDeck} style="display:none" />
      {#if importMsg}<span class="dim" role="status">{importMsg}</span>{/if}
      {#if saveMsg}<span class="err" role="alert">{saveMsg}</span>{/if}
    </div>
  {:else}
    <div class="editor" data-testid="custom-editor">
      <div class="etype">{draft.type.toUpperCase()} — {authorName}'s card</div>
      <!-- Visible field labels (support lane A1/A2, composed per ef1b 7698):
           placeholders are hints, never the accessible name. -->
      <label class="field" for="custom-text-input">
        <span>The card</span>
        <textarea
          id="custom-text-input"
          rows="3"
          maxlength="160"
          placeholder="say the act, direct ('Tell them…', 'Kiss…', 'Ask for…')"
          bind:value={draft.text}
          oninput={revalidate}
          data-testid="custom-text"
          aria-describedby={validation.errors.length ? validation.errors.map((_, i) => `custom-err-${i}`).join(' ') : undefined}
        ></textarea>
      </label>
      <button type="button" class="ghost" data-testid="custom-example" onclick={useExample}>Try an example</button>
      {#if exampleUndo}
        <button type="button" class="ghost" data-testid="custom-example-undo" onclick={undoExample}>Undo example — back to my draft</button>
      {/if}
      {#if draft.type === 'dare' || draft.type === 'challenge'}
        <label class="field" for="custom-soften-input">
          <span>Softer variant (required)</span>
          <input
            id="custom-soften-input"
            type="text"
            maxlength="160"
            placeholder="same act, gentler"
            bind:value={draft.soften}
            oninput={revalidate}
            data-testid="custom-soften"
            aria-describedby={validation.errors.length ? validation.errors.map((_, i) => `custom-err-${i}`).join(' ') : undefined}
          />
        </label>
      {/if}
      <label class="field" for="custom-speak-input">
        <span>Say-while-it-happens line (optional)</span>
        <input
          id="custom-speak-input"
          type="text"
          maxlength="120"
          placeholder="what you say as it happens"
          bind:value={draft.speak}
          oninput={revalidate}
          data-testid="custom-speak"
        />
      </label>
      {#if saveMsg}<p class="err" role="alert">{saveMsg}</p>{/if}
      {#each validation.errors as e, i (e)}
        <p class="err" id={`custom-err-${i}`} role="alert" aria-live="polite">{e}</p>
      {/each}
      {#if validation.ok}<div class="okline" role="status">ready — dealt into every mode from tonight</div>{/if}
      <div class="erow">
        <button class="mini" class:armed={discardArmed} onclick={() => { if (!discardArmed) { discardArmed = true; setTimeout(() => (discardArmed = false), 4000); return; } discardArmed = false; backArmed = false; draft = null; }}>{discardArmed ? 'Sure? Discard' : 'Discard'}</button>
        <button class="mini save" onclick={save} disabled={!validation.ok} data-testid="custom-save">Add to Our Deck</button>
        {#if saveReason}<p class="mini-reason" role="status" data-testid="custom-save-reason">{saveReason}</p>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .wrap { flex: 1; display: flex; flex-direction: column; justify-content: flex-start; gap: clamp(10px, 1.8vmin, 18px); z-index: 1; padding: clamp(12px, 2.4vmin, 28px); padding-top: calc(var(--safe-top) + clamp(12px, 2.4vmin, 28px)); min-height: 0; overflow-y: auto; }
  .head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .brand { margin: 0; font-weight: 800; font-size: clamp(14px, 2vmin, 18px); display: inline-flex; align-items: center; gap: 8px; }
  .back.armed { color: var(--p2); border-color: var(--p2); }
  .back { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 8px 14px; border-radius: 12px; background: color-mix(in srgb, var(--gold) 6%, var(--bg)); border: 1px solid color-mix(in srgb, var(--gold) 22%, transparent); color: var(--ink); font-family: var(--font-display); font-style: italic; font-size: 14px; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bg) 78%, transparent), inset 0 1px 0 color-mix(in srgb, var(--gold) 26%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 82%, transparent); }
  .who { display: flex; flex-wrap: wrap; gap: 6px; }
  .who-btn { min-height: 44px; min-width: 44px; padding: 7px 14px; border-radius: 12px; background: color-mix(in srgb, var(--gold) 6%, var(--bg)); border: 1px solid color-mix(in srgb, var(--gold) 22%, transparent); color: var(--ink-dim); font-weight: 700; font-size: 13px; }
  .who-btn.on { color: var(--ink); border-color: var(--ember); background: color-mix(in srgb, var(--ember) 12%, var(--bg)); }
  .hint { font-size: clamp(12px, 1.6vmin, 14px); max-width: 60ch; text-align: center; margin: 0 auto; line-height: 1.45; }
  .typewrap { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; width: min(100%,520px); margin: 0 auto; } .typewrap .dim { grid-column: 1/-1; text-align: left; }
  .type-btn { padding: 18px 12px; min-height: 64px; font-family: var(--font-display); font-size: 19px; border-radius: var(--cta-radius); background: color-mix(in srgb, var(--gold) 7%, var(--bg)); border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge)); box-shadow: inset 1px 1px 0 color-mix(in srgb, var(--gold) 22%, transparent), inset -1px -2px 0 color-mix(in srgb, var(--bg) 85%, transparent); color: var(--ink); font-weight: 700; font-size: clamp(13px, 1.8vmin, 15px); }
  .empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; text-align:center; padding:clamp(24px,5vmin,44px); font-size:clamp(14px,1.9vmin,17px); line-height:1.55; width:min(100%,520px); margin:0 auto; border:1px dashed color-mix(in srgb, var(--gold) 30%, transparent); border-radius:var(--r-surface); background:color-mix(in srgb, var(--gold) 5%, var(--bg)); color:var(--ink-dim) }
  .empty p{margin:0;max-width:38ch}
  .empty-seal{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;border:1px solid color-mix(in srgb,var(--gold) 45%,transparent);color:var(--ember-soft)}
  .empty-eg{font-family:var(--font-display);font-style:italic;color:var(--ink);opacity:.75}
  .list { display: flex; flex-direction: column; gap: 8px; max-width: 640px; width: 100%; margin: 0 auto; }
  .row { display: flex; align-items: stretch; gap: 8px; }
  .cardlink { flex: 1; text-align: left; padding: 12px 16px; border-radius: var(--r-md); background: var(--glass); border: 1px solid var(--edge); color: var(--ink); display: flex; flex-direction: column; gap: 3px; }
  .cardlink .type { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 700; }
  .cardlink .txt { font-size: clamp(13px, 1.8vmin, 15px); line-height: 1.35; }
  .cardlink .by { font-size: 12px; font-style: italic; }
  .del { min-width: 44px; min-height: 44px; border-radius: var(--r-md); background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim); display: grid; place-items: center; }
  .del.armed { background: var(--p2); color: #fff; border-color: transparent; border-radius: var(--r-pill); padding: 0 12px; font-weight: 700; font-size: 12px; }
  .editor { display: flex; flex-direction: column; gap: 10px; max-width: 640px; width: 100%; margin: 0 auto; }
  .etype { font-weight: 800; letter-spacing: 0.1em; font-size: 13px; color: var(--ember-soft); text-transform: uppercase; }
  textarea, .editor input[type='text'] {
    width: 100%; padding: 14px 16px; border-radius: var(--r-md);
    background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink);
    font-size: clamp(14px, 2vmin, 17px); line-height: 1.4; resize: vertical;
    font-family: var(--font-ui);
  }
  .field { display: flex; flex-direction: column; gap: 5px; text-align: left; }
  .field > span { font-size: clamp(12px, 1.6vmin, 13px); letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; color: var(--ink-dim); }
  .err { color: var(--p2); font-size: 13px; }
  .okline { color: var(--good); font-size: 14px; font-weight: 700; }
  .erow { display: flex; gap: 10px; justify-content: flex-end; }
  .ghost { min-height: 44px; padding: 8px 14px; border-radius: var(--r-pill); background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim); font-weight: 700; font-size: 12px; align-self: start; }
  .io { display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap; margin-top: auto; padding-top: 12px; }
  .mini { min-height: 44px; padding: 10px 18px; border-radius: var(--r-pill); background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim); font-weight: 700; font-size: 13px; }
  .mini.save { background: linear-gradient(135deg, #ff7a3d, #ff5273); color: #fff; border-color: transparent; }
  .mini:disabled { opacity: 0.4; }
  .mini-reason { margin: 0; font-size: 12px; color: var(--ink-dim); text-align: center; }
</style>
