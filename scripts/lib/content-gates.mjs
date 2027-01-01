/**
 * content-gates — the shared content rules for lint-decks, apply-reviews and
 * backfill-card-metadata (fix300 lane B: bugs #6-8, #61-70).
 *
 * One definition, three consumers, so a rewrite tool can never again apply a
 * card the linter would reject (bug #61: apply-reviews rewrote spark-001 to
 * tie/blindfold/film/vibrator and applied it at level 1 with tags []).
 *
 * Rules encoded here:
 *  - HARD BANS (CONTENT-GUIDE): breath play / hand-on-throat, third parties
 *    physically present, sexual acts where strangers/the public can see or
 *    hear. Imagined audiences and at-home role-play frames are NOT banned —
 *    the patterns target a real third party or real public exposure.
 *  - TAG SIGNALS: clear act/dynamic wording in card text requires the matching
 *    strike-out tag. A false negative here deals a card the couple struck
 *    out, so patterns are deliberately plain-language, not exhaustive NLP.
 *  - SOFTEN ESCALATION: a soften variant may not introduce an act category
 *    (oral/penetration/anal/toys/restraint/blindfold/photos-video) that the
 *    parent text does not already carry. De-escalating into a barrier
 *    (clothed grind) or hands/mouth is fine.
 *  - hands-mouth-only means hands/mouth are the stimulus: no object stimulus
 *    (wax, ice, spoon, feather, towel) and no other body part doing the work.
 *  - underwear-on means the act happens through/over underwear or fully
 *    clothed. Socks/stockings/a shirt staying on is not underwear-on.
 *  - together means both partners act simultaneously (schema.ts). Take-turns
 *    is sequential, and truth/topic discussion is not "together".
 *  - A dare/challenge stating a duration carries a timebox, unless the
 *    duration is a penalty/future/interval frame (TIMEBOX_EXCLUDE, each with
 *    a reason). "a second line" is an ordinal, not a duration.
 *  - speak must not duplicate a line already quoted in the card text: the
 *    Say panel would repeat the prompt verbatim.
 *  - soften must actually soften: near-identical token sets are a no-op.
 *  - Derived love labels (extreme/mindfuck): gifts needs a tangible gift,
 *    service needs a service act (worship is not service), time needs a
 *    shared-time activity (a mirror/gaze is not quality time).
 */

// Heat bands per deck (owner decision 2026-11-10; mindfuck ruling 5678).
export const LEVELS = { spark: [1, 2], closer: [2, 3], slowburn: [3, 4], afterdark: [4, 5, 6], curious: [2, 3, 4, 5, 6], inferno: [4, 5, 6, 7, 8, 9, 10], extreme: [7, 8, 9, 10], mindfuck: [8, 9, 10] };

export const TAG_VOCAB = new Set([
  'anal', 'blindfold', 'dirty-talk', 'hands-mouth-only', 'oral', 'outside-bedroom',
  'penetration', 'photos-video', 'power-play', 'restraint', 'role-play',
  'teasing-denial', 'toys', 'underwear-on', 'watched', 'watching',
]);

