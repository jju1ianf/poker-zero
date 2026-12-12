import { Card, Suit, createDeck, formatCard, parseCards } from './cards.js';
import { calculateCallEv, calculatePotOdds } from './coach.js';
import { compareHands, evaluateBestFive } from './evaluator.js';
import { createRng, shuffleDeck } from './prng.js';

export type DecisionExerciseType =
  | 'ex1_frequency'
  | 'ex2_pricing'
  | 'ex3_updating'
  | 'ex4_decision_review'
  | 'trading_pricing'
  | 'trading_updating';

export interface FrequencyExerciseSpot {
  id: string;
  seed: string;
  isScripted: boolean;
  targetSuit: Suit;
  holeCards: [Card, Card];
  turnBoard: [Card, Card, Card, Card];
  visibleTargetSuitIds: string[];
  totalDeckCards: number;
  visibleCardCount: number;
  unseenCardCount: number;
  targetSuitInDeck: number;
  targetSuitVisible: number;
  targetSuitRemaining: number;
  exactProbabilityPct: number;
  prompt: string;
  /** Real river card drawn from remaining 46 unseen cards (held server-side until reveal!) */
  hiddenRiverCard: Card;
  hiddenTargetSuitHit: boolean;
}

export interface FlushStillLosesExample {
  heroHoleCards: [Card, Card];
  opponentHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  heroHandDescription: string;
  opponentHandDescription: string;
  heroMakingCardIds: string[];
  opponentMakingCardIds: string[];
  explanation: string;
}

export interface PricingOffer {
  id: string;
  label: string;
  potAfterOpponentBet: number;
  callCost: number;
  finalPotIfCall: number;
  statedWinPct: number;
  evOfCall: number;
  evOfFold: number;
  breakEvenPct: number;
  profitableAction: 'call' | 'fold';
  potClarityLine: string;
  arithmeticExplanation: string;
}

export interface PricingReverseQuestion {
  id: string;
  direction: 'price_to_breakeven' | 'prob_to_max_price';
  prompt: string;
  potAfterOpponentBet: number;
  callCost?: number;
  finalPot?: number;
  statedWinPct?: number;
  exactAnswer: number;
  unit: 'percent' | 'chips';
  /** Classic trap value when someone divides call / potAfterOpponentBet instead of call / finalPot */
  omittedCallTrapAnswer?: number;
  potClarityLine: string;
  explanation: string;
}

export interface UpdatingTile {
  id: string;
  index: number;
  category: 'beats_you' | 'you_beat';
  label: string;
  cardNotation: string;
  /** Optional concrete cards when using real card-combo mode */
  holeCards?: [Card, Card];
  takesBetAction: boolean;
}

export interface UpdatingScenario {
  id: string;
  variant: 'tight_value' | 'loose_bluffy' | 'card_combos';
  title: string;
  assumptionDisclosure: string;
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  tiles: UpdatingTile[];
  priorAheadCount: number;
  totalCount: number;
  priorAheadPct: number;
  betsFromBeatsYou: number;
  betsFromYouBeat: number;
  totalBettingCount: number;
  posteriorAheadPct: number;
  offeredPotAfterBet: number;
  offeredCallCost: number;
  finalPotIfCall: number;
  breakEvenPct: number;
  evAtPosterior: number;
  profitableActionAtModel: 'call' | 'fold';
}

export interface DecisionReviewSpot {
  id: string;
  seed: string;
  variantKey: string;
  title: string;
  isScripted: boolean;
  authoredType: 'profitable_loses' | 'unprofitable_wins' | 'fresh_unscripted';
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  potAfterOpponentBet: number;
  callCost: number;
  finalPotIfCall: number;
  breakEvenPct: number;
  opponentProfileLabel: string;
  modelAssumptionNote: string;
  /** Exercise model's true equity against the stated opponent range */
  modelWinPct: number;
  evAtModel: number;
  /** Hidden until user locks estimate + action + reason! */
  hiddenOpponentHoleCards: [Card, Card];
  hiddenHeroWins: boolean;
  hiddenOutcomeSummary: string;
}

export interface DecisionEvaluationResult {
  userEstimatePct: number;
  modelWinPct: number;
  breakEvenPct: number;
  evAtUserEstimate: number;
  evAtModelEstimate: number;
  optimalActionForUserEstimate: 'call' | 'fold';
  optimalActionForModel: 'call' | 'fold';
  actionFollowedUserEstimate: boolean;
  actionMatchedModel: boolean;
  disagreementSummary: string;
  arithmeticSummary: string;
  keyAssumptionNote: string;
}

export interface CalibrationBucket {
  label: string;
  minPct: number;
  maxPct: number;
  midpointPct: number;
  count: number;
  observedHits: number;
  observedPct: number | null;
}

export interface DecisionAttemptForStats {
  exerciseType: DecisionExerciseType;
  isRetry: boolean;
  isScripted: boolean;
  usedHint: boolean;
  userEstimatePct: number | null;
  trueProbabilityPct: number | null;
  actionFollowedUserEstimate: boolean | null;
  arithmeticErrorTag: string | null;
  revealed: boolean;
  outcomeHappened: boolean | null;
}

export interface DecisionProgressMetrics {
  /** Metric 1: Estimation accuracy on calculable exercises (first unhinted non-retry attempts) */
  calculableCount: number;
  meanAbsoluteEstimateErrorPct: number | null;
  withinThreePctCount: number;
  /** Metric 2: Did action follow user's own stated estimate & offered price? (non-retry) */
  actionConsistencyTotal: number;
  actionConsistencyMatched: number;
  actionConsistencyPct: number | null;
  /** Metric 3: Forecast calibration on fresh, unhinted, unscripted, non-retry revealed events */
  calibrationTotalForecasts: number;
  calibrationBuckets: CalibrationBucket[];
  /** Specific observation backed strictly by real attempts + recommended drill */
  observation: {
    hasEnoughData: boolean;
    message: string;
    recommendedExercise: DecisionExerciseType;
    recommendedLabel: string;
  };
}

