/**
 * The import/export key allowlist, split from privacy-import.ts (fix300):
 * privacy-ops (index chunk, via App's epoch check) needs only
 * isImportableKey, and importing it from the parser module dragged the
 * whole import parser + duplicate-key scanner into first paint.
 */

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

export function isImportableKey(key: string): boolean {
  if (IMPORTABLE_KEYS.has(key)) return true;
  // Coach keys are ember.coach.<game>.v1; tower logs ember.towerasync.<room>.
  // The suffix shape is part of the key Ember writes — an unbounded suffix
  // is how 20,000 junk keys (or one 500k-char key) staged before (#15).
  if (key.startsWith('ember.coach.')) return /^[a-z0-9-]+\.v1$/.test(key.slice('ember.coach.'.length));
  if (key.startsWith('ember.towerasync.')) return /^[A-Za-z0-9-]{1,16}$/.test(key.slice('ember.towerasync.'.length));
  return false;
}
