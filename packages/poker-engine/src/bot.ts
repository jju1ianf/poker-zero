import { Card } from './cards.js';
import { analyzeDraws, evaluateBestFive } from './evaluator.js';
import { createRng } from './prng.js';
import {
  BotArchetype,
  LegalActions,
  PlayerActionInput,
  Street,
  TableState,
  getLegalActions,
} from './table.js';

export interface BotProfile {
  archetype: BotArchetype;
  name: string;
  tagline: string;
  description: string;
}

export const BOT_PROFILES: Record<BotArchetype, BotProfile> = {
  cautious_beginner: {
    archetype: 'cautious_beginner',
    name: 'Leo',
    tagline: 'Cautious Beginner',
    description: 'Plays straightforward hands, rarely bluffs, and prefers cheap showdowns.',
  },
  tight_passive: {
    archetype: 'tight_passive',
    name: 'Maya',
    tagline: 'Tight-Passive',
    description: 'Waits for strong starting cards and usually calls rather than raising.',
  },
  loose_passive: {
    archetype: 'loose_passive',
    name: 'Devon',
    tagline: 'Loose-Passive',
    description: 'Likes to see lots of flops and calls frequently, even with medium or drawing hands.',
  },
  balanced: {
    archetype: 'balanced',
    name: 'Sam',
    tagline: 'Balanced Regular',
    description: 'Raises strong hands and occasional draws, and folds weak hands to big pressure.',
  },
  aggressive: {
    archetype: 'aggressive',
    name: 'Rina',
    tagline: 'Active & Aggressive',
    description: 'Applies pressure with frequent bets and raises, including semi-bluffs.',
  },
};

export interface PublicPlayerInfo {
  seat: number;
  name: string;
  positionLabel: string;
  stack: number;
  streetBet: number;
  totalCommitted: number;
  folded: boolean;
  allIn: boolean;
}

/**
 * Strictly scoped view of the table visible to a single bot seat.
 * Contains ZERO opponent hole cards and ZERO undealt deck cards.
 */
export interface BotObservation {
  handId: string;
  seat: number;
  archetype: BotArchetype;
  holeCards: [Card, Card];
  board: Card[];
  street: Street;
  bigBlind: number;
  pot: number;
  currentBet: number;
  buttonSeat: number;
  actionCount: number;
  legalActions: LegalActions;
  players: PublicPlayerInfo[];
}

/** Pure projection that strips all hidden information before bot decision-making */
export function extractBotObservation(state: TableState, seat: number): BotObservation {
  const player = state.players[seat];
  if (!player) throw new Error(`Invalid seat ${seat}`);
  const legalActions = getLegalActions(state);
  if (!legalActions || legalActions.seat !== seat) {
    throw new Error(`Seat ${seat} is not the active seat`);
  }

  return {
    handId: state.handId,
    seat,
    archetype: player.archetype ?? 'balanced',
    holeCards: [player.holeCards[0], player.holeCards[1]],
    board: [...state.board],
    street: state.street,
    bigBlind: state.config.bigBlind,
    pot: state.pot,
    currentBet: state.currentBet,
    buttonSeat: state.buttonSeat,
    actionCount: state.actions.length,
    legalActions: { ...legalActions },
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      positionLabel: p.positionLabel,
      stack: p.stack,
      streetBet: p.streetBet,
      totalCommitted: p.totalCommitted,
      folded: p.folded,
      allIn: p.allIn,
    })),
  };
}

