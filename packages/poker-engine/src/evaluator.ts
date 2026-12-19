import {
  Card,
  Rank,
  createDeck,
  rankCapitalized,
  rankDisplay,
  rankPluralCapitalized,
  rankWord,
} from './cards.js';

export type HandCategory =
  | 'high_card'
  | 'one_pair'
  | 'two_pair'
  | 'three_of_a_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush';

export const HAND_CATEGORY_ORDER: readonly HandCategory[] = [
  'high_card',
  'one_pair',
  'two_pair',
  'three_of_a_kind',
  'straight',
  'flush',
  'full_house',
  'four_of_a_kind',
  'straight_flush',
] as const;

export const HAND_CATEGORY_LABELS: Record<HandCategory, string> = {
  high_card: 'High Card',
  one_pair: 'One Pair',
  two_pair: 'Two Pair',
  three_of_a_kind: 'Three of a Kind',
  straight: 'Straight',
  flush: 'Flush',
  full_house: 'Full House',
  four_of_a_kind: 'Four of a Kind',
  straight_flush: 'Straight Flush',
};

export interface EvaluatedHand {
  category: HandCategory;
  /** 0 (high card) through 8 (straight flush) */
  categoryRank: number;
  isRoyalFlush: boolean;
  /** Display name, e.g. "Royal Flush" or "Two Pair" */
  label: string;
  /** Readable summary, e.g. "Pair of Eights, Queen kicker" */
  shortDescription: string;
  /** Comparable tiebreaker vector, lexicographically ordered high-to-low */
  tiebreakers: number[];
  /** Single comparable integer score */
  score: number;
  /** The 5 cards ordered by significance (making cards first, then kickers) */
  cards: Card[];
  /** Card IDs that form the primary hand pattern */
  makingCardIds: string[];
  /** Card IDs that serve as kickers */
  kickerCardIds: string[];
}

export interface BestFiveResult {
  best: EvaluatedHand;
  /** Every 5-card combination out of the available cards that achieves the exact maximum score */
  equivalentBestSets: Card[][];
}

export interface BestFiveSelectionCheck {
  isBest: boolean;
  selectedEval: EvaluatedHand;
  bestEval: EvaluatedHand;
  /** How many of the hole cards were used in the user's selected 5 */
  holeCardsUsed: number;
  feedback: string;
}

export interface ComparisonExplanation {
  winner: 'a' | 'b' | 'tie';
  headline: string;
  detail: string;
  decidingFactor:
    | 'category'
    | 'primary_rank'
    | 'secondary_rank'
    | 'kicker'
    | 'high_cards'
    | 'exact_tie';
}

function encodeScore(categoryRank: number, tiebreakers: number[]): number {
  let score = categoryRank;
  for (let i = 0; i < 5; i++) {
    score = score * 15 + (tiebreakers[i] ?? 0);
  }
  return score;
}

function detectStraightHigh(sortedDescUniqueRanks: Rank[]): number | null {
  if (sortedDescUniqueRanks.length !== 5) return null;
  // Standard straight: max - min === 4
  if (sortedDescUniqueRanks[0] - sortedDescUniqueRanks[4] === 4) {
    return sortedDescUniqueRanks[0];
  }
  // Ace-low straight (wheel): A-5-4-3-2
  if (
    sortedDescUniqueRanks[0] === 14 &&
    sortedDescUniqueRanks[1] === 5 &&
    sortedDescUniqueRanks[2] === 4 &&
    sortedDescUniqueRanks[3] === 3 &&
    sortedDescUniqueRanks[4] === 2
  ) {
    return 5;
  }
  return null;
}

