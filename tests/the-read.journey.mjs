/**
 * The Read — played end to end on the built bundle: two heats, four chips, the pass-the-phone
 * veils, the Final Read (the trailer reads the leader for 50), the prize, a rematch that skips
 * the rules and never repeats a question, and the leave guard.
 * The rules live in tests/the-read.test.mjs.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { assertBase } from './lib/base-guard.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE);
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log(`  pageerror: ${e.message}`); });

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const phase = async () => await page.getByTestId('the-read').getAttribute('data-phase');
const txt = async (id) => ((await page.getByTestId(id).textContent()) || '').trim();
const optText = async (i) => ((await page.getByTestId(`the-read-opt-${i}`).textContent()) || '').trim();
const waitPhase = (p, timeout = 8000) =>
  page
    .waitForFunction((want) => document.querySelector('[data-testid="the-read"]')?.getAttribute('data-phase') === want, p, { timeout })
    .then(() => true)
    .catch(() => false);
const waitQCount = (want) =>
  page
    .waitForFunction(
      (text) => (document.querySelector('[data-testid="the-read-qcount"]')?.textContent || '').includes(text),
      want,
      { timeout: 4000 },
    )
    .then(() => true)
    .catch(() => false);
const activeTestId = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');

/** Answer the four subject questions; returns the question texts in the order shown. */
async function answerSubject(truths, kick, tag) {
  const qs = [];
  for (let i = 0; i < truths.length; i++) {
    const q = await txt('the-read-q');
    qs.push(q);
    check(`${tag} subject question ${i + 1} shows text and a count`, q.length > 8 && (await txt('the-read-qcount')).includes(`${kick}${i + 1} of 4`), `${q} / ${await txt('the-read-qcount')}`);
    const before = q;
    await page.getByTestId(`the-read-opt-${truths[i]}`).click();
    check(`${tag} q${i + 1} lock is enabled once an answer is picked`, !(await page.getByTestId('the-read-q-lock').isDisabled()));
    await page.getByTestId('the-read-q-lock').click();
    if (i === truths.length - 1) {
      check(`${tag} the 4th answer raises the reader veil`, (await phase()) === 'reader-veil' && (await page.getByTestId('the-read-q').count()) === 0, await phase());
    } else {
      // the next question paints: wait for the q text to leave the previous question
      await page
        .waitForFunction(
          (prev) => {
            const el = document.querySelector('[data-testid="the-read-q"]');
            return el && el.textContent.trim().length > 8 && el.textContent.trim() !== prev;
          },
          before,
          { timeout: 4000 },
        )
        .catch(() => {});
      check(`${tag} the subject walks to question ${i + 2}`, (await phase()) === 'subject' && (await txt('the-read-q')) !== before, `${await txt('the-read-q')}`);
    }
  }
  return qs;
}

/** One read: pick an option and a chip, lock, assert the verdict. */
async function doRead({ pick, truthIdx, chip, correct, points, tag }) {
  const labels = [await optText(0), await optText(1), await optText(2), await optText(3)];
  await page.getByTestId(`the-read-opt-${pick}`).click();
  await page.getByTestId(`the-read-chip-${chip}`).click();
  check(`${tag}: the read lock is enabled once chip and pick are set`, !(await page.getByTestId('the-read-read-lock').isDisabled()));
  await page.getByTestId('the-read-read-lock').click();
  await waitPhase('reveal');
  const verdict = await txt('the-read-verdict');
  check(`${tag}: verdict names the outcome in words`, correct ? /read it/i.test(verdict) : /not this time/i.test(verdict), verdict);
  check(`${tag}: verdict pays ${correct ? `+${points}` : '+0'}`, verdict.includes(correct ? `+${points}` : '+0'), verdict);
  const truthLabel = (await page.getByTestId('the-read-truth').locator('b').textContent()) || '';
  check(`${tag}: the truth reveals the right answer`, truthLabel.trim().length > 0 && labels[truthIdx].includes(truthLabel.trim()), `${truthLabel} vs ${labels[truthIdx]}`);
  const pickLabel = (await page.getByTestId('the-read-pick').locator('b').textContent()) || '';
  check(`${tag}: the read shows the guess that was made`, pickLabel.trim().length > 0 && labels[pick].includes(pickLabel.trim()), `${pickLabel} vs ${labels[pick]}`);
  check(`${tag}: the reveal invites the question why`, /Ask Player (one|two) why\./.test(await txt('the-read-announce') + (await page.getByTestId('the-read').textContent() || '')), await txt('the-read-announce'));
  const nextLabel = await txt('the-read-next');
  check(`${tag}: the next label fits the position in the heat`, /heat result/i.test(nextLabel) === (tag.includes('q4')), nextLabel);
}

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists The Read as a real entry', (await page.getByTestId('games-game-the-read').count()) === 1);
await page.getByTestId('games-game-the-read').click();
await page.getByTestId('the-read').waitFor({ timeout: 15000 });
await page.waitForTimeout(150);

