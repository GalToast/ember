/**
 * The Read — question bank and prizes. Plain data, no logic.
 *
 * SELF_QUESTIONS: the subject answers about themselves (four options each).
 * US_QUESTIONS: the Final Read, both partners answer the same one.
 * IDs are stable: a session remembers what it used so a rematch never repeats a
 * question until the whole bank is spent.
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
];

export const US_QUESTIONS: ReadQuestion[] = [
  { id: 'u1', q: 'Which is most us?', options: ['Laughing in bed', 'Long talks', 'Quiet mornings', 'Getting away'] },
  { id: 'u2', q: 'What is our best ritual?', options: ['Slow mornings', 'Late-night talks', 'Cooking together', 'Long drives'] },
  { id: 'u3', q: 'What do we do best?', options: ['Talk all night', 'Tease each other', 'Comfort each other', 'Hide from the world'] },
  { id: 'u4', q: 'What is our superpower?', options: ['Making each other laugh', 'Reading each other', 'Surviving the chaos', 'Turning boring into fun'] },
  { id: 'u5', q: 'What do we need most this week?', options: ['A night in', 'A night out', 'A long lie-in', 'A good laugh'] },
  { id: 'u6', q: 'Which word fits us?', options: ['Playful', 'Steady', 'Wild', 'Tender'] },
];

/** The prize the winner picks at the end (never a card, never a score). */
export const PRIZES: { name: string; text: string }[] = [
  { name: 'First touch', text: 'You choose where the first kiss lands tonight.' },
  { name: 'Breakfast', text: 'They make your favourite breakfast in the morning.' },
  { name: 'The next pick', text: 'You choose the next game, and they play with no complaints.' },
];