// ---- hard bans -------------------------------------------------------------
// Each entry: [label, pattern]. Applied to text, soften, speak and art_spec.
export const HARD_BANS = [
  ['breath-play', /\b(chok\w*|strangl\w*|breath ?play)\b/i],
  ['hand-on-throat', /\bhands?\b[^.]{0,30}\b(throat)\b/i],
  ['hand-on-throat', /\bhand (on|around|at) (their|her|his|your) (throat|neck)\b/i],
  ['hand-on-throat', /\bhold (her|him|them) by [^.]{0,25}\bneck\b/i],
  ['hand-on-throat', /\bhand on the back of (their|her|his|your) neck\b/i],
  ['hand-on-throat', /\bhand at the back of (her|his|their|your) neck\b/i],
  ['hand-on-throat', /\bhands? at (the |her |his |their )?throat\b/i],
  ['throat-pressure', /\bthroat pressure\b/i],
  ['cover-mouth', /\bcover (their|her|his|your) mouth\b|\bhand over (her|his|their) mouth\b/i],
  ['ribbon-around-neck', /\b(ribbon|scarf|rope|cord) around (their|her|his|your) (neck|throat)\b/i],
  ['third-party-present', /\bfriends?\b[^.]{0,40}\b(two feet away|nearby|next room|same room|watching you|can hear)\b/i],
  ['third-party-hearing', /\bneighbou?rs?\b[^.]{0,40}\b(hear|hearing|lights|listen\w*)\b/i],
  ['third-party-hearing', /\bperform\w* for thin walls\b|\bthin walls\b[^.]{0,30}\bperform/i],
  ['public-act', /\b(produce aisle|grocery run|off at checkout)\b/i],
  ['public-act', /\bpassersby\b/i],
  ['public-act', /\banyone could see\b|\bwho could see if\b/i],
  ['public-act', /\bcrowded dinner party\b/i],
  ['public-act', /\bfront door unlocked\b/i],
  ['public-act', /\bcurtains (open|wide)\b[^.]{0,80}\b(fuck|naked|glass|exhibition)\b/i],
  ['public-act', /\bwindow\b[^.]{0,60}\blights on\b[^.]{0,60}\b(fuck|naked|glass)\b/i],
  ['third-party-invited', /\bshow someone what\b/i],
];

