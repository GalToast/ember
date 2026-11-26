/**
 * The typing classifier decides whether a rule-based `type` derivation is viable, so its three
 * outcomes must be right on clear shapes. Fixtures only — no card text from the real drop.
 */
import { classifyType } from '../scripts/analyze-extreme-typing.mjs';

let failed = 0;
const ok = (n, c, d = '') => {
  if (c) console.log(`ok   ${n}`);
  else {
    failed++;
    console.log(`FAIL ${n}${d ? ' — ' + d : ''}`);
  }
};

ok('imperative verb is classified imperative', classifyType('Take her hand and wait.') === 'imperative');
ok('leading quote does not break detection', classifyType('"Kiss her once, then stop."') === 'imperative');
ok('question mark is classified question', classifyType('What do you want most?') === 'question');
ok('wh-word without a question mark is a question', classifyType('How long can you hold it') === 'question');
ok('narrative sentence is ambiguous', classifyType('She waits for you to decide.') === 'ambiguous');
ok('empty text is ambiguous, not a crash', classifyType('') === 'ambiguous');
ok('null is ambiguous', classifyType(null) === 'ambiguous');

console.log(failed === 0 ? '\nTYPING-ANALYSIS SELF-TEST PASS' : `\n${failed} typing-analysis check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
