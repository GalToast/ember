import { noteFailure } from './diagnostics';
import { noteStorageWrite } from './storage-health';
import { setSharedMuted, loadSharedMuted } from './mute.ts';
/**
 * Ember audio — pure Web Audio synthesis, zero assets, zero deps.
 * All sounds are short, warm, and quiet by design: ambience for a bedroom, not a stadium.
 * The context is created/resumed inside user gestures (unlockAudio) so Android WebView
 * autoplay policy never eats a sound. Reduced-motion users get silent
 * decorative sounds (deal/whoosh/heartbeat/swell) by default; signal sounds
 * (timer chime/tick, spice-bomb alert) still play — they carry information,
 * and mute remains the one switch that silences everything.
 */
import { noteAudioStateChange } from './audio-health.ts';

export { audioHealth, noteAudioStateChange } from './audio-health.ts';

let ctx: AudioContext | null = null;
let muted = $state(false);

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  // One shared switch for audio + haptics (100-bug #97): the in-memory value
  // governs both even when persisting it fails — that failure is reported
  // under its own storage-health key instead of splitting the two surfaces.
  noteStorageWrite(setSharedMuted(m), 'ember.muted');
  applyMuteToCtx(m);
}
/**
 * (Re)load mute from storage — boot, Privacy import/delete, cross-tab.
 * Overflow: this used to flip only the flag, so importing a muted state
 * left a running context unsuspended (and deleting/unmuting left a
 * suspended one dead until the next gesture). The context follows the flag.
 */
export function loadMuted() {
  const m = loadSharedMuted();
  muted = m;
  applyMuteToCtx(m);
  return muted;
}

/** Suspend/resume the live context to match the mute flag. */
function applyMuteToCtx(m: boolean) {
  // B4 follow-through: context suspend/resume are state changes — surface via audioHealth + diagnostics.
  // A closed context can do neither; drop it so the next sound rebuilds one (#96).
  if (ctx && ctx.state === 'closed') ctx = null;
  else if (m && ctx && ctx.state === 'running') {
    ctx.suspend()
      .then(() => noteAudioStateChange(true))
      .catch(() => { noteAudioStateChange(false); noteFailure('audio'); });
  } else if (!m && ctx) resumeCtx(ctx);
}

/** Resume a suspended/interrupted context; rejections are noted, never uncaught (#96). */
function resumeCtx(c: AudioContext) {
  // 'interrupted' is iOS Safari's state; not in TS's AudioContextState union.
  if (c.state !== 'suspended' && (c.state as string) !== 'interrupted') return;
  try {
    c.resume()
      .then(() => noteAudioStateChange(true))
      .catch(() => { noteAudioStateChange(false); noteFailure('audio'); });
  } catch { noteAudioStateChange(false); noteFailure('audio'); }
}

/**
 * The live context, rebuilt when the old one closed (100-bug #96: a closed
 * or iOS-interrupted context used to be kept forever — sounds dead, or
 * scheduled into a suspended context and burst-fired on resume).
 */
function ensureCtx(): AudioContext | null {
  try {
    if (ctx && ctx.state === 'closed') ctx = null;
    if (!ctx) {
      const c = new AudioContext();
      ctx = c;
      c.onstatechange = () => { if (c.state === 'closed' && ctx === c) ctx = null; };
    }
    return ctx;
  } catch { noteFailure('audio'); return null; }
}

export function unlockAudio() {
  // Benign: gesture-less AudioContext unlock — autoplay policy may block, silence is fine
  const c = ensureCtx();
  if (c && !muted) resumeCtx(c);
}

function ac(): AudioContext | null {
  const c = ensureCtx();
  if (c) resumeCtx(c);
  return c;
}