// ---- tag signals -----------------------------------------------------------
// Clear wording -> required tag. Text only: tags describe the card's act;
// soften-only introductions are handled by the escalation rule instead.
export const TAG_SIGNALS = {
  oral: /\b(oral|blowjob|deepthroat|eat (her|him|them)( out)?|eaten out|eating (her|him|them) out|go(es)? down on|head goes down on|get (her|him|them) off with your mouth|use your mouth on (her|him|them)|mouth on (her|his|their) (pussy|cock|clit|ass)|lick\w* (her|his|their) (pussy|clit|cock|ass)|suck\w* (her|his|their|him) (cock|pussy|clit|balls)|suck (him|her|them) off|tongue (on|in|around) (her|his|their) (pussy|clit|cock)|face.?fuck|fuck (her|his|their) mouth|in (her|his|their) mouth|cock in (her|his|their) throat|rim(ming|med)? (her|him|them)|mouth does the playing)\b/i,
  'dirty-talk': /\b(dirty talk|talk dirty|filthy (words|detail|sentence|talk)|dirtiest words|beg\w* out loud|beg in full sentences|full sentences|narrat\w+|describe[^.]{0,50}out loud|say my name|count (down|out loud)|countdown (dare|tease)|whisper\w* filth|say the words out loud|tell (her|him|them) exactly|praise every second)\b/i,
  'power-play': /\b(give orders|obey|obedience|permission game|ask (for|before) permission|in charge|decides nothing|ownership|owned for|command (her|him|them|onto)|cum on command|orgasm on command|on command|not allowed to (cum|come|touch)|forbidden to cum|instructions? obeyed|follow (my|your) instructions|you may serve|serve me now)\b/i,
  'teasing-denial': /\b(edge (her|him|them|yourself)|edging|on the edge of (cumming|coming|orgasm)|to the edge|edge game|denied|denial|no orgasm|not allowed to (cum|come)|ruin (her|his|their)|tease (her|him|them|his|her) (pussy|cock|clit|entrance)|teased him|teasing before|bring (them|her|him) to the edge|hold (them|her|him) at the edge)\b/i,
  watching: /\b(they watch you|watch you (work|use|deny|do it)|watch (her|him|them) (touch|edge|take|use|deny|work|perform|masturbat\w*|come|cum|fall apart|throb|wear)|watching (them|her|him) wear|watch your partner|watch the whole|only job is to watch|eyes on (your partner|theirs|yours|his|hers)|mirror[^.]{0,60}watch|watch[^.]{0,40}mirror)\b/i,
  watched: /\b(being watched|watched back|perform\w* for (the|an|your)|imagined audience|audience in your head|on display|watch you (spit|work|use|deny|do it)|they watch you|allowed to watch you)\b/i,
  penetration: /(?<!want to |would |'d |how you )\bfuck (her|him|them|you)\b|\binside (her|him|them|you)\b|\bthrust\w* (into|in) (her|him|them|you)\b|\bride (him|her|them|you|your)\b|\bfingers? (deep inside|inside (her|him|them))\b|\bcock in (her|him|them)\b|\bpegging\b|\bstrap-on\b|(?<!no )\bpenetrat\w+\b/i,
  anal: /\b(anal|in (her|his|their) ass|rimming|butt plug|pegging)\b/i,
  toys: /\b(vibrator|dildo|wand|plug|strap-on|bullet vibe|remote vibe|sex toy)\b/i,
  blindfold: /\bblindfold\w*\b/i,
  restraint: /\b(tied (up|down|to the|to a)|tie (her|him|them|wrists)|cuffs|rope|pin (her|him|them) (wrists|ankles|down)|pinned (wrists|ankles|hips)|held down|hands behind (your|their|her|his) back|bound (wrists|ankles|hands))\b/i,
  'role-play': /\b(roleplay|role-play|in character|pretending to be|stay in role)\b/i,
  'photos-video': /\b(filming|take a (clothed )?photo|record (it|the|yourselves|us)|phone on (a )?tripod|selfie|video gets watched)\b/i,
  'underwear-on': /\b(through (her|his|their|your) underwear|through the fabric|straddle them fully clothed|fully clothed[^.]{0,60}(grind|friction|aching)|everything stays on|clothes stay on|clothed grind|grind[^.]{0,30}clothed|plug under clothes|bullet (vibe )?in (her|his|their) panties|over clothing|hand in pants|both of you clothed|underwear comes off only|underwear stays on)\b/i,
};
// Sixty-nine is oral unless the card explicitly makes it hands-only.
const ORAL_EXCEPTION = /\bsixty-nine, hands only\b/i;

export function tagSignalsIn(text) {
  const out = [];
  if (typeof text !== 'string') return out;
  for (const [tag, re] of Object.entries(TAG_SIGNALS)) {
    if (tag === 'oral' && ORAL_EXCEPTION.test(text)) continue;
    if (re.test(text)) out.push(tag);
  }
  return out;
}

// Soften may not introduce these categories absent from the parent text.
export const ESCALATION_TAGS = ['oral', 'penetration', 'anal', 'toys', 'restraint', 'blindfold', 'photos-video'];
// Pinning in a soften is restraint even when the parent is a wall/bed card.
const SOFTEN_RESTRAINT = /\b(pin (them|her|him)|pinned and used|pin them)\b/i;
// Fingers-deep / finger-inside in a soften is penetration.
const SOFTEN_PENETRATION = /\b(fingers deep|finger inside|one finger inside|fingers inside)\b/i;
// "slow oral" / "oral portions" in a soften is oral even without a body part.
const SOFTEN_ORAL = /\b(slow oral|oral portions|oral instead)\b/i;

export function softenSignalsIn(text) {
  const out = new Set(tagSignalsIn(text));
  if (typeof text === 'string') {
    if (SOFTEN_RESTRAINT.test(text)) out.add('restraint');
    if (SOFTEN_PENETRATION.test(text)) out.add('penetration');
    if (SOFTEN_ORAL.test(text)) out.add('oral');
  }
  return [...out];
}

// ---- hands-mouth-only ------------------------------------------------------
const HMO_OBJECT = /\b(candle|wax|ice( cube)?|chilled spoon|spoon (along|on her skin|pressed)|feather(?![-\w])|paddle|hot towel|towel over (his|her|their))\b/i;
const HMO_OTHER_BODY = /\b(cock between (their|her|his) feet|between your tits|heel of your foot on|foot between their thighs)\b/i;

// ---- together --------------------------------------------------------------
export const TOGETHER_SEQUENTIAL = /\b(take turns|trade places|swap (places|roles)|switch (places|roles)|alternat\w+ (rounds|sentences|lines|who)|one at a time|your turn|their turn|then (swap|switch|trade)|each (takes|gets) a turn|(ninety|sixty|thirty|ten|five|two|three) (seconds|minutes) each)\b/i;
export const TOGETHER_SIMULTANEOUS = /\b(sixty-nine|at the same time|, simultaneous:|both touch yourselves|sync your breathing|both of you touch|edge each other at the same time)\b/i;

// ---- durations / timebox ---------------------------------------------------
const NUM_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
  thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90,
};
// Plural units, or singular only with an explicit count/full ("one minute",
// "a full minute") — never "a second line/time/confession" (ordinal).
const DURATION = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty-five|forty|sixty|ninety)[ -](?:full |slow |long |quiet )?(seconds|minutes|mins)\b|\b(?:a|an|one) (?:full |slow |long |quiet )?(minute)\b|\b(\d+) (second|minute)\b/i;