// ---- intro ---------------------------------------------------------------------------------
check('The Read opens on its intro', (await phase()) === 'intro');
check('the intro states the stakes', /Read|read/.test(await txt('the-read-intro')));
check('the intro carries the one-time coach line', (await page.getByTestId('coach-line-the-read').count()) === 1);
check('the intro meta names two players on one phone', /two players/i.test(await txt('the-read-meta')), await txt('the-read-meta'));
const introText = await txt('the-read-intro');
check('the intro explains the Final Read and its 50', /Final Read/i.test(introText) && /50/.test(introText));
check('the intro says the trailer reads the leader', /behind reads/i.test(introText));

// ---- heat 1: Player one answers in private --------------------------------------------------
await page.getByTestId('the-read-begin').click();
check('Begin raises the subject veil', (await phase()) === 'subject-veil');
await page.waitForTimeout(80);
check('focus lands on the veil button', (await activeTestId()) === 'the-read-veil-ready', await activeTestId());
check('the veil passes the phone to Player one and tells Player two to look away', /Pass to Player one/i.test(await txt('the-read-veil')) && /Player two, look away/i.test(await txt('the-read-veil')));
check('the veil asks for the answer in private, in the holder\'s own voice', /Answer 4 questions about yourself in private/i.test(await txt('the-read-veil')), await txt('the-read-veil'));
check('nothing of the question shows behind the veil', (await page.getByTestId('the-read-q').count()) === 0 && (await page.getByTestId('the-read-opt-0').count()) === 0);
check('the live region tells a screen reader the same thing', /Pass the phone to Player one/i.test(await txt('the-read-announce')), await txt('the-read-announce'));

await page.getByTestId('the-read-veil-ready').click();
check('lifting the veil lands on question 1', (await phase()) === 'subject' && (await txt('the-read-qcount')).includes('question 1 of 4'));
check('the scoreboard starts at 0 to 0', (await txt('the-read-score-a')) === '0' && (await txt('the-read-score-b')) === '0');
check('the lock is disabled before an answer is picked', await page.getByTestId('the-read-q-lock').isDisabled());
check('the play screen does not carry the app-level .stage class', (await page.locator('[data-testid="the-read"] .stage').count()) === 0);

const truthsA = [1, 2, 0, 3];
const qsA = await answerSubject(truthsA, 'Player one answers · question ', 'heat 1');
check('the reader veil names Player two and hides the questions', /Pass to Player two/i.test(await txt('the-read-veil')) && /Player one, look away/i.test(await txt('the-read-veil')) && (await page.getByTestId('the-read-q').count()) === 0);
check('the meta on the reader veil shows the heat, not a stale question count', (await txt('the-read-meta')) === 'heat 1 of 2', await txt('the-read-meta'));

