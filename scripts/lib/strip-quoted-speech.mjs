/**
 * Remove quoted speech while preserving apostrophes inside words.
 *
 * The old `'[^']*'` regex treated contractions and possessives as quote delimiters,
 * which could expose first-person words inside legal quoted speech (or hide real
 * narrator first-person outside quotes). A single quote is a delimiter only when
 * it is not between two word characters; double quotes have no apostrophe ambiguity.
 */
const WORD_CHAR = /[A-Za-z0-9_]/;
const isWordChar = (char) => Boolean(char && WORD_CHAR.test(char));

export function stripQuotedSpeech(text) {
  let output = '';
  let quote = null;
  let quoteStart = -1;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const prev = text[i - 1];
    const next = text[i + 1];

    if (quote === '"') {
      if (char === '"') {
        quote = null;
        output += ' ';
      }
      continue;
    }

    if (quote === "'") {
      if (char === "'" && !(isWordChar(prev) && isWordChar(next))) {
        quote = null;
        output += ' ';
      }
      continue;
    }

    if (char === '"') {
      quote = '"';
      quoteStart = i;
      continue;
    }

    if (char === "'" && next && !/\s/.test(next) && !(isWordChar(prev) && isWordChar(next))) {
      quote = "'";
      quoteStart = i;
      continue;
    }

    output += char;
  }

  // Fail closed: an unclosed quote is not treated as quoted speech, so the rest of the
  // card remains visible to the sense gate instead of being silently hidden.
  if (quote !== null) output += text.slice(quoteStart);

  return output;
}
