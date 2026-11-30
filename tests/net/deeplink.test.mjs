/** Deep links: a code from the wild is untrusted input, and a bad one must quietly do nothing. */
import { roomFromUrl, roomUrl } from '../../src/lib/net/deeplink.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

check('a plain code is read', roomFromUrl('?room=ABCD') === 'ABCD');
check('lower case is accepted and normalised', roomFromUrl('?room=abcd') === 'ABCD');
check('other params do not interfere', roomFromUrl('?nodemo&room=WXYZ&staticDev=1') === 'WXYZ');
check('no code means null', roomFromUrl('?nodemo=1') === null);
check('empty means null', roomFromUrl('') === null);
check('a short code is refused rather than half-opened', roomFromUrl('?room=AB') === null);
check('a long code is truncated to four, not refused', roomFromUrl('?room=ABCDEF') === 'ABCD');
check('punctuation is stripped', roomFromUrl('?room=AB-CD') === 'ABCD');
// Any four letters/digits is a valid SHAPE; whether the room exists is the store's question, not the parser's.
// What must never survive is markup or punctuation.
const hostile = roomFromUrl('?room=<script>');
check('a hostile value is reduced to harmless alphanumerics', /^[A-Z0-9]{4}$/.test(hostile || ''), hostile);
check('a leading ? is optional', roomFromUrl('room=ABCD') === 'ABCD');
check('the url builder round-trips', roomFromUrl(new URL(roomUrl('abcd', 'https://x.test/app')).search) === 'ABCD');
check('the url builder keeps the base', roomUrl('ABCD', 'https://x.test/app').startsWith('https://x.test/app?'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
