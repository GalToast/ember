import { stripQuotedSpeech } from '../scripts/lib/strip-quoted-speech.mjs';

let failed = 0;
const ok = (name, actual, expected) => {
  if (actual === expected) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

ok('double-quoted speech is removed', stripQuotedSpeech(`Say "my safe word" now.`), 'Say   now.');
ok('single-quoted speech is removed', stripQuotedSpeech(`Say 'my safe word' now.`), 'Say   now.');
ok('contraction before a quote does not desynchronize parsing', stripQuotedSpeech(`What's done is done; say 'I'm ready'.`), "What's done is done; say  .");
ok('contraction inside a quote does not close it early', stripQuotedSpeech(`Don't stop. Say 'That's my cock.'`), "Don't stop. Say  ");
ok('multiple quoted spans survive surrounding contractions', stripQuotedSpeech(`You're ready: 'my toy', then don't stop; 'I mean it'.`), "You're ready:  , then don't stop;  .");
ok('possessive apostrophe is not a quote delimiter', stripQuotedSpeech(`The toy's owner says 'my safe word'.`), "The toy's owner says  .");
ok('unquoted first person remains visible', stripQuotedSpeech(`Take my time. Say 'slowly'.`), 'Take my time. Say  .');
ok('slash inside quotes is removed', stripQuotedSpeech(`Say 'yes / no' once.`), 'Say   once.');
ok('slash outside quotes remains visible', stripQuotedSpeech(`Choose yes / no. Say 'slowly'.`), 'Choose yes / no. Say  .');
ok('unclosed single quote remains visible', stripQuotedSpeech(`Say 'my safe word`), `Say 'my safe word`);
ok('unclosed double quote remains visible', stripQuotedSpeech(`Say "my safe word`), `Say "my safe word`);

console.log(failed === 0 ? '\nQUOTE STRIPPER PASS' : `\n${failed} quote-stripper check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
