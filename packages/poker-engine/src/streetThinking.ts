import { Card, Suit, formatCard } from './cards.js';
import { analyzeDraws, evaluateBestFive } from './evaluator.js';
import { ActionType, Street } from './table.js';

export type BoardTextureType = 'none' | 'dry' | 'wet' | 'paired' | 'monotone';

export interface BoardTextureSummary {
  type: BoardTextureType;
  label: string;
  explanation: string;
}

export interface StreetThinkingGuide {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  /** Ultra-compact 1-line cue shown right above the action buttons in Guided mode */
  shortCue: string;
  /** Headline for the Guided Pause card & Coach header */
  headline: string;
  /** Plain-English "what just changed on the board" */
  whatChanged: string;
  /** How you should think on THIS street */
  howToThink: string;
  /** Core Game Theory concept active right now */
  gameTheoryConcept: string;
  gameTheoryDetail: string;
  /** Explicit answer to "When should I be thinking about probabilities?" */
  probabilityRole: 'not_draw_math' | 'draw_and_outs' | 'exact_one_card' | 'range_bluff_catch';
  probabilityBadge: string;
  probabilityGuidance: string;
  /** Concrete Fold / Call / Raise thinking lens for this exact spot */
  actionLens: string;
  boardTexture: BoardTextureSummary;
}

export interface PreflopHandTier {
  tier: 'premium' | 'strong' | 'playable' | 'marginal';
  label: string;
  guidance: string;
}

export function classifyPreflopTier(holeCards: [Card, Card]): PreflopHandTier {
  const [a, b] = holeCards;
  const hi = Math.max(a.rank, b.rank);
  const lo = Math.min(a.rank, b.rank);
  const pair = a.rank === b.rank;
  const suited = a.suit === b.suit;

  if ((pair && hi >= 11) || (hi === 14 && lo >= 13)) {
    return {
      tier: 'premium',
      label: 'Premium starting hand',
      guidance: 'If nobody has raised, consider raising for value. A big re-raise changes the decision.',
    };
  }
  if ((pair && hi >= 8) || (hi === 14 && lo >= 11) || (hi === 13 && lo === 12 && suited)) {
    return {
      tier: 'strong',
      label: 'Strong starting hand',
      guidance: 'Look for a chance to open with a raise. Against a raise, consider position and price.',
    };
  }
  if (pair || (suited && hi === 14) || (suited && hi - lo <= 2 && lo >= 6) || (hi >= 12 && lo >= 10)) {
    return {
      tier: 'playable',
      label: 'Position-Dependent Hand',
      guidance:
        'Consider opening in late position. More players behind you means more chances of facing a raise.',
    };
  }
  return {
    tier: 'marginal',
    label: 'Speculative / Weak Starting Hand',
    guidance: 'Usually fold. In the big blind, check for free if no one has raised.',
  };
}

export function analyzeBoardTexture(board: Card[]): BoardTextureSummary {
  if (board.length < 3) {
    return {
      type: 'none',
      label: 'No shared cards yet',
      explanation: 'Before the flop, decisions depend on your 2-card tier and your seat position.',
    };
  }

  const suitCounts = new Map<Suit, number>();
  const rankCounts = new Map<number, number>();
  for (const c of board) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }

  const maxSuit = Math.max(...suitCounts.values());
  const hasPair = [...rankCounts.values()].some((n) => n >= 2);
  const sortedRanks: number[] = [...new Set(board.map((c) => c.rank))].sort((a, b) => a - b);

  // Check connectedness (3 cards within a span of 4 ranks)
  if (rankCounts.has(14)) sortedRanks.unshift(1);
  let connected = false;
  for (let i = 0; i + 2 < sortedRanks.length; i++) {
    if (sortedRanks[i + 2] - sortedRanks[i] <= 4) {
      connected = true;
      break;
    }
  }

  if (maxSuit >= 3) {
    return {
      type: 'monotone',
      label: 'Flush-Heavy Board (3+ of one suit)',
      explanation:
        'A flush takes five cards of one suit. Count how many more you need and how many cards remain.',
    };
  }
  if (hasPair) {
    return {
      type: 'paired',
      label: 'Paired Board',
      explanation:
        'The board supplies a pair to everyone. A matching private card makes at least three of a kind.',
    };
  }
  if (maxSuit >= 2 && connected) {
    return {
      type: 'wet',
      label: 'Wet / Draw-Heavy Board',
      explanation:
        'Both Flush and Straight draws are possible. Bet larger to charge draws the wrong price, or draw with good pot odds.',
    };
  }
  if (connected || maxSuit >= 2) {
    return {
      type: 'wet',
      label: 'Coordinated Board (Draws Possible)',
      explanation: 'Some straight or flush draws exist — value hands should bet to deny free cards.',
    };
  }
  return {
    type: 'dry',
    label: 'Dry Rainbow Board',
    explanation:
      'Disconnected ranks and mixed suits — very few draws exist, so Top Pair holds strong equity and small bets work well.',
  };
}

