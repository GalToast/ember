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
  for (const [key, value] of Object.entries(data)) {
    if (!(key.startsWith('ember.') || key.startsWith('ember:'))) {
      return { ok: false, reason: 'a key in this file is not an Ember key' };
    }
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
      return { ok: false, reason: `an unusable value rides in under ${key}` };
    }
    incoming[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return { ok: true, incoming };
}