/** Simple preflop hand strength heuristic in [0, 1] using only the bot's own 2 cards */
function preflopStrength(hole: [Card, Card]): number {
  const [hi, lo] = hole[0].rank >= hole[1].rank ? hole : [hole[1], hole[0]];
  const suited = hi.suit === lo.suit;
  const gap = hi.rank - lo.rank;

  if (hi.rank === lo.rank) {
    // Pocket pairs: 22 ~ 0.56 up to AA ~ 0.99
    return Math.min(0.99, 0.52 + (hi.rank - 2) * 0.039);
  }
  let score = (hi.rank * 1.45 + lo.rank * 0.9) / 34;
  if (suited) score += 0.07;
  if (gap === 1 && lo.rank >= 6) score += 0.05;
  else if (gap === 2 && lo.rank >= 7) score += 0.02;
  if (hi.rank === 14 && lo.rank >= 10) score += 0.14;
  if (hi.rank === 13 && lo.rank >= 11) score += 0.08;
  return Math.max(0.12, Math.min(0.94, score));
}

/** Postflop hand strength heuristic in [0, 1] using only own hole cards + public board */
function postflopStrength(hole: [Card, Card], board: Card[]): { strength: number; hasStrongDraw: boolean } {
  const evalResult = evaluateBestFive([...hole, ...board]).best;
  const boardOnlyBest = board.length >= 5 ? evaluateBestFive(board).best : null;
  const draws = board.length < 5 ? analyzeDraws(hole, board) : null;
  const hasStrongDraw = Boolean(draws && (draws.hasFlushDraw || draws.hasOpenEndedStraightDraw));

  let strength = 0.18;
  switch (evalResult.category) {
    case 'high_card':
      strength = 0.15 + (evalResult.tiebreakers[0] - 7) * 0.015;
      break;
    case 'one_pair': {
      // Check if we paired with a hole card vs just board pair
      const boardRanks = board.map((c) => c.rank);
      const maxBoardRank = Math.max(...boardRanks);
      const pairRank = evalResult.tiebreakers[0];
      const holeUsedInPair = hole.some((c) => c.rank === pairRank);
      if (!holeUsedInPair) {
        strength = 0.28; // board pair only
      } else if (pairRank > maxBoardRank) {
        strength = 0.72; // overpair
      } else if (pairRank === maxBoardRank) {
        strength = 0.62 + (evalResult.tiebreakers[1] >= 11 ? 0.08 : 0); // top pair
      } else {
        strength = 0.44 + (pairRank / 14) * 0.08; // middle/bottom pair
      }
      break;
    }
    case 'two_pair':
      strength = 0.79;
      break;
    case 'three_of_a_kind':
      strength = 0.86;
      break;
    case 'straight':
      strength = 0.9;
      break;
    case 'flush':
      strength = 0.93;
      break;
    case 'full_house':
      strength = 0.97;
      break;
    case 'four_of_a_kind':
    case 'straight_flush':
      strength = 0.99;
      break;
  }

  // If playing the board on river, temper strength slightly
  if (boardOnlyBest && evalResult.score === boardOnlyBest.score) {
    strength = Math.min(strength, 0.42);
  }

  if (hasStrongDraw && strength < 0.65) {
    strength += 0.16;
  } else if (draws && draws.hasGutshotStraightDraw && strength < 0.5) {
    strength += 0.06;
  }

  return { strength: Math.max(0.05, Math.min(0.99, strength)), hasStrongDraw };
}