export interface StreetThinkingInput {
  street: Street;
  holeCards: [Card, Card];
  board: Card[];
  pot: number;
  callAmount: number;
  positionLabel: string;
  seatCount: number;
  lastOpponentActionText?: string | null;
  noFurtherBetting?: boolean;
}

/**
 * Generates street-specific mental-model coaching, game-theory principles,
 * and explicit guidance on WHEN & HOW probabilities apply right now.
 */
export function buildStreetThinkingGuide(input: StreetThinkingInput): StreetThinkingGuide {
  const { street, holeCards, board, pot, callAmount, positionLabel } = input;
  const texture = analyzeBoardTexture(board);
  const breakEvenPct = callAmount > 0 ? Math.round((callAmount / (pot + callAmount)) * 1000) / 10 : 0;
  const price = callAmount
    ? `Call ${callAmount} into ${pot}. You need ${breakEvenPct}% equity if betting ends here.`
    : 'Checking costs nothing. If everyone checks, the round ends.';
  if (street === 'preflop' || board.length < 3) {
    const tier = classifyPreflopTier(holeCards);
    return {
      street: 'preflop',
      shortCue: 'Preflop · Skip draw odds',
      headline: 'Who acts after you?',
      whatChanged: `${holeCards.map(formatCard).join(' ')} · ${tier.label} · ${positionLabel}`,
      howToThink: 'Look at your two cards. How many players can still raise?',
      gameTheoryConcept: 'Position & initiative',
      gameTheoryDetail:
        'Acting last lets you see what everyone else did. A raise can win the blinds or build a pot against weaker hands.',
      probabilityRole: 'not_draw_math',
      probabilityBadge: 'Start with cards and seat',
      probabilityGuidance:
        'You need a board before you can count specific draw cards. First consider the hands that would call or raise you.',
      actionLens: `${tier.guidance} ${price}`,
      boardTexture: texture,
    };
  }
  const best = evaluateBestFive([...holeCards, ...board]).best;
  const shared = board.length === 5 && best.score === evaluateBestFive(board).best.score;
  const made = shared ? 'Your best five are on the board.' : `You have ${best.shortDescription}.`;
  if (board.length === 5)
    return {
      street: 'river',
      shortCue: callAmount ? `River · Need ${breakEvenPct}% equity` : 'River · Who calls with worse?',
      headline: 'Which hands can you beat?',
      whatChanged: `${formatCard(board[4])} completes the board. ${made}`,
      howToThink: callAmount
        ? 'Name one likely bet you beat and one that beats you.'
        : 'If you bet, which worse hands call or better hands fold?',
      gameTheoryConcept: 'Bluff-catching',
      gameTheoryDetail:
        'Start with the hands they could have reached the river with. Give more weight to hands likely to bet this size. A bluff-catcher beats bluffs but loses to their value bets.',
      probabilityRole: 'range_bluff_catch',
      probabilityBadge: callAmount ? `0 Outs · ${breakEvenPct}% break-even` : '0 Outs · No cards to come',
      probabilityGuidance: callAmount
        ? `${callAmount} ÷ ${pot + callAmount} = ${breakEvenPct}%. Count wins and your share of ties against hands that bet.`
        : 'No more cards are coming. For a bluff that always loses when called, required folds = bet ÷ (pot + bet).',
      actionLens: shared
        ? 'Everyone can play these five. Check whether any private card could improve them. Include splits when pricing a call.'
        : callAmount
          ? `Bluff-catcher test · ${price} Could a bluff or a worse value bet make up enough of their bets?`
          : 'Check if a bet would only push out worse hands and get called by better ones.',
      boardTexture: texture,
    };
  const flop = board.length === 3;
  const draws = analyzeDraws(holeCards, board);
  const n = draws.combinedDrawOuts.length;
  const next = `${n} ÷ ${flop ? 47 : 46} = ${draws.nextCardHitPct}%`;
  const both = flop && input.noFurtherBetting;
  const hit = both ? draws.byRiverHitPct : draws.nextCardHitPct;
  const label = flop ? 'Flop' : 'Turn';
  return {
    street: flop ? 'flop' : 'turn',
    shortCue: n
      ? `${label} · ${n} outs · ${hit}% ${both ? 'by river' : 'next'}`
      : flop
        ? 'Flop · What did you make?'
        : 'Turn · What changed?',
    headline: flop ? 'What did the first three cards give you?' : 'Which hands improved?',
    whatChanged: flop ? made : `${formatCard(board[3])} landed. ${made}`,
    howToThink: n
      ? `Count cards that help. Could any also help your opponent?`
      : flop
        ? 'Which cards make your hand? What could beat it?'
        : 'One card left. Would a worse hand still call a bet?',
    gameTheoryConcept: flop ? 'Value and protection' : 'Polarization',
    gameTheoryDetail: flop
      ? 'Betting for value means expecting worse hands to call. A bet can also make a draw pay to continue.'
      : 'A large bet can narrow a range toward strong hands and bluffs. Look for plausible examples of both before assuming strength.',
    probabilityRole: flop ? 'draw_and_outs' : 'exact_one_card',
    probabilityBadge: n
      ? `${n} outs · ${hit}% ${both ? 'by river' : 'next card'}`
      : `${flop ? 47 : 46} unseen · ${flop ? 2 : 1} to come`,
    probabilityGuidance: n
      ? `Next card: ${next}. ${flop ? `Hitting one of these outs by the river is ${draws.byRiverHitPct}%. ${both ? 'No further bet is possible.' : 'A turn bet may cost more.'} ` : ''}${price} A hit can still lose.`
      : `No immediate straight or flush draw. ${price}`,
    actionLens: callAmount
      ? `${price} ${n ? 'Separate the chance of improving from your chance of winning.' : 'What weaker hands or bluffs would bet this size?'}`
      : 'Check to keep the pot small or bet if weaker hands will pay. A semi-bluff can also win through folds.',
    boardTexture: texture,
  };
}

