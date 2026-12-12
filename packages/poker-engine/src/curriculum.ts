import { Card, parseCards } from './cards.js';
import {
  HandCategory,
  compareHands,
  evaluateBestFive,
  evaluateFiveCardHand,
} from './evaluator.js';
import { calculatePotOdds } from './coach.js';
import { createRng } from './prng.js';

export type WorkshopGroupId = 'basics' | 'matching' | 'sequences_suits' | 'power_hands';

export interface HandWorkshopItem {
  id: string;
  group: WorkshopGroupId;
  orderRank: number; // 1 = High Card ... 10 = Royal Flush
  category: HandCategory;
  isRoyalFlush: boolean;
  name: string;
  oneSentenceDefinition: string;
  exampleCardIds: [string, string, string, string, string];
  nearMissCardIds: [string, string, string, string, string];
  nearMissTitle: string;
  nearMissExplanation: string;
  nearMissMistakeTag: string;
  buildStartCardIds: [string, string, string, string, string];
  buildPrompt: string;
  comparisonPrompt: string;
  comparisonHandAIds: [string, string, string, string, string];
  comparisonHandBIds: [string, string, string, string, string];
  comparisonExpectedWinner: 'a' | 'b' | 'tie';
  comparisonExplanation: string;
  freshCheckHandIds: [string, string, string, string, string];
  freshCheckIsTarget: boolean;
  freshCheckExplanation: string;
}

export interface TieBreakerCase {
  id: string;
  title: string;
  introducesTerm?: string;
  prompt: string;
  handAIds: [string, string, string, string, string];
  handBIds: [string, string, string, string, string];
  expectedWinner: 'a' | 'b' | 'tie';
  potChips?: number;
  explanation: string;
  mistakeTag: string;
}

export interface BestFiveExercise {
  id: string;
  title: string;
  guidedSuggestion: boolean;
  holeCardsUsageType: 'both' | 'one' | 'none' | 'equivalent_tie';
  prompt: string;
  holeCardIds: [string, string];
  boardCardIds: [string, string, string, string, string];
  explanation: string;
}

export interface FirstSessionDemoConfig {
  heroHoleCardIds: [string, string];
  opponentHoleCardIds: [string, string];
  boardCardIds: [string, string, string, string, string];
  pairVsHighCardAIds: [string, string, string, string, string];
  pairVsHighCardBIds: [string, string, string, string, string];
}

export const FIRST_SESSION_CONFIG: FirstSessionDemoConfig = {
  // Step 3: Pair of fours vs single Ace with 4 unrelated cards
  pairVsHighCardAIds: ['4s', '4d', '9c', '6h', '2s'],
  pairVsHighCardBIds: ['Ah', 'Kc', 'Jd', '8s', '3c'],
  // Step 5: Face-up demonstration using a simple pair of eights
  heroHoleCardIds: ['8h', 'Kc'],
  opponentHoleCardIds: ['Qd', '7s'],
  boardCardIds: ['8d', 'Js', '4c', '2h', '9s'],
};

/** Generate a fresh engine-verified Pair vs Ace-High example for Step 3 */
export function generateFreshPairVsHighCard(seed: string): {
  pairHand: Card[];
  highCardHand: Card[];
  pairOnLeft: boolean;
} {
  const rng = createRng(seed);
  const lowRanks = ['2', '3', '4', '5', '6', '7'] as const;
  const pairRank = rng.pick(lowRanks);
  const suits = ['s', 'h', 'd', 'c'] as const;
  const s1 = suits[rng.nextInt(4)];
  const s2 = suits[(suits.indexOf(s1) + 1 + rng.nextInt(3)) % 4];
  const fillerPool = ['9', 'T', 'J', 'Q', '8', '7', '6', '5', '4', '3', '2'].filter((r) => r !== pairRank);
  // Pick 3 non-consecutive ranks so we never accidentally make a straight
  const pairFillers = [fillerPool[0], fillerPool[3], fillerPool[6]];
  const pairHand = parseCards([
    `${pairRank}${s1}`,
    `${pairRank}${s2}`,
    `${pairFillers[0]}c`,
    `${pairFillers[1]}h`,
    `${pairFillers[2]}s`,
  ]);
  const highCardHand = parseCards(['Ad', 'Ks', 'Jc', '8h', '3d']);
  // Verify with engine
  const evPair = evaluateFiveCardHand(pairHand);
  const evHigh = evaluateFiveCardHand(highCardHand);
  if (evPair.category !== 'one_pair' || evHigh.category !== 'high_card') {
    return {
      pairHand: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardAIds),
      highCardHand: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardBIds),
      pairOnLeft: rng.next() > 0.5,
    };
  }
  return { pairHand, highCardHand, pairOnLeft: rng.next() > 0.5 };
}

export const WORKSHOP_GROUPS: readonly {
  id: WorkshopGroupId;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'basics',
    title: 'Group 1: The Basics',
    subtitle: 'Get comfortable with High Card and One Pair before adding more.',
  },
  {
    id: 'matching',
    title: 'Group 2: Matching Sets',
    subtitle: 'Two Pair and Three of a Kind — plus why Two Pair beats a single Pair of Aces.',
  },
  {
    id: 'sequences_suits',
    title: 'Group 3: Sequences & Suits',
    subtitle: 'Straight and Flush side by side: consecutive ranks vs matching suits.',
  },
  {
    id: 'power_hands',
    title: 'Group 4: Power Hands',
    subtitle: 'Full House, Four of a Kind, Straight Flush, and the Ace-high Royal Flush.',
  },
];