export function statedDurationSeconds(text) {
  if (typeof text !== 'string') return undefined;
  const m = text.match(DURATION);
  if (!m) return undefined;
  if (m[3]) return 60; // a/one (full) minute
  const nRaw = m[1] ?? m[4];
  const unit = m[2] ?? m[5];
  const n = /^\d+$/.test(nRaw) ? Number(nRaw) : NUM_WORDS[nRaw.toLowerCase()];
  if (!n) return undefined;
  const seconds = /^min/i.test(unit) ? n * 60 : n;
  return seconds >= 10 && seconds <= 1500 ? seconds : undefined;
}

// Durations that are not the card's timer: penalty pauses, future frames,
// interval cadences, tomorrow triggers. Each entry is a reviewed exception.
export const TIMEBOX_EXCLUDE = new Set([
  'extreme-EXA-017', // begging earns ten seconds at a time
  'extreme-EXA-029', // two minutes as the fine
  'extreme-EXA-046', // freeze five seconds when the chime rings
  'extreme-EXB-002', // stop five seconds when hips lift
  'extreme-EXB-006', // looking away costs ten seconds held down
  'extreme-EXB-033', // quiet more than ten seconds -> speed up
  'extreme-EXC-008', // wait ten seconds and start again (penalty pause)
  'extreme-EXC-013', // looking away costs the reward for thirty seconds
  'extreme-EXC-022', // tongue absent more than three seconds counts a miss
  'extreme-EXC-023', // five seconds of air between rounds
  'extreme-EXD-014', // wrong depth earns ten seconds still
  'extreme-EXD-026', // cold blast five seconds when movement stops
  'extreme-EXD-028', // round three within five minutes of round two (gap)
  'extreme-EXD-036', // pace staircase: one thrust every two seconds
  'extreme-EXE-009', // cold water five seconds, three shocks
  'extreme-EXF-007', // truth: sentence every thirty seconds (interval)
  'extreme-EXF-034', // follow instruction within two seconds
  'extreme-EXG-002', // stop dead three seconds per thrust up
  'extreme-EXH-033', // wrong answer, everything stops ten seconds
  'extreme-EXH-040', // twenty slow minutes of build-up pacing, not a timer
  'extreme-EXI-013', // wand pulled away ten seconds (penalty)
  'extreme-EXI-036', // hole ignored more than ten seconds -> double
  'extreme-EXK-023', // "inside a minute" idiom, not a timer
  'extreme-EXK-028', // everything stops a full minute (penalty)
  'mindfuck-023',    // ten minutes BEFORE it happens (recall frame)
  'mindfuck-051',    // what you will do in ten minutes (future frame)
  'mindfuck-129',    // narrated countdown schedule, not this card's timer
  'mindfuck-153',    // truth: stare ten seconds before each kiss (interval)
  'mindfuck-257',    // wait three seconds, then deliver lighter (beat)
  'mindfuck-380',    // tomorrow's three-second look, not tonight's timer
  'mindfuck-381',    // tomorrow's party touch, three seconds
  'mindfuck-384',    // costs a minute of edging tomorrow night
  'mindfuck-386',    // reminder fires tomorrow; ten seconds then, not now
  'afterdark-070',   // truth: excuse yourselves five minutes later (frame)
]);