/** Choose a legal action using ONLY `BotObservation` (guaranteed information hiding) */
export function decideBotAction(obs: BotObservation): PlayerActionInput {
  const { legalActions: legal, archetype } = obs;
  // Deterministic seed derived strictly from public info + bot's own cards
  const rng = createRng(
    `${obs.handId}:${obs.seat}:${obs.street}:${obs.actionCount}:${obs.holeCards[0].id}:${obs.holeCards[1].id}`,
  );
  const jitter = (rng.next() - 0.5) * 0.08;

  const evalInfo =
    obs.street === 'preflop'
      ? { strength: preflopStrength(obs.holeCards), hasStrongDraw: false }
      : postflopStrength(obs.holeCards, obs.board);

  const field = obs.players.filter(p=>p.seat!==obs.seat&&!p.folded);
  const multiway = Math.max(0,field.length-1);
  const early = obs.street==='preflop' && field.length>2 && obs.seat!==obs.buttonSeat;
  const s = Math.max(0, Math.min(1, evalInfo.strength + jitter - (early ? 0.065 : 0)));

  // Archetype thresholds: [callThreshold, betOrRaiseThreshold, bluffRate]
  const params: Record<
    BotArchetype,
    { foldBelow: number; raiseAbove: number; betAbove: number; bluffChance: number; sizeFactor: number }
  > = {
    cautious_beginner: { foldBelow: 0.42, raiseAbove: 0.82, betAbove: 0.64, bluffChance: 0.03, sizeFactor: 0.5 },
    tight_passive: { foldBelow: 0.48, raiseAbove: 0.84, betAbove: 0.66, bluffChance: 0.04, sizeFactor: 0.55 },
    loose_passive: { foldBelow: 0.24, raiseAbove: 0.86, betAbove: 0.68, bluffChance: 0.06, sizeFactor: 0.5 },
    balanced: { foldBelow: 0.36, raiseAbove: 0.72, betAbove: 0.56, bluffChance: 0.14, sizeFactor: 0.65 },
    aggressive: { foldBelow: 0.30, raiseAbove: 0.60, betAbove: 0.45, bluffChance: 0.25, sizeFactor: 0.75 },
  };

  const cfg = params[archetype];
  const potOddsNeeded =
    legal.toCall > 0 ? legal.callAmount / Math.max(1, obs.pot + legal.callAmount) : 0;

  // Facing no bet (can check or bet)
  if (legal.canCheck) {
    const wantsValueBet = s >= cfg.betAbove;
    const wantsSemiBluff = evalInfo.hasStrongDraw && rng.next() < cfg.bluffChance + 0.22;
    const wantsBluff = rng.next() < cfg.bluffChance/(1+multiway);
    // Passive players often take the free flop with middling broadways.
    const isolate = archetype === 'cautious_beginner' ? evalInfo.strength >= 0.92 : s >= cfg.raiseAbove;
    if (legal.canRaise && obs.street === 'preflop' && isolate) {
      const target = obs.bigBlind*(3+multiway);
      return {type:'raise',amount:Math.min(legal.maxRaiseTo,Math.max(legal.minRaiseTo,target))};
    }

    if (legal.canBet && (wantsValueBet || wantsSemiBluff || wantsBluff)) {
      const target = Math.round(Math.max(obs.bigBlind, obs.pot * cfg.sizeFactor));
      const amount = Math.max(legal.minBet, Math.min(legal.maxBet, target));
      return { type: 'bet', amount };
    }
    return { type: 'check' };
  }

  // Facing a bet (can fold, call, or raise)
  const pricePressure = Math.min(0.28, potOddsNeeded * 0.7);
  const effectiveFoldLine = cfg.foldBelow + pricePressure;

  const raises = obs.players[obs.seat].streetBet>obs.bigBlind;
  if (legal.canRaise && !raises && (s >= cfg.raiseAbove || (evalInfo.hasStrongDraw && rng.next() < cfg.bluffChance))) {
    const targetRaise =
      obs.street === 'preflop'
        ? Math.round(obs.currentBet * 2.5 + obs.bigBlind)
        : Math.round(obs.currentBet + obs.pot * cfg.sizeFactor);
    const raiseTo = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, targetRaise));
    return { type: 'raise', amount: raiseTo };
  }

  // Call if hand strength beats fold line, or very cheap call (e.g. completing SB or tiny pot odds)
  const cheapCall = potOddsNeeded <= 0.16 && s >= 0.26;
  if (legal.canCall && (s >= effectiveFoldLine || cheapCall)) {
    return { type: 'call' };
  }

  if (legal.canFold) {
    return { type: 'fold' };
  }
  return { type: 'call' };
}

/** Convenience wrapper that extracts strictly scoped observation and picks a bot action */
export function getBotActionForState(state: TableState, seat: number): PlayerActionInput {
  const obs = extractBotObservation(state, seat);
  return decideBotAction(obs);
}