/** Evaluate an exact 5-card poker hand */
export function evaluateFiveCardHand(cards: readonly Card[]): EvaluatedHand {
  if (cards.length !== 5) {
    throw new Error(`evaluateFiveCardHand requires exactly 5 cards, received ${cards.length}`);
  }
  const seen = new Set<string>();
  for (const c of cards) {
    if (seen.has(c.id)) {
      throw new Error(`Duplicate card in 5-card hand: ${c.id}`);
    }
    seen.add(c.id);
  }

  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

  // Group cards by rank
  const groupsMap = new Map<Rank, Card[]>();
  for (const c of sorted) {
    const arr = groupsMap.get(c.rank);
    if (arr) arr.push(c);
    else groupsMap.set(c.rank, [c]);
  }

  // Sort groups by count desc, then rank desc
  const groups = [...groupsMap.entries()].sort((a, b) => {
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    return b[0] - a[0];
  });

  const uniqueRanksDesc = groups.map(([r]) => r).sort((a, b) => b - a);
  const straightHigh = detectStraightHigh(uniqueRanksDesc);
  const isStraight = straightHigh !== null;

  // Helper to order straight cards cleanly (put Ace last if wheel)
  const orderStraightCards = (): Card[] => {
    if (straightHigh === 5) {
      const ace = sorted.find((c) => c.rank === 14)!;
      const rest = sorted.filter((c) => c.rank !== 14);
      return [...rest, ace];
    }
    return sorted;
  };

  if (isStraight && isFlush) {
    const ordered = orderStraightCards();
    const isRoyal = straightHigh === 14;
    const tb = [straightHigh!];
    return {
      category: 'straight_flush',
      categoryRank: 8,
      isRoyalFlush: isRoyal,
      label: isRoyal ? 'Royal Flush' : 'Straight Flush',
      shortDescription: isRoyal
        ? 'Royal Flush (Ace-high straight flush)'
        : straightHigh === 5
          ? '5-high Straight Flush (Ace-low)'
          : `${rankCapitalized(straightHigh as Rank)}-high Straight Flush`,
      tiebreakers: tb,
      score: encodeScore(8, tb),
      cards: ordered,
      makingCardIds: ordered.map((c) => c.id),
      kickerCardIds: [],
    };
  }

  if (groups[0][1].length === 4) {
    const [quadRank, quadCards] = groups[0];
    const [kickerRank, kickerCards] = groups[1];
    const ordered = [...quadCards, ...kickerCards];
    const tb = [quadRank, kickerRank];
    return {
      category: 'four_of_a_kind',
      categoryRank: 7,
      isRoyalFlush: false,
      label: 'Four of a Kind',
      shortDescription: `Four ${rankPluralCapitalized(quadRank)}, ${rankCapitalized(kickerRank)} kicker`,
      tiebreakers: tb,
      score: encodeScore(7, tb),
      cards: ordered,
      makingCardIds: quadCards.map((c) => c.id),
      kickerCardIds: kickerCards.map((c) => c.id),
    };
  }

  if (groups[0][1].length === 3 && groups[1][1].length === 2) {
    const [tripRank, tripCards] = groups[0];
    const [pairRank, pairCards] = groups[1];
    const ordered = [...tripCards, ...pairCards];
    const tb = [tripRank, pairRank];
    return {
      category: 'full_house',
      categoryRank: 6,
      isRoyalFlush: false,
      label: 'Full House',
      shortDescription: `Full House, ${rankPluralCapitalized(tripRank)} full of ${rankPluralCapitalized(pairRank)}`,
      tiebreakers: tb,
      score: encodeScore(6, tb),
      cards: ordered,
      makingCardIds: ordered.map((c) => c.id),
      kickerCardIds: [],
    };
  }

  if (isFlush) {
    const tb = sorted.map((c) => c.rank);
    return {
      category: 'flush',
      categoryRank: 5,
      isRoyalFlush: false,
      label: 'Flush',
      shortDescription: `${rankCapitalized(sorted[0].rank)}-high Flush`,
      tiebreakers: tb,
      score: encodeScore(5, tb),
      cards: sorted,
      makingCardIds: sorted.map((c) => c.id),
      kickerCardIds: [],
    };
  }

  if (isStraight) {
    const ordered = orderStraightCards();
    const tb = [straightHigh!];
    return {
      category: 'straight',
      categoryRank: 4,
      isRoyalFlush: false,
      label: 'Straight',
      shortDescription:
        straightHigh === 5
          ? '5-high Straight (Ace-low: A-2-3-4-5)'
          : `${rankCapitalized(straightHigh as Rank)}-high Straight`,
      tiebreakers: tb,
      score: encodeScore(4, tb),
      cards: ordered,
      makingCardIds: ordered.map((c) => c.id),
      kickerCardIds: [],
    };
  }

  if (groups[0][1].length === 3) {
    const [tripRank, tripCards] = groups[0];
    const kickers = [...groups[1][1], ...groups[2][1]].sort((a, b) => b.rank - a.rank);
    const ordered = [...tripCards, ...kickers];
    const tb = [tripRank, kickers[0].rank, kickers[1].rank];
    return {
      category: 'three_of_a_kind',
      categoryRank: 3,
      isRoyalFlush: false,
      label: 'Three of a Kind',
      shortDescription: `Three ${rankPluralCapitalized(tripRank)}, ${rankCapitalized(kickers[0].rank)} kicker`,
      tiebreakers: tb,
      score: encodeScore(3, tb),
      cards: ordered,
      makingCardIds: tripCards.map((c) => c.id),
      kickerCardIds: kickers.map((c) => c.id),
    };
  }

  if (groups[0][1].length === 2 && groups[1][1].length === 2) {
    const [highPairRank, highPairCards] = groups[0];
    const [lowPairRank, lowPairCards] = groups[1];
    const [kickerRank, kickerCards] = groups[2];
    const ordered = [...highPairCards, ...lowPairCards, ...kickerCards];
    const tb = [highPairRank, lowPairRank, kickerRank];
    return {
      category: 'two_pair',
      categoryRank: 2,
      isRoyalFlush: false,
      label: 'Two Pair',
      shortDescription: `Two Pair, ${rankPluralCapitalized(highPairRank)} and ${rankPluralCapitalized(lowPairRank)}, ${rankCapitalized(kickerRank)} kicker`,
      tiebreakers: tb,
      score: encodeScore(2, tb),
      cards: ordered,
      makingCardIds: [...highPairCards, ...lowPairCards].map((c) => c.id),
      kickerCardIds: kickerCards.map((c) => c.id),
    };
  }

  if (groups[0][1].length === 2) {
    const [pairRank, pairCards] = groups[0];
    const kickers = groups
      .slice(1)
      .flatMap(([, cs]) => cs)
      .sort((a, b) => b.rank - a.rank);
    const ordered = [...pairCards, ...kickers];
    const tb = [pairRank, kickers[0].rank, kickers[1].rank, kickers[2].rank];
    return {
      category: 'one_pair',
      categoryRank: 1,
      isRoyalFlush: false,
      label: 'One Pair',
      shortDescription: `Pair of ${rankPluralCapitalized(pairRank)}, ${rankCapitalized(kickers[0].rank)} kicker`,
      tiebreakers: tb,
      score: encodeScore(1, tb),
      cards: ordered,
      makingCardIds: pairCards.map((c) => c.id),
      kickerCardIds: kickers.map((c) => c.id),
    };
  }

  const tb = sorted.map((c) => c.rank);
  return {
    category: 'high_card',
    categoryRank: 0,
    isRoyalFlush: false,
    label: 'High Card',
    shortDescription: `${rankCapitalized(sorted[0].rank)}-high (no pair)`,
    tiebreakers: tb,
    score: encodeScore(0, tb),
    cards: sorted,
    makingCardIds: [sorted[0].id],
    kickerCardIds: sorted.slice(1).map((c) => c.id),
  };
}

