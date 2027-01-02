<script lang="ts">
  // The Read — a game-show duel for two partners on one phone. Rules + reducer:
  // src/lib/minigames/the-read.ts; bank: the-read-bank.ts. This component only
  // renders the state and hands every action back to the reducer (one writer).
  //
  // Rules that matter in this file:
  //  - the answer sheet is passed behind a veil: the partner who should not see it
  //    is told to look away BEFORE the question appears
  //  - nothing is colour-only: every verdict has words and a number
  //  - the exit button is never covered by a game surface; leaving mid-game asks first,
  //    and leaving never calls oncomplete
  //  - prefers-reduced-motion removes the press transition, not the game
  //
  // Class-name guard: the play screens use `.play`, NOT `.stage` — app.css keys the
  // espresso-felt background and a dark vignette overlay off `#app:has(.stage)`, so a
  // local `.stage` class silently dimmed every play screen (r28).
  import { tick } from 'svelte';
  import CoachLine from './CoachLine.svelte';
  import { noteStorageWrite } from '../../lib/game.svelte';
  import { haptics } from '../../lib/haptics.ts';
  import { dialogFocus } from '../../lib/app-focus';
  import {
    CHIPS,
    PER_HEAT,
    FINAL_BONUS,
    HEATS,
    newGame,
    begin,
    liftVeil,
    subjectAnswer,
    chooseChip,
    choosePick,
    lockRead,
    nextAfterReveal,
    nextHeat,
    usAnswer,
    chooseUsPick,
    lockUsRead,
    afterUs,
    pickPrize,
    rematch,
    questionOf,
    qidAt,
    subjectOf,
    readerOf,
    finalSubject,
    finalReader,
    winnerOf,
    readCorrect,
    heatPoints,
    sanitizeRecord,
    mergeRecord,
    type ReadState,
    type Seat,
    type ReadRecord,
  } from '../../lib/minigames/the-read.ts';
  import { PRIZES } from '../../lib/minigames/the-read-bank.ts';

  let {
    onclose,
    oncomplete,
    names = { a: '', b: '' },
  }: {
    onclose: () => void;
    oncomplete?: () => void;
    names?: { a: string; b: string };
  } = $props();

  const RECORD_KEY = 'ember:the-read:record:v1';
  const nextSeed = () => ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) || 1;

  let g = $state<ReadState>(newGame(nextSeed()));
  let sel = $state<number | null>(null);
  let root = $state<HTMLElement | null>(null);
  let askExit = $state(false);

  function loadRecord(): ReadRecord {
    try {
      const raw = localStorage.getItem(RECORD_KEY);
      return sanitizeRecord(raw ? JSON.parse(raw) : null);
    } catch {
      return sanitizeRecord(null);
    }
  }
  let record = $state<ReadRecord>(loadRecord());
  let savedGame = $state(0);

  const nm = (seat: Seat) => (seat === 'a' ? names.a?.trim() || 'Player one' : names.b?.trim() || 'Player two');
  const nameA = $derived(nm('a'));
  const nameB = $derived(nm('b'));
  const subject = $derived(subjectOf(g.heat));
  const reader = $derived(readerOf(g.heat));
  const isUs = $derived(g.phase.startsWith('us-'));
  const fSubject = $derived(finalSubject(g));
  const fReader = $derived(finalReader(g));
  const question = $derived(questionOf(isUs ? g.usId : qidAt(g)));
  const last = $derived(g.results[g.results.length - 1]);
  const heatCard = $derived(g.results.slice(g.heat * PER_HEAT, g.heat * PER_HEAT + PER_HEAT));
  const win = $derived(winnerOf(g.scores));
  const usTally = $derived(
    `The Final Read: ${g.usCorrect ? `${nm(fReader)} read ${nm(fSubject)}` : `${nm(fReader)} missed`} · +${FINAL_BONUS} to ${nm(g.usCorrect ? fReader : fSubject)}`,
  );
  const showingScore = $derived(g.phase !== 'intro' && g.phase !== 'result' && g.phase !== 'prize');
  const live = $derived<Seat | null>(
    g.phase === 'subject' || g.phase === 'subject-veil' ? subject
      : g.phase === 'reader' || g.phase === 'reader-veil' || g.phase === 'reveal' ? reader
        : g.phase === 'us-subject' || g.phase === 'us-subject-veil' ? fSubject
          : g.phase === 'us-reader' || g.phase === 'us-reader-veil' ? fReader
            : null,
  );
  const metaText = $derived.by(() => {
    if (g.phase === 'intro') return 'two players · one phone';
    if (g.phase === 'result' || g.phase === 'prize') return 'final score';
    if (isUs) return 'the final read';
    if (g.phase === 'heat-end' || g.phase === 'subject-veil' || g.phase === 'reader-veil') return `heat ${g.heat + 1} of ${HEATS}`;
    return `heat ${g.heat + 1} of ${HEATS} · question ${g.qIndex + 1} of ${PER_HEAT}`;
  });

  // One live region speaks every phase change and verdict (the visual swaps are
  // otherwise silent to a screen reader).
  const announce = $derived.by(() => {
    const opts = question?.options ?? [];
    switch (g.phase) {
      case 'subject-veil': return `Pass the phone to ${nm(subject)}. ${nm(reader)}, look away.`;
      case 'subject': return `${nm(subject)}, question ${g.qIndex + 1} of ${PER_HEAT}. ${question?.q ?? ''}`;
      case 'reader-veil': return `Answers locked. Pass the phone to ${nm(reader)}. ${nm(subject)}, look away.`;
      case 'reader': return `${nm(reader)}, place your bet and pick what ${nm(subject)} answered.`;
      case 'reveal': return last
        ? (last.correct ? `You read it. Plus ${last.points}. ${nm(subject)} answered ${opts[last.truth]}.` : `Not this time. ${nm(subject)} answered ${opts[last.truth]}.`)
        : '';
      case 'heat-end': return `Heat ${g.heat + 1} done. ${nm(reader)} banked ${heatPoints(g, g.heat)} points.`;
      case 'us-subject-veil': return `The Final Read. Pass the phone to ${nm(fSubject)}. ${nm(fReader)}, look away.`;
      case 'us-subject': return `${nm(fSubject)}, the final question. ${question?.q ?? ''}`;
      case 'us-reader-veil': return `Pass the phone to ${nm(fReader)}. ${nm(fSubject)}, look away.`;
      case 'us-reader': return `${nm(fReader)}, read ${nm(fSubject)}. Right: you take ${FINAL_BONUS}. Wrong: they take ${FINAL_BONUS}.`;
      case 'us-reveal': return g.usCorrect
        ? `${nm(fReader)} read it. Plus ${FINAL_BONUS} to ${nm(fReader)}.`
        : `${nm(fReader)} missed. Plus ${FINAL_BONUS} to ${nm(fSubject)}.`;
      case 'result': return win === 'tie' ? `A dead heat. ${g.scores.a} each.` : `${nm(win)} wins, ${g.scores[win]} to ${g.scores[win === 'a' ? 'b' : 'a']}.`;
      case 'prize': return g.prize !== null ? `Prize: ${PRIZES[g.prize].text}` : '';
      default: return '';
    }
  });

  // Focus moves to the new phase's primary control on every PHASE change (not on mount —
  // App owns arrival focus), so keyboard and screen-reader users are never stranded on body.
  const FOCUS: Record<string, string> = {
    'subject-veil': '[data-testid="the-read-veil-ready"]',
    'reader-veil': '[data-testid="the-read-veil-ready"]',
    'us-subject-veil': '[data-testid="the-read-veil-ready"]',
    'us-reader-veil': '[data-testid="the-read-veil-ready"]',
    subject: '[data-testid="the-read-opt-0"]',
    'us-subject': '[data-testid="the-read-opt-0"]',
    'us-reader': '[data-testid="the-read-opt-0"]',
    reader: '[data-testid="the-read-chip-1"]:not([disabled]), [data-testid="the-read-chip-2"]:not([disabled]), [data-testid="the-read-chip-3"]:not([disabled]), [data-testid="the-read-chip-4"]:not([disabled])',
    reveal: '[data-testid="the-read-next"]',
    'heat-end': '[data-testid="the-read-heat-next"]',
    'us-reveal': '[data-testid="the-read-us-next"]',
    result: '[data-testid="the-read-prize-0"]',
    prize: '[data-testid="the-read-rematch"]',
  };
  let prevPhase: string | null = null;
  $effect(() => {
    const p = g.phase;
    if (prevPhase === null || prevPhase === p) {
      prevPhase = p;
      return;
    }
    prevPhase = p;
    void tick().then(() => {
      const focusSel = FOCUS[p];
      if (focusSel) root?.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true });
    });
  });

  // Record + completion fire once per finished game (never on exit, never twice for one game).
  $effect(() => {
    if (g.phase !== 'result' || savedGame === g.game) return;
    savedGame = g.game;
    const next = mergeRecord(record, g);
    record = next;
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(next));
      noteStorageWrite(true, RECORD_KEY);
    } catch {
      noteStorageWrite(false, RECORD_KEY);
    }
    oncomplete?.();
  });

  function lockTheRead() {
    if (g.phase === 'reader') {
      if (g.chip === null || g.pick === null) return;
      haptics.tap();
      g = lockRead(g);
    } else if (g.phase === 'us-reader') {
      if (g.pick === null) return;
      haptics.tap();
      g = lockUsRead(g);
    }
  }
  function lockAnswer() {
    if (sel === null) return;
    haptics.tap();
    if (g.phase === 'subject') g = subjectAnswer(g, sel);
    else if (g.phase === 'us-subject') g = usAnswer(g, sel);
    sel = null;
  }
  function pick(i: number) {
    if (g.phase === 'reader') g = choosePick(g, i);
    else if (g.phase === 'us-reader') g = chooseUsPick(g, i);
    else sel = i;
  }
  function requestExit() {
    if (g.phase === 'intro' || g.phase === 'result' || g.phase === 'prize') onclose();
    else askExit = true;
  }
  function doRematch() {
    sel = null;
    askExit = false;
    g = rematch(g, nextSeed());
  }
