/**
 * Pure parser for Ember data-import files.
 *
 * Two shapes are accepted, because both are files Ember itself produces:
 *  - Privacy export:  { version: 1, data: { 'ember.…': '…' } }
 *  - Recovery export: { app: 'ember', exportedAt, localStorage: { … } }
 *    (older recovery files carry no version/data; newer ones carry both)
 * Anything else is rejected with a human reason and nothing is staged.
 *
 * Values are validated against the shape Ember actually writes (#14): a
 * JSON key must parse to the right top-level type (an `ember.v1` of '123'
 * or an `ember.night` of '"x"' used to stage fine and overwrite good data),
 * and flag keys accept only the '0'/'1' Ember writes (`ember.secure: 'yes'`
 * silently unblocked screenshots). Prefix keys are bounded in count, key
 * length and suffix shape (#15) so a crafted file cannot stage 20,000 junk
 * keys and blow the quota mid-confirm.
 */
import { isImportableKey } from './privacy-keys.ts';
export { isImportableKey };

export type ParsedImport =
  | {
      ok: true;
      incoming: Record<string, string>;
      /** Server-room records riding in the file (#14). Import restores this
       *  phone's data (including seat tokens, so live rooms can be rejoined)
       *  but cannot recreate rooms on the server — the count is surfaced so
       *  the UI says so instead of silently dropping them. */
      serverRooms: number;
      /** Entries that already failed to export (no server copy in the file). */
      serverRoomsMissing: number;
    }
  | { ok: false; reason: string };

/** Hard bound checked BEFORE any parse (overflow audit): the value caps
 *  below only ran after a full read + JSON.parse + duplicate scan, so a
 *  500MB file was fully materialised before anything said no. 16M chars
 *  is 4x the total value cap — headroom for JSON escaping and the
 *  serverRooms section of a real export. Privacy.svelte checks the same
 *  bound against file.size before reading the file at all. */
export const MAX_IMPORT_CHARS = 16_000_000;

export function parseImportPayload(raw: string): ParsedImport {
  if (raw.length > MAX_IMPORT_CHARS) return { ok: false, reason: 'that file is too large to be an Ember export' };
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return { ok: false, reason: 'that file is not JSON' }; }
  // fix300 #48: JSON.parse silently keeps the LAST of duplicate keys, so a
  // file could show one value to a human diffing it and import another
  // (e.g. two "ember.secure" entries, '1' first, '0' last). Reject any
  // structural duplicate anywhere in the payload.
  const dup = findDuplicateKey(raw);
  if (dup !== null) return { ok: false, reason: `this file repeats the key ${dup.slice(0, 64)} — refusing to guess which value counts` };
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, reason: 'unsupported file' };
  }
  const p = payload as { version?: unknown; data?: unknown; app?: unknown; localStorage?: unknown; serverRooms?: unknown };
  // A malformed serverRooms block must not be silently ignored (#14): the
  // file claims to carry server data this import cannot restore.
  let serverRooms = 0;
  let serverRoomsMissing = 0;
  if (p.serverRooms !== undefined) {
    if (!Array.isArray(p.serverRooms)) return { ok: false, reason: 'the server-room section of this file is malformed' };
    for (const entry of p.serverRooms) {
      // Current exports wrap {code, seat, room}; older ones pushed the room
      // object itself. Either way a record is present but unrestorable.
      if (entry && typeof entry === 'object' && (('room' in entry && entry.room) || Array.isArray((entry as { log?: unknown }).log))) serverRooms++;
      else serverRoomsMissing++;
    }
  }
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
  const entries = Object.entries(data);
  if (entries.length > MAX_KEYS) {
    return { ok: false, reason: 'that file carries more keys than an Ember export' };
  }
  const incoming: Record<string, string> = {};
  let total = 0;
  for (const [key, value] of entries) {
    // Keys Ember writes but an import must never restore, dropped silently
    // instead of rejecting the whole file: ember.age.v1 (importing must
    // never pre-confirm age; older exports carried it) and the transient
    // markers a raw recovery dump used to sweep up (fix300 #44 — the epoch
    // marker, the diag probe and the focus test hook made Ember's own
    // recovery export unimportable once they existed).
    if (DROPPED_KEYS.has(key)) continue;
    if (key.length > MAX_KEY_CHARS || !isImportableKey(key)) {
      return { ok: false, reason: `a key in this file is not importable: ${key.slice(0, 64)}` };
    }
    // localStorage values are strings; anything else is not an Ember export.
    if (typeof value !== 'string') {
      return { ok: false, reason: `an unusable value rides in under ${key}` };
    }
    if (value.length > MAX_VALUE_CHARS || (total += value.length) > MAX_TOTAL_CHARS) {
      return { ok: false, reason: 'that file is too large to be an Ember export' };
    }
    const shapeError = validateValueShape(key, value);
    if (shapeError) {
      // A malformed Signal run is dropped, not fatal: it is a transient
      // resume marker (removed when a run ends), so losing it costs a
      // restart of one minigame — rejecting the whole restore over it
      // would cost the couple their backup. Core data (book, nights)
      // still rejects, so junk never overwrites good data.
      if (key === 'ember:signal:run') continue;
      return { ok: false, reason: shapeError };
    }
    incoming[key] = value;
  }
  if (Object.keys(incoming).length === 0) {
    return { ok: false, reason: 'no Ember data inside' };
  }
  return { ok: true, incoming, serverRooms, serverRoomsMissing };
}