export const HAND_WORKSHOP_ITEMS: readonly HandWorkshopItem[] = [
  {
    id: 'high_card',
    group: 'basics',
    orderRank: 1,
    category: 'high_card',
    isRoyalFlush: false,
    name: 'High Card',
    oneSentenceDefinition:
      'Five unrelated cards with no pair, no five-in-a-row sequence, and no five of the same suit — ranked by your highest card.',
    exampleCardIds: ['As', 'Jd', '8c', '5h', '2s'],
    nearMissCardIds: ['Ah', 'Qh', '9h', '5h', '2h'],
    nearMissTitle: 'Looks scattered, but all five are hearts!',
    nearMissExplanation:
      'Even though the ranks have gaps and no pair, all five cards share the heart suit — so this is actually a Flush, much stronger than High Card.',
    nearMissMistakeTag: 'missed_flush_as_high_card',
    buildStartCardIds: ['Kd', 'Ks', '9c', '5h', '2d'],
    buildPrompt: 'Right now this has a pair of Kings. Replace one King with a different card so you have a High Card hand (no pair, straight, or flush).',
    comparisonPrompt: 'Both hands are High Card. Which one wins?',
    comparisonHandAIds: ['As', '9d', '7c', '4h', '2s'],
    comparisonHandBIds: ['Kh', 'Qd', 'Jc', '9s', '8h'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Ace-high beats King-high. For High Card hands, compare the single highest card first — the Ace wins immediately.',
    freshCheckHandIds: ['Qc', 'Td', '7s', '4h', '2c'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'No matching ranks, not 5 in a row, and mixed suits — this is a Queen-high High Card hand.',
  },
  {
    id: 'one_pair',
    group: 'basics',
    orderRank: 2,
    category: 'one_pair',
    isRoyalFlush: false,
    name: 'One Pair',
    oneSentenceDefinition:
      'Two cards of the same rank, plus three other unrelated cards.',
    exampleCardIds: ['8h', '8c', 'Kd', '5s', '2h'],
    nearMissCardIds: ['8h', '5h', 'Kd', '9c', '2s'],
    nearMissTitle: 'Two hearts, but different ranks',
    nearMissExplanation:
      '8♥ and 5♥ share a suit, not a rank. A pair ALWAYS requires matching ranks (same number or letter).',
    nearMissMistakeTag: 'pair_suit_confusion',
    buildStartCardIds: ['9s', 'Kd', '7c', '4h', '2s'],
    buildPrompt: 'Replace one card so that two cards share the exact same rank (One Pair).',
    comparisonPrompt: 'Which five-card hand wins: a small pair of Fours or an Ace-high hand?',
    comparisonHandAIds: ['4s', '4d', '9c', '6h', '2s'],
    comparisonHandBIds: ['Ah', 'Kc', 'Jd', '8s', '3c'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'ANY One Pair beats ANY High Card hand. Even a pair of Twos beats Ace-King-Queen-Jack-Nine.',
    freshCheckHandIds: ['Js', 'Jh', '9d', '6c', '3s'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'Two Jacks plus three unrelated cards make One Pair of Jacks.',
  },
  {
    id: 'two_pair',
    group: 'matching',
    orderRank: 3,
    category: 'two_pair',
    isRoyalFlush: false,
    name: 'Two Pair',
    oneSentenceDefinition:
      'Two cards of one rank, two cards of a second rank, and one leftover side card (the kicker).',
    exampleCardIds: ['Js', 'Jd', '5c', '5h', 'Ks'],
    nearMissCardIds: ['Js', 'Jd', 'Jc', '5h', 'Ks'],
    nearMissTitle: 'Three Jacks is NOT Two Pair',
    nearMissExplanation:
      'Having three matching cards is Three of a Kind — a stronger category than Two Pair. Two Pair has two separate pairs of two.',
    nearMissMistakeTag: 'two_pair_vs_trips',
    buildStartCardIds: ['Ts', 'Td', '6c', 'Qh', '2s'],
    buildPrompt: 'You already have one pair of Tens. Replace one of the other cards to create a second pair (Two Pair).',
    comparisonPrompt: 'Which wins: Two Pair (Fours and Twos) or One Pair of Aces?',
    comparisonHandAIds: ['4s', '4c', '2d', '2h', '7s'],
    comparisonHandBIds: ['As', 'Ah', 'Kd', 'Qc', 'Js'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Two Pair ALWAYS beats One Pair — even when the single pair is Aces! Having two separate pairs outranks any single pair.',
    freshCheckHandIds: ['9h', '9c', '3d', '3s', 'Ah'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'Nines and Threes with an Ace kicker make Two Pair.',
  },
  {
    id: 'three_of_a_kind',
    group: 'matching',
    orderRank: 4,
    category: 'three_of_a_kind',
    isRoyalFlush: false,
    name: 'Three of a Kind',
    oneSentenceDefinition:
      'Three cards of the same rank, plus two other cards that do not form a pair.',
    exampleCardIds: ['7s', '7h', '7d', 'Kc', '4s'],
    nearMissCardIds: ['7s', '7h', '7d', 'Kc', 'Ks'],
    nearMissTitle: 'Three 7s plus a pair of Kings',
    nearMissExplanation:
      'When the remaining two cards ALSO form a pair, the hand upgrades all the way to a Full House!',
    nearMissMistakeTag: 'trips_vs_full_house',
    buildStartCardIds: ['Qs', 'Qh', '9d', '4c', '2s'],
    buildPrompt: 'You have two Queens. Replace one other card with a third Queen to build Three of a Kind.',
    comparisonPrompt: 'Which wins: Three Threes or Two Pair of Aces and Kings?',
    comparisonHandAIds: ['3s', '3h', '3d', '8c', '5s'],
    comparisonHandBIds: ['As', 'Ah', 'Kd', 'Kc', 'Qs'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Three of a Kind beats any Two Pair, even Aces and Kings.',
    freshCheckHandIds: ['6c', '6d', '6h', 'As', '9c'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'Three Sixes with Ace and Nine kickers make Three of a Kind.',
  },
  {
    id: 'straight',
    group: 'sequences_suits',
    orderRank: 5,
    category: 'straight',
    isRoyalFlush: false,
    name: 'Straight',
    oneSentenceDefinition:
      'Five cards in consecutive rank order (like 5-6-7-8-9) using mixed suits.',
    exampleCardIds: ['5s', '6d', '7h', '8c', '9s'],
    nearMissCardIds: ['Ks', 'Ad', '2h', '3c', '4s'],
    nearMissTitle: 'Wrap-around K-A-2-3-4 is NOT a straight',
    nearMissExplanation:
      'An Ace can sit at the bottom (A-2-3-4-5) OR at the top (10-J-Q-K-A), never in the middle wrapping from King through Ace to Two.',
    nearMissMistakeTag: 'ace_wrap_straight',
    buildStartCardIds: ['6s', '7d', '8h', 'Tc', '2s'],
    buildPrompt: 'Replace the 2♠ with a 9 (of a mixed suit) to complete the five-card sequence 6-7-8-9-10.',
    comparisonPrompt: 'Which wins: an Ace-low Straight (A-2-3-4-5) or Three Aces?',
    comparisonHandAIds: ['As', '2d', '3h', '4c', '5s'],
    comparisonHandBIds: ['Ah', 'Ad', 'Ac', 'Ks', 'Qh'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Even the lowest straight (A-2-3-4-5, called a 5-high straight) beats Three of a Kind of Aces.',
    freshCheckHandIds: ['Th', 'Jc', 'Qd', 'Ks', 'Ah'],
    freshCheckIsTarget: true,
    freshCheckExplanation: '10-J-Q-K-A with mixed suits is an Ace-high Straight.',
  },
  {
    id: 'flush',
    group: 'sequences_suits',
    orderRank: 6,
    category: 'flush',
    isRoyalFlush: false,
    name: 'Flush',
    oneSentenceDefinition:
      'Any five cards of the exact same suit (gaps between ranks are completely fine).',
    exampleCardIds: ['Ah', 'Jh', '8h', '5h', '2h'],
    nearMissCardIds: ['Ah', 'Jh', '8h', '5d', '2d'],
    nearMissTitle: 'Five red cards ≠ a Flush',
    nearMissExplanation:
      'Hearts and diamonds are both red, but they are TWO DIFFERENT SUITS! All five cards must have the exact same suit symbol.',
    nearMissMistakeTag: 'flush_same_color_mixed_suits',
    buildStartCardIds: ['Ks', '9s', '6s', '3s', 'Jc'],
    buildPrompt: 'Four cards are spades, one is a club. Replace the J♣ with any other spade to make a Flush (avoid making a straight flush!).',
    comparisonPrompt: 'Which wins: a Queen-high Flush or an Ace-high Straight?',
    comparisonHandAIds: ['Qd', '9d', '7d', '4d', '2d'],
    comparisonHandBIds: ['As', 'Kh', 'Qc', 'Jd', 'Ts'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'A Flush always beats a Straight — matching all five suits is rarer than five consecutive ranks.',
    freshCheckHandIds: ['Kc', 'Tc', '7c', '4c', '3c'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'All five cards are clubs (matching suit with rank gaps), making a King-high Flush.',
  },
  {
    id: 'full_house',
    group: 'power_hands',
    orderRank: 7,
    category: 'full_house',
    isRoyalFlush: false,
    name: 'Full House',
    oneSentenceDefinition:
      'Three cards of one rank combined with two cards of another rank (Three of a Kind + a Pair).',
    exampleCardIds: ['Ks', 'Kh', 'Kd', '9c', '9s'],
    nearMissCardIds: ['Ks', 'Kh', '9c', '9s', '4d'],
    nearMissTitle: 'Two Pair is one card short of a Full House',
    nearMissExplanation:
      'This has two Kings and two Nines (Two Pair). You need THREE of one rank plus TWO of another for a Full House.',
    nearMissMistakeTag: 'full_house_vs_two_pair',
    buildStartCardIds: ['8s', '8h', '8d', '4c', 'Js'],
    buildPrompt: 'You have three Eights. Replace the J♠ with another 4 (or replace 4♣ with another J) to complete a Full House.',
    comparisonPrompt: 'Which wins: Full House (Twos full of Threes) or an Ace-high Flush?',
    comparisonHandAIds: ['2s', '2h', '2d', '3c', '3s'],
    comparisonHandBIds: ['Ah', 'Kh', 'Qh', '9h', '5h'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Any Full House beats any Flush, even when the Full House uses low ranks like Twos and Threes.',
    freshCheckHandIds: ['As', 'Ad', 'Ac', '5h', '5s'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'Three Aces and two Fives make a Full House (Aces full of Fives).',
  },
  {
    id: 'four_of_a_kind',
    group: 'power_hands',
    orderRank: 8,
    category: 'four_of_a_kind',
    isRoyalFlush: false,
    name: 'Four of a Kind',
    oneSentenceDefinition:
      'All four cards of the exact same rank (one in every suit), plus one side card.',
    exampleCardIds: ['Ts', 'Th', 'Td', 'Tc', 'As'],
    nearMissCardIds: ['Ts', 'Th', 'Td', 'As', 'Ah'],
    nearMissTitle: 'Three Tens + Two Aces is a Full House',
    nearMissExplanation:
      'Four of a Kind requires all FOUR suits of the same rank. Three of one rank + two of another is a Full House.',
    nearMissMistakeTag: 'quads_vs_full_house',
    buildStartCardIds: ['5s', '5h', '5d', 'Kc', '9s'],
    buildPrompt: 'You have three Fives. Replace one of the other cards with the 5♣ to make Four of a Kind.',
    comparisonPrompt: 'Which wins: Four Twos or Aces full of Kings (Full House)?',
    comparisonHandAIds: ['2s', '2h', '2d', '2c', '7s'],
    comparisonHandBIds: ['As', 'Ah', 'Ad', 'Kc', 'Ks'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'Four of a Kind beats every Full House, even Aces full of Kings.',
    freshCheckHandIds: ['Js', 'Jh', 'Jd', 'Jc', '4h'],
    freshCheckIsTarget: true,
    freshCheckExplanation: 'All four Jacks plus a 4 kicker make Four of a Kind.',
  },
  {
    id: 'straight_flush',
    group: 'power_hands',
    orderRank: 9,
    category: 'straight_flush',
    isRoyalFlush: false,
    name: 'Straight Flush',
    oneSentenceDefinition:
      'Five consecutive ranks that are ALSO all the exact same suit.',
    exampleCardIds: ['5d', '6d', '7d', '8d', '9d'],
    nearMissCardIds: ['5d', '6d', '7d', '8d', '9h'],
    nearMissTitle: 'Four diamonds + one heart is just a Straight',
    nearMissExplanation:
      'Because the 9♥ breaks the matching diamond suit, this is a regular Straight — not a Straight Flush (and not even a Flush).',
    nearMissMistakeTag: 'straight_flush_broken_suit',
    buildStartCardIds: ['4c', '5c', '6c', '7c', '8s'],
    buildPrompt: 'Replace the 8♠ with the 8♣ (or 3♣) so all five consecutive cards are clubs.',
    comparisonPrompt: 'Which wins: a 6-high Straight Flush or Four Aces?',
    comparisonHandAIds: ['2h', '3h', '4h', '5h', '6h'],
    comparisonHandBIds: ['As', 'Ah', 'Ad', 'Ac', 'Ks'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'A Straight Flush beats Four of a Kind — it combines both a straight and a flush in one five-card hand.',
    freshCheckHandIds: ['6s', '7s', '8s', '9s', 'Ts'],
    freshCheckIsTarget: true,
    freshCheckExplanation: '6-7-8-9-10 all in spades is a 10-high Straight Flush.',
  },
  {
    id: 'royal_flush',
    group: 'power_hands',
    orderRank: 10,
    category: 'straight_flush',
    isRoyalFlush: true,
    name: 'Royal Flush',
    oneSentenceDefinition:
      'The Ace-high Straight Flush (10-J-Q-K-A all in the same suit) — the unbeatable top hand in poker.',
    exampleCardIds: ['Ts', 'Js', 'Qs', 'Ks', 'As'],
    nearMissCardIds: ['9s', 'Ts', 'Js', 'Qs', 'Ks'],
    nearMissTitle: 'King-high Straight Flush — one notch below Royal',
    nearMissExplanation:
      '9-10-J-Q-K of spades is a massive King-high Straight Flush, but only the Ace-high straight flush (10-J-Q-K-A) is called a Royal Flush.',
    nearMissMistakeTag: 'royal_vs_king_high_sf',
    buildStartCardIds: ['Th', 'Jh', 'Qh', 'Kh', 'Ad'],
    buildPrompt: 'Replace the A♦ with the A♥ to complete an Ace-high Royal Flush in hearts.',
    comparisonPrompt: 'Which wins: a Royal Flush in clubs or a 9-high Straight Flush in spades?',
    comparisonHandAIds: ['Tc', 'Jc', 'Qc', 'Kc', 'Ac'],
    comparisonHandBIds: ['5s', '6s', '7s', '8s', '9s'],
    comparisonExpectedWinner: 'a',
    comparisonExplanation:
      'A Royal Flush is the highest possible Straight Flush (Ace-high). Nothing in poker can beat it — and remember, all four suits are equal.',
    freshCheckHandIds: ['Td', 'Jd', 'Qd', 'Kd', 'Ad'],
    freshCheckIsTarget: true,
    freshCheckExplanation: '10-J-Q-K-A of diamonds is a Royal Flush!',
  },
];

export const TIEBREAKER_CASES: readonly TieBreakerCase[] = [
  {
    id: 'tb_two_pair_vs_aces',
    title: 'Two Pair vs One Pair of Aces',
    prompt: 'Hand A has Two Pair (Fives and Threes). Hand B has One Pair of Aces. Which wins?',
    handAIds: ['5s', '5d', '3c', '3h', '8s'],
    handBIds: ['As', 'Ah', 'Kd', 'Qc', 'Js'],
    expectedWinner: 'a',
    explanation:
      'Two Pair always outranks One Pair, no matter how high the single pair is. Even Twos and Threes beat a single Pair of Aces.',
    mistakeTag: 'two_pair_vs_high_pair',
  },
  {
    id: 'tb_two_pair_higher_top',
    title: 'Two Pair vs Two Pair: Higher Top Pair Wins',
    prompt: 'Both players have Two Pair. Compare the higher pair first!',
    handAIds: ['Ks', 'Kd', '2c', '2h', '6s'],
    handBIds: ['Qs', 'Qh', 'Jd', 'Jc', 'As'],
    expectedWinner: 'a',
    explanation:
      'Always compare the highest pair first: Kings beat Queens. The lower pair and the Ace do not get checked because Kings already broke the tie.',
    mistakeTag: 'two_pair_comparison',
  },
  {
    id: 'tb_two_pair_lower_pair',
    title: 'Two Pair vs Two Pair: Lower Pair Breaks the Tie',
    prompt: 'Both players share a top pair of Kings. What decides the winner next?',
    handAIds: ['Ks', 'Kd', '8c', '8h', '3s'],
    handBIds: ['Kh', 'Kc', '5d', '5s', 'As'],
    expectedWinner: 'a',
    explanation:
      'Top pairs are tied (Kings vs Kings), so compare the second pair next: Eights beat Fives.',
    mistakeTag: 'two_pair_comparison',
  },
  {
    id: 'tb_two_pair_kicker',
    title: 'Introducing the Kicker',
    introducesTerm: 'kicker',
    prompt:
      'Both players hold the exact same Two Pair (Kings and Eights). Look at the fifth card — called the kicker. Which hand wins?',
    handAIds: ['Ks', 'Kd', '8c', '8h', 'As'],
    handBIds: ['Kh', 'Kc', '8d', '8s', 'Qd'],
    expectedWinner: 'a',
    explanation:
      'When both pairs are identical, the fifth card — the kicker — breaks the tie. The Ace kicker beats the Queen kicker.',
    mistakeTag: 'kicker_tiebreak',
  },
  {
    id: 'tb_one_pair_kicker',
    title: 'One Pair Tie-Break: Kicker Comparison',
    prompt: 'Both hands have a Pair of Jacks. Inspect the kickers from highest to lowest.',
    handAIds: ['Js', 'Jd', 'Ac', '7h', '4s'],
    handBIds: ['Jh', 'Jc', 'Kd', 'Qs', 'Ts'],
    expectedWinner: 'a',
    explanation:
      'Both have a Pair of Jacks, so check the highest kicker first: Ace beats King immediately.',
    mistakeTag: 'kicker_tiebreak',
  },
  {
    id: 'tb_split_pot',
    title: 'Genuine Tie: Split Pot',
    introducesTerm: 'split pot',
    prompt:
      'Look closely at both 5-card hands. One has spades and hearts, the other has clubs and diamonds. Who wins this 40-chip pot?',
    handAIds: ['As', 'Kd', 'Qc', 'Jh', 'Ts'],
    handBIds: ['Ac', 'Kh', 'Qd', 'Js', 'Tc'],
    expectedWinner: 'tie',
    potChips: 40,
    explanation:
      'It is an exact tie! Both players have an Ace-high Straight (10-J-Q-K-A). In Texas Hold’em, suits NEVER break ties — each player receives 20 chips.',
    mistakeTag: 'suit_tiebreak_myth',
  },
];

export const BEST_FIVE_EXERCISES: readonly BestFiveExercise[] = [
  {
    id: 'bf_guided_both',
    title: 'Guided Selection: Using Both Private Cards',
    guidedSuggestion: true,
    holeCardsUsageType: 'both',
    prompt:
      'Start by inspecting the highlighted suggested 5 cards, then click Confirm (or select them yourself). Notice you use both private cards plus 3 shared cards.',
    holeCardIds: ['Ah', 'Kh'],
    boardCardIds: ['Qh', '7h', '2h', 'Jc', '4d'],
    explanation:
      'Combining A♥ K♥ with Q♥ 7♥ 2♥ from the board gives an Ace-high Flush (using both private cards).',
  },
  {
    id: 'bf_both_cards',
    title: 'Find the Best Five (Using Both Private Cards)',
    guidedSuggestion: false,
    holeCardsUsageType: 'both',
    prompt:
      'Select the 5 cards (from all 7) that make your strongest poker hand.',
    holeCardIds: ['9s', '9d'],
    boardCardIds: ['9c', 'Kd', 'Ks', '4h', '2c'],
    explanation:
      'Using both 9♠ 9♦ with 9♣ K♦ K♠ builds a Full House (Nines full of Kings)!',
  },
  {
    id: 'bf_one_card',
    title: 'Using Just One Private Card',
    guidedSuggestion: false,
    holeCardsUsageType: 'one',
    prompt:
      'You do NOT have to use both private cards. Pick the best 5 out of all 7 cards.',
    holeCardIds: ['As', '3c'],
    boardCardIds: ['Ks', 'Qs', '8s', '4s', 'Jd'],
    explanation:
      'Use only A♠ from your hand with K♠ Q♠ 8♠ 4♠ on the board to make an Ace-high Flush! The 3♣ is left out.',
  },
  {
    id: 'bf_playing_board',
    title: 'Using Neither Private Card ("Playing the Board")',
    guidedSuggestion: false,
    holeCardsUsageType: 'none',
    prompt:
      'Sometimes the five community cards themselves are already stronger than any mix with your private cards. Select the best 5!',
    holeCardIds: ['2c', '4d'],
    boardCardIds: ['Th', 'Jh', 'Qd', 'Ks', 'Ac'],
    explanation:
      'All five shared cards (10-J-Q-K-A) already form an Ace-high Straight! Neither 2♣ nor 4♦ improves it, so you "play the board".',
  },
  {
    id: 'bf_equivalent_best',
    title: 'Equivalent Best-Five Selections',
    guidedSuggestion: false,
    holeCardsUsageType: 'equivalent_tie',
    prompt:
      'Pick any 5 cards that achieve your highest possible hand value. Here, more than one 5-card combination ties for the exact best hand — any equivalent choice is accepted!',
    holeCardIds: ['As', '7h'],
    boardCardIds: ['Kd', 'Kh', 'Qd', 'Qc', 'Ah'],
    explanation:
      'You can make Two Pair (Aces and Kings) with a Queen kicker using either Q♦ or Q♣ — both 5-card selections have the exact same value, and the rules engine accepts either one!',
  },
];

export interface GuidedTableScenario {
  id: string;
  title: string;
  subtitle: string;
  seatCount: number;
  goalDescription: string;
  customDeckIds: string[];
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  buttonSeat: number;
  teachingBanner: string;
}

export const GUIDED_TABLE_SCENARIOS: readonly GuidedTableScenario[] = [
  {
    id: 'guided_hu_showdown',
    title: 'Guided Hand 1: Heads-Up to Showdown',
    subtitle: '2 players · Blinds 1/2 · See all four streets and compare best-five hands',
    seatCount: 2,
    goalDescription:
      'Learn the dealer button, blinds, preflop/flop/turn/river, and showdown comparison against one cautious opponent.',
    // Seat 0 (Hero): Ah Kd | Seat 1 (Leo): Qs Jh | Board: Ad 8c 4s 9h 2d
    customDeckIds: ['Ah', 'Kd', 'Qs', 'Jh', 'Ad', '8c', '4s', '9h', '2d'],
    smallBlind: 1,
    bigBlind: 2,
    startingStack: 200,
    buttonSeat: 0,
    teachingBanner:
      'Heads-Up Rule: With 2 players, the Dealer Button posts the Small Blind (1) and acts FIRST preflop, then acts LAST after the flop.',
  },
  {
    id: 'guided_hu_fold_win',
    title: 'Guided Hand 2: Winning Before Showdown (Fold)',
    subtitle: '2 players · Learn how betting can win the pot without revealing cards',
    seatCount: 2,
    goalDescription:
      'See the second way a poker pot ends: when one player bets or raises and the other folds, the remaining player takes the pot without showing their cards.',
    // Seat 0 (Hero): Ks Kh | Seat 1 (Leo): 7c 2d | Board: Qd 9s 4c 6h 3s
    customDeckIds: ['Ks', 'Kh', '7c', '2d', 'Qd', '9s', '4c', '6h', '3s'],
    smallBlind: 1,
    bigBlind: 2,
    startingStack: 200,
    buttonSeat: 1,
    teachingBanner:
      'You hold Pocket Kings! Try betting or raising cleanly — when your opponent folds a weak hand, you win the pot right away with no showdown needed.',
  },
  {
    id: 'guided_6max_graduation',
    title: 'Guided Hand 3: Graduating to a 6-Player Table',
    subtitle: '6 players · New action order: UTG acts first preflop, SB acts first postflop',
    seatCount: 6,
    goalDescription:
      'Experience a full 6-player table! Notice how the Small Blind sits left of the Button, the Big Blind sits next, and Under the Gun (UTG) starts the action preflop.',
    // 6 players * 2 = 12 cards, then 5 board cards
    customDeckIds: [
      'As', 'Qs', // Seat 0 (Hero)
      '9c', '4d', // Seat 1
      'Jd', 'Td', // Seat 2
      '7s', '2h', // Seat 3
      'Kh', '8c', // Seat 4
      '6d', '3s', // Seat 5
      'Qh', '7d', '2c', 'Ts', '4s', // Board
    ],
    smallBlind: 1,
    bigBlind: 2,
    startingStack: 200,
    buttonSeat: 0,
    teachingBanner:
      '6-Player Action Order: Preflop starts left of the Big Blind (UTG). After the flop, action always starts with the first active player left of the Dealer Button (SB).',
  },
];

export interface BeyondModuleOption {
  id: string;
  label: string;
  isRecommended: boolean;
  alsoReasonable?: boolean;
  feedback: string;
}

export interface BeyondModule {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  workedExample: {
    heading: string;
    paragraphs: string[];
    cards?: string[];
    board?: string[];
  };
  simplerExample: {
    heading: string;
    explanation: string;
  };
  deepMathNote: {
    heading: string;
    body: string;
  };
  interactiveType:
    | 'position_replay'
    | 'board_texture'
    | 'pot_odds_slider'
    | 'why_bet_classifier'
    | 'range_filter'
    | 'live_table_sim';
  practicePrompt: string;
  practiceOptions: BeyondModuleOption[];
  freshChallengePrompt: string;
  freshChallengeOptions: BeyondModuleOption[];
}

export const BEYOND_RULES_MODULES: readonly BeyondModule[] = [
  {
    id: 'position_starting_cards',
    number: 1,
    title: 'Position and Starting Cards',
    subtitle: 'Why acting later gives you free information + starting-hand shorthand (AKs, AKo, 77)',
    workedExample: {
      heading: 'Same Cards (A♦ J♣), Two Very Different Seats',
      paragraphs: [
        'Before looking at any chart, learn the 3-character shorthand players use for two starting cards: pairs write both ranks (77 = pocket sevens), two different ranks of the same suit add "s" for suited (AKs = Ace-King suited), and different suits add "o" for offsuit (AKo = Ace-King offsuit).',
        'Now imagine holding AJo (A♦ J♣). When you act FIRST (Under the Gun, UTG), five players still have to act behind you — one could wake up with AA, KK, or AK. When you sit on the Dealer Button (BTN) and everyone folds to you, you already know four players had weak cards, AND you get to act last on the flop, turn, and river!',
      ],
      cards: ['Ad', 'Jc'],
    },
    simplerExample: {
      heading: 'Simpler Picture: Rock-Paper-Scissors With a Peek',
      explanation:
        'Acting last in poker is like getting to see your opponent move before you choose. Even if you both have average cards, the player who acts second sees whether the opponent checked (often weak) or bet big (often strong) before risking a chip.',
    },
    deepMathNote: {
      heading: 'Go Deeper: Suitedness & Starting-Hand Combos',
      body:
        'There are 1,326 total two-card starting combinations in Texas Hold’em. Every pocket pair (like 77) has 6 combinations, every suited hand (like AKs) has 4 combinations, and every offsuit hand (like AKo) has 12 combinations. Being suited adds roughly 2.5% to 3.5% raw preflop equity because of flush potential.',
    },
    interactiveType: 'position_replay',
    practicePrompt:
      'You are dealt Q♠ T♠ (QTs). In which seat is QTs MUCH easier and more profitable to play?',
    practiceOptions: [
      {
        id: 'btn',
        label: 'On the Dealer Button (BTN) after everyone folds to you',
        isRecommended: true,
        feedback:
          'Exactly! Only two blinds remain, and you will act LAST on every postflop street with full information.',
      },
      {
        id: 'utg',
        label: 'Under the Gun (UTG), first to act with 5 players still behind you',
        isRecommended: false,
        feedback:
          'From UTG, five players can still wake up with stronger hands like AQ, KQ, or big pairs — and you will have to act before the button after the flop.',
      },
    ],
    freshChallengePrompt:
      'Quick unassisted check: How do you write A♥ K♥ in standard starting-hand notation?',
    freshChallengeOptions: [
      {
        id: 'aks',
        label: 'AKs (Ace-King suited)',
        isRecommended: true,
        feedback: 'Spot on! Both cards are hearts (same suit), so you write "s" for suited.',
      },
      {
        id: 'ako',
        label: 'AKo (Ace-King offsuit)',
        isRecommended: false,
        feedback: 'Offsuit ("o") means two DIFFERENT suits. Since both cards are hearts, it is AKs.',
      },
      {
        id: 'aa',
        label: 'AA',
        isRecommended: false,
        feedback: 'AA means two Aces (a pocket pair). Here you have an Ace and a King of the same suit: AKs.',
      },
    ],
  },
  {
    id: 'reading_board',
    number: 2,
    title: 'Reading the Shared Cards',
    subtitle: 'Made hands vs drawing hands, predicting helpful cards, and watching hand value shift across boards',
    workedExample: {
      heading: 'Same Private Cards (A♥ K♥) on Three Different Boards',
      paragraphs: [
        'A "made hand" is a strong combination you already hold right now (like Top Pair on A♣ 7♦ 2♠). A "drawing hand" is an incomplete hand that needs one more card to become huge (like holding 4 hearts on Q♥ 8♥ 3♣ — you don’t have a flush yet, but ANY of the 9 remaining hearts completes it!).',
        'Notice how A♥ K♥ changes value completely depending on the shared board: on A♣ 7♦ 2♠ you have Top Pair, Top Kicker; on J♥ T♥ 4♣ you have High Card right now PLUS a massive flush draw AND a gutshot straight draw; on 9♠ 8♠ 7♠ 6♠ 2♦ your A♥ K♥ is just Ace-high facing a four-card straight-and-flush board!',
      ],
      cards: ['Ah', 'Kh'],
      board: ['Qh', '8h', '3c'],
    },
    simplerExample: {
      heading: 'Simpler Picture: Already Built vs Under Construction',
      explanation:
        'A made hand is a finished house (you can win right now). A draw is a house with 4 walls and no roof — it is not finished yet, so you look at how many cards left in the deck can put the roof on.',
    },
    deepMathNote: {
      heading: 'Go Deeper: Counting Outs Cleanly',
      body:
        'A deck has 13 cards of each suit. If you see 4 hearts (2 in your hand + 2 on the flop), there are 13 − 4 = 9 unseen hearts left in the 47 unseen cards. Never double-count an out that helps both a straight and a flush!',
    },
    interactiveType: 'board_texture',
    practicePrompt:
      'You hold J♥ T♥ on a flop of Q♥ 9♣ 2♥. Which card on the turn completes a Flush for you?',
    practiceOptions: [
      {
        id: '5h',
        label: '5♥ (any remaining heart)',
        isRecommended: true,
        feedback:
          'Correct! You already have 4 hearts (J♥ T♥ Q♥ 2♥), so any 5th heart completes a Flush. (Note: an 8 or a King also completes your open-ended straight!)',
      },
      {
        id: '5d',
        label: '5♦ (another red card)',
        isRecommended: false,
        feedback:
          'Careful — diamonds and hearts are both red, but a flush requires the EXACT same suit (hearts).',
      },
      {
        id: 'qc',
        label: 'Q♣',
        isRecommended: false,
        feedback:
          'Q♣ pairs the board, which does not complete your heart flush or your 8-9-T-J-Q / 9-T-J-Q-K straight.',
      },
    ],
    freshChallengePrompt:
      'Unassisted check: You hold A♦ Q♦ on a board of K♠ 9♠ 6♠ 2♠ (four spades on the board). How strong is your A♦ Q♦ right now?',
    freshChallengeOptions: [
      {
        id: 'weak',
        label: 'Very vulnerable — only Ace-high, and anyone holding a single spade already beats you with a Flush',
        isRecommended: true,
        feedback:
          'Great board reading! Even though AQ looked strong preflop, four spades on the board mean any single spade makes a Flush.',
      },
      {
        id: 'strong',
        label: 'Still a premium hand because Ace-Queen is strong preflop',
        isRecommended: false,
        feedback:
          'Starting-hand strength only tells you how good your cards were BEFORE the board came. Always re-evaluate against the shared cards!',
      },
    ],
  },
  {
    id: 'poker_math',
    number: 3,
    title: 'Poker Math: Outs, Pot Odds, Equity & EV',
    subtitle: 'Use visible chips to calculate the exact break-even threshold — no memorized tables required',
    workedExample: {
      heading: 'The 60-Chip Pot + 20-Chip River Bet',
      paragraphs: [
        'Suppose the pot was 60 chips, and on the river your opponent bets 20 chips. There are now 60 + 20 = 80 chips sitting in the middle.',
        'Calling costs you 20 chips and creates a final pot of 80 + 20 = 100 chips. With no rake and no further betting, divide your call cost by the final pot: 20 ÷ 100 = 20%.',
        'That means if your hand wins more than 20% of the time (more than 1 in 5 times), calling has positive Expected Value (+EV) over the long run! Try dragging the bet slider below to watch the threshold move live.',
      ],
    },
    simplerExample: {
      heading: 'Simpler Picture: The Risk-vs-Total-Prize Fraction',
      explanation:
        'Just ask two numbers: (1) How much do I pay to call? (2) How big will the ENTIRE pile be after I call? Divide (1) by (2). Paying 20 for a 100 pile means you only need to win 20 out of 100 times (20%).',
    },
    deepMathNote: {
      heading: 'Go Deeper: Rule of 2 and 4 & Expected Value Formula',
      body:
        'Quick shortcut for draws: multiply your outs by ~2% for 1 card left (turn→river, exact = outs/46) or by ~4% for 2 cards left (flop→river). Expected Value of calling = (Win% × Current Pot After Bet) − (Lose% × Call Cost). Example at 25% win rate into pot 80 calling 20: (0.25 × 80) − (0.75 × 20) = 20 − 15 = +5 chips EV!',
    },
    interactiveType: 'pot_odds_slider',
    practicePrompt:
      'If the pot was 60 and your opponent bets 60 (a full pot-sized bet), there are 120 in the middle. Calling 60 makes a final pot of 180. What equity do you need to break even?',
    practiceOptions: [
      {
        id: '33',
        label: '33.3% (60 ÷ 180)',
        isRecommended: true,
        feedback:
          'Exactly right! A full pot-sized bet always gives you 2-to-1 odds, which requires 1/3 = 33.3% equity to break even.',
      },
      {
        id: '50',
        label: '50% (60 ÷ 120)',
        isRecommended: false,
        feedback:
          'Common trap! Remember to include YOUR OWN call in the final pot denominator: 60 ÷ (120 + 60) = 60 ÷ 180 = 33.3%.',
      },
      {
        id: '25',
        label: '25% (60 ÷ 240)',
        isRecommended: false,
        feedback:
          'Check the final pot: 60 (start) + 60 (opponent bet) + 60 (your call) = 180 total, and 60 ÷ 180 = 33.3%.',
      },
    ],
    freshChallengePrompt:
      'Unassisted check: On the turn you have a 9-out flush draw (~19.6% to hit on the river). The pot was 80 and your opponent bets 20 (pot is now 100, calling 20 makes 120, requiring 16.7%). Should you call on pure pot odds?',
    freshChallengeOptions: [
      {
        id: 'call',
        label: 'Yes — your ~19.6% chance to hit beats the 16.7% required to break even',
        isRecommended: true,
        feedback:
          'Well done! 19.6% > 16.7%, so calling is mathematically profitable (+EV) even before counting any extra chips you might win on the river.',
      },
      {
        id: 'fold',
        label: 'No — 19.6% means you will miss most of the time so calling loses chips',
        isRecommended: false,
        feedback:
          'You DO miss ~80% of the time, yet you STILL make money long-term because you risk only 20 to win 100 when you hit! Good poker calls often lose more than half the time.',
      },
    ],
  },
  {
    id: 'why_people_bet',
    number: 4,
    title: 'Why People Bet: Value, Bluff & Semi-Bluff',
    subtitle: 'Every bet has a clear reason — and sometimes more than one action makes sense',
    workedExample: {
      heading: 'The Three Reasons to Put Chips In',
      paragraphs: [
        '1. Value Bet: You bet a strong hand because a WORSE hand might call you (e.g., betting A♠ K♦ on K♣ 8♦ 3♠ 5♥ 2♣ hoping K♥ J♣ or Q♠ Q♦ calls).',
        '2. Bluff: You bet a weak hand that cannot win at showdown, hoping a BETTER hand folds (e.g., betting a missed straight draw on the river hoping a small pair folds).',
        '3. Semi-Bluff: You bet a drawing hand on the flop or turn — you win right away if your opponent folds, AND you still have outs to hit a monster if they call!',
      ],
      cards: ['As', 'Kd'],
      board: ['Kc', '8d', '3s', '5h', '2c'],
    },
    simplerExample: {
      heading: 'Simpler Picture: Ask One Question Before Betting',
      explanation:
        'Before you bet, try to name ONE realistic hand your opponent could have: “Will a worse hand call me?” (Value) OR “Will a better hand fold?” (Bluff). If the answer to both is no, checking is usually best!',
    },
    deepMathNote: {
      heading: 'Go Deeper: Bluff Break-Even Frequency & Mixed Spots',
      body:
        'If you bluff 20 into a 60 pot, your bluff only needs the opponent to fold 20 ÷ (60 + 20) = 25% of the time to break even! And in many medium-strength spots (like middle pair or a flush draw on the flop), BOTH checking and betting are strategically sound depending on your opponent.',
    },
    interactiveType: 'why_bet_classifier',
    practicePrompt:
      'River board is K♣ 8♦ 3♠ 5♥ 2♣. You hold A♠ K♦ (Top Pair, Ace kicker) and bet 25 into a 40 pot. What kind of bet is this, and what worse hand might call?',
    practiceOptions: [
      {
        id: 'value',
        label: 'Value bet — worse hands like K-Q, K-J, or Pocket Tens might call',
        isRecommended: true,
        feedback:
          'Exactly! You want worse Kings and medium pairs to call so you win a bigger pot.',
      },
      {
        id: 'bluff',
        label: 'Bluff — you are hoping Aces or Two Pair will fold',
        isRecommended: false,
        feedback:
          'Better hands like Aces or Two Pair almost never fold to a normal bet here — your bet is aimed at getting called by WORSE hands (value).',
      },
    ],
    freshChallengePrompt:
      'Strategic nuance spot: On a flop of Q♥ 7♥ 2♣, you hold A♥ 5♥ (Ace-high with a 9-out nut flush draw). Opponent checks to you. Which play makes sense?',
    freshChallengeOptions: [
      {
        id: 'bet_semi',
        label: 'Bet as a semi-bluff (can win immediately OR hit a flush if called)',
        isRecommended: true,
        alsoReasonable: true,
        feedback:
          'Great! Betting is a classic semi-bluff with two ways to win. Note: Checking to take a free card is ALSO a reasonable line here — unlike hand rankings, strategy often has more than one good option!',
      },
      {
        id: 'check_free',
        label: 'Check back to take a guaranteed free card to hit your flush',
        isRecommended: true,
        alsoReasonable: true,
        feedback:
          'Also completely reasonable! Checking guarantees you see the turn for 0 chips without risking getting check-raised. Notice how both checking and semi-bluffing can make sense depending on the opponent.',
      },
      {
        id: 'fold',
        label: 'Fold because you only have Ace-high right now',
        isRecommended: false,
        feedback:
          'You never fold when you can check for free (0 chips), especially with the Ace-high flush draw!',
      },
    ],
  },
  {
    id: 'opponent_range',
    number: 5,
    title: 'Thinking About an Opponent’s Possible Cards',
    subtitle: 'Start with 3 plausible hands, narrow them using observed actions, and discover what a "range" is',
    workedExample: {
      heading: 'Detective Work With Three Candidate Hands',
      paragraphs: [
        'Instead of trying to guess ONE magic exact hand your opponent holds, start by picturing three plausible hands they might have played before the flop: (1) A♠ K♠, (2) Q♥ J♥, and (3) 7♣ 7♦.',
        'Now watch what happens: the flop comes K♦ 9♣ 4♠ and your opponent bets big. Then the turn is K♥ and they bet big again. Which of those three hands fit a player betting big on K-9-4-K?',
        'A♠ K♠ just made Three Kings (fits strongly!). 7♣ 7♦ is now a tiny pair below the 9 and Kings (unlikely to fire two big bets). Q♥ J♥ missed completely (only fits if they are bluffing). The group of hands that still fit the story is called your opponent’s RANGE!',
      ],
      board: ['Kd', '9c', '4s', 'Kh'],
    },
    simplerExample: {
      heading: 'Simpler Picture: Crossing Suspects Off a List',
      explanation:
        'Each action your opponent takes is a clue. Every time they raise, call, or check, some hands become much more likely and others get crossed off the list. The remaining list is their range.',
    },
    deepMathNote: {
      heading: 'Go Deeper: Range Advantage & Combinatorics',
      body:
        'Because players act consistently with their hand strength more often than not, you can weigh value hands vs bluffs in their range. If they have 12 value combinations that beat you and 4 bluff combinations you beat, you win 4/16 = 25% of the time — compare that directly against your pot odds!',
    },
    interactiveType: 'range_filter',
    practicePrompt:
      'Your cautious opponent raises preflop, then bets big on both a flop of A♣ 8♦ 3♠ and a turn of A♥. Out of [A♠ Q♠, T♣ 9♣, 5♦ 5♣], which hand best fits their story?',
    practiceOptions: [
      {
        id: 'aq',
        label: 'A♠ Q♠ (Three Aces — fits raising preflop and betting big twice)',
        isRecommended: true,
        feedback:
          'Right! A cautious player betting twice on A-8-3-A strongly points toward Aces in their range.',
      },
      {
        id: '55',
        label: '5♦ 5♣ (a small pair below the 8 and Aces)',
        isRecommended: false,
        feedback:
          'With 55 on A-8-3-A, a cautious opponent would almost always check to keep the pot small rather than firing two big bets.',
      },
      {
        id: 't9',
        label: 'T♣ 9♣ (completely missed the board)',
        isRecommended: false,
        feedback:
          'A cautious player rarely fires two big bluffs with pure air on a paired Ace-high board.',
      },
    ],
    freshChallengePrompt:
      'Unassisted check: Why is thinking in terms of a "range" better than guessing one single exact hand?',
    freshChallengeOptions: [
      {
        id: 'range_better',
        label: 'Because many different hands take the same actions, so weighing the whole group prevents tunnel vision',
        isRecommended: true,
        feedback:
          'Exactly! You can never know one exact card with certainty, but narrowing their range lets you compare your hand against the full group of possibilities.',
      },
      {
        id: 'exact_better',
        label: 'Because if you guess one exact hand right, you never have to calculate pot odds',
        isRecommended: false,
        feedback:
          'Even pros cannot reliably read one exact hand — thinking in ranges + pot odds is what produces repeatable good decisions.',
      },
    ],
  },
  {
    id: 'first_live_game',
    number: 6,
    title: 'My First Live Game ($1/$2 Cash Table)',
    subtitle: 'Play-chip walkthrough: buying in, seating, acting in turn, announcing raises, protecting cards & dealer etiquette',
    workedExample: {
      heading: 'Walking Into a $1/$2 Live Poker Room Without Stress',
      paragraphs: [
        '1. Buying In: Ask the brush/desk for a $1/$2 No-Limit Hold’em seat. A comfortable standard buy-in is 100 big blinds ($200 in play chips here; room minimums/maximums vary by casino, often $60–$300).',
        '2. Finding Your Seat & Waiting for Blinds: Sit down, stack chips neatly in 20-chip towers with bigger denominations visible in front. You can either wait for the Big Blind to reach you or post a live $2 blind right away (rules on posting vs waiting vary by room).',
        '3. Protecting Your Cards: Never lift cards high off the table — peel just the corners flat on the felt, and place a chip on top of your cards so the dealer never accidentally sweeps them away.',
        '4. Acting Clearly & Avoiding String Bets: Wait until the player to your right finishes. Always say your action aloud FIRST ("Call", "Raise to fifteen") before moving chips! Dropping a single oversized chip (like a $25 chip facing a $6 bet) without speaking counts as a CALL, not a raise, in almost every poker room.',
        '5. Talking to the Dealer: You can ALWAYS ask the dealer "How much is the bet?", "Is action on me?", or "How much is in that player’s stack?" Dealers love clear questions.',
      ],
    },
    simplerExample: {
      heading: 'Simpler Rule of Thumb: Speak First, Move Chips Second',
      explanation:
        'If you remember just one live-poker habit: wait for your turn, say “Fold”, “Check”, “Call”, or “Raise to [total]” out loud, and THEN move your chips. Speaking clearly prevents 95% of beginner table mistakes.',
    },
    deepMathNote: {
      heading: 'Room-by-Room Variations to Expect',
      body:
        'Procedures that vary by poker room include: exact buy-in min/max caps, whether you must post a missed blind, optional straddles (an extra blind preflop), showing one/all cards rules, bomb pots, chip colors ($1 white/blue, $5 red, $25 green), and rake/tipping norms. When in doubt, ask the dealer — they will gladly explain the house rule.',
    },
    interactiveType: 'live_table_sim',
    practicePrompt:
      'At a $1/$2 table, the player before you bets $6. You want to raise to $18, and you silently toss a single $25 chip onto the felt without speaking. What does the dealer rule in nearly all poker rooms?',
    practiceOptions: [
      {
        id: 'call_rule',
        label: 'It counts as a CALL of $6 (the single-chip rule) — you must say "Raise" aloud first!',
        isRecommended: true,
        feedback:
          'Yes! Under the universal one-chip rule, tossing one oversized chip silently is ALWAYS a call. Say "Raise to eighteen" before putting the chip in.',
      },
      {
        id: 'raise_25',
        label: 'It automatically raises to $25',
        isRecommended: false,
        feedback:
          'Watch out — that catches tons of first-time live players! A single silent oversized chip is ruled a CALL of $6, and the dealer gives you $19 change.',
      },
    ],
    freshChallengePrompt:
      'Unassisted check: You want to raise to $20, so you put $6 forward, then reach back to your stack to grab $14 more without having said "Raise". What is this mistake called?',
    freshChallengeOptions: [
      {
        id: 'string_bet',
        label: 'A string bet — not allowed; either announce "Raise to 20" first or push all $20 in one motion',
        isRecommended: true,
        feedback:
          'Spot on! Announcing your intention aloud before touching your chips guarantees you never commit a string bet.',
      },
      {
        id: 'side_pot',
        label: 'A side pot',
        isRecommended: false,
        feedback:
          'A side pot happens when a short-stacked player is all-in. Going back to your stack in two motions without declaring a raise is called a string bet.',
      },
    ],
  },
];

export interface CurriculumValidationResult {
  valid: boolean;
  checkedCount: number;
  errors: string[];
}

/** Validate EVERY authored example in the curriculum against the shared poker rules engine */
export function validateAllCurriculumContent(): CurriculumValidationResult {
  const errors: string[] = [];
  let checkedCount = 0;

  // 1. First session examples
  {
    const a = evaluateFiveCardHand(parseCards(FIRST_SESSION_CONFIG.pairVsHighCardAIds));
    const b = evaluateFiveCardHand(parseCards(FIRST_SESSION_CONFIG.pairVsHighCardBIds));
    checkedCount += 2;
    if (a.category !== 'one_pair') errors.push(`FirstSession pairVsHighCardA expected one_pair, got ${a.category}`);
    if (b.category !== 'high_card') errors.push(`FirstSession pairVsHighCardB expected high_card, got ${b.category}`);
    if (compareHands(a, b) !== 1) errors.push(`FirstSession pairVsHighCard expected A to win`);

    const heroDemo = evaluateBestFive(
      parseCards([...FIRST_SESSION_CONFIG.heroHoleCardIds, ...FIRST_SESSION_CONFIG.boardCardIds]),
    ).best;
    const oppDemo = evaluateBestFive(
      parseCards([...FIRST_SESSION_CONFIG.opponentHoleCardIds, ...FIRST_SESSION_CONFIG.boardCardIds]),
    ).best;
    checkedCount += 2;
    if (heroDemo.category !== 'one_pair') errors.push(`FirstSession demo hero expected one_pair, got ${heroDemo.category}`);
    if (compareHands(heroDemo, oppDemo) !== 1) errors.push(`FirstSession demo expected hero to win`);
  }

  // 2. All 10 Hand Workshop items
  for (const item of HAND_WORKSHOP_ITEMS) {
    const ex = evaluateFiveCardHand(parseCards(item.exampleCardIds));
    checkedCount += 1;
    if (ex.category !== item.category || ex.isRoyalFlush !== item.isRoyalFlush) {
      errors.push(
        `Workshop ${item.id} example mismatch: expected ${item.category} (royal=${item.isRoyalFlush}), got ${ex.category} (royal=${ex.isRoyalFlush})`,
      );
    }

    const nm = evaluateFiveCardHand(parseCards(item.nearMissCardIds));
    checkedCount += 1;
    if (nm.category === item.category && nm.isRoyalFlush === item.isRoyalFlush) {
      errors.push(`Workshop ${item.id} near-miss unexpectedly matched target ${item.id}`);
    }

    const buildStart = evaluateFiveCardHand(parseCards(item.buildStartCardIds));
    checkedCount += 1;
    if (buildStart.category === item.category && buildStart.isRoyalFlush === item.isRoyalFlush) {
      errors.push(`Workshop ${item.id} buildStart already matches target ${item.id}`);
    }

    const cmpA = evaluateFiveCardHand(parseCards(item.comparisonHandAIds));
    const cmpB = evaluateFiveCardHand(parseCards(item.comparisonHandBIds));
    const cmpRes = compareHands(cmpA, cmpB);
    const actualWinner = cmpRes === 1 ? 'a' : cmpRes === -1 ? 'b' : 'tie';
    checkedCount += 1;
    if (actualWinner !== item.comparisonExpectedWinner) {
      errors.push(
        `Workshop ${item.id} comparison expected ${item.comparisonExpectedWinner}, engine got ${actualWinner}`,
      );
    }

    const fresh = evaluateFiveCardHand(parseCards(item.freshCheckHandIds));
    const freshMatches = fresh.category === item.category && fresh.isRoyalFlush === item.isRoyalFlush;
    checkedCount += 1;
    if (freshMatches !== item.freshCheckIsTarget) {
      errors.push(
        `Workshop ${item.id} freshCheck expected isTarget=${item.freshCheckIsTarget}, got ${freshMatches}`,
      );
    }
  }

  // 3. Tie-breaker cases
  for (const tc of TIEBREAKER_CASES) {
    const a = evaluateFiveCardHand(parseCards(tc.handAIds));
    const b = evaluateFiveCardHand(parseCards(tc.handBIds));
    const cmp = compareHands(a, b);
    const actual = cmp === 1 ? 'a' : cmp === -1 ? 'b' : 'tie';
    checkedCount += 1;
    if (actual !== tc.expectedWinner) {
      errors.push(`TieBreaker ${tc.id} expected ${tc.expectedWinner}, got ${actual}`);
    }
  }

  // 4. Best-five exercises
  for (const bf of BEST_FIVE_EXERCISES) {
    const hole = parseCards(bf.holeCardIds);
    const board = parseCards(bf.boardCardIds);
    const res = evaluateBestFive([...hole, ...board]);
    checkedCount += 1;
    const holeIds = new Set(hole.map((c) => c.id));
    const holeUsageCounts = res.equivalentBestSets.map(
      (set) => set.filter((c) => holeIds.has(c.id)).length,
    );

    if (bf.holeCardsUsageType === 'both' && !holeUsageCounts.includes(2)) {
      errors.push(`BestFive ${bf.id} expected 2 hole cards used, got [${holeUsageCounts.join(',')}]`);
    }
    if (bf.holeCardsUsageType === 'one' && !holeUsageCounts.includes(1)) {
      errors.push(`BestFive ${bf.id} expected 1 hole card used, got [${holeUsageCounts.join(',')}]`);
    }
    if (bf.holeCardsUsageType === 'none' && !holeUsageCounts.includes(0)) {
      errors.push(`BestFive ${bf.id} expected 0 hole cards used (playing the board), got [${holeUsageCounts.join(',')}]`);
    }
    if (bf.holeCardsUsageType === 'equivalent_tie' && res.equivalentBestSets.length < 2) {
      errors.push(`BestFive ${bf.id} expected >=2 equivalent best sets, got ${res.equivalentBestSets.length}`);
    }
  }

  // 5. Pot odds math in Beyond Rules module 3
  {
    const ex = calculatePotOdds(60, 20);
    checkedCount += 1;
    if (ex.potAfterBet !== 80 || ex.finalPot !== 100 || ex.requiredEquityPct !== 20) {
      errors.push(`Pot odds worked example mismatch: got ${JSON.stringify(ex)}`);
    }
    const prac = calculatePotOdds(60, 60);
    checkedCount += 1;
    if (prac.potAfterBet !== 120 || prac.finalPot !== 180 || prac.requiredEquityPct !== 33.3) {
      errors.push(`Pot odds practice mismatch: got ${JSON.stringify(prac)}`);
    }
  }

  return {
    valid: errors.length === 0,
    checkedCount,
    errors,
  };
}