/**
 * Generates a gentle, constructive 1-sentence game-theory reflection after a Guided decision
 * so beginners learn WHY Fold / Call / Raise aligns (or trades off) on each street.
 */
export function evaluateGuidedDecisionNote(params: {
  street: Street;
  action: ActionType;
  holeCards: [Card, Card];
  board: Card[];
  potBefore: number;
  callAmountBefore: number;
}): string | null {
  const { street, action, holeCards, board, potBefore, callAmountBefore } = params;

  if (street === 'preflop' || board.length < 3) {
    const premium = classifyPreflopTier(holeCards).tier === 'premium';
    if (premium && action === 'call')
      return 'You called. With a premium hand, consider raising when first in.';
    if (action === 'raise') return 'You raised. Which weaker starting hands might call?';
    if (action === 'fold') return 'Folding gives up this pot without risking more chips.';
    return null;
  }
  const best = evaluateBestFive([...holeCards, ...board]).best;
  if (board.length === 5 && best.score === evaluateBestFive(board).best.score)
    return 'You played the board. Consider how often this pot splits.';
  if (action === 'check') return 'You checked. For a value bet, first name a worse hand that could call.';
  if (action === 'bet' || action === 'raise') return 'Which worse hands call, or which better hands fold?';
  if (action === 'call' && callAmountBefore > 0)
    return `Your call needed ${((100 * callAmountBefore) / (potBefore + callAmountBefore)).toFixed(1)}% equity before later bets. Judge it using what you knew then.`;
  return null;
}