/** Generate a verified Turn spot with 2 private + 4 board = 6 visible cards and exact 4 cards of targetSuit (hearts by default) */
export function generateFrequencySpot(
  seed: string,
  options?: { isScripted?: boolean; targetSuit?: Suit },
): FrequencyExerciseSpot {
  const targetSuit: Suit = options?.targetSuit ?? 'hearts';
  const isScripted = Boolean(options?.isScripted);

  if (isScripted && seed === 'ex1-intro-hearts') {
    const hole = parseCards(['Ah', '8h']) as [Card, Card];
    const board = parseCards(['Kh', '7h', 'Jc', '3d']) as [Card, Card, Card, Card];
    const visible = [...hole, ...board];
    const visibleIds = new Set(visible.map((c) => c.id));
    const unseen = shuffleDeck(`river-${seed}`).filter((c) => !visibleIds.has(c.id));
    const river = unseen[0];
    const targetVisible = visible.filter((c) => c.suit === targetSuit);
    const remaining = 13 - targetVisible.length;
    const exactPct = Math.round((remaining / unseen.length) * 1000) / 10;

    return {
      id: `freq-${seed}`,
      seed,
      isScripted: true,
      targetSuit,
      holeCards: hole,
      turnBoard: board,
      visibleTargetSuitIds: targetVisible.map((c) => c.id),
      totalDeckCards: 52,
      visibleCardCount: 6,
      unseenCardCount: unseen.length,
      targetSuitInDeck: 13,
      targetSuitVisible: targetVisible.length,
      targetSuitRemaining: remaining,
      exactProbabilityPct: exactPct,
      prompt:
        'You see four shared cards and your two private cards, with four hearts visible. What is the chance the last card dealt is a heart?',
      hiddenRiverCard: river,
      hiddenTargetSuitHit: river.suit === targetSuit,
    };
  }

  // Fresh deterministic spot with exact 4 target-suit cards (2 in hero hand + 2 on turn board) and 2 non-target cards on board
  const shuffled = shuffleDeck(`freq-spot-${seed}`);
  const suitCards = shuffled.filter((c) => c.suit === targetSuit);
  const nonSuitCards = shuffled.filter((c) => c.suit !== targetSuit);

  const hole: [Card, Card] = [suitCards[0], suitCards[1]];
  const board: [Card, Card, Card, Card] = [
    suitCards[2],
    suitCards[3],
    nonSuitCards[0],
    nonSuitCards[1],
  ];

  const visible = [...hole, ...board];
  const visibleIds = new Set(visible.map((c) => c.id));
  const unseen = shuffleDeck(`freq-river-${seed}`).filter((c) => !visibleIds.has(c.id));
  const river = unseen[0];

  const targetVisible = visible.filter((c) => c.suit === targetSuit);
  const remaining = 13 - targetVisible.length;
  const exactPct = Math.round((remaining / unseen.length) * 1000) / 10;

  return {
    id: `freq-${seed}`,
    seed,
    isScripted,
    targetSuit,
    holeCards: hole,
    turnBoard: board,
    visibleTargetSuitIds: targetVisible.map((c) => c.id),
    totalDeckCards: 52,
    visibleCardCount: 6,
    unseenCardCount: unseen.length,
    targetSuitInDeck: 13,
    targetSuitVisible: targetVisible.length,
    targetSuitRemaining: remaining,
    exactProbabilityPct: exactPct,
    prompt: `There are four ${targetSuit} among the six visible cards. What is the chance the last card dealt is a ${targetSuit.slice(0, -1)}?`,
    hiddenRiverCard: river,
    hiddenTargetSuitHit: river.suit === targetSuit,
  };
}

/** Worked example verified by rules engine where Hero completes the Ace-high heart Flush yet STILL loses to a Full House */
export function getFlushStillLosesExample(): FlushStillLosesExample {
  const heroHole = parseCards(['Ah', '9h']) as [Card, Card];
  const oppHole = parseCards(['6s', '6c']) as [Card, Card];
  const boardFive = parseCards(['Jh', '6h', '4c', '4d', '2h']) as [Card, Card, Card, Card, Card];

  const heroBest = evaluateBestFive([...heroHole, ...boardFive]).best;
  const oppBest = evaluateBestFive([...oppHole, ...boardFive]).best;

  if (heroBest.category !== 'flush' || oppBest.category !== 'full_house' || compareHands(oppBest, heroBest) !== 1) {
    throw new Error('Worked Flush-still-loses example failed engine verification');
  }

  return {
    heroHoleCards: heroHole,
    opponentHoleCards: oppHole,
    boardFive,
    heroHandDescription: heroBest.shortDescription,
    opponentHandDescription: oppBest.shortDescription,
    heroMakingCardIds: heroBest.makingCardIds,
    opponentMakingCardIds: oppBest.makingCardIds,
    explanation:
      'The 2♥ arrived on the river and completed your Ace-high Flush (A♥ J♥ 9♥ 6♥ 2♥). Yet because the board already had a pair of Fours (4♣ 4♦) and a 6♥, your opponent’s pocket Sixes (6♠ 6♣) made a Full House (Sixes full of Fours) — which beats any Flush! That is why “chance a heart appears” (19.6%) is a different question from “chance you win the hand.”',
  };
}

/** Build the two paired Exercise 2 river pricing offers (80/20 vs 70/30, fixed 25% win chance, final pot 100) */
export function getCorePricingOffers(): {
  heroHoleCards: [Card, Card];
  boardFive: [Card, Card, Card, Card, Card];
  offerA: PricingOffer;
  offerB: PricingOffer;
} {
  const heroHoleCards = parseCards(['Ks', 'Qs']) as [Card, Card];
  const boardFive = parseCards(['Kd', '9c', '6h', '3s', '2d']) as [Card, Card, Card, Card, Card];

  const buildOffer = (id: string, label: string, potAfterBet: number, callCost: number, winPct: number): PricingOffer => {
    const finalPot = potAfterBet + callCost;
    const breakEvenPct = Math.round((callCost / finalPot) * 1000) / 10;
    const ev = calculateCallEv(potAfterBet, callCost, winPct);
    const losePct = 100 - winPct;
    return {
      id,
      label,
      potAfterOpponentBet: potAfterBet,
      callCost,
      finalPotIfCall: finalPot,
      statedWinPct: winPct,
      evOfCall: ev.ev,
      evOfFold: 0,
      breakEvenPct,
      profitableAction: ev.ev >= 0 ? 'call' : 'fold',
      potClarityLine: `${potAfterBet} chips in the middle (includes opponent’s ${callCost}-chip bet). Calling adds ${callCost}, making a final pot of ${finalPot}.`,
      arithmeticExplanation: `If you call and win (${winPct}%), you gain ${potAfterBet} chips from this point. If you lose (${losePct}%), you lose your ${callCost}-chip call. Average outcome: (${(winPct / 100).toFixed(2)} × ${potAfterBet}) − (${(losePct / 100).toFixed(2)} × ${callCost}) = ${ev.ev >= 0 ? '+' : ''}${ev.ev} chips compared with folding (0).`,
    };
  };

  return {
    heroHoleCards,
    boardFive,
    offerA: buildOffer('offer_80_20', 'Offer 1: 80 in middle · 20 to call', 80, 20, 25),
    offerB: buildOffer('offer_70_30', 'Offer 2: 70 in middle · 30 to call', 70, 30, 25),
  };
}

