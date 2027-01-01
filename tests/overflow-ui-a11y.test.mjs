/**
 * Overflow UI/a11y regressions (third 100-bug audit overflow + earlier
 * Signal/Cascade/Blind end-screen items). Source-contract checks following
 * tests/icon-button-names.test.mjs, plus a unit check on Signal waitingLine.
 * Run: node --experimental-strip-types --no-warnings tests/overflow-ui-a11y.test.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { project, waitingLine } from '../src/lib/net/games/signal-room.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const src = (p) => readFileSync(join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const app = src('src/App.svelte');
// topbar economy SR-readable: role on token chips + skips, mute action label
ok('token chips carry role=img so their aria-label is read', /class="tk \{who\}"[^>]*role="img"/.test(app));
ok('skips carry role=img + spoken count', /class="skips"[^>]*role="img" aria-label="Skips: \{skips\} of 6 left"/.test(app));
ok('mute label is the action, not the opposite state', app.includes("aria-label={isMuted() ? 'Unmute sound and vibration' : 'Mute sound and vibration'}") && !app.includes("'Sound on' : 'Sound off'"));
// arrow keys do not hijack focused controls
ok('arrow handler yields to focused controls', app.includes("closest('input, textarea, select, button, a, [role=\"slider\"], [tabindex]')"));

// Cascade/Trade: no focus-dropping disabled, no anonymous move buttons
const cascade = src('src/components/minigames/Cascade.svelte');
ok('cascade opts use aria-disabled (focus survives tap)', cascade.includes('aria-disabled={run.taps[who] !== null}') && !/[^a-z-]disabled=\{run\.taps/.test(cascade));
ok('cascade thread is a real meter', cascade.includes('role="meter" aria-label="Threads left"'));
const trade = src('src/components/minigames/Trade.svelte');
ok('trade move buttons name their prompt', trade.includes('aria-label={`Move up: ${PROMPTS_BY_ID[id].text}') && !trade.includes('aria-label="move up"'));
ok('trade move buttons use aria-disabled', trade.includes('aria-disabled={i === 0}') && !/data-testid="trade-up-\{id\}" disabled/.test(trade));
const tradeRoom = src('src/components/TradeRoom.svelte');
ok('trade-room move buttons name their prompt + aria-disabled',
  tradeRoom.includes('aria-label={`Move up: ${textFor(id)}') && tradeRoom.includes('aria-disabled={i === 0}'));
const cascadeRoom = src('src/components/CascadeRoom.svelte');
ok('cascade room shows bold stakes', cascadeRoom.includes('data-testid="cascade-room-bold-{opt}"') && cascadeRoom.includes("view.event.stakes[opt] === 'bold'"));
ok('cascade room opts use aria-disabled', cascadeRoom.includes('aria-disabled={!canTap || view.myTap !== null}'));

// role-less aria-label meters
ok('tower-pull meters have role=meter', (src('src/components/minigames/TowerPull.svelte').match(/role="meter"/g) || []).length >= 3);
ok('tower-physics height meter has a role', src('src/components/minigames/TowerPhysics.svelte').includes('class="height-meter" role="img"'));
ok('card text scroll regions have role=region', (src('src/components/CardText.svelte').match(/role="region"/g) || []).length === 2);
ok('pause kept row is a labelled group', src('src/components/PauseOverlay.svelte').includes('role="group" aria-label="cards tonight"'));

// ModePicker: selected into view, reduced-motion scroll
const picker = src('src/components/ModePicker.svelte');
ok('mode picker scrolls selected vibe into view on mount', picker.includes("querySelector<HTMLElement>('.mode.on')") && picker.includes('strip.scrollLeft'));
ok('mode picker scroll respects reduced motion', picker.includes("behavior: reducedMotion() ? 'auto' : 'smooth'"));

// name labels survive filled short screens
const header = src('src/components/setup/SetupHeader.svelte');
ok('name labels are never display:none', !/\.plabel \{ display: none; \}/.test(header) && !header.includes('.nfield:has(input:not(:placeholder-shown)) .plabel { display: none; }'));
ok('name labels overlay as chips on short screens', header.includes('.nfield .plabel { position: absolute;'));

// Rooms: two-tap leave, Enter joins, toast targets >=44px
const rooms = src('src/components/Rooms.svelte');
ok('rooms leave is armed, not one-tap', rooms.includes('room-leave-confirm-{s.code}') && rooms.includes('onclick={() => armLeave(s.code)}'));
ok('rooms Enter in code box joins', rooms.includes("e.key === 'Enter' && trimmed.length === 4"));
const css = src('src/app.css');
ok('sw toast buttons are 44px targets', !/\.sw-update button \{[^}]*min-height: 32px/.test(css) && css.includes('min-width: 44px; min-height: 44px;'));

// Signal waitingLine/history + end verdicts
const guesserWaiting = project([], 'b');
ok('guesser waiting line says not set yet', waitingLine(guesserWaiting) === 'they have not set it yet', waitingLine(guesserWaiting));
const signalRoom = src('src/components/SignalRoom.svelte');
ok('signal history labels the round, not the prompt index', signalRoom.includes('round {r.round + 1}') && !signalRoom.includes('r.promptIndex + 1'));
ok('signal room end shows a verdict vs goal', signalRoom.includes('data-testid="signal-room-verdict"'));
ok('blind room end shows the goal verdict', src('src/components/BlindDrawRoom.svelte').includes('blindDrawGoalLine(view)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