/** Generate all k-element combinations from an array */
export function combinations<T>(items: readonly T[], k: number): T[][] {
  const result: T[][] = [];
  const chosen: T[] = [];
  function dfs(start: number) {
    if (chosen.length === k) {
      result.push([...chosen]);
      return;
    }
    for (let i = start; i <= items.length - (k - chosen.length); i++) {
      chosen.push(items[i]);
      dfs(i + 1);
      chosen.pop();
    }
  }
  dfs(0);
  return result;
}

/** Find the best 5-card hand from 5, 6, or 7 cards, plus all equivalent top-scoring 5-card sets */
export function evaluateBestFive(cards: readonly Card[]): BestFiveResult {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateBestFive expects 5 to 7 cards, got ${cards.length}`);
  }
  const combos = combinations(cards, 5);
  let best: EvaluatedHand | null = null;
  let equivalentBestSets: Card[][] = [];

  for (const combo of combos) {
    const evalHand = evaluateFiveCardHand(combo);
    if (!best || evalHand.score > best.score) {
      best = evalHand;
      equivalentBestSets = [evalHand.cards];
    } else if (evalHand.score === best.score) {
      equivalentBestSets.push(evalHand.cards);
    }
  }

  return {
    best: best!,
    equivalentBestSets,
  };
}

/** Evaluate a partial hand preflop (2 cards) or full hand (5-7 cards) for live HUD feedback */
export function describeCurrentHolding(
  holeCards: readonly Card[],
  board: readonly Card[],
): {
  headline: string;
  detail: string;
  evaluated: EvaluatedHand | null;
} {
  const total = [...holeCards, ...board];
  if (total.length >= 5) {
    const { best } = evaluateBestFive(total);
    return {
      headline: best.label,
      detail: best.shortDescription,
      evaluated: best,
    };
  }
  if (holeCards.length === 2) {
    const [a, b] = holeCards[0].rank >= holeCards[1].rank ? holeCards : [holeCards[1], holeCards[0]];
    if (a.rank === b.rank) {
      return {
        headline: `Pocket ${rankPluralCapitalized(a.rank)}`,
        detail: `You already hold a Pair of ${rankPluralCapitalized(a.rank)} before any shared cards are dealt.`,
        evaluated: null,
      };
    }
    const suitedNote = a.suit === b.suit ? `both ${a.suit}` : 'two different suits';
    return {
      headline: `${rankCapitalized(a.rank)}-${rankCapitalized(b.rank)} High`,
      detail: `No pair yet — ${rankCapitalized(a.rank)} high with a ${rankWord(b.rank)} (${suitedNote}).`,
      evaluated: null,
    };
  }
  return {
    headline: 'Waiting for cards',
    detail: 'Cards have not been dealt yet.',
    evaluated: null,
  };
}

/** Check whether a learner's chosen 5 cards from 7 (2 hole + 5 board) is an optimal best-five */
export function checkBestFiveSelection(
  holeCards: readonly Card[],
  board: readonly Card[],
  selectedFive: readonly Card[],
): BestFiveSelectionCheck {
  const available = [...holeCards, ...board];
  const availableIds = new Set(available.map((c) => c.id));
  if (selectedFive.length !== 5) {
    throw new Error(`Expected 5 selected cards, received ${selectedFive.length}`);
  }
  for (const c of selectedFive) {
    if (!availableIds.has(c.id)) {
      throw new Error(`Selected card ${c.id} is not among available cards`);
    }
  }
  const holeIds = new Set(holeCards.map((c) => c.id));
  const holeCardsUsed = selectedFive.filter((c) => holeIds.has(c.id)).length;
  const selectedEval = evaluateFiveCardHand(selectedFive);
  const { best: bestEval, equivalentBestSets } = evaluateBestFive(available);
  const isBest = selectedEval.score === bestEval.score;

  let feedback: string;
  if (isBest) {
    const usageNote =
      holeCardsUsed === 2
        ? 'using both of your private cards and 3 community cards.'
        : holeCardsUsed === 1
          ? 'using 1 of your private cards and 4 community cards.'
          : 'using all 5 community cards on the board ("playing the board").';
    const equivNote =
      equivalentBestSets.length > 1
        ? ' More than one 5-card combination ties for this exact best value, and yours is one of them!'
        : '';
    feedback = `Correct! That makes ${selectedEval.shortDescription}, ${usageNote}${equivNote}`;
  } else {
    feedback = `Your 5 cards make ${selectedEval.shortDescription}, but you can do better: ${bestEval.shortDescription}. Try swapping cards to build the stronger five-card hand.`;
  }

  return {
    isBest,
    selectedEval,
    bestEval,
    holeCardsUsed,
    feedback,
  };
}

export function compareHands(a: EvaluatedHand, b: EvaluatedHand): -1 | 0 | 1 {
  if (a.score > b.score) return 1;
  if (a.score < b.score) return -1;
  return 0;
}

/** Detailed human-readable comparison of two 5-card evaluated hands */
export function explainComparison(
  a: EvaluatedHand,
  b: EvaluatedHand,
  labelA = 'Hand A',
  labelB = 'Hand B',
): ComparisonExplanation {
  const cmp = compareHands(a, b);
  if (cmp === 0) {
    return {
      winner: 'tie',
      headline: `Exact tie — split pot (${a.shortDescription})`,
      detail: `Both ${labelA} and ${labelB} make ${a.shortDescription} with identical ranks and kickers. Suits never break ties in Texas Hold'em, so the pot is split evenly.`,
      decidingFactor: 'exact_tie',
    };
  }

  const winLabel = cmp === 1 ? labelA : labelB;
  const loseLabel = cmp === 1 ? labelB : labelA;
  const winHand = cmp === 1 ? a : b;
  const loseHand = cmp === 1 ? b : a;
  const winner: 'a' | 'b' = cmp === 1 ? 'a' : 'b';

  if (winHand.categoryRank !== loseHand.categoryRank) {
    return {
      winner,
      headline: `${winLabel} wins: ${winHand.label} beats ${loseHand.label}`,
      detail: `${winLabel} holds ${winHand.shortDescription}, which outranks ${loseLabel}'s ${loseHand.shortDescription} on the hand-ranking chart.`,
      decidingFactor: 'category',
    };
  }

  // Same category — inspect tiebreakers
  const cat = winHand.category;
  const wtb = winHand.tiebreakers;
  const ltb = loseHand.tiebreakers;

  if (cat === 'one_pair') {
    if (wtb[0] !== ltb[0]) {
      return {
        winner,
        headline: `${winLabel} wins with a higher pair (${rankPluralCapitalized(wtb[0] as Rank)} vs ${rankPluralCapitalized(ltb[0] as Rank)})`,
        detail: `Both hands have One Pair, so we compare the pair rank first: ${rankPluralCapitalized(wtb[0] as Rank)} beat ${rankPluralCapitalized(ltb[0] as Rank)}.`,
        decidingFactor: 'primary_rank',
      };
    }
    const idx = wtb.findIndex((v, i) => v !== ltb[i]);
    const kickerOrd = idx === 1 ? 'highest' : idx === 2 ? 'second' : 'third';
    return {
      winner,
      headline: `${winLabel} wins on the ${kickerOrd} kicker (${rankDisplay(wtb[idx] as Rank)} vs ${rankDisplay(ltb[idx] as Rank)})`,
      detail: `Both hands share a Pair of ${rankPluralCapitalized(wtb[0] as Rank)}, so we compare the side cards (kickers) from highest to lowest. ${winLabel}'s ${rankCapitalized(wtb[idx] as Rank)} beats ${loseLabel}'s ${rankCapitalized(ltb[idx] as Rank)}.`,
      decidingFactor: 'kicker',
    };
  }

  if (cat === 'two_pair') {
    if (wtb[0] !== ltb[0]) {
      return {
        winner,
        headline: `${winLabel} wins with the higher top pair (${rankPluralCapitalized(wtb[0] as Rank)} vs ${rankPluralCapitalized(ltb[0] as Rank)})`,
        detail: `When both players have Two Pair, compare the higher pair first: ${rankPluralCapitalized(wtb[0] as Rank)} beat ${rankPluralCapitalized(ltb[0] as Rank)}.`,
        decidingFactor: 'primary_rank',
      };
    }
    if (wtb[1] !== ltb[1]) {
      return {
        winner,
        headline: `${winLabel} wins with the higher second pair (${rankPluralCapitalized(wtb[1] as Rank)} vs ${rankPluralCapitalized(ltb[1] as Rank)})`,
        detail: `Both players share a top pair of ${rankPluralCapitalized(wtb[0] as Rank)}, so we compare the lower pair next: ${rankPluralCapitalized(wtb[1] as Rank)} beat ${rankPluralCapitalized(ltb[1] as Rank)}.`,
        decidingFactor: 'secondary_rank',
      };
    }
    return {
      winner,
      headline: `${winLabel} wins on the kicker (${rankCapitalized(wtb[2] as Rank)} vs ${rankCapitalized(ltb[2] as Rank)})`,
      detail: `Both players hold the exact same Two Pair (${rankPluralCapitalized(wtb[0] as Rank)} and ${rankPluralCapitalized(wtb[1] as Rank)}). The fifth card — the kicker — breaks the tie: ${rankCapitalized(wtb[2] as Rank)} beats ${rankCapitalized(ltb[2] as Rank)}.`,
      decidingFactor: 'kicker',
    };
  }

  if (cat === 'three_of_a_kind') {
    if (wtb[0] !== ltb[0]) {
      return {
        winner,
        headline: `${winLabel} wins with higher trips (${rankPluralCapitalized(wtb[0] as Rank)} vs ${rankPluralCapitalized(ltb[0] as Rank)})`,
        detail: `Three ${rankPluralCapitalized(wtb[0] as Rank)} beat Three ${rankPluralCapitalized(ltb[0] as Rank)}.`,
        decidingFactor: 'primary_rank',
      };
    }
    const idx = wtb[1] !== ltb[1] ? 1 : 2;
    return {
      winner,
      headline: `${winLabel} wins on the kicker (${rankCapitalized(wtb[idx] as Rank)} vs ${rankCapitalized(ltb[idx] as Rank)})`,
      detail: `Both players have Three ${rankPluralCapitalized(wtb[0] as Rank)}, so the higher side card (kicker) wins: ${rankCapitalized(wtb[idx] as Rank)} beats ${rankCapitalized(ltb[idx] as Rank)}.`,
      decidingFactor: 'kicker',
    };
  }

  if (cat === 'full_house') {
    if (wtb[0] !== ltb[0]) {
      return {
        winner,
        headline: `${winLabel} wins: ${rankPluralCapitalized(wtb[0] as Rank)} full beat ${rankPluralCapitalized(ltb[0] as Rank)} full`,
        detail: `In a Full House, the three-of-a-kind group is compared first: three ${rankPluralCapitalized(wtb[0] as Rank)} beat three ${rankPluralCapitalized(ltb[0] as Rank)}.`,
        decidingFactor: 'primary_rank',
      };
    }
    return {
      winner,
      headline: `${winLabel} wins on the pair part (${rankPluralCapitalized(wtb[1] as Rank)} vs ${rankPluralCapitalized(ltb[1] as Rank)})`,
      detail: `Both players share three ${rankPluralCapitalized(wtb[0] as Rank)}, so the pair breaks the tie: ${rankPluralCapitalized(wtb[1] as Rank)} beat ${rankPluralCapitalized(ltb[1] as Rank)}.`,
      decidingFactor: 'secondary_rank',
    };
  }

  if (cat === 'four_of_a_kind') {
    if (wtb[0] !== ltb[0]) {
      return {
        winner,
        headline: `${winLabel} wins with Four ${rankPluralCapitalized(wtb[0] as Rank)}`,
        detail: `Four ${rankPluralCapitalized(wtb[0] as Rank)} beat Four ${rankPluralCapitalized(ltb[0] as Rank)}.`,
        decidingFactor: 'primary_rank',
      };
    }
    return {
      winner,
      headline: `${winLabel} wins on the kicker (${rankCapitalized(wtb[1] as Rank)} vs ${rankCapitalized(ltb[1] as Rank)})`,
      detail: `Both players share Four ${rankPluralCapitalized(wtb[0] as Rank)} (for example, on the board), so the 5th card kicker decides it: ${rankCapitalized(wtb[1] as Rank)} beats ${rankCapitalized(ltb[1] as Rank)}.`,
      decidingFactor: 'kicker',
    };
  }

  if (cat === 'straight' || cat === 'straight_flush') {
    return {
      winner,
      headline: `${winLabel} wins with a higher ${winHand.label} (${rankDisplay(wtb[0] as Rank)}-high vs ${rankDisplay(ltb[0] as Rank)}-high)`,
      detail: `Between two ${winHand.label}s, the sequence with the higher top card wins: ${rankCapitalized(wtb[0] as Rank)}-high beats ${rankCapitalized(ltb[0] as Rank)}-high.`,
      decidingFactor: 'primary_rank',
    };
  }

  // High Card or Flush
  const idx = wtb.findIndex((v, i) => v !== ltb[i]);
  const ordinal = ['highest', 'second-highest', 'third-highest', 'fourth-highest', 'fifth'][idx];
  return {
    winner,
    headline: `${winLabel} wins on the ${ordinal} card (${rankCapitalized(wtb[idx] as Rank)} vs ${rankCapitalized(ltb[idx] as Rank)})`,
    detail: `Both hands are ${winHand.label}. Comparing from highest card down, the first difference is the ${ordinal} card: ${rankCapitalized(wtb[idx] as Rank)} beats ${rankCapitalized(ltb[idx] as Rank)}.`,
    decidingFactor: 'high_cards',
  };
}

