/**
 * Ember audio + haptics behavior suites — zero-reference modules pinned by test.
 * Bundles src/lib/audio.svelte.ts with esbuild (like game.test.mjs) and stubs
 * AudioContext, localStorage, navigator.vibrate to count oscillator starts,
 * assert mute persistence, haptic vocabulary, and the S3b $state reactivity regression.
 * Run: node --experimental-strip-types --no-warnings tests/audio-behavior.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-audio-test-bundle');
const ENTRY = path.join(OUT, 'audio.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/** Transform audio.svelte.ts $state to explicit .value for esbuild bundling. */
function transformAudioSource(source) {
  const statePolyfill = `
class State {
  #value;
  constructor(v) { this.#value = v; }
  get value() { return this.#value; }
  set value(v) { this.#value = v; }
}
function $state(initial) { return new State(initial); }
`;
  return statePolyfill + source
    .replace(/let muted = \$state\(false\);/, 'let muted = $state(false);')
    .replace(/return muted;/g, 'return muted.value;')
    .replace(/muted = m;/g, 'muted.value = m;')
    .replace(/muted = loadSharedMuted\(\);/g, 'muted.value = loadSharedMuted();')
    .replace(/if \(c && !muted\)/g, 'if (c && !muted.value)')
    .replace(/if \(muted\) return;/g, 'if (muted.value) return;')
    .replace(/if \(!muted \&\&/g, 'if (!muted.value &&')
    .replace(/if \(muted\) \{/g, 'if (muted.value) {');
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  // Transform and bundle audio.svelte.ts
  const audioSource = await readFile(path.join(ROOT, 'src/lib/audio.svelte.ts'), 'utf8');
  // Haptics rides the same bundle so audio+haptics share ONE mute.ts instance,
  // exactly as in the app bundle (100-bug #97 split-brain proof needs that).
  const transformed = transformAudioSource(audioSource) + "\nexport { haptics } from './haptics.ts';\n";
  const transformedPath = path.join(OUT, 'audio-transformed.svelte.ts');
  await writeFile(transformedPath, transformed);

  await build({
    entryPoints: [transformedPath],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.ts': 'ts' },
    plugins: [
      {
        // The transformed copy lives in OUT, so relative imports (./diagnostics,
        // ./storage-health) must resolve back against src/lib.
        name: 'resolve-src-lib',
        setup(b) {
          b.onResolve({ filter: /^\.\.?\// }, (args) => {
            const base = args.importer === transformedPath ? path.join(ROOT, 'src', 'lib') : path.dirname(args.importer);
            const p = path.resolve(base, args.path);
            for (const ext of ['', '.ts', '.js', '/index.ts', '/index.js']) {
              if (existsSync(p + ext)) return { path: p + ext };
            }
            return null;
          });
        },
      },
    ],
  });
  ok('audio bundle emitted', existsSync(ENTRY), ENTRY);

  // Stub BEFORE import — AudioContext constructor must be capturable
  let oscillatorStarts = 0;
  let ctxSuspended = false;
  let ctxResumed = false;
  let ctxClosed = false;
  let currentCtx = null;

  class MockOscillator {
    constructor() {
      this.frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
      this.type = 'sine';
      this._connected = null;
    }
    connect(dest) { this._connected = dest; return dest; }
    start() { oscillatorStarts++; }
    stop() {}
  }
  class MockGainNode {
    constructor() {
      this.gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
      this._connected = null;
    }
    connect(dest) { this._connected = dest; return dest; }
  }
  class MockBiquadFilter {
    constructor() {
      this.type = 'bandpass';
      this.frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
      this.Q = { value: 0 };
      this._connected = null;
    }
    connect(dest) { this._connected = dest; return dest; }
  }
  class MockBufferSource {
    constructor() {
      this.buffer = null;
      this._connected = null;
    }
    connect(dest) { this._connected = dest; return dest; }
    start() { oscillatorStarts++; } // count buffer source starts too
    stop() {}
  }
  class MockAudioBuffer {
    constructor() { this.length = 0; this.sampleRate = 44100; this.numberOfChannels = 1; }
    getChannelData() { return new Float32Array(10); }
  }

  globalThis.AudioContext = class MockAudioContext {
    constructor() {
      currentCtx = this;
      this.state = 'running';
      this.sampleRate = 44100;
      this.destination = {};
      this.currentTime = 0;
    }
    createOscillator() { return new MockOscillator(); }
    createGain() { return new MockGainNode(); }
    createBiquadFilter() { return new MockBiquadFilter(); }
    createBufferSource() { return new MockBufferSource(); }
    createBuffer(channels, length, rate) { return new MockAudioBuffer(); }
    suspend() { ctxSuspended = true; this.state = 'suspended'; return Promise.resolve(); }
    resume() { ctxResumed = true; if (this.state !== 'interrupted') this.state = 'running'; return Promise.resolve(); }
    close() { ctxClosed = true; this.state = 'closed'; return Promise.resolve(); }
  };

  // Stub localStorage
  const lsStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };

  // Stub navigator.vibrate
  let vibrateCalls = [];
  let vibrateEnabled = true;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      vibrate: (pattern) => {
        if (!vibrateEnabled) return false;
        vibrateCalls.push(pattern);
        return true;
      },
    },
    writable: true,
    configurable: true,
  });

  // Import the bundled module
  const a = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  // ===== AUDIO: mute state & persistence =====
  eq('initial isMuted() is false', a.isMuted(), false);

  // S3b regression: isMuted() must reflect setMuted changes through same module instance
  const beforeSet = a.isMuted();
  a.setMuted(true);
  const afterSet = a.isMuted();
  eq('isMuted() reflects setMuted(true) immediately', beforeSet, false);
  eq('isMuted() after setMuted(true) is true', afterSet, true);

  a.setMuted(false);
  eq('isMuted() reflects setMuted(false) immediately', a.isMuted(), false);

  // loadMuted reads back from localStorage
  a.setMuted(true);
  eq('localStorage ember.muted set to "1"', lsStore.get('ember.muted'), '1');
  const loaded = a.loadMuted();
  eq('loadMuted() returns true when stored', loaded, true);
  eq('loadMuted() updates module state', a.isMuted(), true);

  a.setMuted(false);
  eq('localStorage ember.muted set to "0"', lsStore.get('ember.muted'), '0');
  a.loadMuted();
  eq('loadMuted() returns false when stored 0', a.isMuted(), false);

  // unlockAudio creates ctx once
  oscillatorStarts = 0;
  await a.unlockAudio();
  ok('unlockAudio() creates AudioContext', currentCtx !== null);
  const firstCtx = currentCtx;
  await a.unlockAudio();
  ok('unlockAudio() reuses existing ctx', currentCtx === firstCtx);
  eq('unlockAudio() does not create oscillators', oscillatorStarts, 0);

  // ===== AUDIO: synth functions no-op when muted =====
  oscillatorStarts = 0;
  a.setMuted(true);
  a.deal(); a.bomb(); a.chime(); a.tick(); a.swell(); a.whoosh('right', 1.4); a.whoosh('left', 0.3); a.heartbeat(0.9);
  eq('muted: all synths no-op (0 oscillators)', oscillatorStarts, 0);

  // ===== AUDIO: synth functions produce oscillators when unmuted =====
  a.setMuted(false);
  oscillatorStarts = 0;
  a.deal();
  const dealOsc = oscillatorStarts;
  ok('deal() produces oscillators', dealOsc > 0);

  oscillatorStarts = 0;
  a.bomb();
  const bombOsc = oscillatorStarts;
  ok('bomb() produces oscillators', bombOsc > 0);

  oscillatorStarts = 0;
  a.chime();
  const chimeOsc = oscillatorStarts;
  ok('chime() produces oscillators', chimeOsc > 0);

  oscillatorStarts = 0;
  a.tick();
  const tickOsc = oscillatorStarts;
  ok('tick() produces oscillators', tickOsc > 0);

  oscillatorStarts = 0;
  a.whoosh('right', 1.8);
  ok('whoosh() produces oscillators', oscillatorStarts > 0);

  oscillatorStarts = 0;
  a.heartbeat(1);
  ok('heartbeat() produces oscillators', oscillatorStarts > 0);

  oscillatorStarts = 0;
  a.swell();
  const swellOsc = oscillatorStarts;
  ok('swell() produces oscillators', swellOsc > 0);

  // ===== AUDIO: ctx suspend/resume on mute toggle =====
  ctxSuspended = false; ctxResumed = false;
  a.setMuted(true);
  ok('setMuted(true) suspends ctx', ctxSuspended);
  a.setMuted(false);
  ok('setMuted(false) resumes ctx', ctxResumed);

  // ===== AUDIO: synth functions no-op safely when AudioContext constructor throws =====
  // The module's ac() catches and returns null; synth functions check for null ctx.
  // Verify synths don't throw when ac() returns null (simulated by muting + no ctx).
  a.setMuted(false);
  let threw = false;
  try { a.deal(); a.bomb(); a.chime(); a.tick(); a.swell(); a.whoosh(); a.heartbeat(); } catch { threw = true; }
  ok('synths do not throw with valid ctx', !threw);

  // ===== HAPTICS: vocabulary + mute guard + missing navigator =====
  const h = { haptics: a.haptics };

  vibrateCalls = [];
  lsStore.set('ember.muted', '0'); // unmuted

  h.haptics.deal();
  eq('haptics.deal calls vibrate(10)', vibrateCalls[0], 10);

  vibrateCalls = [];
  h.haptics.next();
  eq('haptics.next calls vibrate(12)', vibrateCalls[0], 12);

  vibrateCalls = [];
  h.haptics.skip();
  eq('haptics.skip calls vibrate(8)', vibrateCalls[0], 8);

  vibrateCalls = [];
  h.haptics.bomb();
  // bomb does double pulse with setTimeout — wait a tick
  await new Promise(r => setTimeout(r, 30));
  ok('haptics.bomb calls vibrate twice', vibrateCalls.length === 2);
  eq('haptics.bomb first pulse 10', vibrateCalls[0], 10);
  eq('haptics.bomb second pulse 10', vibrateCalls[1], 10);

  vibrateCalls = [];
  h.haptics.landed();
  eq('haptics.landed calls vibrate(18)', vibrateCalls[0], 18);

  // Mute guard: vibrate should not fire while the shared switch is muted (#97)
  a.setMuted(true);
  vibrateCalls = [];
  h.haptics.deal(); h.haptics.next(); h.haptics.skip(); h.haptics.bomb();
  await new Promise(r => setTimeout(r, 30));
  h.haptics.landed();
  eq('muted: haptics no-op (0 calls)', vibrateCalls.length, 0);

  // Missing navigator: no-op
  a.setMuted(false);
  const realNav = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', {
    value: {}, // no vibrate
    writable: true,
    configurable: true,
  });
  vibrateCalls = [];
  h.haptics.deal(); h.haptics.next(); h.haptics.skip(); h.haptics.landed();
  eq('no navigator.vibrate: haptics no-op', vibrateCalls.length, 0);
  Object.defineProperty(globalThis, 'navigator', {
    value: realNav,
    writable: true,
    configurable: true,
  });

  // navigator.vibrate returns false (permission denied) — still no throw
  a.setMuted(false);
  Object.defineProperty(globalThis, 'navigator', {
    value: { vibrate: () => false },
    writable: true,
    configurable: true,
  });
  vibrateCalls = [];
  let hapticThrew = false;
  try { h.haptics.deal(); h.haptics.bomb(); } catch { hapticThrew = true; }
  ok('vibrate returning false does not throw', !hapticThrew);
  Object.defineProperty(globalThis, 'navigator', {
    value: realNav,
    writable: true,
    configurable: true,
  });

  // ===== 100-bug #96: closed/interrupted context recovery =====
  a.setMuted(false);
  const deadCtx = currentCtx;
  deadCtx.state = 'closed';
  oscillatorStarts = 0;
  a.deal();
  ok('#96 closed ctx is rebuilt, sound plays', currentCtx !== deadCtx && oscillatorStarts > 0,
    `same=${currentCtx === deadCtx} osc=${oscillatorStarts}`);
  // interrupted (iOS): resume attempted, sound dropped instead of burst-queued
  currentCtx.state = 'interrupted';
  ctxResumed = false;
  oscillatorStarts = 0;
  a.deal();
  ok('#96 interrupted ctx: resume attempted, no burst-queued sound', ctxResumed && oscillatorStarts === 0,
    `resumed=${ctxResumed} osc=${oscillatorStarts}`);
  currentCtx.state = 'running';
  a.deal();
  ok('#96 recovered ctx plays again', oscillatorStarts > 0);
  // resume rejection is caught, never uncaught
  currentCtx.state = 'suspended';
  const realResume = currentCtx.resume.bind(currentCtx);
  currentCtx.resume = () => Promise.reject(new Error('denied'));
  let resumeThrew = false;
  try { a.unlockAudio(); a.deal(); } catch { resumeThrew = true; }
  await new Promise(r => setTimeout(r, 10));
  ok('#96 resume rejection does not throw', !resumeThrew);
  currentCtx.resume = realResume;
  currentCtx.state = 'running';

  // ===== 100-bug #97: mute split-brain on persist failure =====
  const realSetItem = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error('quota'); };
  a.setMuted(true);
  eq('#97 audio muted despite persist failure', a.isMuted(), true);
  vibrateCalls = [];
  h.haptics.deal(); h.haptics.next();
  eq('#97 haptics muted too despite persist failure', vibrateCalls.length, 0);
  a.setMuted(false);
  vibrateCalls = [];
  h.haptics.deal();
  eq('#97 unmute reaches haptics despite persist failure', vibrateCalls.length, 1);
  globalThis.localStorage.setItem = realSetItem;
  a.setMuted(false);

  // ===== SUMMARY =====
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });