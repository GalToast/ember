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
// Reject, never truncate/strip (audit #67): ABCDE used to open ABCD and
// xxABCD opened XXAB — a different couple's room, silently.
check('a long code is refused, not truncated into another room', roomFromUrl('?room=ABCDE') === null);
check('a prefixed code is refused, not stripped into another room', roomFromUrl('?room=xxABCD') === null);
check('punctuation is refused, not stripped', roomFromUrl('?room=AB-CD') === null);
check('confusable letters outside the alphabet are refused', roomFromUrl('?room=IO01') === null);
check('a hostile value is refused outright', roomFromUrl('?room=<script>') === null);
check('digits from the alphabet are accepted', roomFromUrl('?room=AB23') === 'AB23');
check('a leading ? is optional', roomFromUrl('room=ABCD') === 'ABCD');
check('the url builder round-trips', roomFromUrl(new URL(roomUrl('abcd', 'https://x.test/app')).search) === 'ABCD');
check('the url builder keeps the base', roomUrl('ABCD', 'https://x.test/app').startsWith('https://x.test/app?'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