export interface DrawAnalysis {
  hasFlushDraw: boolean;
  flushDrawSuit: string | null;
  flushOuts: Card[];
  hasOpenEndedStraightDraw: boolean;
  hasGutshotStraightDraw: boolean;
  straightOuts: Card[];
  /** Deduplicated cards that complete a straight or flush (or better) */
  combinedDrawOuts: Card[];
  unseenCardsCount: number;
  nextCardHitPct: number;
  byRiverHitPct: number;
  summary: string[];
}

/** Analyze flush & straight drawing outs on flop (3 board cards) or turn (4 board cards) */
export function analyzeDraws(holeCards: readonly Card[], board: readonly Card[]): DrawAnalysis {
  if (board.length < 3 || board.length > 4) {
    return {
      hasFlushDraw: false,
      flushDrawSuit: null,
      flushOuts: [],
      hasOpenEndedStraightDraw: false,
      hasGutshotStraightDraw: false,
      straightOuts: [],
      combinedDrawOuts: [],
      unseenCardsCount: 52 - holeCards.length - board.length,
      nextCardHitPct: 0,
      byRiverHitPct: 0,
      summary: [],
    };
  }

  const known = [...holeCards, ...board];
  const knownIds = new Set(known.map((c) => c.id));
  const unseen = createDeck().filter((c) => !knownIds.has(c.id));
  const currentBest = evaluateBestFive(known).best;

  const flushOuts: Card[] = [];
  const straightOuts: Card[] = [];
  const combinedMap = new Map<string, Card>();

  // Check if already flush or straight
  const alreadyFlushOrBetter = currentBest.categoryRank >= 5;
  const alreadyStraightOrBetter = currentBest.categoryRank >= 4;

  // Check suit counts to find flush draw suit (require at least 1 hole card of that suit for hero's draw)
  let flushDrawSuit: string | null = null;
  if (!alreadyFlushOrBetter) {
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      const count = known.filter((c) => c.suit === suit).length;
      const holeHasSuit = holeCards.some((c) => c.suit === suit);
      if (count === 4 && holeHasSuit) {
        flushDrawSuit = suit;
      }
    }
  }

  for (const nextCard of unseen) {
    const nextEval = evaluateBestFive([...known, nextCard]).best;
    if (flushDrawSuit && nextCard.suit === flushDrawSuit && nextEval.categoryRank >= 5) {
      flushOuts.push(nextCard);
      combinedMap.set(nextCard.id, nextCard);
    }
    if (
      !alreadyStraightOrBetter &&
      (nextEval.category === 'straight' || nextEval.category === 'straight_flush') &&
      // Completing the board alone gives everyone a straight. It isn't a private draw.
      (board.length < 4 || nextEval.score > evaluateBestFive([...board, nextCard]).best.score)
    ) {
      straightOuts.push(nextCard);
      combinedMap.set(nextCard.id, nextCard);
    }
  }

  const straightRanksNeeded = new Set(straightOuts.map((c) => c.rank));
  const hasOpenEndedStraightDraw = straightRanksNeeded.size >= 2;
  const hasGutshotStraightDraw = straightRanksNeeded.size === 1;
  const hasFlushDraw = flushOuts.length > 0;
  const combinedDrawOuts = [...combinedMap.values()];

  const unseenCount = unseen.length;
  const outs = combinedDrawOuts.length;
  const nextCardHitPct = unseenCount > 0 ? (outs / unseenCount) * 100 : 0;
  let byRiverHitPct = nextCardHitPct;
  if (board.length === 3 && unseenCount > 1) {
    const missTurn = (unseenCount - outs) / unseenCount;
    const missRiver = (unseenCount - 1 - outs) / (unseenCount - 1);
    byRiverHitPct = (1 - missTurn * missRiver) * 100;
  }

  const summary: string[] = [];
  if (hasFlushDraw) {
    summary.push(`Flush draw in ${flushDrawSuit} (${flushOuts.length} outs)`);
  }
  if (hasOpenEndedStraightDraw) {
    summary.push(`Open-ended straight draw (${straightOuts.length} outs)`);
  } else if (hasGutshotStraightDraw) {
    summary.push(`Inside (gutshot) straight draw (${straightOuts.length} outs)`);
  }

  return {
    hasFlushDraw,
    flushDrawSuit,
    flushOuts,
    hasOpenEndedStraightDraw,
    hasGutshotStraightDraw,
    straightOuts,
    combinedDrawOuts,
    unseenCardsCount: unseenCount,
    nextCardHitPct: Math.round(nextCardHitPct * 10) / 10,
    byRiverHitPct: Math.round(byRiverHitPct * 10) / 10,
    summary,
  };
}

