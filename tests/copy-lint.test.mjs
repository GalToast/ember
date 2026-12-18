// Unit tests for scripts/lint-copy.mjs + live corpus pass (#35).
// Run: node --experimental-strip-types --no-warnings tests/copy-lint.test.mjs
import { checkCopyString, collectViolations, copyFieldsOf, lintCorpus } from '../scripts/lint-copy.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

// pure checks
ok('clean sentence passes', checkCopyString('Tell them what you noticed today.') === null);
ok('placeholder TBD fails', checkCopyString('TBD').rule === 'no-placeholder-markers');
ok('placeholder todo fails (case-insensitive)', checkCopyString('todo: write this').rule === 'no-placeholder-markers');
ok('lorem ipsum fails', checkCopyString('lorem ipsum dolor').rule === 'no-placeholder-markers');
ok('empty string fails', checkCopyString('').rule === 'no-empty-fields');
ok('whitespace-only fails', checkCopyString('   ').rule === 'no-empty-fields');
ok('tab fails', checkCopyString('a\tb').rule === 'no-control-chars');
ok('newline fails', checkCopyString('a\nb').rule === 'no-control-chars');
ok('double space fails', checkCopyString('a  b').rule === 'whitespace-hygiene');
ok('leading/trailing whitespace fails', checkCopyString(' a').rule === 'whitespace-hygiene' && checkCopyString('a ').rule === 'whitespace-hygiene');
ok('apostrophes and curly quotes allowed', checkCopyString("You'll keep “this” — always.") === null);
ok('em dash and ellipsis allowed', checkCopyString('Wait… one more — then sleep.') === null);

// field extraction
const fakeGames = { games: [{ intro: 'Hi', warm: 'Bye', prompts: [{ text: 'Prompt' }] }, { intro: 'TBD', warm: 'Bye', prompts: [] }] };
ok('copyFieldsOf extracts games fields', copyFieldsOf(fakeGames, 'g').length === 5);
ok('collectViolations catches TBD in games', collectViolations(fakeGames, 'g').length === 1 && collectViolations(fakeGames, 'g')[0].field === 'g.games[1].intro');
const fakeDeck = { cards: [{ text: 'A card', soften: 'A softer card', speak: 'Say this', art_spec: 'TBD straight quote " ignored' }] };
ok('copyFieldsOf ignores art_spec', copyFieldsOf(fakeDeck, 'd').length === 3);
ok('collectViolations pass on clean deck', collectViolations(fakeDeck, 'd').length === 0);

// live corpus
const { files, violations } = lintCorpus();
ok('live corpus scanned (games + 8 decks)', files.length === 9, String(files.length));
ok('live corpus has zero copy violations', violations.length === 0, violations.slice(0, 3).map((v) => `${v.field}:${v.rule}`).join(', '));

console.log(`\n${fail === 0 ? 'COPY-LINT TESTS PASS' : 'COPY-LINT TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