/** The shape Ember writes under each key, checked before anything stages. */
function validateValueShape(key: string, value: string): string | null {
  const bad = `data under ${key} is not in the shape Ember writes`;
  if (FLAG_KEYS.has(key)) return value === '0' || value === '1' ? null : bad;
  if (key.startsWith('ember.coach.')) return value === '1' ? null : bad;
  if (key.startsWith('ember.towerasync.')) {
    try {
      const parsed = JSON.parse(value) as { v?: unknown; moves?: unknown };
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        && parsed.v === 1 && Array.isArray(parsed.moves) ? null : bad;
    } catch { return bad; }
  }
  if (!JSON_KEYS.has(key)) {
    // Remaining allowlisted keys are short markers Ember writes; a long
    // value under one is not an Ember export.
    return value.length <= 64 ? null : bad;
  }
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { return `corrupt data rides in under ${key}`; }
  if (ARRAY_KEYS.has(key)) {
    if (!Array.isArray(parsed)) return bad;
    if (key === 'ember.seen.v1' && !parsed.every((x) => typeof x === 'string')) return bad;
    // Overflow audit: entry-level junk passed the top-level check and then
    // crashed the screen that reads it (book [null] killed Kept's
    // summarize). Validate the entries Ember writes, not just the shell.
    if (key === 'ember.book' && !parsed.every(isBookEntry)) return bad;
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return bad;
  if (key === 'ember:signal:run' && !isSignalRun(parsed)) return bad;
  if (key === 'ember:life:carry') {
    // Overflow: only object-ness was checked, so {"money":"3"} staged and
    // string-concatenated on merge, and a bogus category rendered
    // "split on undefined". Mirror life.ts sanitizeCarry's contract
    // (category list duplicated to keep the Life module out of this chunk).
    for (const [cat, n] of Object.entries(parsed as Record<string, unknown>)) {
      if (!CARRY_CATEGORIES.has(cat)) return bad;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 10000) return bad;
    }
    return null;
  }
  if (key === 'ember.v1') {
    const o = parsed as Record<string, unknown>;
    if (o.names !== undefined && (typeof o.names !== 'object' || o.names === null || Array.isArray(o.names))) return bad;
    for (const field of ['nights', 'retired', 'custom']) {
      if (o[field] !== undefined && !Array.isArray(o[field])) return bad;
    }
    // Celebration reads history entries directly (n.cards, n.date.slice,
    // n.loves values) — a null/ mistyped night crashed it on open.
    if (Array.isArray(o.nights) && !o.nights.every(isNightLog)) return bad;
  }
  return null;
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNumRecord = (x: unknown): boolean => isObj(x) && Object.values(x).every(isNum);

function isBookEntry(x: unknown): boolean {
  return isObj(x) && isNum(x.at)
    && (x.kind === 'night' || x.kind === 'game' || x.kind === 'life')
    && typeof x.title === 'string' && isNumRecord(x.counts)
    && (x.note === undefined || typeof x.note === 'string');
}

function isNightLog(x: unknown): boolean {
  if (!isObj(x) || typeof x.date !== 'string' || !isNum(x.cards) || typeof x.mode !== 'string') return false;
  if (x.loves !== undefined && !isNumRecord(x.loves)) return false;
  if (x.tokensSpent !== undefined && !(isObj(x.tokensSpent) && isNum(x.tokensSpent.a) && isNum(x.tokensSpent.b))) return false;
  if (x.keeper !== undefined && x.keeper !== null && typeof x.keeper !== 'string') return false;
  if (x.outcomesTop !== undefined) {
    if (!isObj(x.outcomesTop)) return false;
    for (const f of ['skipped', 'softened']) {
      const list = x.outcomesTop[f];
      if (list !== undefined && !(Array.isArray(list) && list.every((e) => isObj(e) && typeof e.id === 'string' && isNum(e.count)))) return false;
    }
  }
  return true;
}

const isReadings = (x: unknown): boolean =>
  isObj(x) && isNum(x.heat) && isNum(x.pace) && isNum(x.closeness);

/** ember:signal:run {seed, g} — Signal.svelte resumes g unchecked beyond
 *  phase, so rounds:null / draft:null / a missing current round crashed
 *  the screen. Mirror the shape signal.ts writes (ROUNDS = 4). */
function isSignalRun(x: unknown): boolean {
  if (!isObj(x) || !isNum(x.seed) || !isObj(x.g)) return false;
  const g = x.g;
  if (!['intro', 'psychic', 'veil', 'guess', 'reveal', 'end'].includes(g.phase as string)) return false;
  if (!Number.isInteger(g.roundIndex) || (g.roundIndex as number) < 0 || (g.roundIndex as number) > 3) return false;
  if (!Array.isArray(g.rounds) || g.rounds.length > 4 || !isReadings(g.draft)) return false;
  // A live phase must have its current round to render.
  if (g.phase !== 'intro' && g.phase !== 'end' && !isObj(g.rounds[g.roundIndex as number])) return false;
  return g.rounds.every((r) => isObj(r) && isNum(r.promptIndex)
    && (r.psychic === 'a' || r.psychic === 'b')
    && (r.target === null || isReadings(r.target))
    && (r.guess === null || isReadings(r.guess))
    && (r.score === null || isNumRecord(r.score)));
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
const JSON_KEYS = new Set([
  'ember.v1', 'ember.night', 'ember.seen.v1', 'ember.custom', 'ember.seeds',
  'ember.book', 'ember.practice.v1', 'ember.shelf.v1', 'ember.themes', 'ember.counters',
  'ember.identity.v1', 'ember.loopback.rooms.v1',
  'ember:cascade:record', 'ember:life:carry', 'ember:signal:run',
]);
/** JSON keys whose top level is an array (the rest are objects). */
const ARRAY_KEYS = new Set(['ember.seen.v1', 'ember.custom', 'ember.seeds', 'ember.book', 'ember.loopback.rooms.v1']);
/** Keys Ember writes as a bare '0'/'1' flag — nothing else is a real export. */
const FLAG_KEYS = new Set(['ember.muted', 'ember.secure', 'ember.install-card-dismissed', 'ember.installed']);
/** Life carry categories — keep in sync with CARRY_CATEGORIES in minigames/life.ts. */
const CARRY_CATEGORIES = new Set(['money', 'family', 'work', 'home', 'time', 'play', 'health']);
const MAX_VALUE_CHARS = 1_000_000;
const MAX_TOTAL_CHARS = 4_000_000;
/** Ember writes ~25 fixed keys plus one coach key per game and one tower
 *  log per room; 128 is generous headroom, not a quota-blowup staging area. */
const MAX_KEYS = 128;
const MAX_KEY_CHARS = 96;


/** Ember-written keys an import drops rather than rejects (see loop above). */
const DROPPED_KEYS = new Set(['ember.age.v1', 'ember.data-epoch', 'ember.diag.probe', 'ember.focusCustom']);

/**
 * Safety-relevant flag changes an import would make (fix300 #48). The diff
 * summary listed key NAMES only, so ember.secure going '1' -> '0' (screenshot
 * blocking silently off) looked like any other update. Returns one plain
 * sentence per weakening change; strengthening changes need no warning.
 */
export function importSafetyWarnings(
  backup: Record<string, string>,
  incoming: Record<string, string>,
): string[] {
  const warnings: string[] = [];
  if (backup['ember.secure'] === '1' && incoming['ember.secure'] === '0') {
    warnings.push('This import turns OFF screenshot blocking (ember.secure 1 → 0).');
  }
  if (backup['ember.muted'] === '1' && incoming['ember.muted'] === '0') {
    warnings.push('This import turns sound back ON (ember.muted 1 → 0).');
  }
  return warnings;
}

export interface ImportStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Write a confirmed import, rolling back on any failure (overflow audit).
 * The rollback snapshot is taken HERE, at confirm time, and covers only
 * the keys the import touches. It used to be the staging-time snapshot of
 * every ember.* key: anything written between staging and confirming
 * (another tab's night timer, counters) was reverted by a failed import's
 * rollback, keys created in that window were deleted as "added", and
 * keys deleted in that window were resurrected. Counts likewise describe
 * confirm-time reality, not the stale diff.
 */
export function applyStagedImport(
  store: ImportStore,
  incoming: Record<string, string>,
): { ok: true; added: number; updated: number } | { ok: false; lost: number } {
  const backup = new Map<string, string | null>();
  let added = 0;
  let updated = 0;
  try {
    for (const [key, value] of Object.entries(incoming)) {
      const current = store.getItem(key);
      backup.set(key, current);
      if (current === null) added++;
      else if (current !== value) updated++;
    }
    for (const [key, value] of Object.entries(incoming)) store.setItem(key, value);
    // Verify every write round-tripped — a quota failure can land halfway.
    for (const [key, value] of Object.entries(incoming)) {
      if (store.getItem(key) !== value) throw new Error(`write lost: ${key}`);
    }
  } catch {
    let lost = 0;
    for (const [key, value] of backup) {
      try {
        if (value === null) store.removeItem(key);
        else store.setItem(key, value);
      } catch { lost++; }
    }
    return { ok: false, lost };
  }
  return { ok: true, added, updated };
}

/**
 * First duplicated object key in a JSON text, or null. Runs only after
 * JSON.parse succeeded, so the text is known-valid; this walks the
 * structure tracking each object's key set. Depth-capped: a payload nested
 * deeper than any Ember export returns the sentinel and is rejected.
 * Kept terse on purpose — this module rides the index chunk (via
 * privacy-ops) and the chunk budget is tight.
 */
function findDuplicateKey(raw: string): string | null {
  let i = 0;
  const ws = () => { while (i < raw.length && ' \t\n\r'.includes(raw[i])) i++; };
  const str = (): string => {
    const start = i;
    for (i++; i < raw.length; i++) {
      if (raw[i] === '\\') i++;
      else if (raw[i] === '"') { i++; break; }
    }
    try { return JSON.parse(raw.slice(start, i)) as string; } catch { return raw.slice(start, i); }
  };
  const walk = (depth: number): string | null => {
    if (depth > 64) return '(nested too deeply)';
    ws();
    const c = raw[i];
    if (c === '{' || c === '[') {
      const close = c === '{' ? '}' : ']';
      const seen = new Set<string>();
      i++; ws();
      if (raw[i] === close) { i++; return null; }
      for (;;) {
        if (c === '{') {
          ws();
          const key = str();
          if (seen.has(key)) return key;
          seen.add(key);
          ws(); i++; // ':'
        }
        const dup = walk(depth + 1);
        if (dup !== null) return dup;
        ws();
        if (raw[i] !== ',') { i++; return null; } // close bracket
        i++;
      }
    }
    if (c === '"') { str(); return null; }
    while (i < raw.length && !',}] \t\n\r'.includes(raw[i])) i++;
    return null;
  };
  return walk(0);
}