/** short noise burst through a bandpass — the "whoosh" body */
function noiseBurst(c: AudioContext, dur: number, freq: number, q: number, gainV: number, when = 0, sweepTo?: number) {
  const rate = c.sampleRate;
  const buf = c.createBuffer(1, Math.ceil(rate * dur), rate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  if (sweepTo) { bp.frequency.setValueAtTime(freq, c.currentTime + when); bp.frequency.exponentialRampToValueAtTime(sweepTo, c.currentTime + when + dur); }
  bp.Q.value = q;
  const g = c.createGain();
  const t = c.currentTime + when;
  // optional bandpass sweep (whoosh direction/velocity, deal lift) — ported with Card
  if (sweepTo) bp.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gainV, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function tone(c: AudioContext, freq: number, dur: number, gainV: number, when = 0, type: OscillatorType = 'sine', glideTo?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  const t = c.currentTime + when;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gainV, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Overflow: reduced-motion was documented as silent but never checked. */
function reducedMotion(): boolean {
  try {
    return typeof matchMedia !== 'undefined'
      && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}

function play(fn: (c: AudioContext) => void, decorative = false) {
  if (muted) return;
  if (decorative && reducedMotion()) return;
  const c = ac();
  // Still suspended/interrupted (resume kicked off in ac()): drop this sound
  // rather than schedule it into a frozen clock, where every queued sound
  // would burst-fire together when the context finally resumes (#96).
  if (!c || c.state !== 'running') return;
  try { fn(c); } catch { noteFailure('audio'); }
}

/** card deal: a soft whoosh + warm landing tone. Quiet — it happens many times a night. */
export function deal() { play((c) => {
    noiseBurst(c, 0.30, 520, 0.7, 0.045, 0, 1500);
    tone(c, 320, 0.24, 0.045, 0.12, 'sine', 430);
  }, true);
}

/**
 * Overflow: deal sound replayed on remount. Card's sounded-for guard was
 * component-local, so returning from a game/gate/pause remount of the SAME
 * card re-dealt audibly (and re-buzzed). The last-sounded key lives here,
 * module-level: same card remounted = silent; a genuinely new card (or the
 * same card dealt again after another) sounds. Returns whether it sounded
 * so the caller fires haptics only on a real deal.
 */
let lastDealKey = '';
export function dealOnce(key: string, bombCard = false): boolean {
  if (!key || key === lastDealKey) return false;
  lastDealKey = key;
  if (bombCard) { bomb(); heartbeat(0.85); } else deal();
  return true;
}

/** spice bomb: a low thrum + rising heat. Noticeable, not alarming. */
export function bomb() { play((c) => {
    tone(c, 110, 0.5, 0.10, 0, 'triangle', 82);
    noiseBurst(c, 0.4, 300, 0.6, 0.04);
    tone(c, 520, 0.35, 0.05, 0.18, 'sine', 780);
  });
}

/** timer chime: two soft glasses. The old single-sine version, warmed up. */
export function chime() { play((c) => {
    // Glass partials (slightly inharmonic) + a warm fundamental underneath.
    for (const [f, d, g, w] of [[660, 0.9, 0.035, 0], [880, 0.7, 0.075, 0], [1318, 0.8, 0.045, 0.02], [1174.7, 0.9, 0.055, 0.16], [1760, 0.7, 0.028, 0.18],  [2637, 0.4, 0.010, 0.18]] as const)
      tone(c, f, d, g, w, 'sine');
  });
}

/** timer urgent tick (last 10s): tiny wooden tick per second — wired from the Card timer */
export function tick() { play((c) => {
    tone(c, 660, 0.06, 0.035, 0, 'square');
  });
}

/** celebration swell: a warm major chord blooming. The night's last sound. */
export function swell() { play((c) => {
    // F major-ish bloom: F3 A3 C4 F4 A4
    const notes: [number, number][] = [[174.6, 0], [220, 0.1], [261.6, 0.2], [349.2, 0.3], [440, 0.45]];
    for (const [f, w] of notes) tone(c, f, 1.6, 0.055, w, 'sine');
    noiseBurst(c, 1.2, 1400, 0.4, 0.012, 0.2); // shimmer
  }, true);
}

/** card whoosh: air swept by the fling. Direction flips the sweep; velocity
 * (px/ms, clamped) sets brightness + level so a hard throw sounds thrown. */
export function whoosh(dir: 'right' | 'left' = 'right', velocity = 0.6) { play((c) => {
    const v = Math.min(2.2, Math.abs(velocity) || 0.6);
    const dur = 0.34 - Math.min(0.14, v * 0.05);
    const [from, to] = dir === 'right' ? [420, 2100] : [2100, 420];
    noiseBurst(c, dur, from, 0.65, 0.035 + v * 0.022, 0, to);
  }, true);
}

/** heartbeat: lub-dub, felt more than heard. intensity 0..1 (heat / urgency). */
export function heartbeat(intensity = 0.6) { play((c) => {
    const g = 0.05 + Math.min(1, intensity) * 0.09;
    tone(c, 62, 0.16, g, 0, 'sine', 40);
    tone(c, 54, 0.13, g * 0.72, 0.19, 'sine', 38);
  }, true);
}

/**
 * Deal once per card key (ported with Card 10/10): the card's sounded-for guard
 * used to be component-local, so remounting the SAME card re-dealt audibly.
 * Same card remounted = silent; a new card sounds. Returns whether it sounded.
 */
let lastDealKey = '';
export function dealOnce(key: string, bombCard = false): boolean {
  if (!key || key === lastDealKey) return false;
  lastDealKey = key;
  if (bombCard) { bomb(); heartbeat(0.85); } else deal();
  return true;
}

/** card whoosh: air swept by the fling. Direction flips the sweep; velocity
 * (px/ms, clamped) sets brightness + level so a hard throw sounds thrown. */
export function whoosh(dir: 'right' | 'left' = 'right', velocity = 0.6) {
  if (muted) return;
  const c = ac(); if (!c) return;
  try {
    const v = Math.min(2.2, Math.abs(velocity) || 0.6);
    const dur = 0.34 - Math.min(0.14, v * 0.05);
    const [from, to] = dir === 'right' ? [420, 2100] : [2100, 420];
    noiseBurst(c, dur, from, 0.65, 0.035 + v * 0.022, 0, to);
  } catch { noteFailure('audio'); }
}

/** heartbeat: lub-dub, felt more than heard. intensity 0..1 (heat / urgency). */
export function heartbeat(intensity = 0.6) {
  if (muted) return;
  const c = ac(); if (!c) return;
  try {
    const g = 0.05 + Math.min(1, intensity) * 0.09;
    tone(c, 62, 0.16, g, 0, 'sine', 40);
    tone(c, 54, 0.13, g * 0.72, 0.19, 'sine', 38);
  } catch { noteFailure('audio'); }
}