/** Generate reverse pricing questions (Price -> Break-even %, and Probability -> Max call price) */
export function generatePricingReverseQuestions(seed: string): PricingReverseQuestion[] {
  const rng = createRng(`pricing-rev-${seed}`);
  const priceSet = rng.pick([
    { potAfterBet: 60, callCost: 20 }, // 20/80 = 25% (trap: 20/60 = 33.3%)
    { potAfterBet: 80, callCost: 20 }, // 20/100 = 20% (trap: 20/80 = 25%)
    { potAfterBet: 90, callCost: 30 }, // 30/120 = 25% (trap: 30/90 = 33.3%)
    { potAfterBet: 120, callCost: 40 }, // 40/160 = 25% (trap: 40/120 = 33.3%)
    { potAfterBet: 75, callCost: 25 }, // 25/100 = 25% (trap: 25/75 = 33.3%)
    { potAfterBet: 100, callCost: 50 }, // 50/150 = 33.3% (trap: 50/100 = 50%)
  ]);
  const finalPot1 = priceSet.potAfterBet + priceSet.callCost;
  const breakEven1 = Math.round((priceSet.callCost / finalPot1) * 1000) / 10;
  const trap1 = Math.round((priceSet.callCost / priceSet.potAfterBet) * 1000) / 10;

  const maxPriceSet = rng.pick([
    { finalPot: 100, winPct: 25, maxCall: 25 },
    { finalPot: 100, winPct: 20, maxCall: 20 },
    { finalPot: 120, winPct: 25, maxCall: 30 },
    { finalPot: 80, winPct: 25, maxCall: 20 },
    { finalPot: 200, winPct: 30, maxCall: 60 },
  ]);
  const potBeforeUserCall = maxPriceSet.finalPot - maxPriceSet.maxCall;

  return [
    {
      id: `rev-be-${seed}`,
      direction: 'price_to_breakeven',
      prompt: `There are ${priceSet.potAfterBet} chips in the middle (including the opponent’s bet). Calling costs ${priceSet.callCost} chips, bringing the final pot to ${finalPot1}. How often (%) do you need to win to break even?`,
      potAfterOpponentBet: priceSet.potAfterBet,
      callCost: priceSet.callCost,
      finalPot: finalPot1,
      exactAnswer: breakEven1,
      unit: 'percent',
      omittedCallTrapAnswer: trap1,
      potClarityLine: `${priceSet.potAfterBet} in middle (includes opponent bet) + ${priceSet.callCost} your call = ${finalPot1} final pot.`,
      explanation: `Break-even probability = Call Cost ÷ Final Pot = ${priceSet.callCost} ÷ ${finalPot1} = ${breakEven1}%. (Watch out: dividing ${priceSet.callCost} ÷ ${priceSet.potAfterBet} = ${trap1}% forgets to include your own call in the final pot!)`,
    },
    {
      id: `rev-max-${seed}`,
      direction: 'prob_to_max_price',
      prompt: `Suppose the final pot after your call will be ${maxPriceSet.finalPot} chips (no ties, no fees), and your estimated chance to win is ${maxPriceSet.winPct}%. What is the MOST (in chips) you would pay to call without losing chips on average?`,
      potAfterOpponentBet: potBeforeUserCall,
      finalPot: maxPriceSet.finalPot,
      statedWinPct: maxPriceSet.winPct,
      exactAnswer: maxPriceSet.maxCall,
      unit: 'chips',
      potClarityLine: `Final pot (including opponent’s bet and your call) = ${maxPriceSet.finalPot} chips.`,
      explanation: `At a ${maxPriceSet.winPct}% win chance, your fair share of a ${maxPriceSet.finalPot}-chip final pot is ${maxPriceSet.winPct}% × ${maxPriceSet.finalPot} = ${maxPriceSet.maxCall} chips. Paying any more gives negative expected value.`,
    },
  ];
}

