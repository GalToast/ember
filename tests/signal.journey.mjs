/**
 * Signal — played against the built bundle. The rules live in tests/signal.test.mjs (32 assertions);
 * this proves the surface carries them: the veil hides A's dials, the reveal scores per dial, the gap is
 * named, and the exit works from a live stage.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const setDial = async (dial, value) => {
  await page.locator(`[data-testid="signal-dial-${dial}"] input[type="range"]`).fill(String(value));
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Signal', (await page.getByTestId('games-game-signal').count()) === 1);
await page.getByTestId('games-game-signal').click();
await page.getByTestId('signal').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('signal').getAttribute('data-phase')) === 'intro');
await page.getByTestId('signal-begin').click();
check('begin opens player one with a prompt', (await page.getByTestId('signal').getAttribute('data-phase')) === 'a' && ((await page.getByTestId('signal-prompt').textContent()) || '').length > 10);
check('player one is named', /player one/i.test((await page.getByTestId('signal-who').textContent()) || ''));
// the whole point of v2: the player is TOLD two dials and must infer the third
check('player one is given partial evidence', /told/i.test((await page.getByTestId('signal-evidence').textContent()) || ''));
check('and told which dial to infer', /infer heat|infer closeness/i.test((await page.getByTestId('signal-evidence').textContent()) || ''));

await setDial('heat', 8);
await setDial('pace', 2);
await setDial('closeness', 4);
check('the dial value is shown', (await page.getByTestId('signal-value-heat').textContent())?.trim() === '8');
await page.getByTestId('signal-commit').click();
check('committing hides the phone behind the veil', (await page.getByTestId('signal').getAttribute('data-phase')) === 'veil');

// THE ASSERTION THAT MATTERS: player one's dials are not on screen in the veil.
// The dial readouts only exist while a player is dialling, so the veil must carry none of them.
// (My first version of this ended in `|| true`, which asserts nothing — a test that cannot fail reads
// as coverage and is worse than no test.)
check('the veil renders no dial readouts', (await page.locator('[data-testid^="signal-value-"]').count()) === 0);
check('the veil renders no ranges to touch', (await page.locator('[data-testid^="signal-dial-"] input[type="range"]').count()) === 0);
check('the veil does not render the reveal', (await page.getByTestId('signal-reveal').count()) === 0);

await page.getByTestId('signal-pass').click();
check('player two gets their own turn', (await page.getByTestId('signal').getAttribute('data-phase')) === 'b' && /player two/i.test((await page.getByTestId('signal-who').textContent()) || ''));
check('player two starts from neutral dials', (await page.getByTestId('signal-value-pace').textContent())?.trim() === '3');

// one off on heat (7 vs 8 -> 2), two off on pace (4 vs 2 -> 0), exact closeness (4 -> 3)
await setDial('heat', 7);
await setDial('pace', 4);
await setDial('closeness', 4);
await page.getByTestId('signal-commit').click();
check('the reveal arrives', (await page.getByTestId('signal').getAttribute('data-phase')) === 'reveal');
// The rail (BLUEPRINT §2 + §3): the reveal speaks in language, not points. "2 / 3" is a score of the
// couple; "one step" is a fact about this dial. If a future edit puts the points back, these fail.
// The reveal speaks in WORDS per dial ("matched", "one step", "far apart") and scores against the prompt's
// TARGET, not against the other player. So the expectation is computed from the row itself — reads · you ·
// them — rather than from whatever the deck dealt.
{
  const rows = {};
  for (const d of ['heat', 'pace', 'closeness']) {
    const txt = ((await page.getByTestId(`signal-score-${d}`).textContent()) || '').trim();
    const nums = (txt.match(/\d+/g) || []).map(Number);
    // the row is "<dial> <reads> · <you> · <them> <word>": take what follows the LAST number
    const word = txt.split(/\d+/).pop().replace(/[·\s]+/g, ' ').trim();
    rows[d] = { target: nums[0], you: nums[1], them: nums[2], word };
  }
  const wordFor = (delta) => (delta === 0 ? 'matched' : delta === 1 ? 'one step' : 'far apart');
  for (const d of ['heat', 'pace', 'closeness']) {
    const delta = Math.abs(rows[d].target - rows[d].them);
    check(`${d} reads as "${wordFor(delta)}" against the target`, rows[d].word.includes(wordFor(delta)), rows[d]);
  }
  check('no point fractions anywhere in the reveal', !/\d\s*\/\s*3/.test((await page.getByTestId('signal-reveal').textContent()) || ''));
  // the dial the gap names is the one furthest from the target
  const deltas = {};
  for (const d of ['heat', 'pace', 'closeness']) deltas[d] = Math.abs(rows[d].target - rows[d].them);
  const worst = ['heat', 'pace', 'closeness'].reduce((a, b) => (deltas[b] > deltas[a] ? b : a), 'heat');
  const gapText = ((await page.getByTestId('signal-gap').textContent()) || '').trim();
  if (deltas[worst] === 0) {
    check('a perfect round has no gap line to make', gapText.length === 0, gapText);
  } else {
    check(`the gap names the dial furthest from the target (${worst})`, gapText.includes(worst), { gapText, deltas, worst });
  }
}

// ---- play to the end: the panel that used to print a 0-27 index -------------------------
// Nothing covered this surface before, which is exactly why a compatibility score survived there.
for (let r = 1; r < 4; r++) {
  await page.getByTestId('signal-next').click();
  for (const seat of [0, 1]) {
    if (seat === 1) await page.getByTestId('signal-pass').click();
    await setDial('heat', 8);
    await setDial('pace', 2);
    await setDial('closeness', 4);
    await page.getByTestId('signal-commit').click();
  }
}
await page.getByTestId('signal-next').click(); // the last reveal becomes the reading
check('four rounds reach the reading', (await page.getByTestId('signal').getAttribute('data-phase')) === 'end');
check('the reading names whether the goal was met', /read the evidence|not enough landed/i.test((await page.getByTestId('signal-outcome').textContent()) || ''), await page.getByTestId('signal-outcome').textContent());
const headline = ((await page.getByTestId('signal-headline').textContent()) || '').trim();
check('the headline is a named dial, not a score', /^(Aligned|Heat|Pace|Closeness)$/.test(headline), headline);
const countLine = ((await page.getByTestId('signal-count').textContent()) || '').trim();
check('the count reports readings, not an index', /^\d+ of \d+ readings matched$/.test(countLine), countLine);
const endText = (await page.locator('[data-testid="signal"]').textContent()) || '';
check('the reading never prints the maximum, 27', !/\b27\b/.test(endText), endText.slice(-160));
check('the reading carries no point fractions', !/\d\s*\/\s*3/.test(endText));
// the old scoreboard's testid must stay gone: if a future edit re-adds it, this fails
check('the scoreboard testid is absent', (await page.getByTestId('signal-total').count()) === 0);

// ---- replay: the end screen must lead somewhere, not dead-end ---------------------------
// Audit 2026-11-30: life-again was the only replay control any journey asserted; blind-draw-again,
// cascade-again and hot-cold-again had none. Signal's leg is added here (this lane owns the file).
await page.getByTestId('signal-again').click();
check('again starts a fresh game, not a stale reading', (await page.getByTestId('signal').getAttribute('data-phase')) === 'a');
check('again clears the old reading', (await page.getByTestId('signal-headline').count()) === 0);
check('again resets the count line', (await page.getByTestId('signal-count').count()) === 0);

// ---- the exit works from a live stage ------------------------------------------------
await page.getByTestId('signal-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'SIGNAL JOURNEY PASS' : 'SIGNAL JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
