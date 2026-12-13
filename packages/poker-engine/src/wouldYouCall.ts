import { Card, parseCards } from './cards.js';
import { createRng } from './prng.js';

/**
 * Book-inspired decision-making exercises:
 * - Annie Duke ("Thinking in Bets"): separating decision quality from outcomes ("resulting"),
 *   recording pre-outcome beliefs (out of 10 hands) & revisiting with results hidden.
 * - David Sklansky ("Getting the Best of It"): break-even pricing, expected value via 4-hand chip stacks,
 *   10-tile opponent-action Bayesian updating (5/10 -> 1/6), 20-hand short-term variance simulation,
 *   and independent trials (gambler's fallacy) vs. single-deck depletion.
 */

export interface DecisionProcessFeedback {
  /** Identical for winning and losing replays of the same decision! */
  processGrade: 'good_call' | 'good_fold' | 'expensive_call' | 'missed_value_fold';
  headline: string;
  explanation: string;
  evAtStatedOdds: number;
  evAtUserEstimate: number;
  breakEvenPct: number;
  assumptionDisagreement: string | null;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Pure process evaluator: takes ONLY pre-outcome facts (never the revealed card/result!).
 * Guarantees that winning and losing replays of the exact same decision receive IDENTICAL process feedback.
 */
export function gradeDecisionProcess(params: {
  potBeforeCall: number;
  callCost: number;
  statedWinProb: number; // 0..1
  userEstimateOutOf10: number; // 1..10
  action: 'call' | 'fold';
}): DecisionProcessFeedback {
  const { potBeforeCall, callCost, statedWinProb, userEstimateOutOf10, action } = params;
  const finalPot = potBeforeCall + callCost;
  const breakEvenProb = callCost / finalPot;
  const breakEvenPct = round1(breakEvenProb * 100);

  const evAtStatedOdds = round1(statedWinProb * potBeforeCall - (1 - statedWinProb) * callCost);
  const userProb = Math.min(1, Math.max(0, userEstimateOutOf10 / 10));
  const evAtUserEstimate = round1(userProb * potBeforeCall - (1 - userProb) * callCost);

  const modelLikesCall = evAtStatedOdds >= 0;
  const userLikesCall = evAtUserEstimate >= 0;

  let processGrade: DecisionProcessFeedback['processGrade'];
  let headline: string;
  if (action === 'call' && modelLikesCall) {
    processGrade = 'good_call';
    headline = 'Sound call at this price — regardless of how the single runout turns out.';
  } else if (action === 'fold' && !modelLikesCall) {
    processGrade = 'good_fold';
    headline = 'Disciplined fold — the price was too steep for how often you win.';
  } else if (action === 'call' && !modelLikesCall) {
    processGrade = 'expensive_call';
    headline = 'Pricey call under the exercise model — you needed to win more often to break even.';
  } else {
    processGrade = 'missed_value_fold';
    headline = 'Too tight under the exercise model — the pot price rewarded a call even though you lose most of the time.';
  }

  let assumptionDisagreement: string | null = null;
  if (modelLikesCall !== userLikesCall) {
    const modelPct = round1(statedWinProb * 100);
    const userPct = round1(userProb * 100);
    assumptionDisagreement =
      action === 'call'
        ? `Your call fits your ${userPct}% estimate (${evAtUserEstimate >= 0 ? '+' : ''}${evAtUserEstimate} chips EV), whereas the exercise model puts you at ${modelPct}% (${evAtStatedOdds >= 0 ? '+' : ''}${evAtStatedOdds} chips EV). The disagreement is strictly about your assumption on how often the opponent bluffs.`
        : `Your fold fits your ${userPct}% estimate, whereas the exercise model gives you ${modelPct}% — the gap comes down to your assumption about the opponent’s range.`;
  }

  const explanation = `Pot before your call: ${potBeforeCall} chips. Calling costs ${callCost} to compete for a ${finalPot}-chip final pot, so you need to win ${breakEvenPct}% of the time to break even. At ${round1(statedWinProb * 100)}%, calling averages ${evAtStatedOdds >= 0 ? '+' : ''}${evAtStatedOdds} chips vs. folding (0).`;

  return {
    processGrade,
    headline,
    explanation,
    evAtStatedOdds,
    evAtUserEstimate,
    breakEvenPct,
    assumptionDisagreement,
  };
}

// ============================================================================
// 1. Duke "Resulting" Paired Exercise
// ============================================================================

export interface ResultingPairScenario {
  id: string;
  title: string;
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  opponentName: string;
  opponentActionLine: string;
  potBeforeCall: number;
  callCost: number;
  finalPot: number;
  statedWinProb: number; // 0.30 -> +10 EV call on 80/20!
  sharedInformationNote: string;
  versionA: {
    id: 'version_win';
    label: string;
    outcome: 'win';
    opponentRevealedCards: [Card, Card];
    outcomeSummary: string;
  };
  versionB: {
    id: 'version_lose';
    label: string;
    outcome: 'lose';
    opponentRevealedCards: [Card, Card];
    outcomeSummary: string;
  };
  resultingQuestion: string;
  resultingDefinition: string;
}

export function buildResultingPairExercise(): ResultingPairScenario {
  const hero = parseCards(['Kh', 'Qd']) as [Card, Card];
  const board = parseCards(['Kc', '9s', '5d', '2c', '7h']) as [Card, Card, Card, Card, Card];
  return {
    id: 'duke_resulting_pair_v1',
    title: 'Same Decision, Two Different Outcomes',
    heroHoleCards: hero,
    boardFive: board,
    opponentName: 'Maya',
    opponentActionLine: 'Maya bet 20 on the river into a 60 pot (80 chips now in the middle).',
    potBeforeCall: 80,
    callCost: 20,
    finalPot: 100,
    statedWinProb: 0.3, // Need 20% to break even, actually win 30% -> +10 chips EV!
    sharedInformationNote:
      'Both versions have the exact same cards, opponent line, pot (80), call cost (20), and 30% chance to win.',
    versionA: {
      id: 'version_win',
      label: 'Hand A',
      outcome: 'win',
      opponentRevealedCards: parseCards(['Qc', 'Jc']) as [Card, Card],
      outcomeSummary: 'Maya shows Queen-Jack (a missed bluff). Your Pair of Kings wins +80 chips!',
    },
    versionB: {
      id: 'version_lose',
      label: 'Hand B',
      outcome: 'lose',
      opponentRevealedCards: parseCards(['As', 'Kd']) as [Card, Card],
      outcomeSummary: 'Maya shows Ace-King (better kicker). Your call loses 20 chips.',
    },
    resultingQuestion:
      'What information did you have before the second call that you didn’t have before the first?',
    resultingDefinition:
      'Judging the quality of a decision by how it turned out afterward is called “resulting” (Annie Duke, Thinking in Bets). Good poker players and traders grade decisions using only the odds and price available before the card is revealed.',
  };
}

// ============================================================================
// 2. Sklansky Break-Even Price & Tappable 4-Outcome Chip Stacks
// ============================================================================

export interface ChipStackOutcome {
  handNumber: number;
  result: 'win' | 'lose';
  chipDelta: number;
  label: string;
}

export interface RiverPriceOffer {
  id: 'offer_80_20' | 'offer_70_30';
  potInMiddle: number; // includes opponent's bet
  callCost: number;
  finalPot: number;
  winProb: number; // 0.25 (1 in 4)
  fourHandOutcomes: ChipStackOutcome[];
  totalAcrossFourHands: number;
  evPerCall: number;
  profitableAction: 'call' | 'fold';
  summary: string;
}

export interface BreakEvenPriceExercise {
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  riverRulesNote: string;
  assumedWinFractionText: string;
  winProb: number;
  offerA: RiverPriceOffer;
  offerB: RiverPriceOffer;
  fixedFinalPot: number;
  exactBreakEvenCallCost: number; // 25 chips
  tradingDebrief: {
    prompt: string;
    eventProbPct: number;
    payoutDollars: number;
    exactIndifferentPriceCents: number; // 25 cents ($0.25)
    explanation: string;
  };
}

export function evaluateFixedPotPrice(callCost: number, finalPot = 100, winProb = 0.25) {
  const potInMiddle = finalPot - callCost;
  const evOfCall = round1(winProb * potInMiddle - (1 - winProb) * callCost);
  const breakEvenCallCost = round1(finalPot * winProb);
  return {
    potInMiddle,
    callCost,
    finalPot,
    evOfCall,
    breakEvenCallCost,
    isBreakEven: Math.abs(evOfCall) < 0.05,
  };
}

export function buildBreakEvenPriceExercise(): BreakEvenPriceExercise {
  const hero = parseCards(['As', 'Jd']) as [Card, Card];
  const board = parseCards(['Jc', '8h', '4d', '3s', '2c']) as [Card, Card, Card, Card, Card];

  const offerA: RiverPriceOffer = {
    id: 'offer_80_20',
    potInMiddle: 80,
    callCost: 20,
    finalPot: 100,
    winProb: 0.25,
    fourHandOutcomes: [
      { handNumber: 1, result: 'win', chipDelta: 80, label: 'Win +80' },
      { handNumber: 2, result: 'lose', chipDelta: -20, label: 'Lose −20' },
      { handNumber: 3, result: 'lose', chipDelta: -20, label: 'Lose −20' },
      { handNumber: 4, result: 'lose', chipDelta: -20, label: 'Lose −20' },
    ],
    totalAcrossFourHands: 20,
    evPerCall: 5,
    profitableAction: 'call',
    summary:
      'Across 4 illustrative hands (1 win, 3 losses): +80 − 20 − 20 − 20 = +20 total, or +5 chips per call! You lose 3 out of 4 times and STILL want this call.',
  };

  const offerB: RiverPriceOffer = {
    id: 'offer_70_30',
    potInMiddle: 70,
    callCost: 30,
    finalPot: 100,
    winProb: 0.25,
    fourHandOutcomes: [
      { handNumber: 1, result: 'win', chipDelta: 70, label: 'Win +70' },
      { handNumber: 2, result: 'lose', chipDelta: -30, label: 'Lose −30' },
      { handNumber: 3, result: 'lose', chipDelta: -30, label: 'Lose −30' },
      { handNumber: 4, result: 'lose', chipDelta: -30, label: 'Lose −30' },
    ],
    totalAcrossFourHands: -20,
    evPerCall: -5,
    profitableAction: 'fold',
    summary:
      'Same 1-in-4 win rate, steeper price: +70 − 30 − 30 − 30 = −20 total, or −5 chips per call. Folding (0) beats calling.',
  };

  return {
    heroHoleCards: hero,
    boardFive: board,
    riverRulesNote:
      'All five shared cards are out (the river). Your call ends the betting — no more cards will be dealt, and there are no ties or fees.',
    assumedWinFractionText: '1 time in 4 (25%)',
    winProb: 0.25,
    offerA,
    offerB,
    fixedFinalPot: 100,
    exactBreakEvenCallCost: 25,
    tradingDebrief: {
      prompt:
        'A contract pays $1.00 if an event happens and $0 if it doesn’t. You give it a 25% chance. At what purchase price are you indifferent before fees?',
      eventProbPct: 25,
      payoutDollars: 1,
      exactIndifferentPriceCents: 25,
      explanation:
        'At $0.25, buying 4 contracts costs $1.00 and 1 win pays $1.00 (0 expected profit) — the exact same math as calling 25 chips for a 100-chip final pot!',
    },
  };
}

// ============================================================================
// 3. 10-Tile Opponent Action Updater (5/10 -> 1/6, plus Bluffy Replay 4/9)
// ============================================================================

export interface TenTileHand {
  id: string;
  label: string;
  notation: string;
  category: 'beats_you' | 'you_beat';
  betsRiver: boolean;
}

export interface TenTileUpdatingScenario {
  id: 'tight_opponent' | 'bluffy_opponent';
  opponentName: string;
  title: string;
  assumptionNote: string;
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  tiles: TenTileHand[];
  priorYouBeat: number; // 5
  priorTotal: number; // 10
  priorPct: number; // 50
  bettingBeatsYou: number; // 5
  bettingYouBeat: number; // 1 (tight) or 4 (bluffy)
  bettingTotal: number; // 6 (tight) or 9 (bluffy)
  posteriorPct: number; // 16.7 (tight) or 44.4 (bluffy)
  potBeforeCall: number; // 75
  callCost: number; // 25 -> 25% break-even!
  finalPot: number; // 100
  breakEvenPct: number; // 25
  evOfCall: number;
  profitableAction: 'call' | 'fold';
}

export function buildTenTileUpdatingExercise(
  variant: 'tight_opponent' | 'bluffy_opponent' = 'tight_opponent',
): TenTileUpdatingScenario {
  const hero = parseCards(['Qh', 'Jd']) as [Card, Card];
  const board = parseCards(['Qc', '8s', '6d', '2h', '3c']) as [Card, Card, Card, Card, Card];

  const isTight = variant === 'tight_opponent';
  const tiles: TenTileHand[] = [
    // 5 hands that beat Hero (Q-J)
    { id: 't1', label: 'Pair of Aces', notation: 'A♠ A♦', category: 'beats_you', betsRiver: true },
    { id: 't2', label: 'Pair of Kings', notation: 'K♠ K♦', category: 'beats_you', betsRiver: true },
    { id: 't3', label: 'Top Pair, Ace Kicker', notation: 'A♣ Q♦', category: 'beats_you', betsRiver: true },
    { id: 't4', label: 'Top Pair, King Kicker', notation: 'K♣ Q♠', category: 'beats_you', betsRiver: true },
    { id: 't5', label: 'Three Eights', notation: '8♥ 8♦', category: 'beats_you', betsRiver: true },
    // 5 hands Hero beats
    { id: 't6', label: 'Missed Bluff (A-T)', notation: 'A♥ T♥', category: 'you_beat', betsRiver: true },
    { id: 't7', label: 'Missed Draw (9-7)', notation: '9♠ 7♠', category: 'you_beat', betsRiver: !isTight },
    { id: 't8', label: 'Missed Draw (5-4)', notation: '5♠ 4♠', category: 'you_beat', betsRiver: !isTight },
    { id: 't9', label: 'Weak Pair (8-7)', notation: '8♣ 7♦', category: 'you_beat', betsRiver: !isTight },
    { id: 't10', label: 'Small Pair (6-5)', notation: '6♠ 5♦', category: 'you_beat', betsRiver: false },
  ];

  const bettingBeatsYou = tiles.filter((t) => t.category === 'beats_you' && t.betsRiver).length;
  const bettingYouBeat = tiles.filter((t) => t.category === 'you_beat' && t.betsRiver).length;
  const bettingTotal = bettingBeatsYou + bettingYouBeat;
  const posteriorProb = bettingYouBeat / bettingTotal;
  const potBeforeCall = 75;
  const callCost = 25;
  const finalPot = 100;
  const evOfCall = round1(posteriorProb * potBeforeCall - (1 - posteriorProb) * callCost);

  return {
    id: variant,
    opponentName: isTight ? 'Cautious Sam' : 'Bluffy Dev',
    title: isTight
      ? 'Tight Opponent: Rarely Bluffs When Betting'
      : 'Bluffy Opponent: Same Cards & Price, More Bluffs',
    assumptionNote: isTight
      ? 'Exercise assumption: Sam bets all 5 hands that beat you and only 1 hand you beat (checks the other 4). In a real game, you estimate these frequencies yourself.'
      : 'Exercise assumption: Dev bets all 5 hands that beat you AND 4 of the 5 hands you beat (checks only 1). Notice how the exact same cards and price flip the decision!',
    heroHoleCards: hero,
    boardFive: board,
    tiles,
    priorYouBeat: 5,
    priorTotal: 10,
    priorPct: 50,
    bettingBeatsYou,
    bettingYouBeat,
    bettingTotal,
    posteriorPct: round1(posteriorProb * 100),
    potBeforeCall,
    callCost,
    finalPot,
    breakEvenPct: 25,
    evOfCall,
    profitableAction: evOfCall >= 0 ? 'call' : 'fold',
  };
}

// ============================================================================
// 4. Short-Term Luck: Deal This Spot 20 Times + Gambler's Fallacy vs Deck Depletion
// ============================================================================

export interface SimulatedHandPoint {
  handIndex: number; // 1..20
  won: boolean;
  chipDelta: number;
  cumulativeActual: number;
  cumulativeExpected: number;
}

export interface TwentyHandRun {
  seed: string;
  winProb: number;
  potInMiddle: number;
  callCost: number;
  evPerHand: number;
  points: SimulatedHandPoint[];
  totalWins: number;
  endingActual: number;
  endingExpected: number;
  longestLosingStreak: number;
  hasNotableLosingStreak: boolean;
}

export function simulateTwentyHands(
  seed: string,
  potInMiddle = 80,
  callCost = 20,
  winProb = 0.25,
): TwentyHandRun {
  const rng = createRng(`twenty-${seed}`);
  const evPerHand = round1(winProb * potInMiddle - (1 - winProb) * callCost);
  const points: SimulatedHandPoint[] = [];
  let actual = 0;
  let expected = 0;
  let wins = 0;
  let curStreak = 0;
  let maxStreak = 0;

  for (let i = 1; i <= 20; i++) {
    const won = rng.next() < winProb;
    const delta = won ? potInMiddle : -callCost;
    actual += delta;
    expected = round1(expected + evPerHand);
    if (won) {
      wins += 1;
      curStreak = 0;
    } else {
      curStreak += 1;
      if (curStreak > maxStreak) maxStreak = curStreak;
    }
    points.push({
      handIndex: i,
      won,
      chipDelta: delta,
      cumulativeActual: actual,
      cumulativeExpected: expected,
    });
  }

  return {
    seed,
    winProb,
    potInMiddle,
    callCost,
    evPerHand,
    points,
    totalWins: wins,
    endingActual: actual,
    endingExpected: expected,
    longestLosingStreak: maxStreak,
    hasNotableLosingStreak: maxStreak >= 4,
  };
}

export interface IndependenceContrastQuestion {
  id: string;
  mode: 'independent_deals' | 'single_deck_depletion';
  title: string;
  prompt: string;
  options: { id: string; label: string }[];
  correctOptionId: string;
  explanation: string;
}

export const INDEPENDENT_VS_DECK_EXERCISES: readonly IndependenceContrastQuestion[] = [
  {
    id: 'gamblers_fallacy_streak',
    mode: 'independent_deals',
    title: 'Independent Hands (Fresh Shuffled Deck Each Hand)',
    prompt:
      'You just lost 5 independent 25%-to-win river calls in a row (each dealt from a fresh shuffled deck). What is your chance to win the 6th call?',
    options: [
      { id: 'higher', label: 'Higher than 25% — you are “due” for a win' },
      { id: 'same_25', label: 'Still exactly 25% — the deck has no memory' },
      { id: 'lower', label: 'Lower than 25% — you are running cold' },
    ],
    correctOptionId: 'same_25',
    explanation:
      'Each hand is shuffled fresh and independent. Believing a losing streak makes the next independent hand “due” is the gambler’s fallacy — the chance stays exactly 25%.',
  },
  {
    id: 'single_deck_removal',
    mode: 'single_deck_depletion',
    title: 'Single Deck Without Replacement (Known Cards Removed)',
    prompt:
      'Now compare a SINGLE 52-card deck during ONE hand: you hold two hearts, and two more hearts appear on the turn (4 hearts visible among 6 known cards). Did the chance that the river is a heart change from 13/52 (25%)?',
    options: [
      { id: 'same_25', label: 'No — every card is still 25% to be a heart' },
      { id: 'changed_9_46', label: 'Yes — 4 hearts are gone, leaving 9 hearts among 46 unseen cards (19.6%)' },
      { id: 'higher', label: 'Yes — hearts are “hot,” so it is over 30%' },
    ],
    correctOptionId: 'changed_9_46',
    explanation:
      'When cards are removed from the SAME deck without replacement, earlier cards genuinely change the remaining pool! 13 − 4 = 9 hearts left out of 52 − 6 = 46 unseen cards (19.6%).',
  },
];
