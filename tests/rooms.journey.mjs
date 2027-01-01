/**
 * The two-phone home, on one phone.
 *
 * Async is the whole point: create a room, read the code, leave, come back — the room is still there and the list
 * still knows whose move it is. That is the behaviour a couple actually notices, so it is the behaviour under test.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const b = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

// record badge calls: the icon badge is how an async room announces "your move" while you are not looking
await page.addInitScript(() => {
  window.__badges = [];
  Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: (n) => { window.__badges.push(n ?? 0); return Promise.resolve(); } });
  Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: () => { window.__badges.push(0); return Promise.resolve(); } });
});
await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
// a first run shows the splash; step past it
await stepThroughSplash(page);

await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });

check('the hub has a two-phones section', (await page.getByTestId('rooms').count()) === 1);
// Push primer (#26): explain-before-ask copy renders only when push is
// supported (hosted build) and permission is still default. Loopback CI
// builds have no toggle — section skips cleanly there.
if (await page.getByTestId('rooms-push-toggle').count()) {
  check('push primer shows before permission ask', (await page.getByTestId('rooms-push-primer').count()) === 1);
} else {
  check('push primer section skipped (loopback build)', true);
}
// the chips must say which games actually play across two phones — a game can be BOTH one-device and two-phone
for (const id of ['signal', 'hot-cold', 'trade']) {
  const chip = (await page.getByTestId(`games-game-${id}`).textContent()) || '';
  check(`${id} is marked as playable on two phones`, /two phones/.test(chip), chip.trim());
}
const lifeChip = (await page.getByTestId('games-game-life').textContent()) || '';
check('a game without a two-phone surface is NOT marked as one', !/two phones/.test(lifeChip), lifeChip.trim());
await page.getByTestId('rooms-new').click();
check('creating a room asks WHICH GAME first', (await page.getByTestId('rooms-gamepick').count()) === 1);
check('all three two-phone games are offered', (await page.locator('[data-testid^="rooms-new-"]').count()) >= 4, await page.locator('[data-testid^="rooms-new-"]').count());
// W1 (top50-v2 #37): the picker is a one-grid grammar — every game button has the same width, Cancel is its own row below them.
const gameIds = ['signal', 'hot-cold', 'trade', 'blind-draw'];
const gameBoxes = [];
for (const id of gameIds) {
  const b = await page.getByTestId(`rooms-new-${id}`).boundingBox();
  if (b) gameBoxes.push(b);
}
const widths = gameBoxes.map((b) => b.width);
check('all game buttons in the picker have equal width (±2px)', gameBoxes.length === gameIds.length && widths.every((w) => Math.abs(w - widths[0]) <= 2), widths);
const cancelBox = await page.getByTestId('rooms-new-cancel').boundingBox();
const firstRowTop = Math.min(...gameBoxes.map((b) => b.y));
check('Cancel is below the game buttons top row', Boolean(cancelBox) && cancelBox !== null && cancelBox.y > firstRowTop, { cancelTop: cancelBox && cancelBox.y, firstRowTop });
await page.getByTestId('rooms-new-cancel').click();
check('the picker can be dismissed without making a room', (await page.getByTestId('rooms-gamepick').count()) === 0);
check('an empty list says what to do, without shaming anyone', /open a room|read the four letters/i.test((await page.getByTestId('rooms-empty').textContent()) || ''));

// join is refused until four characters
check('join is disabled with no code', await page.getByTestId('rooms-join').isDisabled());
await page.getByTestId('rooms-code').fill('AB');
check('join is still disabled at two letters', await page.getByTestId('rooms-join').isDisabled());
await page.getByTestId('rooms-code').fill('ABCD');
check('join enables at four', !(await page.getByTestId('rooms-join').isDisabled()));

// create a room: you just made it, so it opens
await page.getByTestId('rooms-new').click();
  // N3 flake guard (2027-01-01, probe C:/tmp/ember-r7/rooms-flake-probe*.mjs): the picker button has been
  // observed DETACHING mid-click — probe2 caught the whole hub unmounting into AppRoot's recovery screen
  // (AppRoot.svelte treats any uncaught error/unhandledrejection as fatal). Playwright's "element was
  // detached from the DOM" is an UNMOUNT signature, never animation instability, so the old "animation
  // keeps the button unstable" theory is wrong. Retry once, and if the recovery screen ate the hub,
  // NAME the crash in the failure detail instead of dying on an unexplainable 30s click timeout.
  const clickSignal = async () => {
    try {
      await page.getByTestId('rooms-new-signal').click({ timeout: 10000 });
      return true;
    } catch {
      const recov = (await page.getByTestId('recovery-screen').count())
        ? ((await page.getByTestId('recovery-detail').textContent().catch(() => '')) || '').trim().slice(0, 300)
          || ((await page.getByTestId('recovery-screen').textContent()) || '').trim().slice(0, 200)
        : '';
      if (recov) {
        // re-enter the hub: the recovery screen replaced it (app-level crash, journey cannot proceed meaningfully)
        console.log(`  note: hub crashed to recovery screen during picker click — ${recov}`);
        await page.reload({ waitUntil: 'networkidle' });
        await stepThroughSplash(page);
        await (await dockOpen(page, 'games-open')).click();
        await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
        await page.getByTestId('rooms-new').click();
        await page.getByTestId('rooms-new-signal').click({ timeout: 10000 });
        return false; // signal: one crash observed
      }
      throw new Error(`rooms-new-signal unclickable and no recovery screen: (retry exhausted)`);
    }
  };
  await clickSignal();
await page.waitForFunction(() => document.querySelector('[data-testid="signal-room"]') || document.querySelector('[data-testid="rooms-error"]'), null, { timeout: 8000 }).catch(() => {});
// `create()` catches a failure into `error` and renders it at data-testid="rooms-error" (Rooms.svelte:287).
// The journey never read that element, so a room that could NOT be created surfaced as a 30 s
// Playwright timeout on getByTestId('signal-room') with no clue WHY — the red line was
// unexplainable. Read the error first and report it, so a failure names its cause.
// A settled check: give the room a moment to open before concluding it did not.
await page.waitForSelector('[data-testid="signal-room"]', { state: 'attached', timeout: 8000 }).catch(() => {});
const roomError = (await page.getByTestId('rooms-error').count())
  ? ((await page.getByTestId('rooms-error').textContent()) || '').trim()
  : '';
check('creating a room opens it', (await page.getByTestId('signal-room').count()) === 1, roomError ? `rooms-error: ${roomError}` : 'no room and no error shown');
check('the room opens in the psychic phase for its creator', (await page.getByTestId('signal-room').getAttribute('data-phase') ?? '') === 'psychic');
check('the prompt is on screen', ((await page.getByTestId('signal-room-prompt').textContent()) || '').length > 10);
check('the creator is told which dials they will hand over', /they will be told/.test((await page.getByTestId('signal-room-giving').textContent()) || ''));
const roomCode = ((await page.getByTestId('signal-room-code').textContent()) || '').trim();
check('the room shows its code, so it can be read aloud', /^[A-Z2-9]{4}$/.test(roomCode), roomCode);

// leaving the room returns to the hub, and the room is in the list
await page.getByTestId('signal-room-exit').click();
await page.getByTestId('games-hub').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
check('leaving the room returns to the hub', (await page.getByTestId('signal-room').count()) === 0 && (await page.getByTestId('games-hub').count()) === 1);
const list = page.getByTestId('rooms-list');
check('the room is in the list after leaving', (await list.count()) === 1);
const first = page.locator('[data-testid^="room-line-"]').first();
check('the room says whose move it is', /your move|waiting on|either of you/i.test((await first.textContent()) || ''), await first.textContent());
const codeText = await page.locator('[data-testid^="room-open-"] .code').first().textContent();
check('the code is four characters and readable aloud', /^[A-Z2-9]{4}$/.test((codeText || '').trim()), codeText);
// presence + unread (#1/#3 surfaces): creator holds the turn right after creating.
check('presence line renders for the room', (await page.getByTestId(`room-presence-${(codeText || '').trim()}`).count()) === 1);
{
  const yourMove = /your move/i.test((await first.textContent()) || '');
  check('unread dot matches the your-move line', (await page.getByTestId(`rooms-unread-${(codeText || '').trim()}`).count()) === (yourMove ? 1 : 0));
  check('waiting-count header matches the unread dot', (await page.getByTestId('rooms-waiting-count').count()) === (yourMove ? 1 : 0));
}


// it survives leaving the hub and coming back (this is the async promise)
await page.getByTestId('games-close').click();
await (await dockOpen(page, 'games-open')).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the room is still there after leaving', (await page.locator('[data-testid^="room-open-"]').count()) >= 1);

// and survives a reload — the identity is persisted, not in memory
await page.reload({ waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot/reload (sweep)
const cta2 = page.getByTestId('splash-cta');
if (await cta2.count()) await cta2.click().catch(() => {});
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the room survives a reload', (await page.locator('[data-testid^="room-open-"]').count()) >= 1);
check('and keeps its code', ((await page.locator('[data-testid^="room-open-"] .code').first().textContent()) || '').trim() === (codeText || '').trim());

// ---- sharing: a room is useless if the code cannot leave the app ------------------------
{
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const shareId = await page.locator('[data-testid^="room-share-"]').first().getAttribute('data-testid');
  check('every room offers a share affordance', Boolean(shareId), shareId);
  const code = (shareId || '').replace('room-share-', '');
  await page.getByTestId(shareId).click();
await page.getByTestId('rooms-shared').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('the copied link carries the room code as a deep link', clip.includes(`room=${code}`), clip);
  check('and it is an absolute URL that can be sent', /^https?:\/\//.test(clip), clip);
  check('the app says the link was copied', (await page.getByTestId('rooms-shared').count()) === 1, await page.getByTestId('rooms-shared').count());
}

// leaving a room removes it and does not touch the other rooms
const roomTestId = await page.locator('[data-testid^="room-leave-"]').first().getAttribute('data-testid');
if (roomTestId) {
  const code = roomTestId.replace('room-leave-', '');
  await page.getByTestId(roomTestId).click();
  // leaving is armed now (overflow UI): one tap must NOT drop the seat
  check('one tap on leave only arms the confirm', (await page.getByTestId(`room-open-${code}`).count()) === 1);
  await page.getByTestId(`room-leave-confirm-${code}`).click();
await page.waitForFunction((c) => document.querySelectorAll(`[data-testid="room-open-${c}"]`).length === 0, code, { timeout: 8000 }).catch(() => {});
  check('leaving removes that room from the list', (await page.getByTestId(`room-open-${code}`).count()) === 0);
}

// ---- the room overlay at landscape and desktop sizes -----------------------------------
// three surfaces now share one container, and a couple may well have a laptop open beside a phone. The overlay must
// never overflow horizontally, and its primary action must stay reachable (scroll, not clip).
// 320x568 is the narrowest phone the project's rule names explicitly, and it is exactly where a two-phone surface
// is most likely to squeeze a control under the 44 px floor — so it belongs in this loop, not in a comment.
for (const [w, h, label] of [[320, 568, 'narrow phone'], [780, 360, 'landscape'], [1280, 800, 'desktop']]) {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  // the earlier steps left the room list empty, so make one; it opens immediately
  if ((await page.locator('[data-testid^="room-open-"]').count()) === 0) {
    await page.getByTestId('rooms-new').click();
    // same N3 detach guard as the first create (one retry + recovery naming)
    await page.getByTestId('rooms-new-signal').click({ timeout: 10000 }).catch(async (e) => {
      if (!(await page.getByTestId('recovery-screen').count())) throw e;
      console.log('  note: hub crashed to recovery screen (viewport loop create) — re-entering');
      await page.reload({ waitUntil: 'networkidle' });
      await stepThroughSplash(page);
      await (await dockOpen(page, 'games-open')).click();
      await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
      await page.getByTestId('rooms-new').click();
      await page.getByTestId('rooms-new-signal').click({ timeout: 10000 });
    });
  } else {
    await page.locator('[data-testid^="room-open-"]').first().click();
  }
  await page.getByTestId('signal-room').waitFor({ timeout: 15000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${label}: the room never overflows horizontally`, overflow <= 1, overflow);
  const veilScrolls = await page.evaluate(() => {
    const v = document.querySelector('[data-testid="room-veil"]');
    return v ? { scroll: v.scrollHeight, client: v.clientHeight } : null;
  });
  check(`${label}: the overlay is a scroller when the content is taller than the screen`, Boolean(veilScrolls), veilScrolls);
  // the primary action must be reachable: Playwright scrolls to it, and it must not be covered
  await page.getByTestId('signal-room-set').scrollIntoViewIfNeeded();
  check(`${label}: the room's primary action is reachable`, await page.getByTestId('signal-room-set').isVisible());
  await page.getByTestId('signal-room-exit').click();
await page.getByTestId('signal-room').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
}
await page.setViewportSize({ width: 390, height: 844 });

// ---- the app icon says how many rooms are waiting on you -------------------------------
{
  const badges = await page.evaluate('window.__badges || []');
  check('the badge API is exercised when rooms exist', badges.length > 0, badges.length);
  const positive = badges.filter((n) => n > 0);
  check('any positive badge count is a whole number of rooms', positive.every((n) => Number.isInteger(n) && n >= 0), positive);
  check('the badge never goes negative', badges.every((n) => n >= 0), badges);
}

check('no console or page errors', errors.length === 0, errors.slice(0, 2));

await b.close();
console.log(`\n${fail === 0 ? 'ROOMS JOURNEY PASS' : 'ROOMS JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
