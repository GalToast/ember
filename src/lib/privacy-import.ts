/**
 * Pure parser for Ember data-import files.
 *
 * Two shapes are accepted, because both are files Ember itself produces:
 *  - Privacy export:  { version: 1, data: { 'ember.…': '…' } }
 *  - Recovery export: { app: 'ember', exportedAt, localStorage: { … } }
 *    (older recovery files carry no version/data; newer ones carry both)
 * Anything else is rejected with a human reason and nothing is staged.
 */
export type ParsedImport = { ok: true; incoming: Record<string, string> } | { ok: false; reason: string };

export function parseImportPayload(raw: string): ParsedImport {
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return { ok: false, reason: 'that file is not JSON' }; }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, reason: 'unsupported file' };
  }
  const p = payload as { version?: unknown; data?: unknown; app?: unknown; localStorage?: unknown };
  let data: unknown;
  if (p.version !== undefined || p.data !== undefined) {
    if (p.version !== 1) return { ok: false, reason: 'unsupported version' };
    data = p.data;
  } else if (p.app === 'ember' && p.localStorage !== undefined) {
    // Recovery-screen export: the last-resort backup must re-import.
    data = p.localStorage;
  } else {
    return { ok: false, reason: 'unsupported version' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, reason: 'no Ember data inside' };
  }
  const incoming: Record<string, string> = {};
  let total = 0;
  for (const [key, value] of Object.entries(data)) {
    // Ember's own export carries ember.age.v1; importing must never
    // pre-confirm age, so drop it silently instead of rejecting the
    // whole round-trip file.
    if (key === 'ember.age.v1') continue;
    if (!isImportableKey(key)) {
      return { ok: false, reason: `a key in this file is not importable: ${key}` };
    }
    // localStorage values are strings; anything else is not an Ember export.
    if (typeof value !== 'string') {
      return { ok: false, reason: `an unusable value rides in under ${key}` };
    }
    if (value.length > MAX_VALUE_CHARS || (total += value.length) > MAX_TOTAL_CHARS) {
      return { ok: false, reason: 'that file is too large to be an Ember export' };
    }
    if (JSON_KEYS.has(key)) {
      try { JSON.parse(value); } catch { return { ok: false, reason: `corrupt data rides in under ${key}` }; }
    }
    incoming[key] = value;
  }
  return { ok: true, incoming };
}

/** Allowlist: only keys Ember itself writes may be imported. Deliberately
 *  excluded: ember.age.v1 (an import must never pre-confirm age),
 *  ember.focusCustom (test hook), ember.diag.probe (transient probe).
 *  Prefixes cover per-coach / per-room keys Ember generates. */
const IMPORTABLE_KEYS = new Set([
  'ember.v1', 'ember.night', 'ember.seen.v1', 'ember.custom', 'ember.seeds',
  'ember.book', 'ember.practice.v1', 'ember.shelf.v1', 'ember.muted', 'ember.secure',
  'ember.install-card-dismissed', 'ember.installed', 'ember.themes', 'ember.counters',
  'ember.identity.v1', 'ember.loopback.rooms.v1',
  'ember:card-fit', 'ember:cascade:record', 'ember:hardware-back',
  'ember:life:carry', 'ember:pwa-art-files', 'ember:room-closed', 'ember:signal:run',
]);
const IMPORTABLE_PREFIXES = ['ember.coach.', 'ember.towerasync.'];
const JSON_KEYS = new Set([
  'ember.v1', 'ember.night', 'ember.seen.v1', 'ember.custom', 'ember.seeds',
  'ember.book', 'ember.practice.v1', 'ember.shelf.v1', 'ember.themes', 'ember.counters',
  'ember.identity.v1', 'ember.loopback.rooms.v1',
  'ember:cascade:record', 'ember:life:carry', 'ember:signal:run',
]);
const MAX_VALUE_CHARS = 1_000_000;
const MAX_TOTAL_CHARS = 4_000_000;

export function isImportableKey(key: string): boolean {
  return IMPORTABLE_KEYS.has(key) || IMPORTABLE_PREFIXES.some((p) => key.startsWith(p) && key.length > p.length);
}
