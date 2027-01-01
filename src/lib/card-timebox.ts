/**
 * Card timer derivation (fix300 #68).
 *
 * The soften variant used to clear the timebox outright, so 151 softens that
 * state their own duration ("one slow minute") rendered with no timer chip,
 * and every other soften lost the card's timer too. The soft take keeps a
 * timer: the soften's own stated duration when it states one, otherwise the
 * card's timebox.
 *
 * Duration parsing mirrors scripts/lib/content-gates.mjs
 * statedDurationSeconds: plural units, or singular only with an explicit
 * count/full — never "a second line/time" (ordinal). Penalty/future frames
 * in a soften ("earns ten seconds", "tomorrow") are not its timer.
 */

const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
  thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90,
};
const DURATION = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty-five|forty|sixty|ninety)[ -](?:full |slow |long |quiet )?(seconds|minutes|mins)\b|\b(?:a|an|one) (?:full |slow |long |quiet )?(minute)\b|\b(\d+) (second|minute)\b/i;
const NOT_A_TIMER = /\b(earns?|costs?|tomorrow|penalty|fine|forfeit)\b[^.]{0,40}$/i;

export function statedDurationSeconds(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const m = text.match(DURATION);
  if (!m || m.index === undefined) return undefined;
  // "begging earns ten seconds" / "costs a minute tomorrow" — penalty frame.
  if (NOT_A_TIMER.test(text.slice(Math.max(0, m.index - 48), m.index))) return undefined;
  if (/\btomorrow\b/i.test(text.slice(m.index, m.index + 48))) return undefined;
  if (m[3]) return 60;
  const nRaw = m[1] ?? m[4];
  const unit = m[2] ?? m[5];
  const n = /^\d+$/.test(nRaw) ? Number(nRaw) : NUM_WORDS[nRaw.toLowerCase()];
  if (!n) return undefined;
  const seconds = /^min/i.test(unit) ? n * 60 : n;
  return seconds >= 10 && seconds <= 1500 ? seconds : undefined;
}

/** Timer for the softened take: soften's stated duration, else the card's. */
export function softenTimebox(card: { soften?: string; timebox?: number }): number | undefined {
  return statedDurationSeconds(card.soften) ?? card.timebox;
}
