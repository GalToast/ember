/**
 * Signal — played against the built bundle. The rules live in tests/signal.test.mjs (32 assertions);
 * this proves the surface carries them: the veil hides A's dials, the reveal scores per dial, the gap is
 * named, and the exit works from a live stage.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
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
await stepThroughSplash(page); // splash-first boot
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Signal', (await page.getByTestId('games-game-signal').count()) === 1);
await page.getByTestId('games-game-signal').click();
await page.getByTestId('signal').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('signal').getAttribute('data-phase')) === 'intro');
await page.getByTestId('signal-begin').click();
check('begin opens a PSYCHIC turn, not a shared draft', (await page.getByTestId('signal').getAttribute('data-phase')) === 'psychic');
check('the psychic is named', /player (one|two) means/i.test((await page.getByTestId('signal-who').textContent()) || ''), await page.getByTestId('signal-who').textContent());
check('the psychic is shown the prompt', ((await page.getByTestId('signal-prompt').textContent()) || '').length > 10);

// set a meaning and commit it
await setDial('heat', 8);
await setDial('pace', 2);
await setDial('closeness', 4);
await page.getByTestId('signal-commit-psychic').click();
check('committing a meaning hands over behind a veil', (await page.getByTestId('signal').getAttribute('data-phase')) === 'veil');
check('the veil shows no dials', (await page.locator('[data-testid^="signal-dial-"]').count()) === 0);
const savedDraft = await page.evaluate(() => JSON.parse(localStorage.getItem('ember:signal:run') || '{}')?.g?.draft);
// fix300 #22 widened closeness to 1..7, so the neutral mid is 4 (was 3 at 1..5).
// heat mid(1,10)=6 (Math.round(5.5)), pace mid(1,5)=3 — neutralReadings() is the source of truth.
check('the saved draft behind the veil is neutral, not the meaning',
  savedDraft && savedDraft.heat === 6 && savedDraft.pace === 3 && savedDraft.closeness === 4, savedDraft);

await page.getByTestId('signal-pass').click();
check('the guesser takes over', (await page.getByTestId('signal').getAttribute('data-phase')) === 'guess');
check('the guesser is named as the reader', /reads/i.test((await page.getByTestId('signal-who').textContent()) || ''));

// the evidence: two dials are GIVEN as fixed, the rest are sliders
const evidence = ((await page.getByTestId('signal-evidence').textContent()) || '').toLowerCase();
check('the guesser is shown which dials were given', /you/.test(evidence) && evidence.length > 10, evidence);
const givens = await page.locator('[data-testid^="signal-given-"]').count();
const sliders = await page.locator('[data-testid^="signal-dial-"] input[type="range"]').count();
check('two dials are given and one must be read', givens === 2 && sliders === 1, { givens, sliders });
check('the given dials show the psychic values', /heat\s*8/.test(evidence) && /pace\s*2/.test(evidence), evidence);

// read it wrong on purpose, then commit
const hiddenDial = await page.locator('[data-testid^="signal-dial-"] .name').first().textContent();
await page.locator('[data-testid^="signal-dial-"] input[type="range"]').first().fill('1');
await page.getByTestId('signal-commit-guess').click();
check('committing the reading reveals', (await page.getByTestId('signal').getAttribute('data-phase')) === 'reveal');
check('the reveal shows meant · read per dial', (await page.locator('[data-testid^="signal-pair-"]').count()) === 3);
check('told dials reveal as meant · same, not a neutral nobody read',
  ((await page.getByTestId('signal-pair-heat').textContent()) || '').includes('8 · 8')
  && ((await page.getByTestId('signal-pair-pace').textContent()) || '').includes('2 · 2'));
check('the given dials are marked as shown, not scored', /shown/.test((await page.getByTestId('signal-reveal').textContent()) || ''));
check('no point fractions anywhere in the reveal', !/\d\s*\/\s*3/.test((await page.getByTestId('signal-reveal').textContent()) || ''));
check('the reveal names the widest gap', /widest gap was/.test((await page.getByTestId('signal-gap').textContent()) || ''), await page.getByTestId('signal-gap').textContent());

// ---- the exit works from a live stage ------------------------------------------------
await page.getByTestId('signal-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`
${fail === 0 ? 'SIGNAL JOURNEY PASS' : 'SIGNAL JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