// ---- soften similarity -----------------------------------------------------
export function softenSimilarity(text, soften) {
  const norm = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean));
  const a = norm(text); const b = norm(soften);
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const w of a) if (b.has(w)) hit++;
  return hit / Math.max(a.size, b.size);
}

// ---- derived love labels ---------------------------------------------------
const GIFT_OBJECT = /\b(gift|present|token|prize|keepsake|flower|chocolate|wine|treat|surprise)\b/i;
const SERVICE_ACT = /\b(massage|bath|feed\w*|undress\w*|aftercare|prepare|pamper\w*|spoil\w*|serve|serving|cook\w*|pour\w*|wash\w*|brush\w*|take care|attend\w*)\b/i;
const TIME_ACTIVITY = /\b(date|dinner|movie|film|walk|coffee|breakfast|dance|song|music|morning|breakfast|shared time|quality time)\b/i;

/**
 * Love derivation v2 (fix300 #70). v1 routed begging->gifts (earn/reward),
 * worship->service, mirror/gaze->time. v2: gifts/service/time require their
 * actual object/act/activity; a physical dare/challenge is touch unless
 * speech is the whole act; truth/topic is words.
 */
export function deriveLove(card) {
  const text = card.text || '';
  const tags = card.tags || [];
  if (GIFT_OBJECT.test(text) && /\b(gift|present|keepsake|flower|surprise)\b/i.test(text)) return 'gifts';
  if (SERVICE_ACT.test(text) && !/\bworship/i.test(text)) {
    // Massage/bath/feeding as the act itself, not a prelude word.
    if (/\b(massage|bath|feed\w*|aftercare|pamper\w*|spoil\w*|wash\w*|brush\w*)\b/i.test(text)) return 'service';
  }
  if (card.type === 'truth' || card.type === 'topic') return 'words';
  // Begging/narrating in full sentences is speech-primary even mid-act:
  // mindfuck-017 (beg in full sentences) routed to gifts under v1, then to
  // touch under a naive physical-first rule. Words is the act.
  if (/\b(beg in full sentences|full sentences|narrat\w+|confess\w*)\b/i.test(text)) return 'words';
  const physical = tags.some((t) => ['penetration', 'oral', 'anal', 'toys', 'hands-mouth-only'].includes(t))
    || /\b(fuck|touch|kiss|stroke|lick|suck|grind|mouth|hands?|fingers?)\b/i.test(text);
  const speechAct = /\b(narrat\w+|describe|confess|say|tell|whisper|beg|praise|count|repeat|announce|declare|report|talk)\b/i.test(text);
  if (physical && !speechAct) return 'touch';
  if (speechAct && !tags.some((t) => ['penetration', 'oral', 'anal', 'toys'].includes(t))) return 'words';
  if (physical) return 'touch';
  if (TIME_ACTIVITY.test(text)) return 'time';
  return speechAct ? 'words' : 'touch';
}

// ---- the gate --------------------------------------------------------------
/**
 * Content errors for one card. `deckId` scopes the derived-love guard to the
 * decks whose love labels were machine-derived (extreme/mindfuck); hand
 * labels elsewhere (a playlist as a gift, submission as service) stand.
 */
