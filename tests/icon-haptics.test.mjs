// UI1 #16 contract: icon accessibility + one haptic vocabulary.
// Run: node --experimental-strip-types --no-warnings tests/icon-haptics.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { HAPTIC_MS, haptics } from '../src/lib/haptics.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

ok('haptic vocabulary has one duration per named action', JSON.stringify(HAPTIC_MS) === JSON.stringify({ deal: 10, next: 12, skip: 8, bomb: 10, bombGap: 18, landed: 18, tap: 6, vibeChill: 6, vibeMixup: 8, vibeHeat: 12, vibeDeep: 12, vibeDeepGap: 26, start: 14, startGap: 30 }), JSON.stringify(HAPTIC_MS));
for (const name of ['deal', 'next', 'skip', 'bomb', 'landed', 'tap', 'vibe', 'start']) ok(`haptics.${name} is callable`, typeof haptics[name] === 'function');

const icon = readFileSync('src/components/Icon.svelte', 'utf8');
ok('Icon root svg is decorative by default', /<svg[^>]*aria-hidden="true"/.test(icon));
const app = readFileSync('src/App.svelte', 'utf8');
ok('App uses named next haptic', app.includes('haptics.next()'));
ok('App uses named skip haptic', app.includes('haptics.skip()'));
ok('App no longer imports raw audio haptic', !/import \{[^}]*\bhaptic\b[^}]*\} from ['"]\.\/lib\/audio\.svelte['"]/.test(app));
const audio = readFileSync('src/lib/audio.svelte.ts', 'utf8');
ok('audio no longer exports duplicate raw haptic API', !/export function haptic\b/.test(audio));

function svelteFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...svelteFiles(p));
    else if (entry.name.endsWith('.svelte')) out.push(p);
  }
  return out;
}
const unnamed = [];
for (const file of ['src/App.svelte', ...svelteFiles('src/components')]) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/<button\b[\s\S]*?<\/button>/g)) {
    const button = match[0];
    if (!button.includes('<Icon')) continue;
    const named = /aria-label\s*=|title\s*=/.test(button);
    const rest = button.replace(/<Icon\b[\s\S]*?\/>/g, '').replace(/<[^>]+>/g, '');
    if (!named && !/[A-Za-z]/.test(rest)) unnamed.push(`${file}: ${button.replace(/\s+/g, ' ').slice(0, 120)}`);
  }
}
ok('every icon button has an accessible name or visible text', unnamed.length === 0, unnamed.join(' | '));

// Behavior: named methods vibrate with the shared durations and honor the mute flag.
const calls = [];
const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vibrate: (ms) => calls.push(ms) } });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '0', setItem() {}, removeItem() {} } });
try {
  haptics.deal(); haptics.next(); haptics.skip(); haptics.landed(); haptics.tap();
  haptics.bomb();
  await new Promise((resolve) => setTimeout(resolve, 30));
  ok('named haptics use the shared durations', JSON.stringify(calls) === JSON.stringify([10, 12, 8, 18, 6, 10, 10]), JSON.stringify(calls));
} finally {
  if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator); else delete globalThis.navigator;
  if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage); else delete globalThis.localStorage;
}

console.log(`\n${fail === 0 ? 'ICON-HAPTICS TESTS PASS' : 'ICON-HAPTICS TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