// ---- heat 1: Player two reads ---------------------------------------------------------------
await page.getByTestId('the-read-veil-ready').click();
check('the reader starts at question 1 with all four chips', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 1 of 4') && (await txt('the-read-q')) === qsA[0], `${await txt('the-read-q')} vs ${qsA[0]}`);
check('the reader sees the same question the subject answered', (await txt('the-read-q')) === qsA[0]);
check('the read lock is disabled with nothing chosen', await page.getByTestId('the-read-read-lock').isDisabled());
check('the meta tracks the heat and question', /heat 1 of 2 · question 1 of 4/i.test(await txt('the-read-meta')), await txt('the-read-meta'));

await doRead({ pick: 1, truthIdx: 1, chip: 4, correct: true, points: 40, tag: 'q1 ×4 right' });
check('the scoreboard credits the reader (Player two +40)', (await txt('the-read-score-b')) === '40' && (await txt('the-read-score-a')) === '0');
await page.getByTestId('the-read-next').click();
check('next walks to question 2', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 2 of 4'));
check('the ×4 chip is spent and cannot be chosen again', await page.getByTestId('the-read-chip-4').isDisabled());
check('the read lock is disabled again on the next question', await page.getByTestId('the-read-read-lock').isDisabled());

await doRead({ pick: 0, truthIdx: 2, chip: 2, correct: false, points: 0, tag: 'q2 ×2 wrong' });
check('a wrong read adds nothing (Player two stays 40)', (await txt('the-read-score-b')) === '40');
await page.getByTestId('the-read-next').click();
check('next walks to question 3', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 3 of 4'));

await doRead({ pick: 0, truthIdx: 0, chip: 3, correct: true, points: 30, tag: 'q3 ×3 right' });
check('the scoreboard credits +30 (Player two 70)', (await txt('the-read-score-b')) === '70');
await page.getByTestId('the-read-next').click();
check('next walks to question 4', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 4 of 4'));

await doRead({ pick: 3, truthIdx: 3, chip: 1, correct: true, points: 10, tag: 'q4 ×1 right' });
check('the scoreboard credits +10 (Player two 80)', (await txt('the-read-score-b')) === '80');
await page.getByTestId('the-read-next').click();
check('after question 4 the heat summary shows', (await phase()) === 'heat-end');
check('the heat summary names the reader, the count and the points', /Player two read Player one/i.test(await txt('the-read-heat-end')) && /3 of 4 right · 80 points/.test(await txt('the-read-heat-end')), await txt('the-read-heat-end'));
const heatCard = await txt('the-read-heat-card');
check('the heat summary card lists all four reads (chips, hits and points)', /×4/.test(heatCard) && /✓ \+40/.test(heatCard) && /×2/.test(heatCard) && /✗ \+0/.test(heatCard) && /×3/.test(heatCard) && /✓ \+30/.test(heatCard) && /×1/.test(heatCard), heatCard);
await page.getByTestId('the-read-heat-next').click();
check('the heat summary passes to heat 2 behind a new veil', (await phase()) === 'subject-veil' && /Pass to Player two/i.test(await txt('the-read-veil')));

// ---- heat 2: roles swap -----------------------------------------------------------------------
await page.getByTestId('the-read-veil-ready').click();
check('heat 2 starts a clean answer sheet at question 1', (await phase()) === 'subject' && (await txt('the-read-qcount')).includes('question 1 of 4') && (await txt('the-read-q')) !== qsA[0]);
const truthsB = [0, 0, 0, 0];
const qsB = await answerSubject(truthsB, 'Player two answers · question ', 'heat 2');
check('no question repeats inside the game', qsB.every((q) => !qsA.includes(q)), { qsA, qsB });
await page.getByTestId('the-read-veil-ready').click();
check('heat 2 hands the read to Player one', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 1 of 4') && (await txt('the-read-q')) === qsB[0]);

await doRead({ pick: 0, truthIdx: 0, chip: 4, correct: true, points: 40, tag: 'h2 q1 ×4 right' });
await page.getByTestId('the-read-next').click();
check('heat 2 q2 is showing', (await phase()) === 'reader' && (await txt('the-read-qcount')).includes('question 2 of 4'));
check('heat 2 starts with a fresh chip set (×4 spent, ×1..×3 live)', (await page.getByTestId('the-read-chip-4').isDisabled()) && !(await page.getByTestId('the-read-chip-1').isDisabled()));
await doRead({ pick: 0, truthIdx: 0, chip: 3, correct: true, points: 30, tag: 'h2 q2 ×3 right' });
await page.getByTestId('the-read-next').click();
await doRead({ pick: 0, truthIdx: 0, chip: 2, correct: true, points: 20, tag: 'h2 q3 ×2 right' });
await page.getByTestId('the-read-next').click();
await doRead({ pick: 0, truthIdx: 0, chip: 1, correct: true, points: 10, tag: 'h2 q4 ×1 right' });
check('Player one banks 100 across heat 2', (await txt('the-read-score-a')) === '100');
await page.getByTestId('the-read-next').click();
check('heat 2 summary shows a perfect read', /Player one read Player two/i.test(await txt('the-read-heat-end')) && /4 of 4 right · 100 points/.test(await txt('the-read-heat-end')));
await page.getByTestId('the-read-heat-next').click();
check('the heat summary leads into the Final Read veil', (await phase()) === 'us-subject-veil' && /Final Read/i.test(await txt('the-read-veil')));
check('the Final Read veil passes the phone to the leader (Player one, 100 to 80)', /Pass to Player one/i.test(await txt('the-read-veil')) && /Player two, look away/i.test(await txt('the-read-veil')) && /worth 50/i.test(await txt('the-read-veil')), await txt('the-read-veil'));

// ---- the Final Read: leader answers, trailer reads --------------------------------------------
await page.getByTestId('the-read-veil-ready').click();
check('the Final Read starts with the leader answering', (await phase()) === 'us-subject' && (await page.getByTestId('the-read-q').count()) === 1);
check('the Final Read has no chips', (await page.getByTestId('the-read-chip-1').count()) === 0);
check('a final read lock is disabled before an answer is picked', await page.getByTestId('the-read-q-lock').isDisabled());
await page.getByTestId('the-read-opt-2').click();
await page.getByTestId('the-read-q-lock').click();
check('the leader answering veils to the trailer', (await phase()) === 'us-reader-veil' && (await page.getByTestId('the-read-q').count()) === 0);
check('the reader veil names the trailer and the stakes', /Pass to Player two/i.test(await txt('the-read-veil')) && /Player one, look away/i.test(await txt('the-read-veil')) && /Right: you take 50\. Wrong: they take 50\./.test(await txt('the-read-veil')), await txt('the-read-veil'));
await page.getByTestId('the-read-veil-ready').click();
check('the trailer lands on the same question', (await phase()) === 'us-reader' && (await txt('the-read-q')).length > 8);
check('the final read lock is disabled before a pick', await page.getByTestId('the-read-read-lock').isDisabled());
await page.getByTestId('the-read-opt-2').click();
check('the final read lock enables once a pick is made', !(await page.getByTestId('the-read-read-lock').isDisabled()));
await page.getByTestId('the-read-read-lock').click();
check('a right final read names the reader and pays 50', (await phase()) === 'us-reveal' && /Player two read it\./i.test(await txt('the-read-us-result')) && /\+50/.test(await txt('the-read-us-result')), await txt('the-read-us-result'));
check('the right final read pays the trailer +50: Player one 100, Player two 130', (await txt('the-read-score-a')) === '100' && (await txt('the-read-score-b')) === '130', `${await txt('the-read-score-a')} / ${await txt('the-read-score-b')}`);
check('the final reveal shows both answers', (await txt('the-read-us-truth')).includes('Player one picked') && (await txt('the-read-us-pick')).includes('Player two guessed'));
check('the final reveal says who took the 50 and invites the why', /\+\d+ to Player two\. Ask Player one why\./.test((await page.getByTestId('the-read').textContent()) || ''));
await page.getByTestId('the-read-us-next').click();

// ---- result, record, prize, rematch ---------------------------------------------------------
check('the result screen shows', (await phase()) === 'result');
check('the winner is named with both totals', /Player two takes the night/i.test(await txt('the-read-winner')) && (await txt('the-read-final-a')) === '100' && (await txt('the-read-final-b')) === '130', `${await txt('the-read-winner')} / ${await txt('the-read-final-a')} / ${await txt('the-read-final-b')}`);
const tally = await txt('the-read-result');
check('the tally breaks down both heats and the Final Read', /Player two read Player one 3 of 4 · 80 pts/.test(tally) && /Player one read Player two 4 of 4 · 100 pts/.test(tally) && /Final Read: Player two read Player one · \+50 to Player two/.test(tally), tally);
const record1 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember:the-read:record:v1') || 'null'));
check('the record persists played / best / bestRead', !!record1 && record1.played === 1 && record1.best === 130 && record1.bestRead === 4, record1);
check('the result offers three prizes', (await page.locator('[data-testid^="the-read-prize-"]').count()) === 3);

await page.getByTestId('the-read-prize-1').click();
check('picking a prize opens the prize screen', (await phase()) === 'prize' && /The prize · Player two/i.test(await txt('the-read-prize')), await txt('the-read-prize'));
check('the prize names its reward', (await page.getByTestId('the-read-prize').locator('.vn').textContent() || '').trim().length > 3);

await page.getByTestId('the-read-rematch').click();
check('rematch skips the rules intro and drops straight onto the first veil', (await phase()) === 'subject-veil' && /Pass to Player one/i.test(await txt('the-read-veil')), await phase());
const record2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ember:the-read:record:v1') || 'null'));
check('the record survives the rematch', !!record2 && record2.played === 1 && record2.best === 130, record2);
await page.getByTestId('the-read-veil-ready').click();
const freshQ = await txt('the-read-q');
check('a rematch deals a question that was not in the last game', freshQ.length > 8 && !qsA.includes(freshQ) && !qsB.includes(freshQ), freshQ);

// ---- exit: mid-game asks first; leave really leaves -------------------------------------------
await page.getByTestId('the-read-exit').click();
await page.getByTestId('the-read-leave').waitFor({ timeout: 4000 });
check('leaving mid-game asks before throwing the game away', /This game will be lost/i.test(await txt('the-read-leave')));
check('the leave guard keeps the game mounted and focuses Keep playing', (await phase()) === 'subject' && (await activeTestId()) === 'the-read-stay', await activeTestId());
await page.getByTestId('the-read-stay').click();
check('Keep playing closes the guard and returns to the question', (await page.getByTestId('the-read-leave').count()) === 0 && (await phase()) === 'subject');
await page.getByTestId('the-read-exit').click();
await page.getByTestId('the-read-leave').waitFor({ timeout: 4000 });
await page.getByTestId('the-read-leave-yes').click();
await page.getByTestId('games-hub').waitFor({ timeout: 8000 });
check('Leave returns to the hub', (await page.getByTestId('the-read').count()) === 0 && (await page.getByTestId('games-game-the-read').count()) === 1);
check('no page errors during the run', errors.length === 0, errors[0] || '');

console.log(`\n${fail === 0 ? 'THE-READ JOURNEY PASS' : 'THE-READ JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
await b.close();
process.exit(fail ? 1 : 0);