</script>

{#snippet questionPlate(kick: string, q: { q: string } | undefined)}
  <div class="plate">
    <p class="kick" data-testid="the-read-qcount">{kick}</p>
    <h2 class="q" data-testid="the-read-q">{q?.q ?? ''}</h2>
  </div>
{/snippet}

{#snippet options(selected: number | null, choose: (i: number) => void)}
  <div class="opts" role="group" aria-label="Answers">
    {#each question?.options ?? [] as opt, i (i)}
      <button class="opt" class:on={selected === i} aria-pressed={selected === i} type="button" data-testid="the-read-opt-{i}" onclick={() => choose(i)}>
        <span class="tag" aria-hidden="true">{'ABCD'[i]}</span><span class="ot">{opt}</span>
      </button>
    {/each}
  </div>
{/snippet}

<div class="read mg-shell" data-testid="the-read" data-phase={g.phase} bind:this={root}>
  <header class="mg-top">
    <button class="exit mg-exit" type="button" data-testid="the-read-exit" onclick={requestExit}>Back</button>
    <span class="mg-meta" data-testid="the-read-meta">{metaText}</span>
  </header>

  <p class="sr" role="status" aria-live="polite" aria-atomic="true" data-testid="the-read-announce">{announce}</p>

  {#if showingScore}
    <div class="scoreboard" data-testid="the-read-score">
      <div class="seat" class:live={live === 'a'} data-testid="the-read-seat-a">
        <span class="sn">{nameA}</span><b data-testid="the-read-score-a">{g.scores.a}</b>
      </div>
      <span class="vs" aria-hidden="true">vs</span>
      <div class="seat" class:live={live === 'b'} data-testid="the-read-seat-b">
        <span class="sn">{nameB}</span><b data-testid="the-read-score-b">{g.scores.b}</b>
      </div>
    </div>
  {/if}

  {#if g.phase === 'intro'}
    <main class="mg-panel intro" data-testid="the-read-intro">
      <h1 class="mg-title">The Read</h1>
      <CoachLine gameId="the-read" />
      <p class="lead">How well do you know them? Bet on it.</p>
      <ul class="rules">
        <li><b>Answer.</b> One of you answers four questions about yourself, in private.</li>
        <li><b>Read.</b> The other bets a chip and guesses your answer. Right pays 10 × the chip. Wrong pays nothing.</li>
        <li><b>Swap.</b> Then you change seats for a second heat.</li>
        <li><b>The Final Read.</b> One last read, worth {FINAL_BONUS}. Whoever is behind reads. Right: they take {FINAL_BONUS}. Wrong: you do.</li>
      </ul>
      <p class="hint">Chips ×1 to ×4: each one plays once per heat.</p>
      {#if record.played > 0}
        <p class="record" data-testid="the-read-record">Your best read: {record.bestRead} of {PER_HEAT} · best total {record.best}</p>
      {/if}
      <button class="primary mg-primary" type="button" data-testid="the-read-begin" onclick={() => (g = begin(g))}>Deal the first question</button>
    </main>

  {:else if g.phase === 'subject-veil' || g.phase === 'reader-veil' || g.phase === 'us-subject-veil' || g.phase === 'us-reader-veil'}
    {@const toSeat: Seat = g.phase === 'subject-veil' ? subject : g.phase === 'reader-veil' ? reader : g.phase === 'us-subject-veil' ? fSubject : fReader}
    {@const awaySeat: Seat = toSeat === 'a' ? 'b' : 'a'}
    <main class="mg-panel veil" data-testid="the-read-veil">
      <p class="kick">{isUs ? 'The Final Read' : `Heat ${g.heat + 1} of ${HEATS}`}</p>
      <h2 class="mg-headline">Pass to {nm(toSeat)}</h2>
      <p class="mg-sub">{nm(awaySeat)}, look away.</p>
      <p class="mg-hint">
        {#if g.phase === 'subject-veil'}
          Answer {PER_HEAT} questions about yourself in private. Nobody sees them until the read.
        {:else if g.phase === 'reader-veil'}
          Read {nm(awaySeat)}: bet a chip and pick the answer.
        {:else if g.phase === 'us-subject-veil'}
          One last question about you two, worth {FINAL_BONUS}. Answer in private.
        {:else}
          Read {nm(awaySeat)}. Right: you take {FINAL_BONUS}. Wrong: they take {FINAL_BONUS}.
        {/if}
      </p>
      <button class="primary mg-primary" type="button" data-testid="the-read-veil-ready" onclick={() => (g = liftVeil(g))}>{nm(toSeat)} — I'm here</button>
    </main>

  {:else if g.phase === 'subject' || g.phase === 'us-subject'}
    {@const who: Seat = g.phase === 'subject' ? subject : fSubject}
    <main class="play">
      {@render questionPlate(g.phase === 'subject' ? `${nm(who)} answers · question ${g.qIndex + 1} of ${PER_HEAT}` : `The Final Read · ${nm(who)}`, question)}
      {@render options(sel, (i) => pick(i))}
      <button class="primary mg-primary" type="button" data-testid="the-read-q-lock" disabled={sel === null} onclick={lockAnswer}>
        {g.phase === 'subject' && g.qIndex < PER_HEAT - 1 ? 'Lock it' : 'Lock it · pass the phone'}
      </button>
    </main>

  {:else if g.phase === 'reader'}
    <main class="play">
      {@render questionPlate(`${nm(reader)} reads ${nm(subject)} · question ${g.qIndex + 1} of ${PER_HEAT}`, question)}
      <div class="chips" role="group" aria-label="Your bet">
        {#each CHIPS as c (c)}
          {@const spent = g.usedChips.includes(c)}
          <button class="chip" class:on={g.chip === c} class:spent aria-pressed={g.chip === c} disabled={spent} type="button" data-testid="the-read-chip-{c}" onclick={() => (g = chooseChip(g, c))}>
            <span class="cx">×{c}</span><span class="cp">{spent ? 'played' : `${c * 10} pts`}</span>
          </button>
        {/each}
      </div>
      {@render options(g.pick, (i) => pick(i))}
      <button class="primary mg-primary" type="button" data-testid="the-read-read-lock" disabled={g.chip === null || g.pick === null} onclick={lockTheRead}>Lock the read</button>
    </main>

  {:else if g.phase === 'us-reader'}
    <main class="play">
      {@render questionPlate(`The Final Read · ${nm(fReader)} reads ${nm(fSubject)}`, question)}
      {@render options(g.pick, (i) => pick(i))}
      <button class="primary mg-primary" type="button" data-testid="the-read-read-lock" disabled={g.pick === null} onclick={lockTheRead}>Lock the read</button>
    </main>

  {:else if g.phase === 'reveal' && last}
    <main class="play">
      {@render questionPlate(`${nm(reader)}'s read · question ${g.qIndex + 1} of ${PER_HEAT}`, question)}
      <div class="verdict" class:good={last.correct} data-testid="the-read-verdict">
        <span class="vh">{last.correct ? 'You read it.' : 'Not this time.'}</span>
        <span class="vp">{last.correct ? `+${last.points}` : '+0'}</span>
      </div>
      <div class="answers">
        <p class="ar truth" data-testid="the-read-truth"><span class="al">{nm(subject)} picked</span><b>{question?.options[last.truth]}</b></p>
        <p class="ar miss" class:miss={!last.correct} data-testid="the-read-pick"><span class="al">{nm(reader)} guessed</span><b>{question?.options[last.pick]}</b></p>
      </div>
      <p class="ask">Ask {nm(subject)} why.</p>
      <button class="primary mg-primary" type="button" data-testid="the-read-next" onclick={() => (g = nextAfterReveal(g))}>
        {g.qIndex === PER_HEAT - 1 ? 'Heat result' : 'Next question'}
      </button>
    </main>

  {:else if g.phase === 'heat-end'}
    <main class="mg-panel" data-testid="the-read-heat-end">
      <p class="kick">Heat {g.heat + 1} of {HEATS}</p>
      <h2 class="mg-headline">{nm(reader)} read {nm(subject)}</h2>
      <p class="mg-line">{readCorrect(g, g.heat)} of {PER_HEAT} right · {heatPoints(g, g.heat)} points</p>
      <div class="hreads" role="list" aria-label="Heat {g.heat + 1} reads" data-testid="the-read-heat-card">
        {#each heatCard as r, i (i)}
          <div class="hr" class:ok={r.correct} role="listitem" aria-label="Question {i + 1}: bet ×{r.chip}, {r.correct ? `right, plus ${r.points}` : 'missed'}">
            <span class="hrc" aria-hidden="true">×{r.chip}</span>
            <span class="hrp" aria-hidden="true">{r.correct ? `✓ +${r.points}` : '✗ +0'}</span>
          </div>
        {/each}
      </div>
      <p class="mg-hint">{nameA} {g.scores.a} · {nameB} {g.scores.b}</p>
      <button class="primary mg-primary" type="button" data-testid="the-read-heat-next" onclick={() => (g = nextHeat(g))}>
        {g.heat === 0 ? `Pass to ${nameB} for heat two` : 'The Final Read'}
      </button>
    </main>

  {:else if g.phase === 'us-reveal' && question}
    {@const usTruth = g.usAnswers[fSubject] ?? 0}
    {@const usPick = g.usAnswers[fReader] ?? 0}
    <main class="play">
      {@render questionPlate(`The Final Read · ${nm(fReader)} reads ${nm(fSubject)}`, question)}
      <div class="verdict" class:good={g.usCorrect === true} data-testid="the-read-us-result">
        <span class="vh">{g.usCorrect ? `${nm(fReader)} read it.` : `${nm(fReader)} missed it.`}</span>
        <span class="vp">+{FINAL_BONUS}</span>
      </div>
      <div class="answers">
        <p class="ar truth" data-testid="the-read-us-truth"><span class="al">{nm(fSubject)} picked</span><b>{question.options[usTruth]}</b></p>
        <p class="ar miss" class:miss={!g.usCorrect} data-testid="the-read-us-pick"><span class="al">{nm(fReader)} guessed</span><b>{question.options[usPick]}</b></p>
      </div>
      <p class="ask">+{FINAL_BONUS} to {nm(g.usCorrect ? fReader : fSubject)}. Ask {nm(fSubject)} why.</p>
      <button class="primary mg-primary" type="button" data-testid="the-read-us-next" onclick={() => (g = afterUs(g))}>See the score</button>
    </main>

  {:else if g.phase === 'result'}
    <main class="play result" data-testid="the-read-result">
      <p class="kick">The score</p>
      <h2 class="winline" data-testid="the-read-winner">{win === 'tie' ? 'A dead heat.' : `${nm(win)} takes the night.`}</h2>
      <div class="bigscore">
        <div class="bs" class:win={win === 'a'}><span class="sn">{nameA}</span><b data-testid="the-read-final-a">{g.scores.a}</b></div>
        <div class="bs" class:win={win === 'b'}><span class="sn">{nameB}</span><b data-testid="the-read-final-b">{g.scores.b}</b></div>
      </div>
      <ul class="tally">
        <li>{nameB} read {nameA} {readCorrect(g, 0)} of {PER_HEAT} · {heatPoints(g, 0)} pts</li>
        <li>{nameA} read {nameB} {readCorrect(g, 1)} of {PER_HEAT} · {heatPoints(g, 1)} pts</li>
        <li>{usTally}</li>
      </ul>
      <div class="prize">
        <p class="kick">{win === 'tie' ? 'Settle it together · pick a prize' : `${nm(win)}, pick your prize`}</p>
        {#each PRIZES as pz, i (pz.name)}
          <button class="pz" type="button" data-testid="the-read-prize-{i}" onclick={() => (g = pickPrize(g, i))}><b>{pz.name}</b><span>{pz.text}</span></button>
        {/each}
      </div>
      <button class="ghost mg-ghost" type="button" data-testid="the-read-done" onclick={onclose}>Done</button>
    </main>

  {:else if g.phase === 'prize' && g.prize !== null}
    <main class="mg-panel" data-testid="the-read-prize">
      <p class="kick">The prize{win === 'tie' ? '' : ` · ${nm(win as Seat)}`}</p>
      <div class="voucher">
        <span class="seal" aria-hidden="true"></span>
        <p class="vn">{PRIZES[g.prize].name}</p>
        <p class="vt">{PRIZES[g.prize].text}</p>
      </div>
      <p class="mg-hint">{nameA} {g.scores.a} · {nameB} {g.scores.b}</p>
      <div class="mg-actions">
        <button class="primary mg-primary" type="button" data-testid="the-read-rematch" onclick={doRematch}>Rematch · fresh questions</button>
        <button class="ghost mg-ghost" type="button" data-testid="the-read-done" onclick={onclose}>Done</button>
      </div>
    </main>
  {/if}

  {#if askExit}
    <div class="leave" role="dialog" aria-modal="true" aria-labelledby="the-read-leave-title" data-testid="the-read-leave" use:dialogFocus={{ close: () => (askExit = false), initial: '[data-testid="the-read-stay"]' }}>
      <div class="leave-box">
        <p class="kick">Leave the game?</p>
        <h2 id="the-read-leave-title" class="leave-h">This game will be lost.</h2>
        <div class="leave-acts">
          <button class="primary mg-primary" type="button" data-testid="the-read-stay" onclick={() => (askExit = false)}>Keep playing</button>
          <button class="ghost mg-ghost" type="button" data-testid="the-read-leave-yes" onclick={onclose}>Leave</button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .read {
    --stock: color-mix(in srgb, var(--gold) 6%, var(--bg));
    --stock-2: color-mix(in srgb, var(--gold) 11%, var(--bg));
    --groove: color-mix(in srgb, var(--bg) 78%, transparent);
    --lip: color-mix(in srgb, var(--gold) 26%, transparent);
    --step: color-mix(in srgb, var(--bg) 82%, transparent);
    --edge-hot: color-mix(in srgb, var(--ember) 68%, transparent);
    gap: 10px;
  }
  .sr {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  .kick {
    margin: 0; font: 600 11px/1.3 var(--font-ui); letter-spacing: 0.12em;
    text-transform: uppercase; color: var(--ink-dim);
  }
  /* r28: the shell chrome joins the matte material — a carved back key with a
     serif chevron, and the meta line in the display voice instead of plain sans. */
  .exit {
    display: inline-flex; align-items: center; gap: 5px; padding: 0 14px 0 10px;
    border-radius: 12px; border: 1px solid color-mix(in srgb, var(--gold) 22%, transparent);
    background: var(--stock); color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip), 0 1px 0 var(--step);
  }
  .exit::before { content: '‹'; font: 700 20px/1 var(--font-display); color: var(--gold); margin-top: -2px; }
  .mg-meta {
    font: 500 13.5px/1.2 var(--font-display); font-style: italic;
    letter-spacing: 0.02em; text-transform: none; color: var(--ink-dim);
  }
  .scoreboard {
    display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px;
    width: 100%; max-width: 560px; margin: 0 auto;
  }
  .seat, .opt, .chip, .pz, .ar, .bs, .verdict, .hr {
    background: var(--stock);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip), 0 1px 0 var(--step);
  }
  .seat {
    display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
    min-width: 0; padding: 7px 12px; border-radius: 12px;
  }
  .seat .sn, .bs .sn {
    font: 600 11px/1.2 var(--font-ui); letter-spacing: 0.08em; text-transform: uppercase;
    color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .seat b { font: 700 21px/1 var(--font-display); color: var(--ink); font-variant-numeric: tabular-nums; }
  .seat.live { background: var(--stock-2); box-shadow: inset 0 0 0 1px var(--edge-hot), inset 0 1px 0 var(--lip), 0 1px 0 var(--step); }
  .seat.live .sn { color: var(--ember-soft); }
  .vs { font: 600 10px/1 var(--font-ui); letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .intro { gap: 10px; }
  .lead { margin: 0; font: 500 16px/1.35 var(--font-display); color: var(--ember-soft); max-width: 30ch; }
  .rules {
    margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; text-align: left;
    font-size: 14px; line-height: 1.4; color: var(--ink-dim); max-width: 40ch;
  }
  .rules b { color: var(--ink); font-weight: 650; }
  .hint { margin: 0; max-width: 38ch; font-size: 12.5px; line-height: 1.45; color: var(--ink-dim); }
  .record { margin: 0; font: 600 12px/1.3 var(--font-ui); letter-spacing: 0.04em; color: var(--gold); }
  .play { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 560px; margin: 0 auto; flex: 1; }
  .plate {
    padding: 14px 16px 16px; border-radius: 18px; background: var(--stock);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip), 0 2px 0 var(--step),
      0 12px 22px -14px var(--scrim);
  }
  .plate .q {
    margin: 6px 0 0; font: 600 clamp(20px, 3.4vmin, 25px)/1.25 var(--font-display);
    color: var(--ink); letter-spacing: -0.005em;
  }
  .opts { display: grid; gap: 8px; }
  .opt {
    display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 9px 14px 9px 11px;
    border: 0; border-radius: 14px; color: var(--ink); text-align: left; cursor: pointer;
    font: 500 16px/1.25 var(--font-ui);
    transition: transform 0.14s var(--spring), background 0.14s ease;
  }
  .opt:active { transform: translateY(1px); }
  .tag {
    display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 8px;
    font: 700 12px/1 var(--font-ui); color: var(--ember-soft); background: var(--stock-2);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip);
  }
  .ot { min-width: 0; overflow-wrap: break-word; }
  .opt.on {
    background: color-mix(in srgb, var(--ember) 18%, var(--bg));
    box-shadow: inset 0 0 0 1px var(--edge-hot), inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 30%, transparent),
      inset 0 2px 4px var(--groove);
  }
  .opt.on .tag { color: var(--bg); background: var(--ember-soft); box-shadow: none; }
  .chips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .chip {
    display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 56px;
    padding: 7px 4px; border: 0; border-radius: 12px; color: var(--ink); cursor: pointer;
  }
  .chip .cx { font: 700 18px/1 var(--font-display); color: var(--gold); }
  .chip .cp { font: 600 10px/1 var(--font-ui); letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-dim); }
  /* r28: the chosen chip is a matte struck coin, not a gradient glow. */
  .chip.on {
    background: var(--ember-soft);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ember) 55%, var(--bg)),
      inset 0 1px 0 color-mix(in srgb, var(--ink) 45%, transparent),
      inset 0 -2px 0 color-mix(in srgb, var(--ember) 45%, var(--bg)), 0 2px 0 var(--step);
  }
  .chip.on .cx, .chip.on .cp { color: var(--bg); }
  .chip.spent { opacity: 0.36; cursor: default; }
  .verdict { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 16px; border-radius: 14px; }
  .verdict.good {
    background: color-mix(in srgb, var(--ember) 20%, var(--bg));
    box-shadow: inset 0 0 0 1px var(--edge-hot), inset 0 1px 0 var(--lip), 0 1px 0 var(--step);
  }
  .vh { font: 700 19px/1.2 var(--font-display); color: var(--ink); }
  .vp { font: 700 24px/1 var(--font-display); color: var(--ember-soft); font-variant-numeric: tabular-nums; }
  .answers { display: grid; gap: 6px; }
  .ar { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 9px 14px; border-radius: 12px; }
  .al { font: 600 10.5px/1.2 var(--font-ui); letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .ar b { font: 500 15px/1.3 var(--font-ui); color: var(--ink); }
  .ar.truth b { color: var(--ember-soft); }
  .ar.miss b { color: var(--ink-dim); text-decoration: line-through; }
  .ask { margin: 0; text-align: center; font: 500 12.5px/1.4 var(--font-display); font-style: italic; color: var(--ink-dim); }
  /* r28: the heat summary carries its four reads — chip, hit or miss, and the points. */
  .hreads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; width: 100%; max-width: 320px; }
  .hr { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 10px; }
  .hr .hrc { font: 700 15px/1.1 var(--font-display); color: var(--ink-dim); }
  .hr .hrp { font: 600 10px/1.2 var(--font-ui); letter-spacing: 0.03em; color: var(--ink-dim); white-space: nowrap; }
  .hr.ok .hrc { color: var(--gold); }
  .hr.ok .hrp { color: var(--ember-soft); }
  .result { gap: 12px; }
  .winline { margin: 0; font: 700 clamp(26px, 5.6vmin, 36px)/1.1 var(--font-display); color: var(--ink); text-align: center; }
  .bigscore { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .bs { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 12px 8px; border-radius: 16px; }
  .bs b { font: 700 34px/1 var(--font-display); color: var(--ink); font-variant-numeric: tabular-nums; }
  .bs.win { background: color-mix(in srgb, var(--ember) 16%, var(--bg)); box-shadow: inset 0 0 0 1px var(--edge-hot), inset 0 1px 0 var(--lip), 0 1px 0 var(--step); }
  .bs.win .sn, .bs.win b { color: var(--ember-soft); }
  .tally { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 13px; line-height: 1.4; color: var(--ink-dim); }
  .prize { display: grid; gap: 8px; }
  .pz {
    display: flex; flex-direction: column; gap: 2px; padding: 11px 14px 11px 16px; border: 0; border-radius: 14px;
    color: var(--ink); text-align: left; cursor: pointer; font: 500 13px/1.35 var(--font-ui);
    box-shadow: inset 3px 0 0 color-mix(in srgb, var(--gold) 55%, transparent), inset 0 0 0 1px var(--groove),
      inset 0 1px 0 var(--lip), 0 1px 0 var(--step);
  }
  .pz b { font: 650 15px/1.2 var(--font-display); color: var(--ink); }
  .pz span { color: var(--ink-dim); }
  .result .mg-ghost { align-self: center; padding: 0 30px; }
  .voucher {
    width: 100%; max-width: 320px; padding: 22px 18px 20px; border-radius: 20px; text-align: center;
    background: var(--stock-2);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip), 0 2px 0 var(--step),
      0 16px 28px -18px var(--scrim);
  }
  .seal {
    display: grid; place-items: center; width: 44px; height: 44px; margin: 0 auto 10px; border-radius: 50%;
    background: radial-gradient(circle at 36% 28%, var(--ember-soft), var(--gold) 46%, color-mix(in srgb, var(--gold) 36%, var(--bg)) 86%);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ink) 40%, transparent), 0 2px 0 var(--step);
  }
  .seal::after { content: ''; width: 12px; height: 12px; transform: rotate(45deg); background: var(--bg); opacity: 0.55; }
  .vn { margin: 0; font: 700 22px/1.2 var(--font-display); color: var(--ink); }
  .vt { margin: 6px 0 0; font: 500 15px/1.4 var(--font-display); color: var(--ember-soft); }
  /* r28: leaving mid-game asks once, on a matte plate, instead of throwing the game away. */
  .leave {
    position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 20px;
    background: color-mix(in srgb, var(--bg) 84%, transparent);
  }
  .leave-box {
    display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; max-width: 320px;
    padding: 20px 18px; border-radius: 20px; text-align: center; background: var(--stock-2);
    box-shadow: inset 0 0 0 1px var(--groove), inset 0 1px 0 var(--lip), 0 2px 0 var(--step),
      0 18px 30px -18px var(--scrim);
  }
  .leave-h { margin: 0; font: 700 22px/1.2 var(--font-display); color: var(--ink); }
  .leave-acts { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 4px; }
  .leave-acts .mg-ghost { padding: 0 22px; }
  @media (hover: hover) {
    .opt:hover:not(.on) { background: var(--stock-2); }
    .pz:hover { background: var(--stock-2); }
    .chip:hover:not(.on):not(.spent) { background: var(--stock-2); }
  }
  @media (max-width: 340px) {
    .opt { font-size: 15px; gap: 9px; }
    .chip .cp { display: none; }
    .chip { min-height: 48px; }
  }
  @media (max-height: 660px) {
    .plate { padding: 10px 14px 12px; }
    .opt { min-height: 48px; }
    .chip { min-height: 48px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .opt { transition: none; }
    .opt:active { transform: none; }
  }
</style>