/** Build Exercise 3 opponent-updating scenarios (20-tile toy population + loose replay + verified real card-combo variant) */
export function getUpdatingScenario(variant: 'tight_value' | 'loose_bluffy' | 'card_combos'): UpdatingScenario {
  const heroHoleCards = parseCards(['Ah', 'Qd']) as [Card, Card];
  const boardFive = parseCards(['Qs', '9c', '6d', '3h', '2s']) as [Card, Card, Card, Card, Card];

  if (variant === 'card_combos') {
    // 12 concrete, rules-engine-verified opponent holdings (zero overlap with hero/board)
    // 6 beat hero (sets & two pairs), 6 hero beats (worse queens & missed draws)
    const beatsCombos: Array<{ ids: [string, string]; bets: boolean }> = [
      { ids: ['9s', '9d'], bets: true }, // Set of 9s
      { ids: ['9s', '9h'], bets: true }, // Set of 9s
      { ids: ['6s', '6c'], bets: true }, // Set of 6s
      { ids: ['6h', '6c'], bets: true }, // Set of 6s
      { ids: ['Qc', '9d'], bets: true }, // Top two pair
      { ids: ['3c', '3d'], bets: false }, // Slow-played set
    ];
    const loseCombos: Array<{ ids: [string, string]; bets: boolean }> = [
      { ids: ['Kd', 'Jc'], bets: true }, // Missed straight draw bluff
      { ids: ['Jd', 'Td'], bets: true }, // Missed draw bluff
      { ids: ['Kc', 'Qc'], bets: false }, // Worse Queen checks
      { ids: ['Qh', 'Jc'], bets: false }, // Worse Queen checks
      { ids: ['Th', 'Tc'], bets: false }, // Medium pair checks
      { ids: ['8h', '8c'], bets: false }, // Medium pair checks
    ];

    const heroEval = evaluateBestFive([...heroHoleCards, ...boardFive]).best;
    const tiles: UpdatingTile[] = [];
    let idx = 0;

    for (const item of beatsCombos) {
      const oppCards = parseCards(item.ids) as [Card, Card];
      const oppEval = evaluateBestFive([...oppCards, ...boardFive]).best;
      if (compareHands(oppEval, heroEval) !== 1) {
        throw new Error(`Card combo ${item.ids.join(' ')} did not beat hero as expected`);
      }
      tiles.push({
        id: `combo-${idx}`,
        index: idx,
        category: 'beats_you',
        label: oppEval.label,
        cardNotation: `${formatCard(oppCards[0])} ${formatCard(oppCards[1])}`,
        holeCards: oppCards,
        takesBetAction: item.bets,
      });
      idx += 1;
    }

    for (const item of loseCombos) {
      const oppCards = parseCards(item.ids) as [Card, Card];
      const oppEval = evaluateBestFive([...oppCards, ...boardFive]).best;
      if (compareHands(heroEval, oppEval) !== 1) {
        throw new Error(`Hero did not beat card combo ${item.ids.join(' ')} as expected`);
      }
      tiles.push({
        id: `combo-${idx}`,
        index: idx,
        category: 'you_beat',
        label: oppEval.label,
        cardNotation: `${formatCard(oppCards[0])} ${formatCard(oppCards[1])}`,
        holeCards: oppCards,
        takesBetAction: item.bets,
      });
      idx += 1;
    }

    const betsBeats = tiles.filter((t) => t.category === 'beats_you' && t.takesBetAction).length; // 5
    const betsLose = tiles.filter((t) => t.category === 'you_beat' && t.takesBetAction).length; // 2
    const totalBet = betsBeats + betsLose; // 7
    const postPct = Math.round((betsLose / totalBet) * 1000) / 10; // 28.6%
    const potAfterBet = 75;
    const callCost = 25;
    const finalPot = 100;
    const ev = calculateCallEv(potAfterBet, callCost, postPct).ev;

    return {
      id: 'upd-card-combos',
      variant: 'card_combos',
      title: 'Verified Card Combinations: 12 Concrete Holdings',
      assumptionDisclosure:
        'Exercise assumption: These 12 concrete opponent hands are equally likely before the river bet, and this opponent bets 5 of the 6 winning hands plus 2 missed-draw bluffs.',
      heroHoleCards,
      boardFive,
      tiles,
      priorAheadCount: 6,
      totalCount: 12,
      priorAheadPct: 50,
      betsFromBeatsYou: betsBeats,
      betsFromYouBeat: betsLose,
      totalBettingCount: totalBet,
      posteriorAheadPct: postPct,
      offeredPotAfterBet: potAfterBet,
      offeredCallCost: callCost,
      finalPotIfCall: finalPot,
      breakEvenPct: 25,
      evAtPosterior: ev,
      profitableActionAtModel: ev >= 0 ? 'call' : 'fold',
    };
  }

  // Standard 20-tile toy population: 10 "beats you" + 10 "you beat"
  const isTight = variant === 'tight_value';
  const betsFromBeatsYou = isTight ? 8 : 6;
  const betsFromYouBeat = isTight ? 2 : 6;

  const beatsLabels = [
    'Set of 9s', 'Set of 6s', 'Two Pair Q9', 'Two Pair Q6', 'Two Pair 96',
    'Pocket Aces', 'Pocket Kings', 'Set of 3s', 'Two Pair Q3', 'Two Pair 93',
  ];
  const loseLabels = [
    'Missed K-J', 'Missed J-T', 'Worse Q-J', 'Worse Q-T', 'Pocket Tens',
    'Pocket Eights', 'Missed A-J', 'Pair of 9s', 'Missed K-T', 'Missed J-8',
  ];

  const tiles: UpdatingTile[] = [];
  for (let i = 0; i < 10; i++) {
    tiles.push({
      id: `tile-b-${i}`,
      index: i,
      category: 'beats_you',
      label: 'Beats you',
      cardNotation: beatsLabels[i],
      takesBetAction: i < betsFromBeatsYou,
    });
  }
  for (let i = 0; i < 10; i++) {
    tiles.push({
      id: `tile-w-${i}`,
      index: 10 + i,
      category: 'you_beat',
      label: 'You beat',
      cardNotation: loseLabels[i],
      takesBetAction: i < betsFromYouBeat,
    });
  }

  const totalBettingCount = betsFromBeatsYou + betsFromYouBeat;
  const posteriorAheadPct = Math.round((betsFromYouBeat / totalBettingCount) * 1000) / 10;
  const offeredPotAfterBet = 75;
  const offeredCallCost = 25;
  const finalPotIfCall = 100;
  const breakEvenPct = 25;
  const evAtPosterior = calculateCallEv(offeredPotAfterBet, offeredCallCost, posteriorAheadPct).ev;

  return {
    id: isTight ? 'upd-tight-20' : 'upd-loose-20',
    variant,
    title: isTight
      ? 'Opponent A: Value-Heavy Bettor (20 Possible Holdings)'
      : 'Opponent B: Same Board & Same Bet, More Bluffs (20 Possible Holdings)',
    assumptionDisclosure: isTight
      ? 'Assumptions supplied by this exercise: 20 equally likely holdings before the bet (10 beat you, 10 you beat). Opponent A bets 8 of the 10 holdings that beat you and 2 of the 10 you beat.'
      : 'Assumptions supplied by this exercise: Same 20 holdings before the bet, but Opponent B bets 6 of the 10 holdings that beat you and 6 of the 10 holdings you beat.',
    heroHoleCards,
    boardFive,
    tiles,
    priorAheadCount: 10,
    totalCount: 20,
    priorAheadPct: 50,
    betsFromBeatsYou,
    betsFromYouBeat,
    totalBettingCount,
    posteriorAheadPct,
    offeredPotAfterBet,
    offeredCallCost,
    finalPotIfCall,
    breakEvenPct,
    evAtPosterior,
    profitableActionAtModel: evAtPosterior >= 0 ? 'call' : 'fold',
  };
}

