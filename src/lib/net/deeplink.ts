/**
 * Deep links for rooms.
 *
 * A four-letter code is the one thing a couple can send each other in a text message, so `?room=ABCD` has to work:
 * it opens the app straight into that room. The parsing is pure and paranoid — a code from the wild is untrusted
 * input, and a bad one should quietly do nothing rather than open a broken screen.
 */

/** The code, upper-cased, or null. Accepts ?room=abcd, &room=ABCD, and nothing else. */
export function roomFromUrl(search: string): string | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const raw = params.get('room');
  if (!raw) return null;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return code.length === 4 ? code : null;
}

/** The URL to send someone. Kept here so the app and the share sheet cannot disagree about the shape. */
export function roomUrl(code: string, base: string): string {
  const url = new URL(base);
  url.searchParams.set('room', code.toUpperCase().slice(0, 4));
  return url.toString();
}
