/**
 * The Read — question bank and prizes. Plain data, no logic.
 *
 * SELF_QUESTIONS: the subject answers about themselves (four options each).
 * US_QUESTIONS: the Final Read, the leader answers and the trailer reads them.
 * IDs are stable: a session remembers what it used so a rematch never repeats a
 * question until the whole bank is spent.
 *
 * 32 self questions = four full games (8 each) with no repeat;
 * 10 us questions = ten rematches before the Final Read reshuffles.
 */
export interface ReadQuestion {
  id: string;
  q: string;
  options: [string, string, string, string];
}

export const SELF_QUESTIONS: ReadQuestion[] = [
  { id: 's1', q: 'It is late and the door is closed. What do you want first?', options: ['A slow kiss', 'Talk for a while', 'Hands, right away', 'Tease me first'] },
  { id: 's2', q: 'Where do you want to be touched first?', options: ['Neck', 'Back', 'Hands', 'Wherever you look next'] },
  { id: 's3', q: 'What makes you feel most wanted?', options: ['Being looked at', 'Being told', 'Undressed slowly', 'Pulled close'] },
  { id: 's4', q: 'Which compliment lands hardest?', options: ['You are gorgeous', 'You are mine', 'Best I have ever had', 'You make me feel safe'] },
  { id: 's5', q: 'What ruins the mood fastest?', options: ['Phone buzzing', 'Cold hands', 'Feeling rushed', 'Too much thinking'] },
  { id: 's6', q: 'Your pace tonight?', options: ['Slow burn', 'Steady and sure', 'Faster than usual', 'Slow, then wild'] },
  { id: 's7', q: 'Favourite place to be kissed?', options: ['Lips', 'Neck', 'Ear', 'Wrist'] },
  { id: 's8', q: 'When you want me, what do you do?', options: ['Hold my look', 'Touch my arm', 'Say something bold', 'Get quiet and close'] },
  { id: 's9', q: 'What is the fastest way to your heart?', options: ['Good food', 'A long hug', 'A real talk', 'Making you laugh'] },
  { id: 's10', q: 'Which one are you?', options: ['Sweet', 'Playful', 'Intense', 'A tease'] },
  { id: 's11', q: 'What do you want to hear when the lights go low?', options: ['Tell me what you want', 'Say my name', 'Thought about you all day', 'You are mine tonight'] },
  { id: 's12', q: 'Where do your eyes go first?', options: ['Eyes', 'Lips', 'Hands', 'Neck'] },
  { id: 's13', q: 'Which night sounds best right now?', options: ['Slow and soft', 'Hot and quick', 'Playful and naughty', 'All night, no rush'] },
  { id: 's14', q: 'What turns you on most?', options: ['Confidence', 'Curiosity', 'Playfulness', 'How you look at me'] },
  { id: 's15', q: 'When do you feel closest to me?', options: ['In bed', 'In the car', 'In the kitchen', 'Just before sleep'] },
  { id: 's16', q: 'Which do you like more?', options: ['Giving in', 'Taking the lead', 'Being teased', 'Being told what to do'] },
  { id: 's17', q: 'How do you take a compliment?', options: ['Straight to the heart', 'With a laugh', 'With a blush', 'With a kiss back'] },
  { id: 's18', q: 'Which kiss is yours?', options: ['Soft and slow', 'Long and deep', 'Quick on the run', 'From behind'] },
  { id: 's19', q: 'What is the best part of the night?', options: ['The build-up', 'The moment it clicks', 'The cuddle after', 'The morning after'] },
  { id: 's20', q: 'Which touch could you take more of?', options: ['Back scratches', 'Hands in your hair', 'Neck kisses', 'Held from behind'] },
  { id: 's21', q: 'Which sound from me do you love most?', options: ['My laugh', 'My voice, low', 'My sigh', 'Me saying your name'] },
  { id: 's22', q: 'How do you like to start?', options: ['With a look', 'With a kiss', 'With a joke', 'With a touch'] },
  { id: 's23', q: 'What is your favourite thing to hear after?', options: ['That was good', 'I love you', 'Stay right here', 'Round two?'] },
  { id: 's24', q: 'How do you want to be held?', options: ['Tight and close', 'Spooned', 'Head on your chest', 'By the hand'] },
  { id: 's25', q: 'What is your biggest weakness in bed?', options: ['A slow kiss', 'A firm hand', 'A low voice', 'Being told what to do'] },
  { id: 's26', q: 'Which room would you pick?', options: ['The bedroom', 'The shower', 'The kitchen', 'The sofa'] },
  { id: 's27', q: 'What makes you laugh mid-moment?', options: ['A clumsy move', 'A silly line', 'A tickle', 'Nothing — I stay serious'] },
  { id: 's28', q: 'What do you want more of?', options: ['Long kisses', 'Slow mornings', 'Late nights', 'Surprises'] },
  { id: 's29', q: 'How do you feel about the lights?', options: ['Lights on', 'Candlelight', 'Total dark', 'Whatever you pick'] },
  { id: 's30', q: 'Which is the better tease?', options: ['A slow undress', 'A text at noon', 'A hand on the knee', 'A long stare'] },
  { id: 's31', q: 'What is your move when you want more?', options: ['I say it', 'I pull you closer', 'I go quiet', 'I take your hand'] },
  { id: 's32', q: 'Which promise do you love most?', options: ['I will be gentle', 'I will not stop', 'I will make it about you', 'I will take my time'] },
];

export const US_QUESTIONS: ReadQuestion[] = [
  { id: 'u1', q: 'Which is most us?', options: ['Laughing in bed', 'Long talks', 'Quiet mornings', 'Getting away'] },
  { id: 'u2', q: 'What is our best ritual?', options: ['Slow mornings', 'Late-night talks', 'Cooking together', 'Long drives'] },
  { id: 'u3', q: 'What do we do best?', options: ['Talk all night', 'Tease each other', 'Comfort each other', 'Hide from the world'] },
  { id: 'u4', q: 'What is our superpower?', options: ['Making each other laugh', 'Reading each other', 'Surviving the chaos', 'Turning boring into fun'] },
  { id: 'u5', q: 'What do we need most this week?', options: ['A night in', 'A night out', 'A long lie-in', 'A good laugh'] },
  { id: 'u6', q: 'Which word fits us?', options: ['Playful', 'Steady', 'Wild', 'Tender'] },
  { id: 'u7', q: 'What is our best kind of night?', options: ['Spontaneous', 'Planned and slow', 'Out with friends', 'Just us, home'] },
  { id: 'u8', q: 'Where would we run away to?', options: ['A beach', 'A cabin', 'A city', 'Somewhere new'] },
  { id: 'u9', q: 'What do we argue about best?', options: ['Where to eat', 'The playlist', 'Who drives', 'Nothing serious'] },
  { id: 'u10', q: 'What do you love most about us?', options: ['We laugh', 'We listen', 'We stay', 'We try'] },
];

/** The prize the winner picks at the end (never a card, never a score). */
export const PRIZES: { name: string; text: string }[] = [
  { name: 'First touch', text: 'You choose where the first kiss lands tonight.' },
  { name: 'Breakfast', text: 'They make your favourite breakfast in the morning.' },
  { name: 'The next pick', text: 'You choose the next game, and they play with no complaints.' },
];