/** Build Exercise 4 spots: Authored profitable-call-that-loses, Authored unprofitable-call-that-wins, and fresh unscripted spots */
export function getDecisionReviewSpot(
  variant: 'authored_good_loses' | 'authored_bad_wins' | 'fresh',
  seed = 'ex4-default',
): DecisionReviewSpot {
  if (variant === 'authored_good_loses') {
    const heroHole = parseCards(['As', 'Qs']) as [Card, Card];
    const oppHole = parseCards(['8d', '8h']) as [Card, Card];
    const boardFive = parseCards(['Qd', '8c', '4h', '2s', '7c']) as [Card, Card, Card, Card, Card];
    const heroEval = evaluateBestFive([...heroHole, ...boardFive]).best;
    const oppEval = evaluateBestFive([...oppHole, ...boardFive]).best;
    if (compareHands(oppEval, heroEval) !== 1) {
      throw new Error('authored_good_loses verification failed');
    }
    const potAfterBet = 80;
    const callCost = 20;
    const modelWinPct = 35;
    const ev = calculateCallEv(potAfterBet, callCost, modelWinPct).ev; // +15 chips!

    return {
      id: 'ex4-authored-good-loses',
      seed: 'authored_good_loses',
      variantKey: 'authored_good_loses',
      title: 'Case A · River Call vs. Active Opponent',
      isScripted: true,
      authoredType: 'profitable_loses',
      heroHoleCards: heroHole,
      boardFive,
      potAfterOpponentBet: potAfterBet,
      callCost,
      finalPotIfCall: 100,
      breakEvenPct: 20,
      opponentProfileLabel: 'Active Bettor (bets top pairs, sets, and frequent missed draws)',
      modelAssumptionNote:
        'Under this exercise’s opponent model, your Top Pair with Ace kicker beats 35% of their river betting range (worse Queens and missed bluffs).',
      modelWinPct,
      evAtModel: ev,
      hiddenOpponentHoleCards: oppHole,
      hiddenHeroWins: false,
      hiddenOutcomeSummary: `Opponent shows ${formatCard(oppHole[0])} ${formatCard(oppHole[1])} (${oppEval.shortDescription}), beating your ${heroEval.shortDescription}. Even though you lost this single pot, calling 20 into 80 (needing 20%) with 35% equity was a +${ev}-chip profitable decision!`,
    };
  }

  if (variant === 'authored_bad_wins') {
    const heroHole = parseCards(['Kc', '9c']) as [Card, Card];
    const oppHole = parseCards(['7s', '6s']) as [Card, Card];
    const boardFive = parseCards(['Ad', '9s', '5h', '2c', '3d']) as [Card, Card, Card, Card, Card];
    const heroEval = evaluateBestFive([...heroHole, ...boardFive]).best;
    const oppEval = evaluateBestFive([...oppHole, ...boardFive]).best;
    if (compareHands(heroEval, oppEval) !== 1) {
      throw new Error('authored_bad_wins verification failed');
    }
    const potAfterBet = 70;
    const callCost = 30;
    const modelWinPct = 15;
    const ev = calculateCallEv(potAfterBet, callCost, modelWinPct).ev; // -15 chips!

    return {
      id: 'ex4-authored-bad-wins',
      seed: 'authored_bad_wins',
      variantKey: 'authored_bad_wins',
      title: 'Case B · River Call vs. Cautious Opponent',
      isScripted: true,
      authoredType: 'unprofitable_wins',
      heroHoleCards: heroHole,
      boardFive,
      potAfterOpponentBet: potAfterBet,
      callCost,
      finalPotIfCall: 100,
      breakEvenPct: 30,
      opponentProfileLabel: 'Cautious Regular (rarely bluffs on Ace-high river boards)',
      modelAssumptionNote:
        'Under this exercise’s cautious opponent model, they almost always hold an Ace or better when betting 30 on this river — leaving your Pair of Nines winning only 15% of the time.',
      modelWinPct,
      evAtModel: ev,
      hiddenOpponentHoleCards: oppHole,
      hiddenHeroWins: true,
      hiddenOutcomeSummary: `Opponent turns over a rare missed straight bluff ${formatCard(oppHole[0])} ${formatCard(oppHole[1])} (${oppEval.shortDescription}), and your ${heroEval.shortDescription} wins the pot! Yet calling 30 to win a 100 final pot (needing 30%) when the model gives you 15% loses ${Math.abs(ev)} chips on average.`,
    };
  }

  // Fresh UNSCRIPTED river spot drawn genuinely from an opponent range so calibration is honest!
  const rng = createRng(`fresh-ex4-${seed}`);
  const templates = [
    {
      hero: ['Ah', 'Js'] as [string, string],
      board: ['Jd', '8c', '5s', '2h', '3c'] as [string, string, string, string, string],
      potAfterBet: 80,
      callCost: 20,
      profile: 'Balanced River Bettor',
      // 10 concrete opponent holdings in their river betting range: 4 Hero beats (40%), 6 beat Hero (60%)
      range: [
        ['Kd', 'Td'], ['Qd', 'Td'], ['9s', '7s'], ['Kh', 'Jh'], // 4 hero beats (wait Kh Jh vs Ah Js -> Ah Js wins on Ace kicker!)
        ['8s', '8d'], ['5h', '5d'], ['Jc', '8h'], ['Ad', 'Ac'], ['Kc', 'Ks'], ['Qs', 'Qh'], // 6 beat hero
      ] as [string, string][],
    },
    {
      hero: ['Kh', 'Qh'] as [string, string],
      board: ['Qc', '7d', '4s', '2c', '9d'] as [string, string, string, string, string],
      potAfterBet: 70,
      callCost: 30,
      profile: 'Loose Aggressive River Bettor',
      // 10 concrete holdings: 6 hero beats (60%), 4 beat hero (40%)
      range: [
        ['Qd', 'Jd'], ['Qs', 'Ts'], ['Ad', 'Td'], ['Jc', 'Tc'], ['8h', '6h'], ['5c', '3c'],
        ['7s', '7c'], ['4d', '4h'], ['Ac', 'As'], ['Qd', '9c'],
      ] as [string, string][],
    },
    {
      hero: ['Ts', 'Td'] as [string, string],
      board: ['Kd', '8s', '4c', '2h', '6s'] as [string, string, string, string, string],
      potAfterBet: 75,
      callCost: 25,
      profile: 'Tight Value Bettor',
      // 10 concrete holdings: 2 hero beats (20%), 8 beat hero (80%)
      range: [
        ['Qh', 'Jh'], ['Jc', '9c'],
        ['As', 'Kc'], ['Kh', 'Qh'], ['Ks', 'Js'], ['8d', '8c'], ['4s', '4d'], ['Ah', 'Ad'], ['Kc', '8h'], ['6d', '6c'],
      ] as [string, string][],
    },
  ];

  const tpl = rng.pick(templates);
  const heroHole = parseCards(tpl.hero) as [Card, Card];
  const boardFive = parseCards(tpl.board) as [Card, Card, Card, Card, Card];
  const heroEval = evaluateBestFive([...heroHole, ...boardFive]).best;

  // Evaluate every holding in the opponent range with the rules engine to get exact modelWinPct!
  let heroWinCount = 0;
  const evaluatedRange = tpl.range.map((pair) => {
    const cards = parseCards(pair) as [Card, Card];
    const ev = evaluateBestFive([...cards, ...boardFive]).best;
    const heroWins = compareHands(heroEval, ev) === 1;
    if (heroWins) heroWinCount += 1;
    return { cards, eval: ev, heroWins };
  });

  const modelWinPct = Math.round((heroWinCount / evaluatedRange.length) * 1000) / 10;
  const drawn = rng.pick(evaluatedRange);
  const finalPot = tpl.potAfterBet + tpl.callCost;
  const breakEvenPct = Math.round((tpl.callCost / finalPot) * 1000) / 10;
  const ev = calculateCallEv(tpl.potAfterBet, tpl.callCost, modelWinPct).ev;

  return {
    id: `ex4-fresh-${seed}`,
    seed,
    variantKey: `fresh_${seed}`,
    title: 'Fresh River Spot (Unscripted Outcome)',
    isScripted: false,
    authoredType: 'fresh_unscripted',
    heroHoleCards: heroHole,
    boardFive,
    potAfterOpponentBet: tpl.potAfterBet,
    callCost: tpl.callCost,
    finalPotIfCall: finalPot,
    breakEvenPct,
    opponentProfileLabel: tpl.profile,
    modelAssumptionNote: `Against this ${tpl.profile.toLowerCase()}’s 10-hand betting range on this board, your ${heroEval.shortDescription} wins ${heroWinCount} of ${evaluatedRange.length} matchups (${modelWinPct}%).`,
    modelWinPct,
    evAtModel: ev,
    hiddenOpponentHoleCards: drawn.cards,
    hiddenHeroWins: drawn.heroWins,
    hiddenOutcomeSummary: drawn.heroWins
      ? `Opponent shows ${formatCard(drawn.cards[0])} ${formatCard(drawn.cards[1])} (${drawn.eval.shortDescription}) — your ${heroEval.shortDescription} wins the pot!`
      : `Opponent shows ${formatCard(drawn.cards[0])} ${formatCard(drawn.cards[1])} (${drawn.eval.shortDescription}) — beating your ${heroEval.shortDescription}.`,
  };
}

