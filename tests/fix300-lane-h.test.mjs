/**
 * fix300 lane H regressions — UI/a11y bugs #51-60
 * (ember-100-more-more-bugs-20261230.md).
 * Pure logic (announcer text, dialog inert exemptions) is exercised for
 * real; component-only behavior is pinned by source contract (the journey
 * suites cover rendered behavior: stage-peek, dialog-focus, a11y, browse,
 * shoot).
 * Run: node --experimental-strip-types --no-warnings tests/fix300-lane-h.test.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardAnnounceText } from '../src/lib/card-announce.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

// #59 announcer: consecutive same type/heat must differ (turn alternates),
// soften/back-up are announced, ice reads as warm-up.
{
  const a = cardAnnounceText({ type: 'dare', level: 3 }, false, false, 'a', { a: 'Fred', b: 'Christen' });
  const b = cardAnnounceText({ type: 'dare', level: 3 }, false, false, 'b', { a: 'Fred', b: 'Christen' });
  ok('#59 same kind/heat, alternating turn -> different announcement', a !== b, `${a} | ${b}`);
  ok('#59 turn named', /Fred’s turn/.test(a) && /Christen’s turn/.test(b));
  const soft = cardAnnounceText({ type: 'dare', level: 3 }, true, false, 'a', { a: '', b: '' });
  ok('#59 soften announced', /^Softer\./.test(soft) && /Your turn/.test(soft), soft);
  const back = cardAnnounceText({ type: 'dare', level: 3 }, false, true, 'b', { a: '', b: '' });
  ok('#59 back-up announced, not a fresh deal', /^Full card\./.test(back) && /Their turn/.test(back), back);
  ok('#59 ice = warm-up', /warm-up card/.test(cardAnnounceText({ type: 'ice', level: 1 }, false, false, 'a', { a: '', b: '' })));
  const app = src('src/App.svelte');
  ok('#59 region cleared then re-set (identical text re-announces)',
    /cardAnnounce = '';\s*\n\s*setTimeout/.test(app));
  ok('#59 announce effect tracks soft + turn', /cardAnnounceText\(c, soft, backUp, night\.turn, names\)/.test(app));
}

// #53 dialog inert exemptions: scrim/toast opt out via data-dialog-exempt,
// non-interactive live regions stay live, everything else inerts.
{
  const focus = src('src/lib/app-focus.ts');
  ok('#53 exempt siblings stay live', /const staysLive = sib\.hasAttribute\('data-dialog-exempt'\)/.test(focus));
  ok('#53 non-interactive live regions stay live',
    /sib\.matches\('\[aria-live\],\[role=status\],\[role=alert\]'\) && !sib\.querySelector\(FOCUSABLE\)/.test(focus));
  ok('#53 applyInert consults staysLive', /!staysLive\)/.test(focus));
  ok('#53 dock scrim is exempt', /class="sheet-scrim" data-dialog-exempt/.test(src('src/App.svelte')));
  ok('#53 SW toast is exempt', /data-dialog-exempt/.test(src('src/lib/sw-update-prompt.ts')));
}

// #51 card taps/swipes must not toggle stage chrome.
{
  const peek = src('src/lib/engine/stage-peek.svelte.ts');
  ok('#51 peek ignores card + controls + dialogs',
    /closest\('[^']*\.card[^']*button[^']*\[role=dialog\]/.test(peek));
}

// #52 hidden chrome inert + visible whisper exit outside the topbar.
{
  const app = src('src/App.svelte');
  ok('#52 chromeHidden = stage mode without peek', /const chromeHidden = \$derived\(stagePeek\.stageMode && !stagePeek\.chromePeek\)/.test(app));
  ok('#52 topbar inert while chrome hidden', /class="topbar" inert=\{chromeHidden\}/.test(app));
  ok('#52 dock inert while chrome hidden', /data-testid="dock" inert=\{chromeHidden\}/.test(app));
  ok('#52 whisper exit outside chrome, visible opacity',
    /class="icon-btn stage-exit"/.test(app) && /\.stage-exit \{[^}]*opacity: 0\.35/.test(app));
  ok('#52 old 0.22-inside-opacity-0 whisper gone', !/\.topbar \.icon-btn\[aria-label="Fullscreen"\] \{ pointer-events: auto; opacity: 0\.22/.test(app));
}

// #54 speak panel touch-scrolls.
{
  const ct = src('src/components/CardText.svelte');
  const speakBlock = ct.match(/\.speak \{([\s\S]*?)\n  \}/)?.[1] ?? '';
  ok('#54 .speak has touch-action pan-y', /touch-action: pan-y/.test(speakBlock));
}

// #55 SeedSetup chips outside any label (no keyboard pop per chip tap).
{
  const seed = src('src/components/SeedSetup.svelte');
  const chipAt = seed.indexOf('tag-chip');
  const labels = [...seed.matchAll(/<label[\s>]/g)].map((m) => m.index);
  const labelEnds = [...seed.matchAll(/<\/label>/g)].map((m) => m.index);
  const chipInLabel = labels.some((start, i) => chipAt > start && chipAt < (labelEnds[i] ?? Infinity));
  ok('#55 boundary chips not inside a <label>', !chipInLabel);
  ok('#55 chips grouped + labelled', /role="group" aria-labelledby="seed-boundary-label"/.test(seed));
  ok('#55 boundary input still labelled', /<label class="field">[\s\S]*?data-testid="seed-boundary"/.test(seed));
}

// #56 Browse nav does not steal focus.
{
  const browse = src('src/components/Browse.svelte');
  const nav = browse.match(/function announceNav[\s\S]*?\n  \}/)?.[0] ?? '';
  ok('#56 announceNav announces without focusing the card', /announcement =/.test(nav) && !/\.focus\(\)/.test(nav));
}

// #57 Shoot focus handoff + landscape arena.
{
  const shoot = src('src/components/Shoot.svelte');
  ok('#57 focused target hands focus to next target/continue/exit',
    /hadFocus/.test(shoot) && /querySelector<HTMLElement>\('\[data-testid="shoot-target"\]'\)/.test(shoot) && /querySelector<HTMLElement>\('\[data-testid="continue-btn"\]'\)/.test(shoot));
  ok('#57 landscape arena goes wide, not 100dvh-224 square',
    /@media \(orientation:landscape\) and \(max-height:500px\)\{[\s\S]*?\.shoot-arena\{width:min\(94vw,760px\);height:calc\(100dvh - 108px\)/.test(shoot));
}

// #58 AgeGate initial focus = title; declined/reanswer land focus.
{
  const age = src('src/components/AgeGate.svelte');
  ok('#58 initial focus is the title, not confirm', /initial: '#age-title'/.test(age) && /<h1 id="age-title"[^>]*tabindex="-1"/.test(age));
  ok('#58 decline focuses the declined message', /declinedEl\?\.focus/.test(age));
  ok('#58 re-answer focuses title (stray Enter cannot confirm)', /titleEl\?\.focus/.test(age));
  ok('#58 dialogFocus accepts tabindex=-1 initial', /initial\.tabIndex === -1/.test(src('src/lib/app-focus.ts')));
}

// #60 every screen has an h1; heading focus retries when lazy chunk lands.
{
  const app = src('src/App.svelte');
  ok('#60 heading focus re-runs when lazy screen mounts', /void lazyComp\[screen as LazyKey\];/.test(app));
  ok('#60 heading focus yields to AgeGate trap', /if \(!ageOk\) return;/.test(app));
  ok('#60 play has h1', /<h1 class="sr-only">Card<\/h1>/.test(app));
  ok('#60 handoff has h1', /<h1 class="display">Pass the phone\.<\/h1>/.test(app));
  for (const [file, label] of [
    ['src/components/Browse.svelte', 'browse'],
    ['src/components/CustomDeck.svelte', 'custom'],
    ['src/components/PrivateCard.svelte', 'private'],
    ['src/components/Wheel.svelte', 'wheel'],
    ['src/components/Shoot.svelte', 'shoot'],
    ['src/components/Closer.svelte', 'closer'],
  ]) {
    ok(`#60 ${label} has an h1`, /<h1[\s>]/.test(src(file)));
  }
  ok('#60 closer non-intro stages have h1', /\{#if stage !== 'intro'\}<h1 class="sr-only">\{def\.name\}<\/h1>\{\/if\}/.test(src('src/components/Closer.svelte')));
}

console.log(fails.length ? `\nFIX300-LANE-H FAIL (${fails.length}): ${fails.join('; ')}` : `\nFIX300-LANE-H PASS (${pass})`);
process.exit(fails.length ? 1 : 0);