export interface ShowdownComparisonStep {
  id: string;
  badge: string;
  title: string;
  detail: string;
  highlightCardIdsBySeat: Record<number, string[]>;
  highlightBoardCardIds: string[];
  decidedHere: boolean;
}

export interface ShowdownComparisonBreakdown {
  headline: string;
  isSplit: boolean;
  isPlayingTheBoard: boolean;
  winnerSeats: number[];
  steps: ShowdownComparisonStep[];
}

export interface ShowdownHandInput {
  seat: number;
  playerName: string;
  holeCards: [Card, Card];
  bestFive: EvaluatedHand;
  totalWon: number;
}

/**
 * Builds a step-by-step teaching comparison for a showdown in exact poker tie-break order:
 * 1) Best five vs. unused cards (highlighting "playing the board" when all 5 come from the board)
 * 2) Hand category rank (e.g. Two Pair beats One Pair)
 * 3) Primary rank (e.g. Pair of Kings vs. Pair of Eights; higher pair first for Two Pair)
 * 4) Secondary rank (lower pair for Two Pair / Full House)
 * 5) Kicker comparison (only when still tied!) or Split Pot (exact equal best five)
 */
export function explainShowdownComparison(
  board: readonly Card[],
  showdownHands: readonly ShowdownHandInput[],
): ShowdownComparisonBreakdown {
  if (showdownHands.length === 0) {
    return {
      headline: 'No showdown hands to compare.',
      isSplit: false,
      isPlayingTheBoard: false,
      winnerSeats: [],
      steps: [],
    };
  }

  const boardIds = new Set(board.map((c) => c.id));
  const sorted = [...showdownHands].sort((a, b) => b.bestFive.score - a.bestFive.score);
  const topScore = sorted[0].bestFive.score;
  const winners = sorted.filter((h) => h.bestFive.score === topScore);
  const winnerSeats = winners.map((w) => w.seat);
  const isSplit = winners.length > 1;

  const isPlayingTheBoard =
    board.length === 5 &&
    winners.every((w) => w.bestFive.cards.every((c) => boardIds.has(c.id)));

  const makeSeatHighlights = (fn: (h: ShowdownHandInput) => string[]): Record<number, string[]> => {
    const map: Record<number, string[]> = {};
    for (const h of showdownHands) map[h.seat] = fn(h);
    return map;
  };

  const steps: ShowdownComparisonStep[] = [];

  // Step 1: Best 5 cards formed (and call out playing the board if applicable)
  steps.push({
    id: 'best-five',
    badge: 'Step 1 · Best 5 Cards',
    title: isPlayingTheBoard
      ? 'Everyone is playing the five shared cards on the board'
      : 'Each player makes their strongest 5-card hand from 7 cards',
    detail: isPlayingTheBoard
      ? `The 5 shared cards in the middle already form ${winners[0].bestFive.shortDescription} — neither player’s private cards can improve it, so both players share that exact hand.`
      : sorted
          .map((h) => {
            const holeUsed = h.bestFive.cards.filter((c) => !boardIds.has(c.id)).length;
            return `${h.playerName}: ${h.bestFive.shortDescription} (uses ${holeUsed} private + ${5 - holeUsed} shared)`;
          })
          .join(' · '),
    highlightCardIdsBySeat: makeSeatHighlights((h) => h.bestFive.cards.map((c) => c.id)),
    highlightBoardCardIds: board
      .filter((b) => sorted.some((h) => h.bestFive.cards.some((c) => c.id === b.id)))
      .map((b) => b.id),
    decidedHere: false,
  });

  if (sorted.length === 1) {
    const only = sorted[0];
    return {
      headline: `${only.playerName === 'You' ? 'You win' : `${only.playerName} wins`} with ${only.bestFive.shortDescription}.`,
      isSplit: false,
      isPlayingTheBoard,
      winnerSeats,
      steps,
    };
  }

  const a = sorted[0];
  const b = sorted[1];

  // Step 2: Hand category comparison
  if (a.bestFive.categoryRank !== b.bestFive.categoryRank) {
    const aBoard = a.bestFive.makingCardIds.filter((id) => boardIds.has(id));
    steps.push({
      id: 'category-win',
      badge: 'Step 2 · Hand Rank Decides It',
      title: `${a.bestFive.label} beats ${b.bestFive.label}`,
      detail: `${a.playerName === 'You' ? 'You hold' : `${a.playerName} holds`} ${a.bestFive.shortDescription}, which ranks higher on the hand chart than ${b.playerName === 'You' ? 'your' : `${b.playerName}’s`} ${b.bestFive.shortDescription}.`,
      highlightCardIdsBySeat: makeSeatHighlights((h) => h.bestFive.makingCardIds),
      highlightBoardCardIds: aBoard,
      decidedHere: true,
    });
    return {
      headline: `${a.playerName === 'You' ? 'You win' : `${a.playerName} wins`}: ${a.bestFive.label} beats ${b.bestFive.label}.`,
      isSplit: false,
      isPlayingTheBoard,
      winnerSeats,
      steps,
    };
  }

  // Same hand category! Walk exact poker tie-break order.
  const cat = a.bestFive.category;
  const cardsOfRank = (h: ShowdownHandInput, r: number) =>
    h.bestFive.cards.filter((c) => c.rank === r).map((c) => c.id);

  if (cat === 'two_pair') {
    const [aHigh, aLow, aKick] = a.bestFive.tiebreakers;
    const [bHigh, bLow, bKick] = b.bestFive.tiebreakers;

    // Higher pair first
    steps.push({
      id: 'two-pair-high',
      badge: 'Step 2 · Compare Higher Pair First',
      title:
        aHigh !== bHigh
          ? `Higher pair of ${rankPluralCapitalized(aHigh as Rank)} beats ${rankPluralCapitalized(bHigh as Rank)}`
          : `Both players share a top pair of ${rankPluralCapitalized(aHigh as Rank)}`,
      detail:
        aHigh !== bHigh
          ? `When both players have Two Pair, poker compares the higher pair first. ${a.playerName}’s ${rankPluralCapitalized(aHigh as Rank)} beat ${b.playerName}’s ${rankPluralCapitalized(bHigh as Rank)} immediately — lower pairs and kickers are not needed.`
          : `Both players have ${rankPluralCapitalized(aHigh as Rank)} as their top pair, so we move to the lower pair next.`,
      highlightCardIdsBySeat: makeSeatHighlights((h) => cardsOfRank(h, h.bestFive.tiebreakers[0])),
      highlightBoardCardIds: board
        .filter((c) => c.rank === aHigh || c.rank === bHigh)
        .map((c) => c.id),
      decidedHere: aHigh !== bHigh,
    });

    if (aHigh === bHigh) {
      // Lower pair second
      steps.push({
        id: 'two-pair-low',
        badge: 'Step 3 · Compare Lower Pair',
        title:
          aLow !== bLow
            ? `Second pair of ${rankPluralCapitalized(aLow as Rank)} beats ${rankPluralCapitalized(bLow as Rank)}`
            : `Both players also tie on the lower pair (${rankPluralCapitalized(aLow as Rank)})`,
        detail:
          aLow !== bLow
            ? `${a.playerName}’s lower pair of ${rankPluralCapitalized(aLow as Rank)} beats ${b.playerName}’s ${rankPluralCapitalized(bLow as Rank)} — the 5th card (kicker) is not needed.`
            : `Both pairs are tied! Now poker checks the single remaining 5th card (the kicker).`,
        highlightCardIdsBySeat: makeSeatHighlights((h) => cardsOfRank(h, h.bestFive.tiebreakers[1])),
        highlightBoardCardIds: board
          .filter((c) => c.rank === aLow || c.rank === bLow)
          .map((c) => c.id),
        decidedHere: aLow !== bLow,
      });

      if (aLow === bLow) {
        steps.push({
          id: 'two-pair-kicker',
          badge: aKick !== bKick ? 'Step 4 · Kicker Breaks the Tie' : 'Step 4 · Exact Tie (Split Pot)',
          title:
            aKick !== bKick
              ? `${rankCapitalized(aKick as Rank)} kicker beats ${rankCapitalized(bKick as Rank)} kicker`
              : `Both players have the same ${rankCapitalized(aKick as Rank)} kicker — Split Pot`,
          detail:
            aKick !== bKick
              ? `With identical two pair, the 5th card decides it: ${a.playerName}’s ${rankCapitalized(aKick as Rank)} outranks ${b.playerName}’s ${rankCapitalized(bKick as Rank)}.`
              : `All five cards in each player’s best hand have equal value, so the pot splits evenly.`,
          highlightCardIdsBySeat: makeSeatHighlights((h) => cardsOfRank(h, h.bestFive.tiebreakers[2])),
          highlightBoardCardIds: board
            .filter((c) => c.rank === aKick || c.rank === bKick)
            .map((c) => c.id),
          decidedHere: true,
        });
      }
    }
  } else {
    // General same-category comparison (One Pair, Trips, Full House, Straight, Flush, High Card, Quads)
    const primaryA = a.bestFive.tiebreakers[0];
    const primaryB = b.bestFive.tiebreakers[0];

    if (primaryA !== primaryB) {
      steps.push({
        id: 'primary-rank',
        badge: 'Step 2 · Higher Hand Rank Wins',
        title: `Both have ${a.bestFive.label} — ${a.playerName}’s is higher`,
        detail: `${a.playerName === 'You' ? 'You hold' : `${a.playerName} holds`} ${a.bestFive.shortDescription} while ${b.playerName === 'You' ? 'you hold' : `${b.playerName} holds`} ${b.bestFive.shortDescription}. Higher primary rank wins without needing kickers.`,
        highlightCardIdsBySeat: makeSeatHighlights((h) => h.bestFive.makingCardIds),
        highlightBoardCardIds: board
          .filter((c) => a.bestFive.makingCardIds.includes(c.id))
          .map((c) => c.id),
        decidedHere: true,
      });
    } else if (isSplit) {
      steps.push({
        id: 'split-pot',
        badge: 'Step 2 · Split Pot',
        title: isPlayingTheBoard
          ? 'Both players play the exact same 5-card board'
          : 'Both best-five hands have identical value — Split Pot',
        detail: `Suits never break ties in Texas Hold’em. Because every rank in both best-five hands matches (${a.bestFive.shortDescription}), the chips are split evenly.`,
        highlightCardIdsBySeat: makeSeatHighlights((h) => h.bestFive.cards.map((c) => c.id)),
        highlightBoardCardIds: board
          .filter((c) => a.bestFive.cards.some((bc) => bc.id === c.id))
          .map((c) => c.id),
        decidedHere: true,
      });
    } else {
      // Tie broken by secondary rank or kicker!
      let diffIdx = 1;
      for (let i = 1; i < a.bestFive.tiebreakers.length; i++) {
        if (a.bestFive.tiebreakers[i] !== b.bestFive.tiebreakers[i]) {
          diffIdx = i;
          break;
        }
      }
      const winRank = a.bestFive.tiebreakers[diffIdx] as Rank;
      const loseRank = b.bestFive.tiebreakers[diffIdx] as Rank;
      const isKicker = cat === 'one_pair' || cat === 'three_of_a_kind' || cat === 'four_of_a_kind' || cat === 'high_card';

      steps.push({
        id: 'tie-primary',
        badge: 'Step 2 · Main Hand Tied',
        title: `Both players have the same ${a.bestFive.label} (${rankPluralCapitalized(primaryA as Rank)})`,
        detail: `Because the main part of the hand is tied, poker compares the remaining cards in order from highest to lowest.`,
        highlightCardIdsBySeat: makeSeatHighlights((h) => h.bestFive.makingCardIds),
        highlightBoardCardIds: board
          .filter((c) => a.bestFive.makingCardIds.includes(c.id))
          .map((c) => c.id),
        decidedHere: false,
      });
      steps.push({
        id: 'kicker-decides',
        badge: isKicker ? 'Step 3 · Kicker Breaks the Tie' : 'Step 3 · Next Highest Card Wins',
        title: `${rankCapitalized(winRank)} ${isKicker ? 'kicker ' : ''}beats ${rankCapitalized(loseRank)}`,
        detail: `${a.playerName}’s ${rankCapitalized(winRank)} outranks ${b.playerName}’s ${rankCapitalized(loseRank)}, winning the pot.`,
        highlightCardIdsBySeat: makeSeatHighlights((h) => cardsOfRank(h, h.bestFive.tiebreakers[diffIdx])),
        highlightBoardCardIds: board
          .filter((c) => c.rank === winRank || c.rank === loseRank)
          .map((c) => c.id),
        decidedHere: true,
      });
    }
  }

  const headline = isSplit
    ? `Split pot — ${winners.map((w) => w.playerName).join(' & ')} tie with ${a.bestFive.shortDescription}.`
    : `${a.playerName === 'You' ? 'You win' : `${a.playerName} wins`} with ${a.bestFive.shortDescription}.`;

  return {
    headline,
    isSplit,
    isPlayingTheBoard,
    winnerSeats,
    steps,
  };
}