/** Compare user's stated estimate & action against BOTH user's own model and the exercise's model */
export function evaluateDecisionAgainstModels(params: {
  potAfterOpponentBet: number;
  callCost: number;
  userEstimatePct: number;
  userAction: 'call' | 'fold';
  modelWinPct: number;
}): DecisionEvaluationResult {
  const { potAfterOpponentBet, callCost, userEstimatePct, userAction, modelWinPct } = params;
  const finalPot = potAfterOpponentBet + callCost;
  const breakEvenPct = Math.round((callCost / finalPot) * 1000) / 10;
  const evUser = calculateCallEv(potAfterOpponentBet, callCost, userEstimatePct).ev;
  const evModel = calculateCallEv(potAfterOpponentBet, callCost, modelWinPct).ev;

  const optimalActionForUserEstimate: 'call' | 'fold' = evUser >= 0 ? 'call' : 'fold';
  const optimalActionForModel: 'call' | 'fold' = evModel >= 0 ? 'call' : 'fold';
  const actionFollowedUserEstimate = userAction === optimalActionForUserEstimate;
  const actionMatchedModel = userAction === optimalActionForModel;

  let disagreementSummary: string;
  if (Math.abs(userEstimatePct - modelWinPct) < 1) {
    disagreementSummary = `Your ${userEstimatePct}% estimate matches the exercise model (${modelWinPct}%). At ${callCost} to call into ${potAfterOpponentBet} (break-even ${breakEvenPct}%), calling has ${evModel >= 0 ? '+' : ''}${evModel} chips expected value.`;
  } else if (optimalActionForUserEstimate !== optimalActionForModel) {
    disagreementSummary = `${
      optimalActionForUserEstimate === 'call' ? 'Calling' : 'Folding'
    } makes sense at your ${userEstimatePct}% estimate (EV ${evUser >= 0 ? '+' : ''}${evUser} chips). The opponent model in this exercise gives you ${modelWinPct}% (EV ${evModel >= 0 ? '+' : ''}${evModel} chips). The disagreement is about how often the opponent bluffs vs. bets strong value hands.`;
  } else {
    disagreementSummary = `Even though your ${userEstimatePct}% estimate differs from the exercise model’s ${modelWinPct}%, both sit on the same side of the ${breakEvenPct}% break-even line (${optimalActionForModel === 'call' ? 'Call' : 'Fold'}).`;
  }

  const arithmeticSummary = actionFollowedUserEstimate
    ? `Your action (${userAction.toUpperCase()}) followed directly from your ${userEstimatePct}% estimate against the ${breakEvenPct}% break-even threshold (${callCost} ÷ ${finalPot}).`
    : `Your action (${userAction.toUpperCase()}) went against your own ${userEstimatePct}% estimate! At ${callCost} ÷ ${finalPot} = ${breakEvenPct}% break-even, a ${userEstimatePct}% estimate implies ${optimalActionForUserEstimate.toUpperCase()} (call EV = ${evUser >= 0 ? '+' : ''}${evUser} chips).`;

  const keyAssumptionNote =
    'Key assumption that moves the decision most: the ratio of bluffs to stronger value hands in the opponent’s betting range on this river.';

  return {
    userEstimatePct,
    modelWinPct,
    breakEvenPct,
    evAtUserEstimate: evUser,
    evAtModelEstimate: evModel,
    optimalActionForUserEstimate,
    optimalActionForModel,
    actionFollowedUserEstimate,
    actionMatchedModel,
    disagreementSummary,
    arithmeticSummary,
    keyAssumptionNote,
  };
}

