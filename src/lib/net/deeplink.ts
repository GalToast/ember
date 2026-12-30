/**
 * Deep links for rooms.
 *
 * A four-letter code is the one thing a couple can send each other in a text message, so `?room=ABCD` has to work:
 * it opens the app straight into that room. The parsing is pure and paranoid — a code from the wild is untrusted
 * input, and a bad one should quietly do nothing rather than open a broken screen.
 */

/** The room-code alphabet (server + loopback mint from exactly this): no I/O/0/1, the read-aloud confusables. */
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

/**
 * The code, upper-cased, or null. Accepts ?room=abcd, &room=ABCD, and nothing else.
 *
 * Reject, never truncate/strip: `?room=ABCDE` used to open ABCD and
 * `?room=xxABCD` opened XXAB — a DIFFERENT couple's room, silently. A value
 * that is not exactly a code (after trim/case) is not a code.
 */
export function roomFromUrl(search: string): string | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const raw = params.get('room');
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** The URL to send someone. Kept here so the app and the share sheet cannot disagree about the shape. */
export function roomUrl(code: string, base: string): string {
  const url = new URL(base);
  url.searchParams.set('room', code.trim().toUpperCase());
  return url.toString();
}