export function cardGateErrors(card, deckId) {
  const errors = [];
  const tags = Array.isArray(card.tags) ? card.tags : null;
  for (const field of ['text', 'soften', 'speak', 'art_spec']) {
    const v = card[field];
    if (typeof v !== 'string') continue;
    const seen = new Set();
    for (const [label, re] of HARD_BANS) {
      if (re.test(v) && !seen.has(label)) { seen.add(label); errors.push(`hard ban (${label}) in ${field}`); }
    }
  }
  // Tag signals: only where the card carries a tags array at all (closer is
  // untagged by design; a missing field is unreviewed, lint-deck-tags owns it).
  if (tags) {
    for (const tag of tagSignalsIn(card.text)) {
      if (!tags.includes(tag)) errors.push(`text signals "${tag}" but tags lack it`);
    }
    if (tags.includes('underwear-on') && !TAG_SIGNALS['underwear-on'].test(card.text || '')) {
      errors.push('underwear-on tagged but no through/over-underwear or clothed act in text');
    }
    if (tags.includes('hands-mouth-only')) {
      if (HMO_OBJECT.test(card.text || '') && !/\b(imaginary|does not exist|no real ice)\b/i.test(card.text || '')) errors.push('hands-mouth-only but an object is the stimulus');
      if (HMO_OTHER_BODY.test(card.text || '')) errors.push('hands-mouth-only but another body part does the work');
      if (tags.some((t) => ['penetration', 'anal', 'toys'].includes(t))) {
        errors.push('contradictory tags: hands-mouth-only with penetration/anal/toys');
      }
    }
  }
  // Soften escalation: new act category absent from parent text.
  if (typeof card.soften === 'string') {
    const parent = new Set([...tagSignalsIn(card.text), ...(tags || [])]);
    for (const tag of softenSignalsIn(card.soften)) {
      if (ESCALATION_TAGS.includes(tag) && !parent.has(tag)) {
        errors.push(`soften introduces "${tag}" absent from parent text`);
      }
    }
    if (typeof card.text === 'string' && softenSimilarity(card.text, card.soften) >= 0.9) {
      errors.push('soften is near-identical to text (softens nothing)');
    }
  }
  // Speak duplicated in text.
  if (typeof card.speak === 'string' && typeof card.text === 'string') {
    const line = card.speak.trim().toLowerCase().replace(/[.!?]$/, '');
    if (line && card.text.toLowerCase().includes(line)) {
      errors.push('speak line already quoted in text (Say panel duplicates prompt)');
    }
  }
  // Together semantics.
  if (card.together === true) {
    if (card.type === 'truth' || card.type === 'topic') errors.push('together=true on a truth/topic card (discussion is not simultaneous play)');
    if (TOGETHER_SEQUENTIAL.test(card.text || '')) errors.push('together=true but text is sequential (take turns/swap/alternate)');
  } else if ((card.type === 'dare' || card.type === 'challenge' || card.type === 'ice')
    && TOGETHER_SIMULTANEOUS.test(card.text || '')) {
    errors.push('simultaneous wording but together is not true');
  }
  // Timebox: stated duration on a dare/challenge needs a timer chip.
  if ((card.type === 'dare' || card.type === 'challenge') && !card.timebox
    && statedDurationSeconds(card.text) !== undefined && !TIMEBOX_EXCLUDE.has(card.id)) {
    errors.push('text states a duration but card has no timebox');
  }
  // Derived love guards.
  if (deckId === 'extreme' || deckId === 'mindfuck') {
    if (card.love === 'gifts' && !GIFT_OBJECT.test(card.text || '')) {
      errors.push('love=gifts but no gift/token/treat object in text (derived-label misroute)');
    }
    if (card.love === 'service' && !SERVICE_ACT.test(card.text || '')) {
      errors.push('love=service but no service act in text (worship is not service)');
    }
    if (card.love === 'time' && !TIME_ACTIVITY.test(card.text || '')) {
      errors.push('love=time but no shared-time activity in text (mirror/gaze is not quality time)');
    }
  }
  return errors;
}