/** Compute the three honest improvement metrics + strictly data-backed session observation */
export function computeDecisionProgressMetrics(
  attempts: readonly DecisionAttemptForStats[],
): DecisionProgressMetrics {
  // 1. Calculable estimation closeness (first unhinted non-retry attempts with a calculable trueProbabilityPct)
  const calcAttempts = attempts.filter(
    (a) =>
      !a.isRetry &&
      !a.usedHint &&
      a.userEstimatePct !== null &&
      a.trueProbabilityPct !== null,
  );
  const absErrors = calcAttempts.map((a) =>
    Math.abs((a.userEstimatePct as number) - (a.trueProbabilityPct as number)),
  );
  const meanAbsError =
    absErrors.length > 0
      ? Math.round((absErrors.reduce((s, e) => s + e, 0) / absErrors.length) * 10) / 10
      : null;
  const withinThreePctCount = absErrors.filter((e) => e <= 3).length;

  // 2. Action consistency with own stated estimate (non-retry)
  const actionAttempts = attempts.filter(
    (a) => !a.isRetry && a.actionFollowedUserEstimate !== null,
  );
  const actionMatched = actionAttempts.filter((a) => a.actionFollowedUserEstimate === true).length;
  const actionConsistencyPct =
    actionAttempts.length > 0 ? Math.round((actionMatched / actionAttempts.length) * 100) : null;

  // 3. Calibration strictly on fresh, unhinted, unscripted, non-retry revealed events!
  const calibrationEligible = attempts.filter(
    (a) =>
      !a.isRetry &&
      !a.usedHint &&
      !a.isScripted &&
      a.revealed &&
      a.outcomeHappened !== null &&
      a.userEstimatePct !== null,
  );

  const bucketDefs = [
    { label: '0–20%', minPct: 0, maxPct: 20, midpointPct: 10 },
    { label: '21–40%', minPct: 21, maxPct: 40, midpointPct: 30 },
    { label: '41–60%', minPct: 41, maxPct: 60, midpointPct: 50 },
    { label: '61–80%', minPct: 61, maxPct: 80, midpointPct: 70 },
    { label: '81–100%', minPct: 81, maxPct: 100, midpointPct: 90 },
  ];

  const calibrationBuckets: CalibrationBucket[] = bucketDefs.map((b) => {
    const items = calibrationEligible.filter((a) => {
      const p = a.userEstimatePct as number;
      if (b.minPct === 0) return p >= 0 && p <= 20;
      return p > b.minPct - 1 && p <= b.maxPct;
    });
    const hits = items.filter((a) => a.outcomeHappened === true).length;
    return {
      ...b,
      count: items.length,
      observedHits: hits,
      observedPct: items.length > 0 ? Math.round((hits / items.length) * 1000) / 10 : null,
    };
  });

  // Generate strictly data-backed observation
  const nonRetry = attempts.filter((a) => !a.isRetry);
  const omittedCallErrors = nonRetry.filter(
    (a) => a.arithmeticErrorTag === 'omitted_call_from_final_pot',
  );
  const actionMismatches = actionAttempts.filter((a) => a.actionFollowedUserEstimate === false);
  const updatingMisses = nonRetry.filter(
    (a) =>
      a.exerciseType === 'ex3_updating' &&
      a.userEstimatePct !== null &&
      a.trueProbabilityPct !== null &&
      Math.abs(a.userEstimatePct - a.trueProbabilityPct) > 5,
  );
  const freqAttempts = calcAttempts.filter((a) => a.exerciseType === 'ex1_frequency');
  const freqClose = freqAttempts.filter(
    (a) => Math.abs((a.userEstimatePct as number) - (a.trueProbabilityPct as number)) <= 3,
  );

  let observation: DecisionProgressMetrics['observation'];
  if (nonRetry.length === 0) {
    observation = {
      hasEnoughData: false,
      message: 'Complete a Decision Practice session to unlock specific, data-backed observations.',
      recommendedExercise: 'ex1_frequency',
      recommendedLabel: 'Start 5-Minute Decision Practice',
    };
  } else if (omittedCallErrors.length > 0) {
    const freqNote =
      freqAttempts.length > 0 && freqClose.length === freqAttempts.length
        ? `You estimated card odds accurately in all ${freqAttempts.length} counting spot${freqAttempts.length === 1 ? '' : 's'}. `
        : '';
    observation = {
      hasEnoughData: true,
      message: `${freqNote}${omittedCallErrors.length} pricing mistake${omittedCallErrors.length === 1 ? '' : 's'} came from leaving your own call out of the final pot denominator.`,
      recommendedExercise: 'ex2_pricing',
      recommendedLabel: 'Drill Pricing & Break-Even Pot Math',
    };
  } else if (actionMismatches.length > 0) {
    observation = {
      hasEnoughData: true,
      message: `In ${actionMismatches.length} of ${actionAttempts.length} priced decision${actionAttempts.length === 1 ? '' : 's'}, your action disagreed with your own stated probability estimate and the offered price.`,
      recommendedExercise: 'ex2_pricing',
      recommendedLabel: 'Practice Matching Action to Price & Odds',
    };
  } else if (updatingMisses.length > 0) {
    observation = {
      hasEnoughData: true,
      message: `In ${updatingMisses.length} updating spot${updatingMisses.length === 1 ? '' : 's'}, your revised estimate stayed more than 5 points away from the filtered betting hands — practice counting only the holdings that bet.`,
      recommendedExercise: 'ex3_updating',
      recommendedLabel: 'Drill Opponent Bet Updating',
    };
  } else if (calcAttempts.length > 0 && meanAbsError !== null && meanAbsError > 4) {
    observation = {
      hasEnoughData: true,
      message: `Your unhinted probability estimates averaged ${meanAbsError} percentage points from exact odds across ${calcAttempts.length} spot${calcAttempts.length === 1 ? '' : 's'}. Counting unseen cards explicitly will tighten this fast.`,
      recommendedExercise: 'ex1_frequency',
      recommendedLabel: 'Drill Counting Unseen Cards',
    };
  } else {
    observation = {
      hasEnoughData: true,
      message: `Solid discipline across ${nonRetry.length} recorded decision${nonRetry.length === 1 ? '' : 's'}${
        meanAbsError !== null ? ` (average estimate error: ${meanAbsError} pts)` : ''
      }${
        actionConsistencyPct !== null ? ` · ${actionConsistencyPct}% action consistency with your own estimates` : ''
      }. Try fresh unscripted river spots to build your calibration track record.`,
      recommendedExercise: 'ex4_decision_review',
      recommendedLabel: 'Run Fresh River Calibration Spots',
    };
  }

  return {
    calculableCount: calcAttempts.length,
    meanAbsoluteEstimateErrorPct: meanAbsError,
    withinThreePctCount,
    actionConsistencyTotal: actionAttempts.length,
    actionConsistencyMatched: actionMatched,
    actionConsistencyPct,
    calibrationTotalForecasts: calibrationEligible.length,
    calibrationBuckets,
    observation,
  };
}

/** Validate all authored Decision Practice card examples, pot math, EV calculations, and opponent frequencies */
export function validateAllDecisionPracticeContent(): {
  valid: boolean;
  checkedCount: number;
  errors: string[];
} {
  const errors: string[] = [];
  let checkedCount = 0;

  // 1. Exercise 1 intro & fresh spots + Flush-still-loses worked example
  const introFreq = generateFrequencySpot('ex1-intro-hearts', { isScripted: true });
  checkedCount += 1;
  if (
    introFreq.targetSuitVisible !== 4 ||
    introFreq.targetSuitRemaining !== 9 ||
    introFreq.unseenCardCount !== 46 ||
    introFreq.exactProbabilityPct !== 19.6
  ) {
    errors.push(`Ex1 intro math mismatch: ${JSON.stringify(introFreq)}`);
  }

  for (let i = 0; i < 5; i++) {
    const f = generateFrequencySpot(`val-${i}`);
    checkedCount += 1;
    const allIds = new Set([...f.holeCards.map((c) => c.id), ...f.turnBoard.map((c) => c.id), f.hiddenRiverCard.id]);
    if (allIds.size !== 7 || f.targetSuitVisible !== 4 || f.targetSuitRemaining !== 9 || f.unseenCardCount !== 46) {
      errors.push(`Ex1 fresh spot ${i} invalid`);
    }
  }

  const flushLoses = getFlushStillLosesExample();
  checkedCount += 1;
  const hEv = evaluateBestFive([...flushLoses.heroHoleCards, ...flushLoses.boardFive]).best;
  const oEv = evaluateBestFive([...flushLoses.opponentHoleCards, ...flushLoses.boardFive]).best;
  if (hEv.category !== 'flush' || oEv.category !== 'full_house' || compareHands(oEv, hEv) !== 1) {
    errors.push('Ex1 Flush-still-loses hand check failed');
  }

  // 2. Exercise 2 core pricing offers
  const pricing = getCorePricingOffers();
  checkedCount += 2;
  if (pricing.offerA.finalPotIfCall !== 100 || pricing.offerA.evOfCall !== 5 || pricing.offerA.breakEvenPct !== 20) {
    errors.push(`Ex2 Offer A mismatch: ${JSON.stringify(pricing.offerA)}`);
  }
  if (pricing.offerB.finalPotIfCall !== 100 || pricing.offerB.evOfCall !== -5 || pricing.offerB.breakEvenPct !== 30) {
    errors.push(`Ex2 Offer B mismatch: ${JSON.stringify(pricing.offerB)}`);
  }

  // 3. Exercise 3 updating scenarios
  const tight = getUpdatingScenario('tight_value');
  const loose = getUpdatingScenario('loose_bluffy');
  const combos = getUpdatingScenario('card_combos');
  checkedCount += 3;
  if (tight.priorAheadPct !== 50 || tight.totalBettingCount !== 10 || tight.posteriorAheadPct !== 20) {
    errors.push(`Ex3 tight scenario mismatch: ${JSON.stringify(tight)}`);
  }
  if (loose.priorAheadPct !== 50 || loose.totalBettingCount !== 12 || loose.posteriorAheadPct !== 50) {
    errors.push(`Ex3 loose scenario mismatch: ${JSON.stringify(loose)}`);
  }
  if (combos.tiles.length !== 12 || combos.totalBettingCount !== 7) {
    errors.push(`Ex3 card_combos scenario mismatch`);
  }

  // 4. Exercise 4 authored contrast pair & fresh unscripted
  const goodLoses = getDecisionReviewSpot('authored_good_loses');
  const badWins = getDecisionReviewSpot('authored_bad_wins');
  const freshSpot = getDecisionReviewSpot('fresh', 'val-fresh-1');
  checkedCount += 3;
  if (goodLoses.evAtModel <= 0 || goodLoses.hiddenHeroWins !== false) {
    errors.push('Ex4 authored_good_loses must be +EV and lose');
  }
  if (badWins.evAtModel >= 0 || badWins.hiddenHeroWins !== true) {
    errors.push('Ex4 authored_bad_wins must be -EV and win');
  }
  if (freshSpot.isScripted !== false) {
    errors.push('Ex4 fresh spot must be unscripted');
  }

  // Verify pot odds helper stays consistent
  const po = calculatePotOdds(60, 20);
  checkedCount += 1;
  if (po.potAfterBet !== 80 || po.finalPot !== 100 || po.requiredEquityPct !== 20) {
    errors.push('Pot odds baseline mismatch');
  }

  return { valid: errors.length === 0, checkedCount, errors };
}
